import { useEffect, useState } from 'react'
import { ArrowUpRight, BookOpen, FileUp, Plus, RefreshCw } from 'lucide-react'
import { api } from '../api'
import { Alert, Empty, Fade, PassageCard } from '../components'
import { useSession } from '../session-context'
import { Pagination } from './Library'

const fields = {
  slug: 'Book ID', title: 'Title', author: 'Author or attribution', translator: 'Translator',
  edition: 'Edition', tradition: 'Tradition', language: 'Language', license: 'Rights or license',
  sourceUrl: 'Source URL (HTTPS)', coverImage: 'Optional cover URL (HTTPS)', description: 'Description',
}
const template = { slug: '', title: '', author: '', translator: '', edition: '', tradition: '', language: 'English', license: '', sourceUrl: '', coverImage: '', description: '' }
function BookForm({ selected, onSaved }) {
  const [form, setForm] = useState(() => selected ? Object.fromEntries(Object.keys(fields).map(key => [key, selected[key] || ''])) : template)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function save(event) {
    event.preventDefault()
    setBusy(true); setError('')
    const { slug, coverImage, ...data } = form
    if (coverImage) data.coverImage = coverImage
    if (!selected) data.slug = slug
    try {
      const result = await api('/admin/books' + (selected ? '/' + selected.slug : ''), { method: selected ? 'PATCH' : 'POST', body: data })
      await onSaved(result.book.slug)
    } catch (error) { setError(error.message) }
    finally { setBusy(false) }
  }
  return <form className="stack settings-panel" onSubmit={save}>
    <h2>{selected ? 'Edit edition details' : 'Add a book'}</h2>
    <div className="field-grid">{Object.entries(fields).map(([key, name]) => <label key={key} className={key === 'description' ? 'span-two' : ''}>{name}
      {key === 'description' ? <textarea required maxLength={1600} value={form[key]} onChange={event => setForm({ ...form, [key]: event.target.value })} />
        : <input required={key !== 'coverImage'} type={['sourceUrl', 'coverImage'].includes(key) ? 'url' : 'text'} readOnly={key === 'slug' && Boolean(selected)}
          pattern={key === 'slug' ? '[a-z0-9]+(_[a-z0-9]+)*' : undefined} value={form[key]} onChange={event => setForm({ ...form, [key]: event.target.value })} />}
    </label>)}</div>
    <Alert>{error}</Alert><button className="btn primary" disabled={busy}>{busy ? 'Saving…' : selected ? 'Update book' : 'Create book'} <ArrowUpRight size={16} /></button>
  </form>
}
export function Admin() {
  const session = useSession()
  const [books, setBooks] = useState([])
  const [configured, setConfigured] = useState(false)
  const [jobs, setJobs] = useState([])
  const [selectedId, setSelectedId] = useState('')
  const [error, setError] = useState('')
  const [mode, setMode] = useState('review')
  const [page, setPage] = useState(1)
  const [passages, setPassages] = useState(null)
  const [review, setReview] = useState(null)
  const [approved, setApproved] = useState(false)
  const [embed, setEmbed] = useState(false)
  const [busy, setBusy] = useState(false)
  const selected = books.find(book => book.slug === selectedId)
  async function load(signal) {
    const [bookData, jobData] = await Promise.all([api('/admin/books', { signal }), api('/admin/ingestion-jobs', { signal })])
    setBooks(bookData.books); setConfigured(bookData.embeddingsConfigured); setJobs(jobData.jobs)
  }
  useEffect(() => {
    const controller = new AbortController()
    const run = () => load(controller.signal).catch(error => { if (error.name !== 'AbortError') setError(error.message) })
    void run()
    const timer = setInterval(run, 4500)
    return () => { controller.abort(); clearInterval(timer) }
  }, [])
  const currentCount = selected?.passageCount
  useEffect(() => {
    if (!selectedId) return
    const controller = new AbortController()
    api('/admin/books/' + selectedId + '/passages?page=' + page, { signal: controller.signal }).then(setPassages)
      .catch(error => { if (error.name !== 'AbortError') setError(error.message) })
    return () => controller.abort()
  }, [selectedId, page, currentCount])
  async function upload(file) {
    setError(''); setReview(null); setApproved(false)
    if (!file) return
    if (!/\.json$/i.test(file.name) || file.size > 1800000) return setError('Choose a .json file below 1.8 MB.')
    try {
      const parsed = JSON.parse(await file.text())
      const items = Array.isArray(parsed) ? parsed : parsed.passages
      if (!Array.isArray(items) || items.length < 1 || items.length > 250 || items.some(item => !item || typeof item.translatedText !== 'string' || !Number.isInteger(item.chapter))) {
        throw new Error('Provide between 1 and 250 reviewed passages with chapter and translatedText fields.')
      }
      setReview(items)
    } catch (error) { setError('Unable to read this source file. ' + error.message) }
  }
  async function queue(kind) {
    setBusy(true); setError('')
    try {
      await api('/admin/ingest', { method: 'POST', body: {
        bookId: selectedId, kind, ...(kind === 'upload' ? { reviewed: approved, passages: review, generateEmbeddings: embed } : {}),
      } })
      if (kind === 'upload') { setReview(null); setApproved(false) }
      await load()
      session.setNotice('Ingestion job queued')
    } catch (error) { setError(error.message) }
    finally { setBusy(false) }
  }
  async function publish() {
    setBusy(true); setError('')
    try {
      await api('/admin/books/' + selectedId, { method: 'PATCH', body: { isActive: !selected.isActive } })
      await Promise.all([load(), session.refreshBooks()])
    } catch (error) { setError(error.message) }
    finally { setBusy(false) }
  }
  return <main id="main" className="site-width interior"><Fade>
    <p className="eyebrow">COLLECTION MANAGEMENT</p><h1>Administration</h1>
    <div className="admin-grid">
      <aside className="stack settings-panel"><h2>Books</h2>
        <button type="button" className="btn secondary" onClick={() => { setSelectedId(''); setMode('new'); setError('') }}><Plus size={17} /> Add a book</button>
        {books.map(book => <button type="button" aria-pressed={book.slug === selectedId} className="admin-book" key={book.slug} onClick={() => {
          setSelectedId(book.slug); setPage(1); setMode('review'); setReview(null); setApproved(false); setPassages(null); setError('')
        }}><BookOpen size={16} /><span>{book.title}<small>{book.passageCount} passages · {book.isActive ? 'Active' : 'Inactive'}</small></span></button>)}
      </aside>
      <div className="stack">
        <Alert>{error}</Alert>
        {mode === 'new' || mode === 'edit' ? <BookForm key={selectedId || 'new'} selected={mode === 'edit' ? selected : null} onSaved={async id => {
          await Promise.all([load(), session.refreshBooks()]); setSelectedId(id); setMode('review'); setPage(1)
        }} /> : selected ? <>
          <div className="settings-panel stack">
            <h2>{selected.title}</h2><p>{selected.edition} · {selected.license}</p>
            <div className="inline-actions"><button className="btn primary" type="button" onClick={publish} disabled={busy || (!selected.isActive && !selected.passageCount)}>{selected.isActive ? 'Deactivate book' : 'Activate book'}</button>
              <button className="btn secondary" type="button" onClick={() => setMode('edit')}>Edit details</button>
              <button className="btn secondary" type="button" onClick={() => queue('embed')} disabled={!configured || !selected.passageCount || busy}><RefreshCw size={15} /> Generate embeddings</button>
            </div>
            {!configured && <p className="muted">Enable local AI or Gemini to generate embeddings.</p>}
          </div>
          <section className="settings-panel stack">
            <h2>Upload reviewed passages</h2>
            <p>Upload JSON containing an array of passages with chapter, verse, and translatedText. You can include originalText, themes, section, and sourceUrl.</p>
            <label className="file-control"><FileUp size={17} /> Source file<input type="file" accept=".json,application/json" key={review ? 'review' : 'empty'} onChange={event => upload(event.target.files?.[0])} /></label>
            {review && <><p>{review.length} passages to review</p>
              <div className="review-list">{review.map((item, i) => <details key={i}><summary>Chapter {item.chapter}{item.verse && ', verse ' + item.verse}</summary><blockquote>{item.translatedText}</blockquote></details>)}</div>
              <label className="checkbox"><input type="checkbox" checked={approved} onChange={event => setApproved(event.target.checked)} /> I reviewed the passages and verified their publication rights.</label>
              {configured && <label className="checkbox"><input type="checkbox" checked={embed} onChange={event => setEmbed(event.target.checked)} /> Generate embeddings after upload</label>}
              <button type="button" className="btn primary" disabled={!approved || busy} onClick={() => queue('upload')}>Queue ingestion</button>
            </>}
          </section>
          <section><h2>Indexed passages</h2>
            {passages?.total === 0 && <p className="muted">This book has no indexed passages yet.</p>}
            <div className="passage-list">{passages?.passages.map(source => <PassageCard key={source.passageId} source={source} actions={false} />)}</div>
            <Pagination data={passages} page={page} change={setPage} />
          </section>
        </> : <Empty title="Choose an edition to manage"><p>Select a book to review its indexed passages or add a new book.</p></Empty>}
        <section className="settings-panel stack"><h2>Ingestion jobs</h2>
          {!jobs.length && <p className="muted">No jobs have been submitted.</p>}
          {jobs.map(job => <div className="job-row" key={job._id}><div><strong>{books.find(book => book.slug === job.bookId)?.title || job.bookId}</strong><p>{job.kind === 'upload' ? 'Upload' : 'Embeddings'} · {job.status} · {job.processedPassages} of {job.totalPassages}</p>{job.errorDetails && <Alert>{job.errorDetails}</Alert>}</div>
            <progress aria-label={'Progress for ' + job.bookId} max={job.totalPassages || 1} value={job.processedPassages} /></div>)}
        </section>
      </div>
    </div>
  </Fade></main>
}
