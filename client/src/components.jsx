import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { ArrowRight, ArrowUpRight, Bookmark, BookOpen, Feather, Menu, Moon, Mountain, Sun, X } from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'
import { askLink } from './api'
import { useSession } from './session-context'

export function Brand() {
  return <Link to="/" className="brand" aria-label="Anuvada home"><img src="/mark.svg" alt="" width="34" height="34" /><span>Anuvada</span></Link>
}
export function ThemeButton() {
  const { changeTheme } = useSession()
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark')
  useEffect(() => {
    const observer = new MutationObserver(() => setDark(document.documentElement.dataset.theme === 'dark'))
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])
  return <button type="button" className="icon-btn theme-button" aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'} onClick={() => changeTheme(dark ? 'light' : 'dark')}>{dark ? <Sun /> : <Moon />}</button>
}
export function Header() {
  const { user } = useSession()
  const [open, setOpen] = useState(false)
  const location = useLocation()
  useEffect(() => setOpen(false), [location.key])
  return <header className="site-header">
    <div className="site-width head-inner">
      <Brand />
      <nav className={'site-nav' + (open ? ' is-open' : '')} aria-label="Main navigation">
        <NavLink to="/explore">Reading room</NavLink>
        <NavLink to="/library">Library</NavLink>
        <a href="/#method" onClick={() => setOpen(false)}>How it works</a>
        {user && <NavLink to="/saved">Saved wisdom</NavLink>}
      </nav>
      <div className="head-actions">
        <ThemeButton />
        {user ? <Link className="btn secondary account-link" to="/settings">{user.name.split(' ')[0]}</Link>
          : <Link className="btn secondary account-link" to="/signin">Sign in <ArrowUpRight size={15} /></Link>}
        <button className="icon-btn mobile-menu" onClick={() => setOpen(!open)} aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open}>{open ? <X /> : <Menu />}</button>
      </div>
    </div>
  </header>
}
export function Footer() {
  return <footer className="site-footer"><div className="site-width footer-inner"><Brand /><p>Ancient Wisdom. Modern Understanding.</p>
    <nav aria-label="Footer navigation"><Link to="/library">Library</Link><Link to="/privacy">Privacy</Link><a href="/#method">About</a></nav>
  </div></footer>
}
export function Fade({ children, className = '' }) {
  const reduced = useReducedMotion()
  return <motion.div className={className} initial={reduced ? false : { opacity: 0, y: 7 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .24 }}>{children}</motion.div>
}
export function Alert({ children }) { return children ? <p className="alert" role="alert">{children}</p> : null }
export function Empty({ title, children }) {
  return <div className="empty-state"><BookOpen size={22} aria-hidden="true" /><h2>{title}</h2><div>{children}</div></div>
}
export const label = value => (value || '').replaceAll('_', ' ')
export function BookCover({ book }) {
  const options = {
    bhagavad_gita: { style: 'clay', Icon: Sun, name: 'भगवद्गीता' },
    dhammapada: { style: 'moss', Icon: Feather, name: 'Dhammapada' },
    tao_te_ching: { style: 'ink', Icon: Mountain, name: '道德經' },
  }
  const entry = options[book.slug] || { style: 'ink', Icon: BookOpen, name: book.title }
  const { Icon } = entry
  return <div className={'book-cover ' + entry.style} aria-hidden="true">
    {book.coverImage ? <img src={book.coverImage} alt="" /> : <><span>{entry.name}</span><Icon size={26} strokeWidth={1.15} /><small>ANUVADA<br />READING LIBRARY</small></>}
  </div>
}
export function BookCard({ book, compact = false }) {
  return <article className={'book-card' + (compact ? ' compact' : '')}>
    <Link to={'/library/' + book.slug} tabIndex={-1} aria-hidden="true"><BookCover book={book} /></Link>
    <div><p className="eyebrow">{book.tradition}</p><h3><Link to={'/library/' + book.slug}>{book.title}</Link></h3>
      {!compact && <><p className="byline">{book.author}</p><p className="book-description">{book.description}</p></>}
      <div className="book-meta">{book.passageCount} passages{!compact && ' · ' + book.chapters.length + ' indexed chapters · ' + book.language}</div>
      {!compact && <div className="inline-actions"><Link to={'/library/' + book.slug}>Open book <ArrowRight size={15} /></Link><Link to={askLink({ book: book.slug })}>Ask about this book</Link></div>}
    </div>
    {compact && <ArrowUpRight className="book-arrow" size={17} aria-hidden="true" />}
  </article>
}
export function SaveButton({ passage, turn }) {
  const { bookmarks, toggleSaved } = useSession()
  const [busy, setBusy] = useState(false)
  const target = passage ? { passageId: passage.passageId } : { messageId: turn.messageId }
  const selected = bookmarks.some(item => passage ? item.passageId === target.passageId : item.messageId === target.messageId)
  return <button type="button" className={'icon-btn save-btn' + (selected ? ' selected' : '')} aria-pressed={selected} disabled={busy}
    aria-label={selected ? 'Remove bookmark' : passage ? 'Bookmark passage' : 'Save explanation'} title={selected ? 'Remove bookmark' : passage ? 'Bookmark passage' : 'Save explanation'}
    onClick={async () => {
      setBusy(true)
      try {
        await toggleSaved(target, passage ? { passage } : { explanation: {
          query: turn.query, conversationId: turn.conversationId, explanation: turn.explanation, sources: turn.sources,
        } })
      } finally { setBusy(false) }
    }}><Bookmark size={17} /></button>
}
export function PassageCard({ source, small = false, actions = true }) {
  const [expanded, setExpanded] = useState(false)
  const heading = source.verse ? 'Verse ' + source.verse : 'Chapter ' + source.chapter
  return <article className={'passage-card' + (small ? ' small' : '')}>
    <div className="passage-top">
      <div><span className="eyebrow">{source.book}</span><h3>{heading}{source.verse && <span> · Chapter {source.chapter}</span>}</h3></div>
      {actions && <SaveButton passage={source} />}
    </div>
    <blockquote>{source.quote}</blockquote>
    <div className="passage-foot">
      <button className="text-btn" type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? 'Hide edition' : 'Edition & source'}</button>
      {actions && <Link to={askLink({ book: source.bookId, passage: source.passageId })} state={{ question: 'Help me understand ' + source.sourceReference + '.' }}>Ask about this <ArrowUpRight size={13} /></Link>}
    </div>
    {expanded && <div className="edition">
      {source.originalText && <p className="original" lang={source.bookId === 'bhagavad_gita' ? 'sa' : undefined}>{source.originalText}</p>}
      <p>{source.edition} · Translated by {source.translator}</p><p>{source.license}</p>
      <a href={source.sourceUrl} target="_blank" rel="noreferrer">Open source transcription <ArrowUpRight size={13} /></a>
    </div>}
  </article>
}
export function Drawer({ children, title, onClose, side }) {
  const ref = useRef(null)
  const onDismiss = useRef(onClose)
  onDismiss.current = onClose
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => { if (dialog.open) dialog.close() }
  }, [])
  return <dialog ref={ref} className={'drawer ' + side} aria-label={title}
    onCancel={event => { event.preventDefault(); onDismiss.current() }}
    onClick={event => { if (event.target === event.currentTarget) onDismiss.current() }}>
    <div className="drawer-body">
      <div className="drawer-heading"><span>{title}</span><button type="button" className="icon-btn" autoFocus onClick={onClose} aria-label={'Close ' + title.toLowerCase()}><X size={19} /></button></div>
      {children}
    </div>
  </dialog>
}
