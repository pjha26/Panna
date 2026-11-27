import { useEffect, useRef, useState } from 'react'
import { CloudDownload } from 'lucide-react'
import { driveEnabled, pickDriveFile, prepareDrive } from './drive'

export function DriveImport({ disabled, onFile }: { disabled?: boolean; onFile: (file: File) => Promise<void> }) {
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])

  if (!driveEnabled) return null

  async function run() {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError('')
    try {
      if (!ready) {
        await prepareDrive()
        if (!controller.signal.aborted) setReady(true)
      } else {
        const file = await pickDriveFile(controller.signal)
        if (file && !controller.signal.aborted) await onFile(file)
      }
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Google Drive is unavailable.')
    } finally {
      if (active.current === controller) {
        active.current = null
        setBusy(false)
      }
    }
  }

  return <div className="drive-import">
    <button className="secondary small" type="button" disabled={disabled || busy} onClick={() => void run()}>
      <CloudDownload size={16} aria-hidden="true" /> {ready ? 'Choose from Google Drive' : 'Connect Google Drive'}
    </button>
    {busy && <button className="link-button" type="button" onClick={() => {
      active.current?.abort()
      active.current = null
      setBusy(false)
    }}>Cancel Drive import</button>}
    {error && <p className="field-help" role="alert">{error}</p>}
  </div>
}
