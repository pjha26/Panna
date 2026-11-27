import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Highlighter, Hand, Pencil, Redo2, Type, Undo2 } from 'lucide-react'
import { brushes, layoutTextMark, MAX_POINTS, MAX_STROKES, textColors, textSizes, type Brush, type Mark, type Point, type Stroke, type TextMark } from './markup'
import { regionStyle, type Region } from './worksheet'

type TextDraft = Omit<TextMark, 'at'> & { at?: Point; index?: number }

export function WorksheetMarkup({ image, title, page, highlight, tone, zoom, marks, onChange, onUndo, onRedo, canUndo, canRedo, saved }: {
  image: string
  title: string
  page: number
  highlight?: Region
  tone: string
  zoom: string
  marks: Mark[]
  onChange: (marks: Mark[]) => void
  onUndo: () => void
  onRedo: () => void
  canUndo: boolean
  canRedo: boolean
  saved: boolean
}) {
  const [brush, setBrush] = useState<Brush>()
  const [textDraft, setTextDraft] = useState<TextDraft>()
  const textInput = useRef<HTMLTextAreaElement>(null)
  const [size, setSize] = useState<[number, number]>()
  const [measure, setMeasure] = useState<CanvasRenderingContext2D | null>()
  const [current, setCurrent] = useState<Stroke>()
  const points = useRef<{ pointer: number; stroke: Stroke } | null>(null)
  const visible = marks.filter(mark => mark.page === page)
  const textNotes = marks.flatMap((mark, index) => !('brush' in mark) && mark.page === page ? [{ mark, index }] : [])
  const warning = !saved ? 'Marks could not be saved on this device. Keep this tab open.' :
    marks.length >= MAX_STROKES ? 'Mark limit reached. Remove or undo a mark to add another.' : ''
  const canDraw = !!brush && marks.length < MAX_STROKES
  const placing = !!textDraft && !textDraft.at

  useEffect(() => {
    if (textDraft?.at) textInput.current?.focus()
  }, [textDraft?.at])
  useEffect(() => {
    let open = true
    void document.fonts.load('24px "Noto Sans Devanagari"').catch(() => undefined).then(() => {
      if (open) setMeasure(document.createElement('canvas').getContext('2d'))
    })
    return () => { open = false }
  }, [])

  function chooseBrush(next?: Brush) {
    setTextDraft(undefined)
    setBrush(next)
  }

  function placeText(at: Point) {
    setTextDraft(current => current ? { ...current, at } : current)
  }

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
      <button className="secondary small" type="button" aria-pressed={!brush && !textDraft} onClick={() => chooseBrush()}><Hand size={15} aria-hidden="true" /> Browse</button>
      <button className="secondary small" type="button" aria-pressed={brush === 'pen'} onClick={() => chooseBrush('pen')}><Pencil size={15} aria-hidden="true" /> Pen</button>
      <button className="secondary small" type="button" aria-pressed={brush === 'highlight'} onClick={() => chooseBrush('highlight')}><Highlighter size={15} aria-hidden="true" /> Highlight</button>
      <button className="secondary small" type="button" aria-pressed={!!textDraft} disabled={marks.length >= MAX_STROKES} onClick={() => {
        setBrush(undefined)
        setTextDraft({ page, text: '', color: 'Ink', size: 'Medium' })
      }}><Type size={15} aria-hidden="true" /> Add text</button>
      <button className="secondary small" type="button" disabled={!canUndo} onClick={() => { setTextDraft(undefined); onUndo() }}><Undo2 size={15} aria-hidden="true" /> Undo mark</button>
      <button className="secondary small" type="button" disabled={!canRedo} onClick={() => { setTextDraft(undefined); onRedo() }}><Redo2 size={15} aria-hidden="true" /> Redo mark</button>
    </div>
    {warning && <p className="markup-warning field-help" role="status">{warning}</p>}
    {textDraft && <div className="text-mark-editor">
      {textDraft.at ? <>
        <label className="field-label" htmlFor="worksheet-text-mark">Text to place on this page</label>
        <textarea ref={textInput} id="worksheet-text-mark" maxLength={120} rows={2} value={textDraft.text}
          onChange={event => setTextDraft({ ...textDraft, text: event.target.value })} />
        <div className="text-mark-actions">
          <label className="field-label">Text color<select value={textDraft.color}
            onChange={event => setTextDraft({ ...textDraft, color: event.currentTarget.value as TextMark['color'] })}>
            {Object.keys(textColors).map(color => <option key={color}>{color}</option>)}
          </select></label>
          <label className="field-label">Text size<select value={textDraft.size}
            onChange={event => setTextDraft({ ...textDraft, size: event.currentTarget.value as TextMark['size'] })}>
            {Object.keys(textSizes).map(size => <option key={size}>{size}</option>)}
          </select></label>
          <button className="primary small" type="button" disabled={!textDraft.text.trim()} onClick={() => {
            const { at, index, ...style } = textDraft
            if (!at) return
            const mark = { ...style, at, text: style.text.trim().replace(/\s+/g, ' ') }
            onChange(index === undefined ? [...marks, mark] : marks.map((item, position) => position === index ? mark : item))
            setTextDraft(undefined)
          }}>Save text</button>
          <button className="secondary small" type="button" onClick={() => setTextDraft({ ...textDraft, at: undefined })}>Move text</button>
          {textDraft.index !== undefined && <button className="secondary small danger" type="button" onClick={() => {
            onChange(marks.filter((_, index) => index !== textDraft.index))
            setTextDraft(undefined)
          }}>Remove text</button>}
        </div>
      </> : <p className="field-help" role="status">Tap the page where you want the text to start.</p>}
      <div className="text-mark-actions">
        {!textDraft.at && <button className="secondary small" type="button" onClick={() => placeText([.33, .44])}>Place in middle</button>}
        <button className="link-button" type="button" onClick={() => setTextDraft(undefined)}>Cancel text</button>
      </div>
    </div>}
    <div className="worksheet-viewport" data-zoom={zoom}
      tabIndex={zoom === 'fit' ? undefined : 0} role={zoom === 'fit' ? undefined : 'region'}
      aria-label={zoom === 'fit' ? undefined : 'Zoomed worksheet page'}>
    <div className="paper" data-tone={tone}>
      <img src={image} alt={title} draggable={false} onLoad={event =>
        setSize([event.currentTarget.naturalWidth, event.currentTarget.naturalHeight])} />
      {highlight && <span className="paper-highlight" style={regionStyle(highlight)} />}
      {size && <svg className={canDraw || placing ? 'markup-layer drawable' : 'markup-layer'}
        viewBox={`0 0 ${size[0]} ${size[1]}`} aria-hidden="true"
        onPointerDown={event => {
          if (placing && event.isPrimary && event.button === 0) {
            placeText(point(event))
            return
          }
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
          onChange([...marks, active.stroke])
        }}
        onLostPointerCapture={() => { points.current = null; setCurrent(undefined) }}>
        {(current ? [...visible, current] : visible).map((stroke, index) => {
          if (!('brush' in stroke)) {
            if (!measure) return null
            const { x, y, font, lineHeight, lines } = layoutTextMark(stroke, measure, size[0], size[1])
            return <text key={index} className="placed-text" fill={textColors[stroke.color]} style={{ font }} dominantBaseline="text-before-edge">
              {lines.map((line, row) => <tspan key={row} x={x} y={y + row * lineHeight}>{line}</tspan>)}
            </text>
          }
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
    </div>
    {textNotes.length > 0 && <details className="text-mark-editor">
      <summary>Edit text on this page</summary>
      <div className="text-mark-actions">
        {textNotes.map(({ mark, index }) => <button key={index} className="secondary small" type="button" onClick={() => {
          setBrush(undefined)
          setTextDraft({ ...mark, index })
        }}>Edit “{mark.text}”</button>)}
      </div>
    </details>}
  </>
}
