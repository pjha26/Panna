import type { WorksheetActivity } from '../supabase/functions/worksheet-links/activity'

export interface Region {
  x: number
  y: number
  width: number
  height: number
}

export interface Question {
  id: string
  prompt: string
  activity?: WorksheetActivity
  page?: number
  questionRegion: Region
  answerRegion: Region
}

export interface Worksheet {
  id: string
  title: string
  image: string
  extraPages?: string[]
  questions: Question[]
}

export type Answers = Record<string, string>
export const MAX_WORKSHEET_SIDE = 1800
export const MAX_WORKSHEET_PAGES = 12
export const MAX_WORKSHEET_UPLOAD = 8 * 1024 * 1024

export function regionStyle(region: Region) {
  return {
    left: `${region.x * 100}%`,
    top: `${region.y * 100}%`,
    width: `${region.width * 100}%`,
    height: `${region.height * 100}%`,
  }
}

export function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('This worksheet image could not be opened.'))
    image.src = source
  })
}

export function worksheetPages(worksheet: Worksheet) {
  return [worksheet.image, ...(worksheet.extraPages ?? [])]
}

export const pageTemplates = ['Blank', 'Lined', 'Grid'] as const

export function makeTemplate(template: typeof pageTemplates[number]) {
  const canvas = document.createElement('canvas')
  canvas.width = 960
  canvas.height = 1240
  const context = canvas.getContext('2d')!
  context.fillStyle = 'white'
  context.fillRect(0, 0, canvas.width, canvas.height)
  if (template !== 'Blank') {
    const gap = template === 'Grid' ? 32 : 48
    context.strokeStyle = '#c3d0db'
    context.lineWidth = 1.25
    context.beginPath()
    for (let row = 80; row < canvas.height - 60; row += gap) {
      context.moveTo(64, row)
      context.lineTo(canvas.width - 64, row)
    }
    if (template === 'Grid') {
      for (let col = 64; col <= canvas.width - 64; col += gap) {
        context.moveTo(col, 80)
        context.lineTo(col, 1168)
      }
    }
    context.stroke()
  }
  return canvas.toDataURL('image/jpeg', .89)
}

export async function importWorksheetPages(file: File): Promise<string[]> {
  if (!file.size || file.size > MAX_WORKSHEET_UPLOAD) {
    throw new Error('Choose a worksheet file between 1 byte and 8 MB.')
  }
  if (file.type === 'application/pdf' || (!file.type && /\.pdf$/i.test(file.name))) {
    const { renderPdfPages } = await import('./pdf-import')
    return renderPdfPages(file, MAX_WORKSHEET_SIDE, MAX_WORKSHEET_PAGES)
  }
  if (!['image/jpeg', 'image/png'].includes(file.type)) {
    throw new Error('Choose a JPG, PNG or PDF.')
  }
  const source = URL.createObjectURL(file)
  try {
    const image = await loadImage(source)
    const scale = Math.min(1, MAX_WORKSHEET_SIDE / Math.max(image.width, image.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    const context = canvas.getContext('2d')!
    context.fillStyle = 'white'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return [canvas.toDataURL('image/jpeg', 0.89)]
  } finally {
    URL.revokeObjectURL(source)
  }
}

const samplePrompts = [
  'What do plants need to grow?',
  'Why do roots grow down into the soil?',
  'Name one way to save water in a garden.',
  'आप अपने बगीचे की देखभाल कैसे करेंगे?',
  'Draw a conclusion. Why are school gardens useful?',
]

export async function createSample(): Promise<Worksheet> {
  await document.fonts.load('24px "Noto Sans Devanagari"')
  const canvas = document.createElement('canvas')
  canvas.width = 960
  canvas.height = 1240
  const context = canvas.getContext('2d')!
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, 960, 1240)
  context.fillStyle = '#292449'
  context.font = '700 47px Arial'
  context.fillText('The School Garden', 68, 102)
  context.font = '22px Arial'
  context.fillStyle = '#554f67'
  context.fillText('Name ________________________  Date _______________', 70, 155)
  context.strokeStyle = '#d7d2e8'
  context.beginPath()
  context.moveTo(68, 187)
  context.lineTo(892, 187)
  context.stroke()

  const questions = samplePrompts.map((prompt, index) => {
    const top = 229 + index * 188
    context.fillStyle = '#302749'
    context.font = '26px "Noto Sans Devanagari", Arial'
    context.fillText(`${index + 1}.  ${prompt}`, 72, top + 37)
    context.strokeStyle = '#e2deec'
    context.strokeRect(72, top + 54, 816, 103)
    return {
      id: `garden-${index + 1}`,
      prompt,
      questionRegion: { x: 68 / 960, y: top / 1240, width: 824 / 960, height: 52 / 1240 },
      answerRegion: { x: 77 / 960, y: (top + 60) / 1240, width: 806 / 960, height: 91 / 1240 },
    }
  })
  context.font = '18px Arial'
  context.fillStyle = '#645c77'
  context.fillText('Classroom practice worksheet', 72, 1194)
  return { id: 'school-garden-1', title: 'The School Garden', image: canvas.toDataURL('image/png'), questions }
}

export function loadAnswers(id: string): Answers {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(`page-by-page:answers:${id}`) ?? '{}')
    return value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).filter(([, entry]) => typeof entry === 'string'))
      : {}
  } catch {
    return {}
  }
}

export function storeAnswers(id: string, answers: Answers) {
  localStorage.setItem(`page-by-page:answers:${id}`, JSON.stringify(answers))
}

export function loadLocalWorksheet(): Worksheet | null {
  try {
    return JSON.parse(localStorage.getItem('page-by-page:worksheet') ?? 'null') as Worksheet | null
  } catch {
    return null
  }
}
