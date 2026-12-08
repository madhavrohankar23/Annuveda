import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, ArrowUpRight, Search } from 'lucide-react'
import { api, askLink, params } from '../api'
import { Alert, BookCard, BookCover, Empty, Fade, PassageCard } from '../components'

function useResults(path) {
  const [state, setState] = useState({ loading: true, data: null, error: '' })
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      setState(before => ({ ...before, loading: true, error: '' }))
      api(path, { signal: controller.signal }).then(data => setState({ data, loading: false, error: '' }))
        .catch(error => { if (error.name !== 'AbortError') setState({ data: null, loading: false, error: error.message }) })
    }, 140)
    return () => { clearTimeout(timer); controller.abort() }
  }, [path])
  return state
}
function SearchInput({ value, onChange, placeholder, label = placeholder }) {
  return <div className="search-control"><Search size={17} aria-hidden="true" /><input aria-label={label} placeholder={placeholder} value={value} maxLength={180} onChange={event => onChange(event.target.value)} /></div>
}
export function Pagination({ data, page, change }) {
  if (!data || data.total <= data.pageSize) return null
  const total = Math.ceil(data.total / data.pageSize)
  return <nav className="pagination" aria-label="Pagination">
    <button className="btn secondary" onClick={() => change(page - 1)} disabled={page <= 1}><ArrowLeft size={15} /> Previous</button>
    <span>Page {page} of {total}</span>
    <button className="btn secondary" onClick={() => change(page + 1)} disabled={page >= total}>Next <ArrowRight size={15} /></button>
  </nav>
}
export function Library() {
  const [mode, setMode] = useState('books')
  const [q, setQ] = useState('')
  const [theme, setTheme] = useState('')
  const [page, setPage] = useState(1)
  const books = useResults('/books' + params({ q: mode === 'books' ? q : '', theme: mode === 'books' ? theme : '' }))
  const passages = useResults('/search' + params({ ...(mode === 'passages' ? { q, theme, page } : { page: 1 }) }))
  const active = mode === 'books' ? books : passages
  const items = mode === 'books' ? active.data?.books : active.data?.passages
  return <main id="main" className="site-width interior"><Fade>
    <p className="eyebrow">THE COLLECTION</p><h1>Philosophical library</h1>
    <p className="lede">Explore public-domain editions, indexed passages, and the ideas that connect them.</p>
    <div className="library-tools">
      <div className="switcher" aria-label="Display"><button aria-pressed={mode === 'books'} onClick={() => { setMode('books'); setPage(1) }}>Books</button><button aria-pressed={mode === 'passages'} onClick={() => { setMode('passages'); setPage(1) }}>Passages</button></div>
      <SearchInput value={q} onChange={value => { setQ(value); setPage(1) }} placeholder={mode === 'books' ? 'Search titles or authors' : 'Search passage wording'} />
      <select aria-label="Filter by theme" value={theme} onChange={event => { setTheme(event.target.value); setPage(1) }}><option value="">All themes</option>{books.data?.themes.map(entry => <option key={entry.id} value={entry.id}>{entry.label}</option>)}</select>
    </div>
    <Alert>{active.error}</Alert>
    {active.loading && !items && <p role="status">Loading the library…</p>}
    {items?.length === 0 && !active.loading && <Empty title="No matches"><p>Try a different search or clear the theme filter.</p></Empty>}
    <div className={mode === 'books' ? 'library-grid' : 'passage-list'}>{items?.map(item => mode === 'books'
      ? <BookCard key={item.slug} book={item} /> : <PassageCard key={item.passageId} source={item} />)}</div>
    {mode === 'passages' && <Pagination data={active.data} page={page} change={setPage} />}
  </Fade></main>
}
export function BookDetail() {
  const { bookId } = useParams()
  const [search, setSearch] = useSearchParams()
  const [q, setQ] = useState('')
  const chapter = search.get('chapter') || ''
  const page = Number(search.get('page')) || 1
  const path = '/books/' + encodeURIComponent(bookId)
  const detail = useResults(path)
  const passages = useResults(path + '/passages' + params({ q, chapter, page }))
  const book = detail.data?.book
  function filter(nextChapter, nextPage = 1) {
    setSearch(params({ chapter: nextChapter, page: nextPage > 1 ? nextPage : null }), { replace: true })
  }
  return <main id="main" className="site-width interior"><Fade>
    <Link to="/library" className="back-link"><ArrowLeft size={15} /> Library</Link>
    <Alert>{detail.error}</Alert>
    {detail.loading && !book && <p role="status">Opening book…</p>}
    {book && <>
      <div className="book-banner"><BookCover book={book} /><div>
        <p className="eyebrow">{book.tradition}</p><h1>{book.title}</h1><p className="lede">{book.description}</p>
        <p className="metadata">{book.author} · {book.language} · {book.passageCount} indexed passages</p>
        <Link className="btn primary" to={askLink({ book: book.slug })}>Ask about this book <ArrowUpRight size={16} /></Link>
      </div></div>
      <div className="book-reader">
        <aside><h2>Edition</h2><p>{book.edition}</p><p>Translated by {book.translator}</p><p>{book.license}</p>
          <a className="text-btn" href={book.sourceUrl} target="_blank" rel="noreferrer">Open original edition <ArrowUpRight size={15} /></a>
          <label className="chapter-filter">Jump to chapter
            <select value={chapter} onChange={event => filter(event.target.value)}><option value="">All indexed chapters</option>{book.chapters.map(value => <option key={value} value={value}>Chapter {value}</option>)}</select>
          </label>
        </aside>
        <div><div className="reader-heading"><h2>Passages</h2><SearchInput value={q} onChange={value => { setQ(value); filter(chapter) }} placeholder="Search within this book" /></div>
          <Alert>{passages.error}</Alert>
          {passages.loading && !passages.data && <p role="status">Loading passages…</p>}
          {passages.data?.total === 0 && <Empty title="No matching passages"><p>Try another phrase or chapter.</p></Empty>}
          <div className="passage-list">{passages.data?.passages.map(source => <PassageCard key={source.passageId} source={source} />)}</div>
          <Pagination data={passages.data} page={page} change={value => filter(chapter, value)} />
        </div>
      </div>
    </>}
  </Fade></main>
}
