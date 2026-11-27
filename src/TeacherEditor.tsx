import { useEffect, useRef, useState, type FormEvent, type PointerEvent, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Camera, Check, FileImage, Plus, Trash2, Upload } from 'lucide-react'
import { QuestionOcr } from './QuestionOcr'
import { DriveImport } from './DriveImport'
import { ACTIVITY_LIMIT, activityFields, normalizeActivity, type WorksheetActivity } from '../supabase/functions/worksheet-links/activity'
import { importWorksheetPages, makeTemplate, MAX_WORKSHEET_PAGES, pageTemplates, regionStyle, worksheetPages, type Question, type Region, type Worksheet } from './worksheet'

type Mark = 'questionRegion' | 'answerRegion'
type DraftQuestion = { prompt: string; page?: number; activity?: WorksheetActivity; questionRegion?: Region; answerRegion?: Region }
const emptyQuestion = (page = 0): DraftQuestion => ({ prompt: '', page })
const activityPrompts = {
  predict: { label: 'Prediction prompt', placeholder: 'What do you think will happen when you fold the paper?' },
  test: { label: 'Try it instructions', placeholder: 'Fold a sheet in half twice. Unfold it and count the sections.' },
  explain: { label: 'Explanation prompt', placeholder: 'What pattern do you notice? What would another fold change?' },
}

function regionBetween(start: { x: number; y: number }, end: { x: number; y: number }): Region {
  return { x: Math.min(start.x, end.x), y: Math.min(start.y, end.y), width: Math.abs(start.x - end.x), height: Math.abs(start.y - end.y) }
}

function point(event: PointerEvent<HTMLDivElement>) {
  const bounds = event.currentTarget.getBoundingClientRect()
  const clamp = (value: number) => Math.min(1, Math.max(0, value))
  return { x: clamp((event.clientX - bounds.left) / bounds.width), y: clamp((event.clientY - bounds.top) / bounds.height) }
}

function sameRegion(left: Region | undefined, right: Region) {
  return left?.x === right.x && left.y === right.y && left.width === right.width && left.height === right.height
}

function sameActivity(saved?: WorksheetActivity, draft?: WorksheetActivity) {
  if (!saved || !draft) return saved === draft
  return activityFields.every(field => saved[field] === draft[field].trim())
}

