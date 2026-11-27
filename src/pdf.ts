import { loadImage, worksheetPages, type Answers, type Worksheet } from './worksheet'
import { paintMarkup, type Stroke } from './markup'

function wrapLines(context: CanvasRenderingContext2D, answer: string, width: number) {
  const lines: string[] = []
  for (const paragraph of answer.split(/\r?\n/)) {
    let line = ''
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word
      if (line && context.measureText(next).width > width) {
        lines.push(line)
        line = word
      } else {
        line = next
      }
    }
    lines.push(line)
  }
  return lines
}

function paintAnswers(canvas: HTMLCanvasElement, worksheet: Worksheet, answers: Answers, page: number) {
  const context = canvas.getContext('2d')!
  context.fillStyle = '#25223d'
  context.textBaseline = 'top'
  for (const [index, question] of worksheet.questions.entries()) {
    if ((question.page ?? 0) !== page) continue
    const answer = answers[question.id]?.trim()
    if (!answer) continue
    const region = question.answerRegion
    const width = region.width * canvas.width
    const height = region.height * canvas.height
    const fontSize = Math.max(12, Math.round(canvas.width * 0.022))
    const lineHeight = fontSize * 1.4
    context.font = `${fontSize}px "Noto Sans Devanagari", Arial, sans-serif`
    const lines = wrapLines(context, answer, width - 8)
    if (lines.length * lineHeight > height || lines.some(line => context.measureText(line).width > width - 8)) {
      throw new Error(`Question ${index + 1} needs a shorter answer to fit the worksheet.`)
    }
    lines.forEach((line, row) => context.fillText(
      line, region.x * canvas.width + 4, region.y * canvas.height + row * lineHeight + 2,
    ))
  }
}

export async function exportWorksheetPdf(worksheet: Worksheet, answers: Answers, strokes: Stroke[]): Promise<File> {
  const { PDFDocument } = await import('pdf-lib')
  await document.fonts.load('24px "Noto Sans Devanagari"')
  const pdf = await PDFDocument.create()
  pdf.setTitle(worksheet.title)
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')!
  for (const [index, source] of worksheetPages(worksheet).entries()) {
    const image = await loadImage(source)
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    context.drawImage(image, 0, 0)
    paintMarkup(context, strokes, index)
    paintAnswers(canvas, worksheet, answers, index)
    const pageWidth = 595.28
    const pageHeight = pageWidth * canvas.height / canvas.width
    const page = pdf.addPage([pageWidth, pageHeight])
    const imageAsset = await pdf.embedPng(canvas.toDataURL('image/png'))
    page.drawImage(imageAsset, { x: 0, y: 0, width: pageWidth, height: pageHeight })
  }
  const bytes = await pdf.save()
  const safeName = worksheet.title.replace(/[<>:"/\\|?*]/g, '').trim().slice(0, 70) || 'worksheet'
  return new File([new Uint8Array(bytes)], `${safeName} - completed.pdf`, { type: 'application/pdf' })
}

export function downloadFile(file: File) {
  const url = URL.createObjectURL(file)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = file.name
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
