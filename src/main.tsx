import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, ArrowRight, BookOpen, Check, Download, Expand, FileText, FlaskConical, GraduationCap, Lightbulb, Pencil, Share2, Sprout, Upload, X } from 'lucide-react'
import '@fontsource-variable/lexend'
import '@fontsource/noto-sans-devanagari/400.css'
import { clerkKey, cloudEnabled, openAssignment, readAssignmentToken } from './cloud'
import { TeacherEditor } from './TeacherEditor'
import { downloadFile, exportWorksheetImage, exportWorksheetPdf } from './pdf'
import { ReadAloud, stopReading } from './ReadAloud'
import { Dictation } from './Dictation'
import { DriveImport } from './DriveImport'
import { GardenLab, ThinkingTools } from './ThinkingLab'
import { QuestionActivity, type ActivityStage } from './QuestionActivity'
import { WorksheetLibrary } from './WorksheetLibrary'
import { WorksheetBatch } from './WorksheetBatch'
import { WorksheetMarkup } from './WorksheetMarkup'
import { loadMarkup, storeMarkup, type Mark } from './markup'
import { loadLibrary, saveLibraryEntry, type LibraryEntry } from './worksheet-library'
import { createSample, importWorksheetPages, loadAnswers, loadLocalWorksheet, storeAnswers, worksheetPages, type Worksheet } from './worksheet'
import './styles.css'
import './student.css'

const TeacherSharing = lazy(() => import('./TeacherSharing'))
const sampleHints = [
  'In the garden lab, change one thing for Pot B. What difference do you notice?',
  'Imagine a windy day. What part of the plant might help it stay in place?',
  'Think about where water goes when you pour it onto soil and onto a path.',
  'एक काम चुनो। सोचो कि उससे पौधे को कैसे मदद मिलेगी।',
  'Think of someone at your school. What might the garden help them do or learn?',
]
const worksheetTones = { original: 'Original', contrast: 'Black and white', warm: 'Warm paper', cool: 'Cool paper' }
type WorksheetTone = keyof typeof worksheetTones
const toneKey = 'panna:worksheet-tone'

function loadTone(): WorksheetTone {
  try {
    const value = localStorage.getItem(toneKey)
    if (value && Object.hasOwn(worksheetTones, value)) return value as WorksheetTone
  } catch { /* Use the original page colors when preferences are unavailable. */ }
  return 'original'
}

