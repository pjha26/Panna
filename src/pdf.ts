import { loadAnswers, loadImage, worksheetPages, type Answers, type Worksheet } from './worksheet'
import { loadMarkup, paintMarkup, type Mark } from './markup'

function worksheetFilename(title: string) {
  return title.replace(/[<>:"/\\|?*]/g, '').trim().slice(0, 70) || 'worksheet'
}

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

async function composePage(canvas: HTMLCanvasElement, source: string, worksheet: Worksheet, answers: Answers, marks: Mark[], index: number) {
  const image = await loadImage(source)
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const context = canvas.getContext('2d')!
  context.drawImage(image, 0, 0)
  paintMarkup(context, marks, index)
  paintAnswers(canvas, worksheet, answers, index)
}

async function makePdf(title: string, filename: string, work: { worksheet: Worksheet; answers: Answers; marks: Mark[] }[]) {
  const [{ PDFDocument }] = await Promise.all([import('pdf-lib'), document.fonts.load('24px "Noto Sans Devanagari"')])
  const pdf = await PDFDocument.create()
  pdf.setTitle(title)
  const canvas = document.createElement('canvas')
  for (const { worksheet, answers, marks } of work) {
    try {
      for (const [index, source] of worksheetPages(worksheet).entries()) {
        await composePage(canvas, source, worksheet, answers, marks, index)
        const pageWidth = 595.28
        const pageHeight = pageWidth * canvas.height / canvas.width
        const page = pdf.addPage([pageWidth, pageHeight])
        const imageAsset = await pdf.embedPng(canvas.toDataURL('image/png'))
        page.drawImage(imageAsset, { x: 0, y: 0, width: pageWidth, height: pageHeight })
      }
    } catch (cause) {
      if (work.length === 1 || !(cause instanceof Error)) throw cause
      throw new Error(`${worksheet.title}: ${cause.message}`)
    }
  }
  const bytes = await pdf.save()
  return new File([new Uint8Array(bytes)], filename, { type: 'application/pdf' })
}

export function exportWorksheetPdf(worksheet: Worksheet, answers: Answers, marks: Mark[]) {
  return makePdf(worksheet.title, `${worksheetFilename(worksheet.title)} - completed.pdf`, [{ worksheet, answers, marks }])
}

export function exportWorksheetBatch(worksheets: Worksheet[]) {
  const pageCount = worksheets.reduce((sum, worksheet) => sum + worksheetPages(worksheet).length, 0)
  if (!pageCount || pageCount > 36) throw new Error('Choose worksheets with 1 to 36 pages per batch.')
  const work = worksheets.map(worksheet => ({
    worksheet, answers: loadAnswers(worksheet.id), marks: loadMarkup(worksheet.id),
  }))
  return makePdf('Panna worksheets', 'Panna worksheets.pdf', work)
}

export async function exportWorksheetImage(worksheet: Worksheet, answers: Answers, marks: Mark[], index: number): Promise<File> {
  await document.fonts.load('24px "Noto Sans Devanagari"')
  const canvas = document.createElement('canvas')
  await composePage(canvas, worksheetPages(worksheet)[index], worksheet, answers, marks, index)
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => {
    if (value) resolve(value)
    else reject(new Error('The worksheet image could not be created.'))
  }, 'image/png'))
  return new File([blob], `${worksheetFilename(worksheet.title)} - page ${index + 1}.png`, { type: 'image/png' })
}

export function downloadFile(file: File) {
  const url = URL.createObjectURL(file)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = file.name
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
