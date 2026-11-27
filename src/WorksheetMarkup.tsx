import { useRef, useState, type PointerEvent } from 'react'
import { Highlighter, Hand, Pencil, Redo2, Undo2 } from 'lucide-react'
import { brushes, MAX_POINTS, MAX_STROKES, type Brush, type Point, type Stroke } from './markup'
import { regionStyle, type Region } from './worksheet'

export function WorksheetMarkup({ image, title, page, highlight, strokes, onDraw, onUndo, onRedo, canRedo, saved }: {
  image: string
  title: string
  page: number
  highlight?: Region
  strokes: Stroke[]
  onDraw: (stroke: Stroke) => void
  onUndo: () => void
  onRedo: () => void
  canRedo: boolean
  saved: boolean
}) {
  const [brush, setBrush] = useState<Brush>()
  const [size, setSize] = useState<[number, number]>()
  const [current, setCurrent] = useState<Stroke>()
  const points = useRef<{ pointer: number; stroke: Stroke } | null>(null)
  const visible = strokes.filter(stroke => stroke.page === page)
  const warning = !saved ? 'Marks could not be saved on this device. Keep this tab open.' :
    strokes.length >= MAX_STROKES ? 'Mark limit reached. Undo a mark to add another.' : ''
  const canDraw = !!brush && strokes.length < MAX_STROKES

  function point(event: PointerEvent<SVGSVGElement>): Point {
    const bounds = event.currentTarget.getBoundingClientRect()
    const normalize = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 10_000) / 10_000
    return [normalize((event.clientX - bounds.left) / bounds.width),
      normalize((event.clientY - bounds.top) / bounds.height)]
  }

  function extend(event: PointerEvent<SVGSVGElement>) {
    const active = points.current
    if (active?.pointer !== event.pointerId) return
    const next = point(event)
    const path = active.stroke.points
    const last = path.at(-1)!
    if (next[0] === last[0] && next[1] === last[1]) return
    if (path.length >= MAX_POINTS) path[path.length - 1] = next
    else path.push(next)
    setCurrent({ ...active.stroke })
  }

  return <>
    <div className="worksheet-markup-tools" role="group" aria-label="Worksheet markup">
      <button className="secondary small" type="button" aria-pressed={!brush} onClick={() => setBrush(undefined)}><Hand size={15} aria-hidden="true" /> Browse</button>
      <button className="secondary small" type="button" aria-pressed={brush === 'pen'} onClick={() => setBrush('pen')}><Pencil size={15} aria-hidden="true" /> Pen</button>
      <button className="secondary small" type="button" aria-pressed={brush === 'highlight'} onClick={() => setBrush('highlight')}><Highlighter size={15} aria-hidden="true" /> Highlight</button>
      <button className="secondary small" type="button" disabled={!strokes.length} onClick={onUndo}><Undo2 size={15} aria-hidden="true" /> Undo mark</button>
      <button className="secondary small" type="button" disabled={!canRedo} onClick={onRedo}><Redo2 size={15} aria-hidden="true" /> Redo mark</button>
    </div>
    {warning && <p className="markup-warning field-help" role="status">{warning}</p>}
    <div className="paper">
      <img src={image} alt={title} draggable={false} onLoad={event =>
        setSize([event.currentTarget.naturalWidth, event.currentTarget.naturalHeight])} />
      {highlight && <span className="paper-highlight" style={regionStyle(highlight)} />}
      {size && <svg className={canDraw ? 'markup-layer drawable' : 'markup-layer'}
        viewBox={`0 0 ${size[0]} ${size[1]}`} aria-hidden="true"
        onPointerDown={event => {
          if (!brush || !canDraw || !event.isPrimary || event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          const stroke = { page, brush, points: [point(event)] }
          points.current = { pointer: event.pointerId, stroke }
          setCurrent(stroke)
        }}
        onPointerMove={extend}
        onPointerUp={event => {
          const active = points.current
          if (active?.pointer !== event.pointerId) return
          extend(event)
          points.current = null
          setCurrent(undefined)
          onDraw(active.stroke)
        }}
        onLostPointerCapture={() => { points.current = null; setCurrent(undefined) }}>
        {(current ? [...visible, current] : visible).map((stroke, index) => {
          const style = brushes[stroke.brush]
          const lineWidth = Math.min(...size) * style.size
          const [x, y] = stroke.points[0]
          return stroke.points.length === 1
            ? <circle key={index} cx={x * size[0]} cy={y * size[1]} r={lineWidth / 2} fill={style.color} opacity={style.opacity} />
            : <polyline key={index} points={stroke.points.map(([x, y]) => `${x * size[0]},${y * size[1]}`).join(' ')}
              fill="none" stroke={style.color} opacity={style.opacity} strokeWidth={lineWidth}
              strokeLinecap="round" strokeLinejoin="round" />
        })}
      </svg>}
    </div>
  </>
}
