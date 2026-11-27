import { MAX_WORKSHEET_UPLOAD } from './worksheet'

const clientId = import.meta.env.VITE_GOOGLE_DRIVE_CLIENT_ID?.trim()
const apiKey = import.meta.env.VITE_GOOGLE_DRIVE_API_KEY?.trim()
const projectNumber = import.meta.env.VITE_GOOGLE_DRIVE_PROJECT_NUMBER?.trim()
export const driveEnabled = !!clientId && !!apiKey && /^\d+$/.test(projectNumber ?? '')

const scope = 'https://www.googleapis.com/auth/drive.file'
const mimeTypes = ['application/pdf', 'image/jpeg', 'image/png']
type DriveFile = { id?: string; name?: string; mimeType?: string; sizeBytes?: number }
type Picker = { setVisible: (value: boolean) => void; dispose: () => void }
interface View { setMimeTypes(types: string): View }
interface Builder {
  addView(view: View): Builder
  setAppId(id: string): Builder
  setDeveloperKey(key: string): Builder
  setOAuthToken(token: string): Builder
  setMaxItems(count: number): Builder
  setSelectableMimeTypes(types: string): Builder
  setCallback(callback: (value: { action: string; docs?: DriveFile[] }) => void): Builder
  build(): Picker
}
type Google = {
  accounts: { oauth2: { initTokenClient(options: {
    client_id: string
    scope: string
    include_granted_scopes: boolean
    callback: (result: { access_token?: string }) => void
    error_callback: (result: { type?: string }) => void
  }): { requestAccessToken(options: { prompt: string }): void } } }
  picker: {
    ViewId: { DOCS: string }
    DocsView: new (id: string) => View
    PickerBuilder: new () => Builder
    Action: { PICKED: string; CANCEL: string; ERROR: string }
  }
}
const browser = window as Window & {
  google?: Google
  gapi?: { load(name: string, options: { callback: () => void; onerror: () => void; ontimeout: () => void; timeout: number }): void }
}

function loadScript(source: string) {
  return new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    const timeout = window.setTimeout(fail, 15_000)
    function fail() {
      window.clearTimeout(timeout)
      script.remove()
      reject(new Error('Google Drive could not load. Try again or choose a local file.'))
    }
    script.src = source
    script.async = true
    script.onerror = fail
    script.onload = () => { window.clearTimeout(timeout); resolve() }
    document.head.append(script)
  })
}

let prepare: Promise<void> | undefined

export function prepareDrive() {
  if (prepare) return prepare
  prepare = Promise.all([
    browser.gapi ? undefined : loadScript('https://apis.google.com/js/api.js'),
    browser.google?.accounts?.oauth2 ? undefined : loadScript('https://accounts.google.com/gsi/client'),
  ]).then(() => new Promise<void>((resolve, reject) => {
    const fail = () => reject(new Error('Google Drive could not load. Try again or choose a local file.'))
    if (!browser.gapi || !browser.google?.accounts?.oauth2) { fail(); return }
    if (browser.google.picker) { resolve(); return }
    browser.gapi.load('picker', { callback: resolve, onerror: fail, ontimeout: fail, timeout: 15_000 })
  })).catch(error => {
    prepare = undefined
    throw error
  })
  return prepare
}

export function pickDriveFile(signal: AbortSignal): Promise<File | undefined> {
  return new Promise((resolve, reject) => {
    const google = browser.google
    if (!driveEnabled || !google?.picker) {
      reject(new Error('Google Drive is unavailable.'))
      return
    }
    let picker: Picker | undefined
    let settled = false
    let selected = false
    const abort = () => finish()
    function finish(file?: File, error?: unknown) {
      if (settled) return
      settled = true
      signal.removeEventListener('abort', abort)
      picker?.dispose()
      if (error) reject(error)
      else resolve(file)
    }
    if (signal.aborted) { finish(); return }
    signal.addEventListener('abort', abort, { once: true })

    try {
      google.accounts.oauth2.initTokenClient({
        client_id: clientId!,
        scope,
        include_granted_scopes: false,
        callback: result => {
          if (settled) return
          if (!result.access_token) { finish(undefined, new Error('Google Drive access was not granted.')); return }
          const token = result.access_token
          try {
            picker = new google.picker.PickerBuilder().setOAuthToken(token)
              .setAppId(projectNumber!).setDeveloperKey(apiKey!).setMaxItems(1)
              .addView(new google.picker.DocsView(google.picker.ViewId.DOCS).setMimeTypes(mimeTypes.join(',')))
              .setSelectableMimeTypes(mimeTypes.join(','))
              .setCallback(value => {
                if (settled || selected) return
                if (value.action === google.picker.Action.CANCEL) finish()
                if (value.action === google.picker.Action.ERROR) finish(undefined, new Error('Google Drive could not open the picker.'))
                if (value.action !== google.picker.Action.PICKED) return
                selected = true
                void downloadDriveFile(value.docs?.[0], token, signal).then(
                  file => finish(file), error => finish(undefined, error),
                )
              }).build()
            picker.setVisible(true)
          } catch (error) { finish(undefined, error) }
        },
        error_callback: error => {
          if (error.type === 'popup_closed') finish()
          else finish(undefined, new Error('Allow the Google sign-in pop-up or choose a local file.'))
        },
      }).requestAccessToken({ prompt: '' })
    } catch (error) { finish(undefined, error) }
  })
}

async function downloadDriveFile(selection: DriveFile | undefined, token: string, signal: AbortSignal) {
  const { id, mimeType, name, sizeBytes } = selection ?? {}
  if (!id || !mimeType || !mimeTypes.includes(mimeType)) throw new Error('Choose a PDF, JPG or PNG from Google Drive.')
  if (sizeBytes !== undefined && sizeBytes > MAX_WORKSHEET_UPLOAD) throw new Error('Choose a Drive file up to 8 MB.')
  const url = new URL(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}`)
  url.search = new URLSearchParams({ alt: 'media', supportsAllDrives: 'true' }).toString()
  const response = await fetch(url, {
    signal, headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
  })
  if (!response.ok || !response.body) throw new Error('The selected Drive file could not be downloaded.')
  const reader = response.body.getReader()
  const chunks: BlobPart[] = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_WORKSHEET_UPLOAD) {
        await reader.cancel()
        throw new Error('Choose a Drive file up to 8 MB.')
      }
      chunks.push(new Uint8Array(value))
    }
  } finally {
    reader.releaseLock()
  }
  const extension = mimeType === 'application/pdf' ? 'pdf' : mimeType === 'image/png' ? 'png' : 'jpg'
  return new File(chunks, name?.trim() || `Drive worksheet.${extension}`, { type: mimeType })
}