export function TeacherEditor({ initial, onSave, onDirty, libraryBusy, sharing }: {
  initial: Worksheet | null
  onSave: (worksheet: Worksheet, preview: boolean) => Promise<void>
  onDirty: (dirty: boolean) => void
  libraryBusy: boolean
  sharing?: (saved: Worksheet | null) => ReactNode
}) {
  const [title, setTitle] = useState(initial?.title ?? '')
  const [pages, setPages] = useState(() => initial ? worksheetPages(initial) : [])
  const [questions, setQuestions] = useState<DraftQuestion[]>(initial?.questions.length ? initial.questions : [emptyQuestion()])
  const [selected, setSelected] = useState(0)
  const [previewPage, setPreviewPage] = useState<number>()
  const [mark, setMark] = useState<Mark>('questionRegion')
  const [draftRegion, setDraftRegion] = useState<Region>()
  const [error, setError] = useState('')
  const [importing, setImporting] = useState(false)
  const [saving, setSaving] = useState(false)
  const start = useRef<{ x: number; y: number } | null>(null)
  const question = questions[selected]
  const page = question.page ?? 0
  const image = pages[page]
  const shownPage = previewPage ?? page
  const previewImage = pages[shownPage]
  const canMark = shownPage === page && !importing
  const savedPages = initial ? worksheetPages(initial) : []
  const saved = initial?.title === title.trim() &&
    savedPages.length === pages.length && savedPages.every((source, index) => source === pages[index]) &&
    initial.questions.length === questions.length &&
    initial.questions.every((item, index) => {
      const draft = questions[index]
      return item.prompt === draft.prompt.trim() &&
        sameActivity(item.activity, draft.activity) &&
        (item.page ?? 0) === (draft.page ?? 0) &&
        sameRegion(draft.questionRegion, item.questionRegion) &&
        sameRegion(draft.answerRegion, item.answerRegion)
    }) ? initial : null
  const dirty = !saved && Boolean(initial || title || image || questions.some(item => item.prompt || item.activity))

  useEffect(() => { onDirty(dirty) }, [dirty, onDirty])

  function updateQuestion(changes: Partial<DraftQuestion>) {
    setQuestions(current => current.map((item, index) => index === selected ? { ...item, ...changes } : item))
  }

  function usePages(nextPages: string[], name: string) {
    setPages(nextPages)
    setTitle(current => current || name.slice(0, 80))
    setQuestions(current => current.map(({ prompt, page, activity }) => ({ prompt, activity, page: Math.min(page ?? 0, nextPages.length - 1) })))
    setMark('questionRegion')
    setPreviewPage(undefined)
  }

  async function importPage(file: File) {
    setError('')
    setImporting(true)
    try {
      const nextPages = await importWorksheetPages(file)
      usePages(nextPages, file.name.replace(/\.[^.]+$/, ''))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The worksheet could not be imported.')
    } finally {
      setImporting(false)
    }
  }

  async function appendPages(files: File[]) {
    setError('')
    setImporting(true)
    try {
      if (pages.length + files.length > MAX_WORKSHEET_PAGES) throw Error(`A worksheet can contain up to ${MAX_WORKSHEET_PAGES} pages.`)
      const added: string[] = []
      for (const file of files) {
        added.push(...await importWorksheetPages(file))
        if (pages.length + added.length > MAX_WORKSHEET_PAGES) throw Error(`A worksheet can contain up to ${MAX_WORKSHEET_PAGES} pages.`)
      }
      setPreviewPage(pages.length)
      setPages([...pages, ...added])
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The pages could not be added.')
    } finally {
      setImporting(false)
    }
  }

  function movePage(direction: -1 | 1) {
    const target = shownPage + direction
    if (target < 0 || target >= pages.length) return
    const next = [...pages]
    next[shownPage] = pages[target]
    next[target] = pages[shownPage]
    setPages(next)
    setQuestions(current => current.map(item => {
      const index = item.page ?? 0
      return { ...item, page: index === shownPage ? target : index === target ? shownPage : index }
    }))
    setPreviewPage(target)
  }

  function removePage() {
    if (pages.length < 2) return
    const affected = questions.some(item => (item.page ?? 0) === shownPage)
    if (affected && !window.confirm('Remove this page? Its questions will move to the next available page and need new areas.')) return
    const nextPage = Math.min(shownPage, pages.length - 2)
    setPages(pages.filter((_, index) => index !== shownPage))
    setQuestions(current => current.map(item => {
      const index = item.page ?? 0
      if (index === shownPage) return { prompt: item.prompt, activity: item.activity, page: nextPage }
      return index > shownPage ? { ...item, page: index - 1 } : item
    }))
    setPreviewPage(nextPage)
    setMark('questionRegion')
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

  async function saveWorksheet(preview: boolean) {
    if (!pages.length || !title.trim()) {
      setError('Add a worksheet file and a title.')
      return
    }
    const complete: Question[] = []
    for (const [index, item] of questions.entries()) {
      if (!item.prompt.trim() || !item.questionRegion || !item.answerRegion) {
        setSelected(index)
        setPreviewPage(undefined)
        setError(`Add the text and mark both areas for question ${index + 1}.`)
        return
      }
      const activity = normalizeActivity(item.activity)
      if (item.activity && !activity) {
        setSelected(index)
        setPreviewPage(undefined)
        setError(`Complete all three activity steps for question ${index + 1}, or remove its activity.`)
        return
      }
      complete.push({ id: `question-${index + 1}`, prompt: item.prompt.trim(), page: item.page || undefined,
        questionRegion: item.questionRegion, answerRegion: item.answerRegion, activity })
    }
    setSaving(true)
    try {
      await onSave(saved ?? { id: crypto.randomUUID(), title: title.trim(), image: pages[0],
        extraPages: pages.length > 1 ? pages.slice(1) : undefined, questions: complete }, preview)
      setError('')
    } catch {
      setError('This device could not save the worksheet. Clear some browser storage and try again.')
    } finally {
      setSaving(false)
    }
  }

  function moveQuestion(direction: -1 | 1) {
    const destination = selected + direction
    if (destination < 0 || destination >= questions.length) return
    setQuestions(current => {
      const ordered = [...current]
      const [moved] = ordered.splice(selected, 1)
      ordered.splice(destination, 0, moved)
      return ordered
    })
    setSelected(destination)
    setPreviewPage(undefined)
    setError('')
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
      <p className="muted">Upload a worksheet and mark where each question and answer belong.</p>
      <label className="field-label" htmlFor="worksheet-title">Worksheet title</label>
      <input id="worksheet-title" value={title} onChange={event => setTitle(event.target.value)} maxLength={80} placeholder="e.g. The School Garden" />
      <label className="upload-control" onDragOver={event => {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault()
      }} onDrop={event => {
        event.preventDefault()
        const file = event.dataTransfer.files[0]
        if (file && !importing) void importPage(file)
      }}>
        <Upload size={17} aria-hidden="true" /> {importing ? 'Opening worksheet…' : image ? 'Replace worksheet file' : 'Upload a worksheet'}
        <input aria-label="Choose worksheet file" type="file" accept="image/jpeg,image/png,application/pdf,.pdf" disabled={importing} onChange={event => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) void importPage(file)
        }} />
      </label>
      <label className="upload-control">
        <Camera size={17} aria-hidden="true" /> Take a worksheet photo
        <input aria-label="Take a worksheet photo" type="file" accept="image/jpeg,image/png" capture="environment" disabled={importing} onChange={event => {
          const photo = event.target.files?.[0]
          event.target.value = ''
          if (photo) void importPage(photo)
        }} />
      </label>
      <DriveImport disabled={importing || saving || libraryBusy} onFile={importPage} />
      <details className="page-templates coordinate-control">
        <summary>Start with a page template</summary>
        <div className="mark-options">
          {pageTemplates.map(template => <button key={template} type="button" className="secondary small" disabled={importing}
            onClick={() => {
              if (image && !window.confirm('Replace the current pages with this template?')) return
              setError('')
              usePages([makeTemplate(template)], `${template} worksheet`)
            }}>{template}</button>)}
        </div>
      </details>
      {!!pages.length && <details className="coordinate-control page-management">
        <summary>Manage pages</summary>
        <label className="upload-control"><Plus size={16} aria-hidden="true" /> Add pages
          <input aria-label="Choose files to add as pages" type="file" multiple accept="image/jpeg,image/png,application/pdf,.pdf"
            disabled={importing || pages.length >= MAX_WORKSHEET_PAGES} onChange={event => {
              const files = Array.from(event.currentTarget.files ?? [])
              event.currentTarget.value = ''
              if (files.length) void appendPages(files)
            }} />
        </label>
        {pages.length > 1 && <>
          <label className="field-label">Page to manage
            <select value={shownPage} disabled={importing} onChange={event => setPreviewPage(Number(event.currentTarget.value))}>
              {pages.map((_, index) => <option key={index} value={index}>Page {index + 1} of {pages.length}</option>)}
            </select>
          </label>
          <div className="mark-options">
            <button className="secondary small" disabled={importing || shownPage === 0} onClick={() => movePage(-1)}>Move page earlier</button>
            <button className="secondary small" disabled={importing || shownPage === pages.length - 1} onClick={() => movePage(1)}>Move page later</button>
            <button className="link-button danger" disabled={importing} onClick={removePage}>Remove page</button>
          </div>
        </>}
      </details>}
      <div className="section-rule" />
      <div className="editor-heading"><h2>Questions</h2><button className="secondary small" disabled={questions.length >= 15} onClick={() => {
        setQuestions(current => [...current, emptyQuestion(shownPage)])
        setSelected(questions.length)
        setPreviewPage(undefined)
        setMark('questionRegion')
        setError('')
      }}><Plus size={16} aria-hidden="true" /> Add question</button></div>
      <div className="question-tabs" aria-label="Questions to edit">
        {questions.map((item, index) => <button key={index} className={selected === index ? 'tab selected' : 'tab'} aria-pressed={selected === index}
          aria-label={`Edit question ${index + 1}`} onClick={() => {
            setSelected(index); setPreviewPage(undefined); setMark(item.questionRegion ? 'answerRegion' : 'questionRegion'); setError('')
          }}>
          {index + 1}{item.prompt && item.questionRegion && item.answerRegion && <Check size={12} aria-hidden="true" />}
        </button>)}
      </div>
      <label className="field-label" htmlFor="prompt">Question {selected + 1} text</label>
      <textarea id="prompt" value={question.prompt} onChange={event => updateQuestion({ prompt: event.target.value })} rows={3} maxLength={400}
        placeholder="Type the question as it appears on the page." />
      <div className="activity-editor">
        {question.activity ? <>
          <h3>Thinking activity</h3>
          {activityFields.map(field => <label key={field} className="field-label">
            {activityPrompts[field].label}
            <textarea rows={2} maxLength={ACTIVITY_LIMIT} placeholder={activityPrompts[field].placeholder}
              value={question.activity![field]} onChange={event => {
                if (question.activity) updateQuestion({ activity: { ...question.activity, [field]: event.target.value } })
              }} />
          </label>)}
          <button type="button" className="link-button danger" onClick={() => updateQuestion({ activity: undefined })}>Remove thinking activity</button>
        </> : <button type="button" className="secondary small" onClick={() =>
          updateQuestion({ activity: { predict: '', test: '', explain: '' } })}>
          <Plus size={16} aria-hidden="true" /> Add thinking activity
        </button>}
      </div>
      {image && question.questionRegion && !importing &&
        <QuestionOcr key={`${selected}:${page}:${JSON.stringify(question.questionRegion)}`} image={image} area={question.questionRegion}
          onApply={prompt => updateQuestion({ prompt })} />}
      {pages.length > 1 && <>
        <label className="field-label" htmlFor="question-page">Question page</label>
        <select id="question-page" value={page} onChange={event => {
          const next = Number(event.currentTarget.value)
          if ((question.questionRegion || question.answerRegion) &&
            !window.confirm('Move this question to another page and mark its areas again?')) return
          updateQuestion({ page: next, questionRegion: undefined, answerRegion: undefined })
          setPreviewPage(undefined)
          setMark('questionRegion')
          setError('')
        }}>
          {pages.map((_, index) => <option key={index} value={index}>Page {index + 1} of {pages.length}</option>)}
        </select>
      </>}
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
      {questions.length > 1 && <div className="question-edit-actions" role="group" aria-label={`Actions for question ${selected + 1}`}>
        <button className="secondary small" disabled={selected === 0} onClick={() => moveQuestion(-1)}><ArrowUp size={15} aria-hidden="true" /> Move earlier</button>
        <button className="secondary small" disabled={selected === questions.length - 1} onClick={() => moveQuestion(1)}><ArrowDown size={15} aria-hidden="true" /> Move later</button>
        <button className="link-button danger" onClick={() => {
          setQuestions(current => current.filter((_, index) => index !== selected))
          setSelected(Math.max(0, selected - 1))
          setPreviewPage(undefined)
          setMark('questionRegion')
          setError('')
        }}><Trash2 size={15} aria-hidden="true" /> Remove question</button>
      </div>}
      {error && <p className="error-message" role="alert">{error}</p>}
      <div className="editor-save-actions">
        <button className="primary" disabled={importing || saving || libraryBusy || !!saved} onClick={() => void saveWorksheet(false)}>Save worksheet</button>
        <button className="secondary" disabled={importing || saving || libraryBusy} onClick={() => void saveWorksheet(true)}>
          {saved ? 'Preview as student' : 'Save and preview'}
        </button>
      </div>
      <p className="field-help" role="status">
        {saved ? 'Saved on this device.' : 'Save your changes before leaving Teacher studio.'}
      </p>
      {sharing?.(saved)}
    </section>
    <section className="editor-page pane" aria-label="Worksheet page">
      <div className="preview-title"><FileImage size={19} aria-hidden="true" /><h2>{pages.length > 1 ? `Page ${shownPage + 1} of ${pages.length}` : 'Worksheet page'}</h2></div>
      {previewImage && shownPage !== page && <p className="field-help">
        The selected question is on page {page + 1}. <button className="link-button" onClick={() => setPreviewPage(undefined)}>Go to question page</button>
      </p>}
      {previewImage ? <div className={canMark ? 'marking-page' : 'marking-page browse'} onPointerDown={event => {
        if (!canMark || !event.isPrimary || event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        start.current = point(event)
      }} onPointerMove={event => { if (start.current) setDraftRegion(regionBetween(start.current, point(event))) }}
      onPointerUp={finishMark} onPointerCancel={() => { start.current = null; setDraftRegion(undefined) }}>
        <img src={previewImage} alt="Uploaded worksheet page" draggable={false} />
        {canMark && question.questionRegion && <span className="mark region-question" style={regionStyle(question.questionRegion)} />}
        {canMark && question.answerRegion && <span className="mark region-answer" style={regionStyle(question.answerRegion)} />}
        {canMark && draftRegion && <span className={`mark region-${mark === 'questionRegion' ? 'question' : 'answer'} drawing`} style={regionStyle(draftRegion)} />}
      </div> : <div className="empty-page"><FileImage size={34} aria-hidden="true" /><p>Upload a worksheet to mark its questions.</p><span>JPG, PNG or PDF up to 8 MB and {MAX_WORKSHEET_PAGES} pages</span></div>}
    </section>
  </main>
}
