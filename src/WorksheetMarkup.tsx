import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Highlighter, Hand, Lock, Pencil, Redo2, ScanText, Type, Undo2, Unlock } from 'lucide-react'
import { inkColors, inkWidths, layoutTextMark, MAX_POINTS, MAX_STROKES, strokeStyle, textColors, textFonts, textSizes, type Brush, type Mark, type Point, type Stroke, type TextMark } from './markup'
import { QuestionOcr } from './QuestionOcr'
import { regionStyle, type Region } from './worksheet'

type TextDraft = Omit<TextMark, 'at'> & { at?: Point; index?: number }
const wholePage: Region = { x: 0, y: 0, width: 1, height: 1 }

function selectionBetween([x, y]: Point, [endX, endY]: Point): Region {
  return { x: Math.min(x, endX), y: Math.min(y, endY), width: Math.abs(endX - x), height: Math.abs(endY - y) }
}

export function WorksheetMarkup({ image, title, page, highlight, tone, zoom, focused, onFocus, marks, onChange, onUndo, onRedo, canUndo, canRedo, saved }: {
  image: string
  title: string
  page: number
  highlight?: Region
  tone: string
  zoom: string
  focused: boolean
  onFocus: (focused: boolean) => void
  marks: Mark[]
  onChange: (marks: Mark[]) => void
  onUndo: () => void
  onRedo: () => void
  canUndo: boolean
  canRedo: boolean
  saved: boolean
}) {
  const [brush, setBrush] = useState<Brush>()
  const [inkColor, setInkColor] = useState<Stroke['color']>()
  const [inkWidth, setInkWidth] = useState<Stroke['width']>()
  const [textDraft, setTextDraft] = useState<TextDraft>()
  const [readMode, setReadMode] = useState(false)
  const [readArea, setReadArea] = useState<Region>()
  const [selection, setSelection] = useState<Region>()
  const selectionStart = useRef<{ pointer: number; point: Point } | null>(null)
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
  const selectedArea = selection ?? (readArea === wholePage ? undefined : readArea)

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
    selectionStart.current = null
    points.current = null
    setSelection(undefined)
    setCurrent(undefined)
    setTextDraft(undefined)
    setReadMode(false)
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
      {!focused && <>
      <button className="secondary small" type="button" aria-pressed={!brush && !textDraft && !readMode} onClick={() => chooseBrush()}><Hand size={15} aria-hidden="true" /> Browse</button>
      <button className="secondary small" type="button" aria-pressed={brush === 'pen'} onClick={() => chooseBrush('pen')}><Pencil size={15} aria-hidden="true" /> Pen</button>
      <button className="secondary small" type="button" aria-pressed={brush === 'highlight'} onClick={() => chooseBrush('highlight')}><Highlighter size={15} aria-hidden="true" /> Highlight</button>
      <button className="secondary small" type="button" aria-pressed={!!textDraft} disabled={marks.length >= MAX_STROKES} onClick={() => {
        chooseBrush()
        setTextDraft({ page, text: '', color: 'Ink', size: 'Medium' })
      }}><Type size={15} aria-hidden="true" /> Add text</button>
      <button className="secondary small" type="button" aria-pressed={readMode} onClick={() => {
        chooseBrush()
        setReadArea(undefined)
        setReadMode(true)
      }}><ScanText size={15} aria-hidden="true" /> Read an area</button>
      <button className="secondary small" type="button" disabled={!canUndo} onClick={() => { setTextDraft(undefined); onUndo() }}><Undo2 size={15} aria-hidden="true" /> Undo mark</button>
      <button className="secondary small" type="button" disabled={!canRedo} onClick={() => { setTextDraft(undefined); onRedo() }}><Redo2 size={15} aria-hidden="true" /> Redo mark</button>
      </>}
      <button className="secondary small" type="button" aria-pressed={focused} onClick={() => {
        chooseBrush()
        onFocus(!focused)
      }}>{focused ? <Unlock size={15} aria-hidden="true" /> : <Lock size={15} aria-hidden="true" />}
        {focused ? 'Show worksheet tools' : 'Focus mode'}
      </button>
    </div>
    {brush && <div className="text-mark-editor text-mark-actions">
      <label className="field-label">Line color
        <select value={inkColor ?? ''} onChange={event => setInkColor((event.target.value || undefined) as Stroke['color'])}>
          <option value="">Default</option>{Object.keys(inkColors).map(color => <option key={color}>{color}</option>)}
        </select>
      </label>
      <label className="field-label">Line width
        <select value={inkWidth ?? ''} onChange={event => setInkWidth((event.target.value || undefined) as Stroke['width'])}>
          <option value="">Regular</option>{Object.keys(inkWidths).map(width => <option key={width}>{width}</option>)}
        </select>
      </label>
    </div>}
    {warning && <p className="markup-warning field-help" role="status">{warning}</p>}
    {readMode && <div className="text-mark-editor">
      <p className="field-help">Drag a box around the printed text you want to hear.</p>
      <button className="secondary small" type="button" onClick={() => setReadArea(wholePage)}>Select whole page</button>
      {readArea && <QuestionOcr key={JSON.stringify(readArea)} image={image} area={readArea} />}
    </div>}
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
          <label className="field-label">Text font<select value={textDraft.font ?? ''}
            onChange={event => setTextDraft({ ...textDraft, font: (event.target.value || undefined) as TextMark['font'] })}>
            <option value="">Default</option>{Object.keys(textFonts).map(font => <option key={font}>{font}</option>)}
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
      {!readMode && highlight && <span className="paper-highlight" style={regionStyle(highlight)} />}
      {readMode && selectedArea && <span className="paper-highlight" style={regionStyle(selectedArea)} />}
      {size && <svg className={canDraw || placing || readMode ? 'markup-layer drawable' : 'markup-layer'}
        viewBox={`0 0 ${size[0]} ${size[1]}`} aria-hidden="true"
        onPointerDown={event => {
          if (readMode && event.isPrimary && event.button === 0) {
            event.currentTarget.setPointerCapture(event.pointerId)
            selectionStart.current = { pointer: event.pointerId, point: point(event) }
            return
          }
          if (placing && event.isPrimary && event.button === 0) {
            placeText(point(event))
            return
          }
          if (!brush || !canDraw || !event.isPrimary || event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          const stroke = { page, brush, points: [point(event)], color: inkColor, width: inkWidth }
          points.current = { pointer: event.pointerId, stroke }
          setCurrent(stroke)
        }}
        onPointerMove={event => {
          const start = selectionStart.current
          if (start?.pointer === event.pointerId) setSelection(selectionBetween(start.point, point(event)))
          else extend(event)
        }}
        onPointerUp={event => {
          const start = selectionStart.current
          if (start?.pointer === event.pointerId) {
            selectionStart.current = null
            setSelection(undefined)
            const next = selectionBetween(start.point, point(event))
            if (next.width >= .02 && next.height >= .02) setReadArea(next)
            return
          }
          const active = points.current
          if (active?.pointer !== event.pointerId) return
          extend(event)
          points.current = null
          setCurrent(undefined)
          onChange([...marks, active.stroke])
        }}
        onLostPointerCapture={() => {
          selectionStart.current = null
          setSelection(undefined)
          points.current = null
          setCurrent(undefined)
        }}>
        {(current ? [...visible, current] : visible).map((stroke, index) => {
          if (!('brush' in stroke)) {
            if (!measure) return null
            const { x, y, font, lineHeight, lines } = layoutTextMark(stroke, measure, size[0], size[1])
            return <text key={index} className="placed-text" fill={textColors[stroke.color]} style={{ font }} dominantBaseline="text-before-edge">
              {lines.map((line, row) => <tspan key={row} x={x} y={y + row * lineHeight}>{line}</tspan>)}
            </text>
          }
          const style = strokeStyle(stroke)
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
    {!focused && textNotes.length > 0 && <details className="text-mark-editor">
      <summary>Edit text on this page</summary>
      <div className="text-mark-actions">
        {textNotes.map(({ mark, index }) => <button key={index} className="secondary small" type="button" onClick={() => {
          chooseBrush()
          setTextDraft({ ...mark, index })
        }}>Edit “{mark.text}”</button>)}
      </div>
    </details>}
  </>
}
