import type { Worksheet } from './worksheet'

const projectUrl = import.meta.env.VITE_SUPABASE_URL
const apiKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const clerkKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY
export const cloudEnabled = Boolean(projectUrl && apiKey)

export interface Assignment {
  id: string
  title: string
  expiresAt: string
}

interface PublishedAssignment extends Assignment {
  token: string
}

async function request<T>(body: object, token?: string, signal?: AbortSignal): Promise<T> {
  if (!cloudEnabled) throw new Error('Assignment sharing is not configured.')
  const headers = new Headers({ 'Content-Type': 'application/json', apikey: apiKey })
  if (token) headers.set('Authorization', `Bearer ${token}`)
  const response = await fetch(new URL('/functions/v1/worksheet-links', projectUrl), {
    method: 'POST', headers, body: JSON.stringify(body), signal, cache: 'no-store',
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result) {
    throw new Error(typeof result?.error === 'string' ? result.error : 'Assignment sharing is temporarily unavailable.')
  }
  return result as T
}

export function publishWorksheet(worksheet: Worksheet, teacherToken: string) {
  const action = worksheet.questions.some(question => question.activity) ? 'publish-activity' :
    worksheet.extraPages?.length ? 'publish-pages' : 'publish'
  return request<PublishedAssignment>({ action, worksheet }, teacherToken)
}

export function listAssignments(teacherToken: string) {
  return request<Assignment[]>({ action: 'list' }, teacherToken)
}

export async function revokeAssignment(id: string, teacherToken: string) {
  await request({ action: 'revoke', id }, teacherToken)
}

export function readAssignmentToken(): string | null {
  if (!location.hash.startsWith('#assignment=')) return null
  return new URLSearchParams(location.hash.slice(1)).get('assignment') ?? ''
}

export function assignmentUrl(token: string): string {
  const url = new URL(location.pathname, location.origin)
  url.hash = new URLSearchParams({ assignment: token }).toString()
  return url.href
}

async function downloadPage(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal, referrerPolicy: 'no-referrer', cache: 'no-store' })
  if (!response.ok) throw new Error('The worksheet image could not be loaded. Try opening the link again.')
  const page = await response.blob()
  if (page.type !== 'image/jpeg' || page.size > 2_500_000) {
    throw new Error('The worksheet image could not be opened.')
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('The worksheet image could not be opened.'))
    reader.readAsDataURL(page)
  })
}

export async function openAssignment(token: string, signal: AbortSignal): Promise<Worksheet> {
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error('This worksheet link is incomplete or invalid.')
  const worksheet = await request<Worksheet>({ action: 'resolve', token }, undefined, signal)
  const [image, ...extraPages] = await Promise.all(
    [worksheet.image, ...(worksheet.extraPages ?? [])].map(url => downloadPage(url, signal)),
  )
  return { ...worksheet, image, extraPages: extraPages.length ? extraPages : undefined }
}
