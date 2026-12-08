import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, ArrowUpRight, Bookmark, LogOut, Search, Trash2 } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import { api } from '../api'
import { Alert, Drawer, Empty, Fade, label, PassageCard } from '../components'
import { useSession } from '../session-context'

function nextPath(location) {
  const next = location.state?.next
  return typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') ? next : '/explore'
}
export function AuthPage({ signup = false }) {
  const { user, loading, setUser, health } = useSession()
  const location = useLocation()
  const navigate = useNavigate()
  const next = nextPath(location)
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const draft = { question: location.state?.question }
  if (user && !loading) return <Navigate to={next} state={draft} replace />
  async function submit(event) {
    event.preventDefault()
    setBusy(true); setError('')
    const body = signup ? form : { email: form.email, password: form.password }
    try {
      const result = await api(signup ? '/auth/register' : '/auth/login', { method: 'POST', body })
      setUser(result.user)
      navigate(next, { replace: true, state: draft })
    } catch (error) { setError(error.message) }
    finally { setBusy(false) }
  }
  const bind = key => ({ value: form[key], onChange: event => setForm({ ...form, [key]: event.target.value }) })
  return <main id="main" className="site-width auth-page"><Fade className="auth-layout">
    <div className="auth-art"><img src="/shitao.jpg" alt="" /><div><span className="eyebrow">YOUR READING ROOM</span><p>A place to return to.</p></div></div>
    <div className="auth-content"><p className="eyebrow">{signup ? 'CREATE ACCOUNT' : 'WELCOME BACK'}</p><h1>{signup ? 'Create your account.' : 'Sign in.'}</h1>
      <p>{signup ? 'Keep a private reading history and save the passages you want to revisit.' : 'Continue a conversation or revisit a saved passage.'}</p>
      <form className="stack" onSubmit={submit}>
        {signup && <label>Name<input required autoComplete="name" minLength={2} maxLength={80} {...bind('name')} /></label>}
        <label>Email<input required type="email" autoComplete="email" maxLength={254} {...bind('email')} /></label>
        <label>Password<input required type="password" autoComplete={signup ? 'new-password' : 'current-password'} minLength={signup ? 10 : 1} maxLength={72} {...bind('password')} /></label>
        {signup && <small>Use at least 10 characters.</small>}
        <Alert>{error}</Alert>
        <button className="btn primary" type="submit" disabled={busy || loading}>{busy ? 'Please wait…' : signup ? 'Create account' : 'Sign in'} <ArrowRight size={16} /></button>
      </form>
      <div className="auth-links"><p>{signup ? 'Already have an account?' : 'New to Anuvada?'} <Link to={signup ? '/signin' : '/signup'} state={{ ...draft, next }}>{signup ? 'Sign in' : 'Create an account'}</Link></p>
        {health?.guestEnabled !== false && <Link to={next.startsWith('/explore/') ? '/explore' : '/explore' + (next.startsWith('/explore?') ? next.slice('/explore'.length) : '')}>Continue as a guest <ArrowUpRight size={14} /></Link>}
      </div>
    </div>
  </Fade></main>
}
export function Saved() {
  const { bookmarks, savedError, toggleSaved } = useSession()
  const [search, setSearch] = useState('')
  const [book, setBook] = useState('')
  const [theme, setTheme] = useState('')
  const [type, setType] = useState('')
  const sources = item => item.passage ? [item.passage] : item.explanation?.sources || []
  const bookOptions = new Map(bookmarks.flatMap(sources).map(source => [source.bookId, source.book]))
  const themeOptions = [...new Set(bookmarks.flatMap(sources).flatMap(source => source.themes))].sort()
  const items = bookmarks.filter(item => {
    const citations = sources(item)
    return (!book || citations.some(source => source.bookId === book))
      && (!theme || citations.some(source => source.themes.includes(theme)))
      && (!type || (type === 'passage' ? Boolean(item.passageId) : Boolean(item.messageId)))
      && [item.explanation?.explanation, item.explanation?.query, ...citations.flatMap(source => [source.quote, source.book])].join(' ').toLowerCase().includes(search.toLowerCase().trim())
  })
  return <main id="main" className="site-width interior"><Fade>
    <p className="eyebrow">YOUR COLLECTION</p><h1>Saved wisdom</h1><p className="lede">Return to passages and interpretations you’ve saved.</p>
    {bookmarks.length > 0 && <div className="library-tools saved-filters">
      <div className="search-control"><Search size={17} /><input aria-label="Search saved content" placeholder="Search saved content" value={search} onChange={event => setSearch(event.target.value)} /></div>
      <select value={book} onChange={event => setBook(event.target.value)} aria-label="Filter by book"><option value="">All books</option>{[...bookOptions].map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
      <select value={theme} onChange={event => setTheme(event.target.value)} aria-label="Filter by theme"><option value="">All themes</option>{themeOptions.map(id => <option key={id} value={id}>{label(id)}</option>)}</select>
      <select value={type} onChange={event => setType(event.target.value)} aria-label="Filter by item type"><option value="">All items</option><option value="passage">Passages</option><option value="explanation">Interpretations</option></select>
    </div>}
    <Alert>{savedError}</Alert>
    {!items.length && !savedError && <Empty title={bookmarks.length ? 'No matching items' : 'Your collection is empty'}>
      {bookmarks.length ? <p>Try a different search or filter.</p> : <><p>Use the bookmark icon on a passage to keep it here.</p><Link to="/library" className="btn primary">Browse the library <ArrowRight size={16} /></Link></>}
    </Empty>}
    <div className="passage-list saved-list">{items.map(item => item.passage ? <PassageCard key={item.id} source={item.passage} />
      : <article className="passage-card" key={item.id}><div className="passage-top"><div><p className="eyebrow">SAVED INTERPRETATION</p><h3>{item.explanation?.query || 'Unavailable item'}</h3></div>
        <button type="button" className="icon-btn save-btn selected" aria-label="Remove saved interpretation" onClick={() => toggleSaved(item.messageId ? { messageId: item.messageId } : { passageId: item.passageId })}><Bookmark size={17} /></button></div>
        {item.explanation && <><ReactMarkdown skipHtml allowedElements={['p','em','strong','ol','ul','li']}>{item.explanation.explanation}</ReactMarkdown>
          <Link className="text-btn" to={'/explore/' + item.explanation.conversationId}>Open conversation <ArrowUpRight size={14} /></Link></>}
      </article>)}</div>
  </Fade></main>
}
export function SettingsPage() {
  const { user, setUser, books, signOut, leaveSession, setNotice, forgetSavedTurns } = useSession()
  const [name, setName] = useState(user.name)
  const [preferences, setPreferences] = useState({ ...user.preferences })
  const [action, setAction] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [dialogError, setDialogError] = useState('')
  async function update(event) {
    event.preventDefault()
    setBusy(true); setError('')
    try {
      const result = await api('/auth/profile', { method: 'PATCH', body: { name, preferences } })
      setUser(result.user); setNotice('Preferences saved')
    } catch (error) { setError(error.message) }
    finally { setBusy(false) }
  }
  async function confirm(event) {
    event.preventDefault()
    setDialogError(''); setBusy(true)
    try {
      if (action === 'account') {
        await api('/auth/account', { method: 'DELETE', body: { password } })
        leaveSession('Account deleted')
      } else {
        await api('/chat/conversations', { method: 'DELETE' })
        forgetSavedTurns(); setNotice('Conversation history deleted')
      }
      setAction(''); setPassword('')
    } catch (error) { setDialogError(error.message) }
    finally { setBusy(false) }
  }
  const set = (key, value) => setPreferences(before => ({ ...before, [key]: value }))
  return <main id="main" className="site-width interior"><Fade>
    <p className="eyebrow">YOUR ACCOUNT</p><h1>Profile & settings</h1>
    <div className="settings-grid">
      <form className="settings-panel stack" onSubmit={update}>
        <h2>Reading preferences</h2>
        <label>Display name<input required minLength={2} maxLength={80} autoComplete="name" value={name} onChange={event => setName(event.target.value)} /></label>
        <label>Email address<input type="email" readOnly value={user.email} /></label>
        <label>Appearance<select value={preferences.theme} onChange={event => set('theme', event.target.value)}><option value="system">Match device</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
        <label>Default text<select value={preferences.defaultBook || ''} onChange={event => set('defaultBook', event.target.value || null)}><option value="">Choose by relevance</option>{books.map(book => <option key={book.slug} value={book.slug}>{book.title}</option>)}</select></label>
        <label>Interpretation language<select value={preferences.language} onChange={event => set('language', event.target.value)}><option value="en">English</option><option value="hi">Hindi</option><option value="es">Spanish</option><option value="fr">French</option></select></label>
        <p className="muted">Source passages remain in the language of their edition.</p><Alert>{error}</Alert>
        <button className="btn primary" disabled={busy}>Save preferences <ArrowRight size={16} /></button>
      </form>
      <div className="settings-panel stack">
        <h2>Account & privacy</h2>
        <Link to="/explore" className="text-btn">Manage conversations <ArrowUpRight size={14} /></Link>
        <Link to="/privacy" className="text-btn">Read the privacy information <ArrowUpRight size={14} /></Link>
        {user.role === 'admin' && <Link to="/admin" className="text-btn">Open administration <ArrowUpRight size={14} /></Link>}
        <button className="text-btn" type="button" onClick={() => signOut().catch(error => setNotice(error.message))}><LogOut size={16} /> Sign out</button>
        <hr /><button className="text-btn danger-text" type="button" onClick={() => { setAction('history'); setDialogError('') }}><Trash2 size={16} /> Delete conversation history…</button>
        <button className="text-btn danger-text" type="button" onClick={() => { setAction('account'); setDialogError('') }}>Delete account…</button>
      </div>
    </div>
    {action && <Drawer title={action === 'account' ? 'Delete account' : 'Delete conversation history'} side="center" onClose={() => { setAction(''); setPassword('') }}>
      <form className="stack dialog-form" onSubmit={confirm}>
        <p>{action === 'account' ? 'Permanently delete your account, conversations, saved items, and feedback.' : 'Permanently delete all conversations and saved explanations. Saved passages stay in your collection.'}</p>
        {action === 'account' && <label>Confirm your password<input value={password} type="password" autoComplete="current-password" required onChange={event => setPassword(event.target.value)} /></label>}
        <Alert>{dialogError}</Alert><button className="btn danger" disabled={busy}>Confirm deletion</button>
      </form>
    </Drawer>}
  </Fade></main>
}
export function Privacy() {
  return <main id="main" className="site-width interior"><Fade className="policy">
    <p className="eyebrow">ANUVADA</p><h1>Privacy</h1>
    <h2>What Anuvada stores</h2><p>Accounts include a name, email address, hashed password, and reading preferences. When signed in, your questions, answers, chosen sources, saved items, and submitted feedback are stored in the application database. Guest conversations stay in the browser tab for the duration of your visit.</p>
    <h2>AI processing</h2><p>In local AI mode, the models process your questions and the retrieved excerpts on this machine. In Gemini mode, the app sends relevant questions, limited follow-up context, and retrieved excerpts to the Gemini API and requests stateless generation. Google processes those requests under its API terms.</p><a href="https://ai.google.dev/gemini-api/terms" target="_blank" rel="noreferrer">Gemini API terms <ArrowUpRight size={14} /></a>
    <h2>Your controls</h2><p>Sign out to revoke your current session. In Settings, you can delete your conversation history or permanently delete your account and its saved data. Individual conversations and bookmarks can also be removed.</p>
  </Fade></main>
}
