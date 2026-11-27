import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

export async function renderPdfPage(file: File, maxSide: number): Promise<string> {
  const task = getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    enableXfa: false,
    maxImageSize: 25_000_000,
    stopAtErrors: true,
  })
  try {
    const pdf = await task.promise.catch((error: unknown) => {
      if (error instanceof Error && error.name === 'PasswordException') {
        throw new Error('Choose a PDF that opens without a password.')
      }
      throw new Error('This PDF could not be opened. Try another PDF or upload a page image.')
    })
    if (pdf.numPages !== 1) {
      throw new Error('Choose a single-page PDF. Export the page you want as a separate PDF and try again.')
    }

    const page = await pdf.getPage(1)
    const size = page.getViewport({ scale: 1 })
    const longestSide = Math.max(size.width, size.height)
    if (!Number.isFinite(longestSide) || longestSide <= 0 || Math.min(size.width, size.height) <= 0) {
      throw new Error('This PDF has an invalid page size.')
    }
    const viewport = page.getViewport({ scale: Math.min(3, maxSide / longestSide) })
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.floor(viewport.width))
    canvas.height = Math.max(1, Math.floor(viewport.height))
    try {
      await page.render({ canvas, viewport, background: '#ffffff' }).promise
      return canvas.toDataURL('image/jpeg', 0.89)
    } catch {
      throw new Error('This PDF page could not be rendered. Try uploading it as an image.')
    }
  } finally {
    await task.destroy().catch(() => undefined)
  }
}