function StudentView({ worksheet, sample, openTools }: { worksheet: Worksheet; sample: boolean; openTools?: ReactNode }) {
  const [answers, setAnswers] = useState(() => loadAnswers(worksheet.id))
  const [marks, setMarks] = useState(() => loadMarkup(worksheet.id).filter(mark => mark.page < worksheetPages(worksheet).length))
  const [past, setPast] = useState<{ marks: Mark[]; page: number }[]>([])
  const [future, setFuture] = useState<{ marks: Mark[]; page: number }[]>([])
  const [marksSaved, setMarksSaved] = useState(true)
  const [index, setIndex] = useState(0)
  const [file, setFile] = useState<File>()
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(true)
  const [aspect, setAspect] = useState<{ image: string; ratio: number }>()
  const [openPage, setOpenPage] = useState(0)
  const [worksheetOpen, setWorksheetOpen] = useState(false)
  const [pageFocused, setPageFocused] = useState(false)
  const [downloadPage, setDownloadPage] = useState(0)
  const [tone, setTone] = useState(loadTone)
  const [zoom, setZoom] = useState('fit')
  const dialog = useRef<HTMLDialogElement>(null)
  const clearDialog = useRef<HTMLDialogElement>(null)
  const answerField = useRef<HTMLTextAreaElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const hint = useRef<HTMLDetailsElement>(null)
  const userNavigated = useRef(false)
  const count = worksheet.questions.length
  const guided = count > 0
  const question = worksheet.questions[index]
  const pages = worksheetPages(worksheet)
  const questionPage = question?.page ?? 0
  const questionImage = pages[questionPage]
  const questionAspect = aspect?.image === questionImage ? aspect.ratio : 0.77
  const completed = worksheet.questions.filter(item => answers[item.id]?.trim()).length
  const hasDraft = Object.values(answers).some(value => value.trim())
  const predictionKey = `activity:${question?.id}:prediction`
  const stageKey = `activity:${question?.id}:stage`
  const prediction = answers[predictionKey] ?? ''
  const storedStage = answers[stageKey]
  const stage: ActivityStage = prediction.trim() && (storedStage === 'test' || storedStage === 'explain') ? storedStage : undefined
  const canShare = Boolean(file && navigator.canShare?.({ files: [file] }))

  useEffect(() => {
    try { storeAnswers(worksheet.id, answers); setSaved(true) } catch { setSaved(false) }
  }, [worksheet.id, answers])
  useEffect(() => {
    try { storeMarkup(worksheet.id, marks); setMarksSaved(true) } catch { setMarksSaved(false) }
  }, [worksheet.id, marks])

  useEffect(() => {
    if (userNavigated.current) heading.current?.focus()
  }, [index])

  function goTo(next: number) {
    if (index === next) return
    stopReading()
    if (hint.current) hint.current.open = false
    userNavigated.current = true
    setIndex(next)
    setError('')
    setStatus('')
  }

  function showWorksheet() {
    stopReading()
    setOpenPage(questionPage)
    setWorksheetOpen(true)
    dialog.current?.showModal()
  }

  function reviseMarks(next: Mark[]) {
    setPast(current => [...current.slice(-29), { marks, page: openPage }])
    setFuture([])
    setMarks(next)
    setFile(undefined)
  }

  async function exportWork(format: 'pdf' | 'image' | 'print') {
    const popup = format === 'print' ? window.open('', '_blank') : null
    if (format === 'print' && !popup) {
      setError('Allow pop-ups for Panna or download the PDF and open it to print.')
      return
    }
    if (popup) {
      popup.opener = null
      popup.document.title = 'Preparing worksheet'
      popup.document.body.textContent = 'Preparing the printable worksheet…'
    }
    setBusy(true)
    setError('')
    setStatus('')
    try {
      if (format === 'image') {
        downloadFile(await exportWorksheetImage(worksheet, answers, marks, downloadPage))
        setStatus('Your page image is ready.')
        return
      }
      const result = file ?? await exportWorksheetPdf(worksheet, answers, marks)
      setFile(result)
      if (popup) {
        if (popup.closed) return
        const url = URL.createObjectURL(result)
        popup.location.replace(url)
        window.setTimeout(() => URL.revokeObjectURL(url), 300_000)
        setStatus('Use the print button in the PDF tab.')
      } else {
        downloadFile(result)
        setStatus('Your completed worksheet is ready.')
      }
    } catch (cause) {
      popup?.close()
      setError(cause instanceof Error ? cause.message : 'The worksheet export could not be created.')
    } finally {
      setBusy(false)
    }
  }

  async function sharePdf() {
    if (!file) return
    try { await navigator.share({ files: [file], title: worksheet.title }) } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === 'AbortError')) setError('Sharing was unavailable. You can send the downloaded PDF instead.')
    }
  }

  const crop = question?.questionRegion
  return <main className="student-layout">
    <section className="lesson-heading" aria-labelledby="worksheet-heading">
      <div>
        {sample && <span className="worksheet-kind"><Sprout size={16} aria-hidden="true" /> Practice worksheet</span>}
        <h1 id="worksheet-heading">{worksheet.title}</h1>
        <p>{sample ? 'Look for a clue, test an idea, and explain what you think.' : guided
          ? 'Take it one question at a time and explain your thinking.' : 'Open the page to type, draw, or highlight anywhere.'}</p>
      </div>
      <div className="student-open-controls">
        <button className="secondary worksheet-open" onClick={showWorksheet}><Expand size={17} aria-hidden="true" /> Full worksheet</button>
        {openTools}
      </div>
    </section>
    {guided && <section className="progress-pane" aria-label="Worksheet progress">
      <nav className="question-list" aria-label="Jump to question">
        {worksheet.questions.map((item, position) => {
          const done = Boolean(answers[item.id]?.trim())
          return <button key={item.id} className={position === index ? 'question-link current' : 'question-link'} aria-current={position === index ? 'step' : undefined}
            aria-label={`Question ${position + 1}${done ? ', answered' : ', unanswered'}`} onClick={() => goTo(position)}>
            {done ? <Check size={18} aria-hidden="true" /> : position + 1}
          </button>
        })}
      </nav>
      <div className="progress-right">
        <div className="progress-score"><span>{completed} of {count} answered</span><progress value={completed} max={count} aria-label="Questions answered" /></div>
        <button className="link-button review-link" onClick={() => goTo(count)}><FileText size={16} aria-hidden="true" /> Review answers</button>
      </div>
    </section>}
    <section className="task">
      {question ? <div className="question-card pane">
        <div className="question-copy">
          <div className="question-meta"><Pencil size={16} aria-hidden="true" /> Question {index + 1} of {count}{pages.length > 1 && ` · Page ${questionPage + 1}`}</div>
          <h2 ref={heading} tabIndex={-1} lang={sample && index === 3 ? 'hi' : undefined}>{question.prompt}</h2>
          {!sample && crop && <div className="question-crop" data-tone={tone} style={{ aspectRatio: questionAspect * crop.width / crop.height }}>
            <img src={questionImage} alt="" onLoad={event => setAspect({
              image: questionImage, ratio: event.currentTarget.naturalWidth / event.currentTarget.naturalHeight,
            })} style={{
              width: `${100 / crop.width}%`, left: `${-crop.x / crop.width * 100}%`, top: `${-crop.y / crop.height * 100}%`,
            }} />
          </div>}
          <div className="question-tools">
            <ReadAloud prompt={question.prompt} />
            <details ref={hint} className="thinking-hint">
              <summary><Lightbulb size={17} aria-hidden="true" /> Need a starting point?</summary>
              <p lang={sample && index === 3 ? 'hi' : undefined}>{sample ? sampleHints[index] : 'Find one clue in the question. What does it make you think of?'}</p>
            </details>
            {sample && <button className="link-button lab-jump" onClick={() => document.getElementById('thinking-lab-title')?.focus()}><FlaskConical size={16} aria-hidden="true" /> Try the garden lab</button>}
            {question.activity && <button type="button" className="link-button lab-jump" onClick={() => document.getElementById('thinking-lab-title')?.focus()}>
              <FlaskConical size={16} aria-hidden="true" /> Try the thinking activity
            </button>}
          </div>
        </div>
        <label className="field-label answer-label" htmlFor="student-answer">Your answer</label>
        <textarea ref={answerField} id="student-answer" value={answers[question.id] ?? ''} maxLength={1200} placeholder="Write what you think and why…" onChange={event => {
          const value = event.target.value
          setAnswers(current => ({ ...current, [question.id]: value }))
          setFile(undefined)
        }} />
        <Dictation key={question.id} prompt={question.prompt} onText={transcript => {
          setAnswers(current => {
            const written = current[question.id] ?? ''
            const spacer = written && !/\s$/.test(written) ? ' ' : ''
            return { ...current, [question.id]: (written + spacer + transcript).slice(0, 1200) }
          })
          setFile(undefined)
        }} />
        <p className="draft-status" aria-live="polite">{saved ? <><Check size={15} aria-hidden="true" /> {hasDraft ? 'Draft saved on this device' : 'Answers stay on this device'}</> : 'Draft could not be saved. Keep this tab open.'}</p>
        <div className="question-actions">
          <button className="secondary" disabled={index === 0} onClick={() => goTo(index - 1)}><ArrowLeft size={17} aria-hidden="true" /> Back</button>
          <button className="primary" onClick={() => goTo(index + 1)}>{index === count - 1 ? 'Review answers' : 'Next question'} <ArrowRight size={17} aria-hidden="true" /></button>
        </div>
      </div> : <div className="question-card pane">
        <h2 ref={heading} tabIndex={-1}>{guided ? 'Review your answers' : 'Finish worksheet'}</h2>
        <p className="muted">{!guided ? 'Download the worksheet with your saved notes and marks.' :
          completed === count ? 'All questions answered.' : `${count - completed} unanswered. You can go back or download as is.`}</p>
        {guided && <ol className="review-list">
          {worksheet.questions.map((item, position) => <li key={item.id}>
            <div><strong>{item.prompt}</strong><p>{answers[item.id]?.trim() || 'Unanswered'}</p></div>
            <button className="secondary small" aria-label={`Edit answer ${position + 1}`} onClick={() => goTo(position)}>Edit</button>
          </li>)}
        </ol>}
        {error && <p className="error-message" role="alert">{error}</p>}
        {status && <p className="draft-status" role="status"><Check size={15} aria-hidden="true" />{status}</p>}
        <div className="question-actions review-actions">
          <button className="primary" disabled={busy} onClick={() => void exportWork('pdf')}><Download size={17} aria-hidden="true" /> Download PDF</button>
          {canShare && <button className="secondary" onClick={() => void sharePdf()}><Share2 size={16} aria-hidden="true" /> Share PDF</button>}
          {(hasDraft || marks.length > 0) && <button className="link-button clear-link" onClick={() => clearDialog.current?.showModal()}>Clear draft</button>}
        </div>
        <details className="page-view-options">
          <summary>More export options</summary>
          <div className="library-fields">
            <button className="secondary small" type="button" disabled={busy} onClick={() => void exportWork('print')}>Open PDF to print</button>
            {pages.length > 1 && <label className="field-label">Image page
              <select value={downloadPage} onChange={event => setDownloadPage(Number(event.target.value))}>
                {pages.map((_, index) => <option key={index} value={index}>Page {index + 1}</option>)}
              </select>
            </label>}
            <button className="secondary small" type="button" disabled={busy} onClick={() => void exportWork('image')}>Download page image</button>
          </div>
        </details>
      </div>}
    </section>
    {question ? question.activity ? <QuestionActivity activity={question.activity} prediction={prediction} stage={stage}
      onPrediction={value => setAnswers(current => ({
        ...current, [predictionKey]: value, [stageKey]: value.trim() ? current[stageKey] ?? '' : '',
      }))}
      onStage={next => setAnswers(current => ({ ...current, [stageKey]: next ?? '' }))}
      onExplain={() => answerField.current?.focus()} />
      : sample ? <GardenLab onReturn={() => answerField.current?.focus()} /> : <ThinkingTools /> : <aside className="review-original">
      <h2>Original worksheet</h2>
      <button className="preview-button" aria-label="Open full worksheet" onClick={showWorksheet}>
        <div className="paper"><img src={pages[0]} alt={worksheet.title} /></div>
      </button>
    </aside>}
    <dialog ref={dialog} className="preview-dialog" aria-labelledby="preview-dialog-title" onClose={() => setWorksheetOpen(false)}>
      <div className="dialog-heading"><h2 id="preview-dialog-title">Original worksheet</h2><button className="icon-button" aria-label="Close worksheet" onClick={() => dialog.current?.close()}><X size={21} /></button></div>
      {pages.length > 1 && <nav className="worksheet-page-nav" aria-label="Worksheet pages">
        <button className="secondary small" disabled={openPage === 0} onClick={() => setOpenPage(openPage - 1)}>Previous page</button>
        <span role="status">Page {openPage + 1} of {pages.length}</span>
        <button className="secondary small" disabled={openPage === pages.length - 1} onClick={() => setOpenPage(openPage + 1)}>Next page</button>
      </nav>}
      <details className="page-view-options">
        <summary>Page display</summary>
        <div className="library-fields">
          <label className="field-label">Page color<select value={tone} onChange={event => {
            const value = event.target.value as WorksheetTone
            setTone(value)
            try { localStorage.setItem(toneKey, value) } catch { /* Keep the preference for this session. */ }
          }}>
            {Object.entries(worksheetTones).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <label className="field-label">Page zoom<select value={zoom} onChange={event => setZoom(event.target.value)}>
            <option value="fit">Fit page</option><option value="150">150%</option><option value="200">200%</option>
          </select></label>
        </div>
      </details>
      {worksheetOpen && <WorksheetMarkup key={openPage} image={pages[openPage]} title={`${worksheet.title}, page ${openPage + 1}`}
        page={openPage} highlight={openPage === questionPage ? question?.questionRegion : undefined}
        tone={tone} zoom={zoom} focused={pageFocused} onFocus={setPageFocused}
        marks={marks} canUndo={past.length > 0} canRedo={future.length > 0} saved={marksSaved}
        onChange={reviseMarks} onUndo={() => {
          const last = past.at(-1)
          if (!last) return
          setMarks(last.marks)
          setPast(past.slice(0, -1))
          setFuture([...future, { marks, page: last.page }])
          setOpenPage(last.page)
          setFile(undefined)
        }} onRedo={() => {
          const next = future.at(-1)
          if (!next) return
          setMarks(next.marks)
          setPast([...past, { marks, page: next.page }])
          setFuture(future.slice(0, -1))
          setOpenPage(next.page)
          setFile(undefined)
        }} />}
    </dialog>
    <dialog ref={clearDialog} className="clear-dialog" aria-labelledby="clear-title">
      <h2 id="clear-title">Clear this draft?</h2><p className="muted">Your saved answers, predictions, and marks for this worksheet will be removed from this device.</p>
      <div className="question-actions"><button className="secondary" onClick={() => clearDialog.current?.close()}>Cancel</button><button className="primary" onClick={() => {
        setAnswers({}); setMarks([]); setPast([]); setFuture([]); setFile(undefined); setError(''); setStatus(''); goTo(0); clearDialog.current?.close()
      }}>Clear draft</button></div>
    </dialog>
  </main>
}

