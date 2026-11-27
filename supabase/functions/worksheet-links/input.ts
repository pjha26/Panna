import { normalizeActivity } from './activity.ts'

const MAX_BODY_BYTES = 11_250_000
const MAX_IMAGE_BYTES = 2_500_000
const MAX_PAGE_BYTES = 8_000_000
const MAX_EXTRA_PAGES = 11
export const linkPattern = /^[a-f0-9]{64}$/
export const uuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i

export class RequestError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export async function readBody(request: Request, teacherRequest = false) {
  const limit = teacherRequest ? MAX_BODY_BYTES : 4096
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    throw new RequestError(415, 'Send a JSON request.')
  }
  if (Number(request.headers.get('content-length')) > limit) {
    throw new RequestError(413, 'This worksheet image is too large.')
  }
  const reader = request.body?.getReader()
  if (!reader) throw new RequestError(400, 'The request is empty.')
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let length = 0
  let text = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > limit) {
        await reader.cancel()
        throw new RequestError(413, 'This worksheet image is too large.')
      }
      text += decoder.decode(value, { stream: true })
    }
    const body: unknown = JSON.parse(text + decoder.decode())
    if (isRecord(body)) return body
  } catch (error) {
    if (error instanceof RequestError) throw error
  } finally {
    reader.releaseLock()
  }
  throw new RequestError(400, 'The request contains invalid JSON.')
}

function parseRegion(value: unknown) {
  if (!isRecord(value)) throw new RequestError(400, 'Mark both areas for every question.')
  const { x, y, width, height } = value
  if (typeof x !== 'number' || typeof y !== 'number' || typeof width !== 'number' || typeof height !== 'number' ||
    ![x, y, width, height].every(Number.isFinite) || x < 0 || y < 0 || width < 0.015 || height < 0.015 ||
    x + width > 1.000001 || y + height > 1.000001) {
    throw new RequestError(400, 'Question and answer areas must fit within the worksheet.')
  }
  return { x, y, width, height }
}

function jpegDimensions(bytes: Uint8Array): { width: number; height: number } | undefined {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9) return
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let offset = 2
  while (offset + 4 < bytes.length && bytes[offset++] === 0xff) {
    while (bytes[offset] === 0xff) offset++
    const marker = bytes[offset++]
    if (marker === 0xda || offset + 2 > bytes.length) return
    const length = view.getUint16(offset)
    if (length < 2 || offset + length > bytes.length) return
    if ((marker === 0xc0 || marker === 0xc1 || marker === 0xc2) && length >= 8) {
      return { height: view.getUint16(offset + 3), width: view.getUint16(offset + 5) }
    }
    offset += length
  }
}

function parseImage(source: unknown) {
  if (typeof source !== 'string' || !source.startsWith('data:image/jpeg;base64,')) {
    throw new RequestError(400, 'Choose JPEG images for the worksheet pages.')
  }
  const encoded = source.slice('data:image/jpeg;base64,'.length)
  if (encoded.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4) {
    throw new RequestError(400, 'A worksheet page is too large.')
  }
  let image: Uint8Array
  try {
    image = Uint8Array.from(atob(encoded), char => char.charCodeAt(0))
  } catch {
    throw new RequestError(400, 'A worksheet page image is invalid.')
  }
  const dimensions = jpegDimensions(image)
  if (image.length > MAX_IMAGE_BYTES || !dimensions || dimensions.width < 1 || dimensions.height < 1 ||
    dimensions.width > 1800 || dimensions.height > 1800) {
    throw new RequestError(400, 'A worksheet page image is invalid or too large.')
  }
  return image
}

export function parseWorksheet(value: unknown) {
  if (!isRecord(value) || typeof value.title !== 'string' || !value.title.trim() || value.title.trim().length > 80 ||
    !Array.isArray(value.questions) || value.questions.length < 1 || value.questions.length > 15) {
    throw new RequestError(400, 'Provide a title and one to fifteen worksheet questions.')
  }
  const extras = value.extraPages ?? []
  if (!Array.isArray(extras) || extras.length > MAX_EXTRA_PAGES) {
    throw new RequestError(400, 'A shared worksheet can have up to 12 pages.')
  }
  const ids = new Set<string>()
  const questions = value.questions.map(question => {
    if (!isRecord(question) || typeof question.id !== 'string' || !/^question-(?:[1-9]|1[0-5])$/.test(question.id) ||
      ids.has(question.id) || typeof question.prompt !== 'string' || !question.prompt.trim() || question.prompt.length > 400) {
      throw new RequestError(400, 'Every question needs a unique ID and question text.')
    }
    const page = question.page ?? 0
    if (typeof page !== 'number' || !Number.isInteger(page) || page < 0 || page > extras.length) {
      throw new RequestError(400, 'Every question must be on an existing worksheet page.')
    }
    const activity = normalizeActivity(question.activity)
    if (question.activity !== undefined && !activity) {
      throw new RequestError(400, 'Complete all three activity steps using up to 240 characters each.')
    }
    ids.add(question.id)
    return {
      id: question.id,
      prompt: question.prompt.trim(),
      ...(page > 0 ? { page } : {}),
      ...(activity ? { activity } : {}),
      questionRegion: parseRegion(question.questionRegion),
      answerRegion: parseRegion(question.answerRegion),
    }
  })

  const pages = [value.image, ...extras].map(parseImage)
  if (pages.reduce((total, page) => total + page.length, 0) > MAX_PAGE_BYTES) {
    throw new RequestError(413, 'The worksheet images are too large to share together.')
  }
  return { title: value.title.trim(), questions, pages }
}

export function hex(bytes: Uint8Array) {
  return [...bytes].map(value => value.toString(16).padStart(2, '0')).join('')
}

export async function hashLink(token: string) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))))
}
