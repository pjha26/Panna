export type Point = [number, number]
export type Brush = 'pen' | 'highlight'
export type Stroke = { page: number; brush: Brush; points: Point[] }

export const MAX_STROKES = 120
export const MAX_POINTS = 500
export const brushes = {
  pen: { color: '#24553f', size: 0.004, opacity: 1 },
  highlight: { color: '#f4c83b', size: 0.024, opacity: 0.46 },
} satisfies Record<Brush, { color: string; size: number; opacity: number }>

export function loadMarkup(id: string): Stroke[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(`page-by-page:markup:${id}`) ?? '[]')
    return Array.isArray(value) ? value.slice(0, MAX_STROKES).filter((stroke): stroke is Stroke =>
      stroke && Number.isInteger(stroke.page) && stroke.page >= 0 &&
      (stroke.brush === 'pen' || stroke.brush === 'highlight') &&
      Array.isArray(stroke.points) && stroke.points.length > 0 && stroke.points.length <= MAX_POINTS &&
      stroke.points.every((point: unknown) => Array.isArray(point) && point.length === 2 &&
        point.every(value => typeof value === 'number' && value >= 0 && value <= 1))) : []
  } catch {
    return []
  }
}

export function storeMarkup(id: string, strokes: Stroke[]) {
  const key = `page-by-page:markup:${id}`
  if (strokes.length) localStorage.setItem(key, JSON.stringify(strokes))
  else localStorage.removeItem(key)
}

export function paintMarkup(context: CanvasRenderingContext2D, strokes: Stroke[], page: number) {
  const { width, height } = context.canvas
  context.save()
  for (const stroke of strokes) {
    if (stroke.page !== page) continue
    const style = brushes[stroke.brush]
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