function SharedWorksheet({ token }: { token: string }) {
  const [worksheet, setWorksheet] = useState<Worksheet>()
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void openAssignment(token, controller.signal).then(
      result => { if (!controller.signal.aborted) setWorksheet(result) },
      cause => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'The worksheet could not be opened.')
      },
    )
    return () => controller.abort()
  }, [token, attempt])
  return worksheet ? <StudentView key={worksheet.id} worksheet={worksheet} sample={false} /> :
    <main className="loading-state">
      {error ? <><p role="alert">{error}</p>{cloudEnabled && <button className="secondary full" onClick={() => {
        setError('')
        setAttempt(value => value + 1)
      }}>Try again</button>}</> : <p role="status">Opening assignment…</p>}
    </main>
}

function App() {
  const [assignment, setAssignment] = useState(readAssignmentToken)
  const [sample, setSample] = useState<Worksheet>()
  const [entries, setEntries] = useState<LibraryEntry[]>([])
  const [selected, setSelected] = useState<string>(() => crypto.randomUUID())
  const [libraryReady, setLibraryReady] = useState(false)
  const [libraryError, setLibraryError] = useState(false)
  const [libraryNotice, setLibraryNotice] = useState('')
  const [quickBusy, setQuickBusy] = useState(false)
  const [quickMessage, setQuickMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [mode, setMode] = useState<'sample' | 'custom' | 'teacher'>('sample')
  const [error, setError] = useState(false)
  useEffect(() => {
    if (assignment === null) void createSample().then(setSample, () => setError(true))
  }, [assignment])
  const hasWorkspace = assignment === null
  useEffect(() => {
    if (!hasWorkspace) return
    let cancelled = false
    function open(entries: LibraryEntry[]) {
      if (cancelled) return
      setEntries(entries)
      const first = entries.find(entry => !entry.trashedAt)
      if (first) setSelected(first.id)
      setLibraryReady(true)
    }
    void loadLibrary().then(open, () => {
      const legacy = loadLocalWorksheet()
      if (!cancelled) setLibraryError(true)
      open(legacy ? [{ id: legacy.id, worksheet: legacy, updatedAt: 0 }] : [])
    })
    return () => { cancelled = true }
  }, [hasWorkspace])
  const selectedEntry = entries.find(entry => entry.id === selected && !entry.trashedAt)
  const custom = selectedEntry?.worksheet ?? null
  const worksheet = mode === 'custom' ? custom : sample

  async function openFile(file: File) {
    setQuickBusy(true)
    setQuickMessage('Opening worksheet…')
    try {
      const [image, ...extraPages] = await importWorksheetPages(file)
      const id = crypto.randomUUID()
      const next = { id, title: file.name.replace(/\.[^.]+$/, '').trim().slice(0, 80) || 'My worksheet', image, extraPages, questions: [] }
      const entry = { id, worksheet: next, updatedAt: Date.now() }
      try {
        await saveLibraryEntry(entry)
        setQuickMessage('')
      } catch {
        setQuickMessage('Worksheet opened for this session. This browser could not save it.')
      }
      setEntries(current => [entry, ...current])
      setSelected(id)
      setMode(current => current === 'teacher' ? current : 'custom')
    } catch (cause) {
      setQuickMessage(cause instanceof Error ? cause.message : 'This worksheet could not be opened.')
    } finally {
      setQuickBusy(false)
    }
  }

  const localWorksheets = entries.filter(entry => !entry.trashedAt)

  async function organize(entry: LibraryEntry) {
    const discard = entry.trashedAt && entry.id === selected && dirty
    if (discard && !window.confirm('Move this worksheet to trash without saving your edits?')) return
    setSaving(true)
    setLibraryNotice('')
    try {
      await saveLibraryEntry(entry)
      setEntries(current => current.map(item => item.id === entry.id ? entry : item))
      if (entry.trashedAt && entry.id === selected) {
        setSelected(entries.find(item => item.id !== entry.id && !item.trashedAt)?.id ?? crypto.randomUUID())
      }
      setLibraryError(false)
      setLibraryNotice(entry.trashedAt ? 'Worksheet moved to trash.' : 'Worksheet library updated.')
    } catch {
      setLibraryNotice('The library change could not be saved on this device.')
    } finally {
      setSaving(false)
    }
  }

  return <>
    <header className="site-header">
      <div className="header-inner">
        <button className="brand" onClick={() => {
          if (assignment !== null) {
            history.replaceState(null, '', location.pathname + location.search)
            setAssignment(null)
          }
          setMode('sample')
        }}><span className="brand-mark"><BookOpen size={22} aria-hidden="true" /></span><span>Panna</span></button>
        {assignment === null && <nav className="main-nav" aria-label="Workspace">
          <button className={mode !== 'teacher' ? 'nav-button active' : 'nav-button'} aria-current={mode !== 'teacher' ? 'page' : undefined}
            onClick={() => { if (mode === 'teacher') setMode(custom ? 'custom' : 'sample') }}><BookOpen size={16} aria-hidden="true" /> Student view</button>
          <button className={mode === 'teacher' ? 'nav-button active' : 'nav-button'} aria-current={mode === 'teacher' ? 'page' : undefined}
            onClick={() => setMode('teacher')}><GraduationCap size={18} aria-hidden="true" /> Teacher studio</button>
        </nav>}
      </div>
    </header>
    {assignment !== null ? <SharedWorksheet key={assignment} token={assignment} /> :
      mode === 'teacher' ? libraryReady ? <>
        <WorksheetLibrary entries={entries} selected={selected} busy={saving || quickBusy} onChange={entry => void organize(entry)} onSelect={id => {
          if (id !== selected && (!dirty || window.confirm('Leave this worksheet without saving your changes?'))) setSelected(id)
        }} />
        {libraryError && <p className="library-message field-help" role="status">This browser could not open worksheet storage.</p>}
        {libraryNotice && <p className="library-message field-help" role="status">{libraryNotice}</p>}
        <TeacherEditor key={selected} initial={custom} onDirty={setDirty} libraryBusy={saving || quickBusy} sharing={cloudEnabled && clerkKey ? saved =>
          <Suspense fallback={<p className="field-help" role="status">Loading teacher sign-in…</p>}>
            <TeacherSharing publishableKey={clerkKey} worksheet={saved} />
          </Suspense> : undefined} onSave={async (next, preview) => {
          if (next === custom) {
            if (preview) setMode('custom')
            return
          }
          setSaving(true)
          try {
            const entry = { ...selectedEntry, id: selected, worksheet: next, updatedAt: Date.now() }
            await saveLibraryEntry(entry)
            setEntries(current => [entry, ...current.filter(item => item.id !== selected)])
            setLibraryError(false)
            if (preview) setMode(current => current === 'teacher' ? 'custom' : current)
          } finally {
            setSaving(false)
          }
        }} />
      </> : <main className="loading-state" role="status">Opening your worksheets…</main> :
      worksheet ? <StudentView key={worksheet.id} worksheet={worksheet} sample={mode === 'sample'} openTools={libraryReady ? <>
        <details className="student-import">
          <summary>Open another worksheet</summary>
          <label className="upload-control"><Upload size={16} aria-hidden="true" /> Choose a file
            <input aria-label="Choose a worksheet to open" type="file" accept="image/jpeg,image/png,application/pdf,.pdf" disabled={quickBusy} onChange={event => {
              const file = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (file) void openFile(file)
            }} />
          </label>
          <DriveImport disabled={quickBusy} onFile={openFile} />
          {!!localWorksheets.length && <label className="field-label">Open a saved worksheet
            <select value={mode === 'custom' ? selected : ''} disabled={quickBusy} onChange={event => {
              const id = event.currentTarget.value
              setQuickMessage('')
              if (id) setSelected(id)
              setMode(id ? 'custom' : 'sample')
            }}>
              <option value="">Practice worksheet</option>
              {localWorksheets.map(entry => <option key={entry.id} value={entry.id}>{entry.worksheet.title}</option>)}
            </select>
          </label>}
        </details>
        {localWorksheets.length > 1 && <WorksheetBatch worksheets={localWorksheets.map(entry => entry.worksheet)} />}
        {quickMessage && <p className="field-help" role="status">{quickMessage}</p>}
      </> : undefined} /> :
      <main className="loading-state" role="status">{error ? 'The sample worksheet could not be opened. You can upload your own in Teacher studio.' : 'Opening worksheet…'}</main>}
  </>
}

createRoot(document.getElementById('root')!).render(<App />)
