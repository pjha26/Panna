import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

export async function renderPdfPages(file: File, maxSide: number, maxPages: number): Promise<string[]> {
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
    if (pdf.numPages < 1 || pdf.numPages > maxPages) {
      throw new Error(`Choose a PDF with 1 to ${maxPages} pages.`)
    }

    const canvas = document.createElement('canvas')
    const images: string[] = []
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number)
      const size = page.getViewport({ scale: 1 })
      const longestSide = Math.max(size.width, size.height)
      if (!Number.isFinite(longestSide) || longestSide <= 0 || Math.min(size.width, size.height) <= 0) {
        throw new Error(`Page ${number} has an invalid size.`)
      }
      const viewport = page.getViewport({ scale: Math.min(3, maxSide / longestSide) })
      canvas.width = Math.max(1, Math.floor(viewport.width))
      canvas.height = Math.max(1, Math.floor(viewport.height))
      try {
        await page.render({ canvas, viewport, background: '#ffffff' }).promise
        images.push(canvas.toDataURL('image/jpeg', 0.89))
      } catch {
        throw new Error(`Page ${number} could not be rendered.`)
      } finally {
        page.cleanup()
      }
    }
    return images
  } finally {
    await task.destroy().catch(() => undefined)
  }
}
