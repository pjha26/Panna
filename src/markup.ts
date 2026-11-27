export type Point = [number, number]
export type Brush = 'pen' | 'highlight'
export type Stroke = { page: number; brush: Brush; points: Point[]; color?: keyof typeof inkColors; width?: keyof typeof inkWidths }
export type TextMark = { page: number; at: Point; text: string; color: keyof typeof textColors; size: keyof typeof textSizes; font?: keyof typeof textFonts }
export type Mark = Stroke | TextMark

export const textColors = { Ink: '#26392e', Blue: '#29509a', Purple: '#633884' }
export const textSizes = { Small: .018, Medium: .024, Large: .033 }
export const textFonts = {
  Serif: 'Georgia, "Noto Sans Devanagari", serif',
  Monospace: 'Consolas, "Noto Sans Devanagari", monospace',
}
export const inkColors = { Blue: '#29509a', Purple: '#633884', Orange: '#da7136' }
export const inkWidths = { Fine: .65, Wide: 1.75 }

export const MAX_STROKES = 120
export const MAX_POINTS = 500
const brushes = {
  pen: { color: '#24553f', size: 0.004, opacity: 1 },
  highlight: { color: '#f4c83b', size: 0.024, opacity: 0.46 },
} satisfies Record<Brush, { color: string; size: number; opacity: number }>

export function strokeStyle(stroke: Stroke) {
  const style = brushes[stroke.brush]
  return {
    color: stroke.color ? inkColors[stroke.color] : style.color,
    size: style.size * (stroke.width ? inkWidths[stroke.width] : 1),
    opacity: style.opacity,
  }
}

function isPoint(point: unknown): point is Point {
  return Array.isArray(point) && point.length === 2 &&
    point.every(value => typeof value === 'number' && value >= 0 && value <= 1)
}

export function loadMarkup(id: string): Mark[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(`page-by-page:markup:${id}`) ?? '[]')
    return Array.isArray(value) ? value.slice(0, MAX_STROKES).filter((mark): mark is Mark => {
      if (!mark || !Number.isInteger(mark.page) || mark.page < 0) return false
      if ('brush' in mark) return (mark.brush === 'pen' || mark.brush === 'highlight') &&
        Array.isArray(mark.points) && mark.points.length > 0 && mark.points.length <= MAX_POINTS && mark.points.every(isPoint) &&
        (mark.color === undefined || Object.hasOwn(inkColors, mark.color)) &&
        (mark.width === undefined || Object.hasOwn(inkWidths, mark.width))
      return isPoint(mark.at) && typeof mark.text === 'string' && mark.text.trim().length > 0 && mark.text.length <= 120 &&
        Object.hasOwn(textColors, mark.color) && Object.hasOwn(textSizes, mark.size) &&
        (mark.font === undefined || Object.hasOwn(textFonts, mark.font))
    }) : []
  } catch {
    return []
  }
}

export function storeMarkup(id: string, marks: Mark[]) {
  const key = `page-by-page:markup:${id}`
  if (marks.length) localStorage.setItem(key, JSON.stringify(marks))
  else localStorage.removeItem(key)
}

const textFont = '"Noto Sans Devanagari", Arial, sans-serif'

export function layoutTextMark(mark: TextMark, context: CanvasRenderingContext2D, width: number, height: number) {
  const fontSize = Math.min(width, height) * textSizes[mark.size]
  const lineHeight = fontSize * 1.4
  const available = width * .35
  const font = `${fontSize}px ${mark.font ? textFonts[mark.font] : textFont}`
  context.font = font
  const lines: string[] = []
  let line = ''
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null
  for (const word of mark.text.split(/\s+/)) {
    if (line && context.measureText(`${line} ${word}`).width > available) {
      lines.push(line)
      line = ''
    } else if (line) line += ' '
    const segments = segmenter?.segment(word) ?? Array.from(word, segment => ({ segment }))
    for (const { segment } of segments) {
      if (line && context.measureText(line + segment).width > available) {
        lines.push(line)
        line = ''
      }
      line += segment
    }
  }
  if (line) lines.push(line)
  const x = Math.min(mark.at[0] * width, width - available - width * .01)
  const y = Math.min(mark.at[1] * height, Math.max(0, height - lines.length * lineHeight))
  return { x, y, available, font, fontSize, lineHeight, lines }
}

export function paintMarkup(context: CanvasRenderingContext2D, marks: Mark[], page: number) {
  const { width, height } = context.canvas
  context.save()
  for (const stroke of marks) {
    if (stroke.page !== page) continue
    if (!('brush' in stroke)) {
      const { x, y, available, font, lineHeight, lines } = layoutTextMark(stroke, context, width, height)
      context.fillStyle = textColors[stroke.color]
      context.globalAlpha = 1
      context.textBaseline = 'top'
      context.font = font
      lines.forEach((value, row) => context.fillText(value, x, y + row * lineHeight, available))
      continue
    }
    const style = strokeStyle(stroke)
    context.lineWidth = Math.min(width, height) * style.size
    context.strokeStyle = style.color
    context.fillStyle = style.color
    context.globalAlpha = style.opacity
    context.beginPath()
    if (stroke.points.length === 1) {
      const [x, y] = stroke.points[0]
      context.arc(x * width, y * height, context.lineWidth / 2, 0, 2 * Math.PI)
      context.fill()
    } else {
      context.lineCap = 'round'
      context.lineJoin = 'round'
      stroke.points.forEach(([x, y], index) => {
        if (index === 0) context.moveTo(x * width, y * height)
        else context.lineTo(x * width, y * height)
      })
      context.stroke()
    }
  }
  context.restore()
}
