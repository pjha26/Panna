import { useRef, useState, type FormEvent, type PointerEvent, type ReactNode } from 'react'
import { Check, FileImage, Plus, Trash2, Upload } from 'lucide-react'
import { importWorksheetPage, regionStyle, type Question, type Region, type Worksheet } from './worksheet'

type Mark = 'questionRegion' | 'answerRegion'
type DraftQuestion = { prompt: string; questionRegion?: Region; answerRegion?: Region }
const emptyQuestion = (): DraftQuestion => ({ prompt: '' })

function regionBetween(start: { x: number; y: number }, end: { x: number; y: number }): Region {
  return { x: Math.min(start.x, end.x), y: Math.min(start.y, end.y), width: Math.abs(start.x - end.x), height: Math.abs(start.y - end.y) }
}

function point(event: PointerEvent<HTMLDivElement>) {
  const bounds = event.currentTarget.getBoundingClientRect()
  const clamp = (value: number) => Math.min(1, Math.max(0, value))
  return { x: clamp((event.clientX - bounds.left) / bounds.width), y: clamp((event.clientY - bounds.top) / bounds.height) }
}

export function TeacherEditor({ initial, onOpen, sharing }: {
  initial: Worksheet | null
  onOpen: (worksheet: Worksheet) => void
  sharing?: ReactNode
}) {
  const [title, setTitle] = useState(initial?.title ?? '')
  const [image, setImage] = useState(initial?.image ?? '')
  const [questions, setQuestions] = useState<DraftQuestion[]>(initial?.questions ?? [emptyQuestion()])
  const [selected, setSelected] = useState(0)
  const [mark, setMark] = useState<Mark>('questionRegion')
  const [draftRegion, setDraftRegion] = useState<Region>()
  const [error, setError] = useState('')
  const [importing, setImporting] = useState(false)
  const start = useRef<{ x: number; y: number } | null>(null)
  const question = questions[selected]

  function updateQuestion(changes: Partial<DraftQuestion>) {
    setQuestions(current => current.map((item, index) => index === selected ? { ...item, ...changes } : item))
  }

  async function importPage(file: File) {
    setError('')
    setImporting(true)
    try {
      const nextImage = await importWorksheetPage(file)
      setImage(nextImage)
      setTitle(current => current || file.name.replace(/\.[^.]+$/, '').slice(0, 80))
      setQuestions(current => current.map(({ prompt }) => ({ prompt })))
      setMark('questionRegion')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The worksheet could not be imported.')
    } finally {
      setImporting(false)
    }
  }

  function finishMark(event: PointerEvent<HTMLDivElement>) {
    if (!start.current) return
    const region = regionBetween(start.current, point(event))
    start.current = null
    setDraftRegion(undefined)
    if (region.width < 0.015 || region.height < 0.015) {
      setError('Drag across the page to draw a larger area.')
      return
    }
    setError('')
    updateQuestion({ [mark]: region })
    if (mark === 'questionRegion') setMark('answerRegion')
  }

  function openWorksheet() {
    if (!image || !title.trim()) {
      setError('Add a page image and a worksheet title.')
      return
    }
    const complete: Question[] = []
    for (const [index, item] of questions.entries()) {
      if (!item.prompt.trim() || !item.questionRegion || !item.answerRegion) {
        setSelected(index)
        setError(`Add the text and mark both areas for question ${index + 1}.`)
        return
      }
      complete.push({ id: `question-${index + 1}`, prompt: item.prompt.trim(), questionRegion: item.questionRegion, answerRegion: item.answerRegion })
    }
    const unchanged = initial && initial.title === title.trim() && initial.image === image &&
      JSON.stringify(initial.questions) === JSON.stringify(complete)
    try {
      onOpen({ id: unchanged ? initial.id : crypto.randomUUID(), title: title.trim(), image, questions: complete })
    } catch {
      setError('This device could not save the worksheet. Clear some browser storage and try again.')
    }
  }

  function setCoordinates(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const fraction = (key: keyof Region) => Number(values.get(key)) / 100
    const region = { x: fraction('x'), y: fraction('y'), width: fraction('width'), height: fraction('height') }
    if (region.x + region.width > 1.000001 || region.y + region.height > 1.000001) {
      setError('The selected area must fit within the worksheet.')
      return
    }
    updateQuestion({ [mark]: region })
    setError('')
  }

  return <main className="editor-layout">
    <section className="editor-controls pane">
      <h1>Prepare a worksheet</h1>
      <p className="muted">Add a page and mark where each question and answer belong.</p>
      <label className="field-label" htmlFor="worksheet-title">Worksheet title</label>
      <input id="worksheet-title" value={title} onChange={event => setTitle(event.target.value)} maxLength={80} placeholder="e.g. The School Garden" />
      <label className="upload-control">
        <Upload size={17} aria-hidden="true" /> {importing ? 'Opening worksheet…' : image ? 'Replace worksheet file' : 'Upload a worksheet'}
        <input type="file" accept="image/jpeg,image/png,application/pdf,.pdf" disabled={importing} onChange={event => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) void importPage(file)
        }} />
      </label>
      <div className="section-rule" />
      <div className="editor-heading"><h2>Questions</h2><button className="secondary small" disabled={questions.length >= 15} onClick={() => {
        setQuestions(current => [...current, emptyQuestion()])
        setSelected(questions.length)
        setMark('questionRegion')
        setError('')
      }}><Plus size={16} aria-hidden="true" /> Add question</button></div>
      <div className="question-tabs" aria-label="Questions to edit">
        {questions.map((item, index) => <button key={index} className={selected === index ? 'tab selected' : 'tab'} aria-pressed={selected === index}
          aria-label={`Edit question ${index + 1}`} onClick={() => { setSelected(index); setMark(item.questionRegion ? 'answerRegion' : 'questionRegion'); setError('') }}>
          {index + 1}{item.prompt && item.questionRegion && item.answerRegion && <Check size={12} aria-hidden="true" />}
        </button>)}
      </div>
      <label className="field-label" htmlFor="prompt">Question {selected + 1} text</label>
      <textarea id="prompt" value={question.prompt} onChange={event => updateQuestion({ prompt: event.target.value })} rows={3} maxLength={400}
        placeholder="Type the question as it appears on the page." />
      <div className="mark-options" role="group" aria-label="Area to mark">
        <button className={mark === 'questionRegion' ? 'tag active' : 'tag'} aria-pressed={mark === 'questionRegion'} onClick={() => setMark('questionRegion')}>Question area {question.questionRegion && <Check size={13} />}</button>
        <button className={mark === 'answerRegion' ? 'tag active' : 'tag'} aria-pressed={mark === 'answerRegion'} onClick={() => setMark('answerRegion')}>Answer area {question.answerRegion && <Check size={13} />}</button>
      </div>
      <p className="field-help">Drag a rectangle on the page to mark the selected area.</p>
      {image && <details className="coordinate-control">
        <summary>Enter coordinates</summary>
        <form key={`${selected}:${mark}:${JSON.stringify(question[mark])}`} onSubmit={setCoordinates}>
          <div className="coordinate-grid">
            {(['x', 'y', 'width', 'height'] as const).map((name, index) => <label key={name} className="field-label">
              {['Left (%)', 'Top (%)', 'Width (%)', 'Height (%)'][index]}
              <input name={name} type="number" min={index < 2 ? 0 : 1.5} max={100} step="any" required
                defaultValue={Math.round((question[mark]?.[name] ?? (index < 2 ? 0.1 : 0.2)) * 1000) / 10} />
            </label>)}
          </div>
          <button className="secondary small" type="submit">Set area</button>
        </form>
      </details>}
      {questions.length > 1 && <button className="link-button danger" onClick={() => {
        setQuestions(current => current.filter((_, index) => index !== selected))
        setSelected(Math.max(0, selected - 1))
        setMark('questionRegion')
        setError('')
      }}><Trash2 size={15} aria-hidden="true" /> Remove question</button>}
      {error && <p className="error-message" role="alert">{error}</p>}
      <button className="primary full" disabled={importing} onClick={openWorksheet}>Open in student view</button>
      <p className="field-help">This worksheet is saved in this browser.</p>
      {sharing}
    </section>
    <section className="editor-page pane" aria-label="Worksheet page">
      <div className="preview-title"><FileImage size={19} aria-hidden="true" /><h2>Worksheet page</h2></div>
      {image ? <div className="marking-page" onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        start.current = point(event)
      }} onPointerMove={event => { if (start.current) setDraftRegion(regionBetween(start.current, point(event))) }}
      onPointerUp={finishMark} onPointerCancel={() => { start.current = null; setDraftRegion(undefined) }}>
        <img src={image} alt="Uploaded worksheet page" draggable={false} />
        {question.questionRegion && <span className="mark region-question" style={regionStyle(question.questionRegion)} />}
        {question.answerRegion && <span className="mark region-answer" style={regionStyle(question.answerRegion)} />}
        {draftRegion && <span className={`mark region-${mark === 'questionRegion' ? 'question' : 'answer'} drawing`} style={regionStyle(draftRegion)} />}
      </div> : <div className="empty-page"><FileImage size={34} aria-hidden="true" /><p>Upload a worksheet to mark its questions.</p><span>JPG, PNG or single-page PDF up to 8 MB</span></div>}
    </section>
  </main>
}
