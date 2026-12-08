import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowRight, ArrowUp, ArrowUpRight, Bookmark, BookOpen, Check, Copy, FileText, PanelLeft, PanelRight, Pencil, Plus, RotateCw, Settings, Square, Trash2, X } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import { api, askLink } from '../api'
import { Alert, Brand, Drawer, Fade, label, PassageCard, SaveButton, ThemeButton } from '../components'
import { useSession } from '../session-context'
import { questionPrompts } from '../prompts'

const modeText = { exact: 'Exact reference', keyword: 'Keyword search', keyword_fallback: 'Keyword fallback', hybrid: 'Hybrid search' }
const intentText = { problem_oriented: 'Personal guidance', concept_oriented: 'Concept', source_specific: 'Source question', comparative: 'Comparison', out_of_domain: 'Outside the collection' }

function HistoryPanel({ list, current, onNew, onSelect, onEdit, error }) {
  const { user } = useSession()
  return <div className="history-content">
    <button type="button" className="btn secondary new-note" onClick={onNew}><Plus size={17} /> New conversation</button>
    <nav className="room-nav" aria-label="Reading room navigation">
      <NavLink to="/library"><BookOpen size={17} /> Library</NavLink>
      <NavLink to="/saved"><Bookmark size={17} /> Saved wisdom</NavLink>
      {user && <NavLink to="/settings"><Settings size={17} /> Settings</NavLink>}
    </nav>
    <div className="history-list"><p className="eyebrow">CONVERSATIONS</p><Alert>{error}</Alert>
      {list.map(item => <div className={'history-row' + (item.id === current ? ' active' : '')} key={item.id}>
        <Link to={'/explore/' + item.id} onClick={onSelect} title={item.title}>{item.title}</Link>
        <button className="icon-btn" type="button" aria-label={'Manage conversation ' + item.title} onClick={() => onEdit(item)}><Pencil size={14} /></button>
      </div>)}
      {!list.length && <p className="muted empty-history">{user ? 'Your conversations will appear here.' : 'Sign in to keep a private conversation history.'}</p>}
    </div>
  </div>
}
function SourcePanel({ turn, active, select, close }) {
  return <div className="source-content">
    <div className="aside-heading"><div><p className="eyebrow">REFERENCES</p><h2>Source notes</h2></div>
      {close && <button type="button" className="icon-btn" onClick={close} aria-label="Collapse source notes"><PanelRight size={18} /></button>}
    </div>
    {turn?.sources?.length ? <>
      {modeText[turn.retrievalMode] && <p className="source-status"><span />{modeText[turn.retrievalMode]}</p>}
      {turn.sources.map((source, i) => <details className="source-detail" key={source.passageId} open={active === source.passageId}>
        <summary onClick={event => { event.preventDefault(); select(active === source.passageId ? null : source.passageId) }}><span className="source-number">{i + 1}</span><span>{source.book}<small>{source.verse ? 'Chapter ' + source.chapter + ', verse ' + source.verse : 'Chapter ' + source.chapter}</small></span></summary>
        <PassageCard source={source} small />
      </details>)}
    </> : <div className="source-empty"><FileText size={23} strokeWidth={1.25} /><p>{turn?.retrievalStatus === 'general_answer' ? 'This answer draws on general knowledge. It has no library citations.' : 'Passages and edition details will appear here after a search.'}</p><Link to="/library">Browse the library <ArrowUpRight size={13} /></Link></div>}
  </div>
}
function Citations({ ids, turn, choose }) {
  return <span className="citation-links">{ids.map(id => <button type="button" key={id} title={'Open ' + (turn.sources.find(source => source.passageId === id)?.sourceReference || 'source')}
    onClick={() => choose(turn, id)}>{1 + turn.sources.findIndex(source => source.passageId === id)}</button>)}</span>
}
function Turn({ turn, choose, useQuestion, onRetry, busy, isGuest }) {
  const { setNotice } = useSession()
  const [copied, setCopied] = useState(false)
  const general = turn.retrievalStatus === 'general_answer'
  async function copy() {
    const citations = turn.sources.map(source => source.sourceReference + ' — ' + source.translator + '\n' + source.quote + '\n' + source.sourceUrl)
    try {
      await navigator.clipboard.writeText([turn.query, ...citations, general && 'General answer (no library citations)', turn.explanation, turn.practicalReflection].filter(Boolean).join('\n\n'))
      setCopied(true)
    } catch { setNotice('Clipboard access is unavailable.') }
  }
  const canRetry = ['provider_unavailable', 'generation_disabled', 'citation_rejected', 'not_supported', 'out_of_domain', 'no_passages', 'source_unavailable'].includes(turn.reason)
  return <article className="reading-turn">
    <div className="question-note"><span className="eyebrow">YOUR QUESTION</span><h2>{turn.query}</h2></div>
    {general && <section className="interpretation" aria-label="General answer"><h3>General answer</h3>
      <ReactMarkdown skipHtml unwrapDisallowed allowedElements={['p', 'em', 'strong', 'ul', 'ol', 'li', 'br', 'pre', 'code']}>{turn.explanation}</ReactMarkdown>
      <small className="muted">From general knowledge · No library citations</small>
    </section>}
    {turn.sources.length > 0 && <section className="turn-sources" aria-label="Source passages"><div className="turn-heading"><span className="eyebrow">FROM THE COLLECTION</span><button className="text-btn" type="button" onClick={() => choose(turn, turn.sources[0].passageId)}>Source notes <PanelRight size={14} /></button></div>
      {turn.sources.map(source => <PassageCard source={source} key={source.passageId} />)}
    </section>}
    {turn.retrievalStatus === 'grounded' && <section className="interpretation"><h3>Interpretation</h3>
      {turn.interpretations.map(item => <div key={item.bookId}>
        {turn.interpretations.length > 1 && <h4>{turn.sources.find(source => source.bookId === item.bookId)?.book}</h4>}
        <ReactMarkdown skipHtml allowedElements={['p', 'em', 'strong', 'ul', 'ol', 'li', 'br']}>{item.text}</ReactMarkdown>
        <Citations ids={item.citations} turn={turn} choose={choose} />
      </div>)}
      {turn.reflection && <div className="reflection"><h3>Practical reflection</h3><ReactMarkdown skipHtml allowedElements={['p', 'em', 'strong', 'ul', 'ol', 'li', 'br']}>{turn.reflection.text}</ReactMarkdown>
        <Citations ids={turn.reflection.citations} turn={turn} choose={choose} /></div>}
    </section>}
    {turn.notice && <div className="result-notice"><p className="eyebrow">{turn.retrievalStatus === 'retrieval_only' ? 'PASSAGES ONLY' : 'READING NOTE'}</p><p>{turn.notice}</p>
      {canRetry && <button type="button" className="text-btn" disabled={busy} onClick={() => onRetry(turn)}><RotateCw size={14} /> Retry question</button>}
    </div>}
    <div className="turn-actions"><span>{!general && intentText[turn.intent]}{modeText[turn.retrievalMode] && ' · ' + modeText[turn.retrievalMode]}</span>
      <div>{(turn.sources.length > 0 || turn.explanation) && <button className="icon-btn" type="button" onClick={copy} aria-label={copied ? 'Response copied' : 'Copy response'} title={copied ? 'Copied' : 'Copy response'}>{copied ? <Check size={17} /> : <Copy size={17} />}</button>}
        {turn.retrievalStatus === 'grounded' && (turn.messageId ? <SaveButton turn={turn} /> : isGuest && <Link to="/signin" className="text-btn">Sign in to save future explanations</Link>)}
      </div>
    </div>
    {turn.followUpQuestions?.length > 0 && <div className="follow-ups">{turn.followUpQuestions.map(question => <button key={question} type="button" onClick={() => useQuestion(question)}>{question} <ArrowUpRight size={14} /></button>)}</div>}
  </article>
}
function ConversationDialog({ entry, onClose, update, remove }) {
  const [title, setTitle] = useState(entry.title)
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function save(event) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      if (confirm) await remove(entry.id)
      else await update(entry.id, title)
      onClose()
    } catch (error) { setError(error.message) }
    finally { setBusy(false) }
  }
  return <Drawer title="Manage conversation" onClose={onClose} side="center"><form className="stack dialog-form" onSubmit={save}>
    {confirm ? <p>Delete this conversation and any saved explanations from it?</p>
      : <label>Conversation title<input required maxLength={120} value={title} onChange={event => setTitle(event.target.value)} /></label>}
    <Alert>{error}</Alert><div className="inline-actions">
      {confirm ? <button className="btn danger" disabled={busy}>Delete conversation</button> : <button className="btn primary" disabled={busy}>Save title</button>}
      {confirm ? <button type="button" className="btn secondary" onClick={() => setConfirm(false)}>Back</button>
        : <button type="button" className="text-btn danger-text" onClick={() => setConfirm(true)}><Trash2 size={15} /> Delete…</button>}
    </div>
  </form></Drawer>
}
export function Workspace() {
  const { user, loading: authLoading, health, books, setNotice, forgetSavedTurns } = useSession()
  const { conversationId } = useParams()
  const [search] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const queryParameter = location.state?.question || ''
  const draftBook = search.get('book') || ''
  const draftPassage = search.get('passage') || ''
  const [question, setQuestion] = useState(queryParameter)
  const [bookIds, setBookIds] = useState(draftBook ? [draftBook] : [])
  const [anchor, setAnchor] = useState(draftPassage)
  const [turns, setTurns] = useState([])
  const [list, setList] = useState([])
  const [historyError, setHistoryError] = useState('')
  const [pageError, setPageError] = useState('')
  const [loading, setLoading] = useState(false)
  const [pending, setPending] = useState(null)
  const [failed, setFailed] = useState(null)
  const [managed, setManaged] = useState(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [desktopSources, setDesktopSources] = useState(true)
  const [mobileSources, setMobileSources] = useState(false)
  const [sourceTurn, setSourceTurn] = useState(null)
  const [activeSource, setActiveSource] = useState(null)
  const request = useRef(null)
  const scrollBox = useRef(null)
  const input = useRef(null)
  const loadedConversation = useRef(null)
  const lastRoute = useRef(location.key)
  const panelTurn = sourceTurn || turns.at(-1)
  const draftTitle = books.find(book => book.slug === draftBook)?.title

  function refreshHistory() {
    if (!user) return
    api('/chat/conversations').then(data => { setList(data.conversations); setHistoryError('') })
      .catch(error => setHistoryError(error.message))
  }
  useEffect(() => {
    if (!user?.id) { setList([]); return }
    const controller = new AbortController()
    api('/chat/conversations', { signal: controller.signal }).then(data => { setList(data.conversations); setHistoryError('') })
      .catch(error => { if (error.name !== 'AbortError') setHistoryError(error.message) })
    return () => controller.abort()
  }, [user?.id])
  useEffect(() => {
    if (authLoading) return
    const routeChanged = lastRoute.current !== location.key
    lastRoute.current = location.key
    if (!conversationId) {
      if (routeChanged) {
        request.current?.abort()
        request.current = null
        setPending(null); setFailed(null)
        setTurns([]); setSourceTurn(null); setActiveSource(null); setPageError('')
        setQuestion(queryParameter); setBookIds(draftBook ? [draftBook] : []); setAnchor(draftPassage)
      }
      loadedConversation.current = null
      setLoading(false)
      return
    }
    if (!user) return
    if (loadedConversation.current === conversationId) return
    request.current?.abort()
    request.current = null
    setLoading(true); setTurns([]); setSourceTurn(null); setActiveSource(null); setPending(null); setFailed(null); setPageError('')
    const controller = new AbortController()
    api('/chat/conversations/' + conversationId, { signal: controller.signal }).then(result => {
      loadedConversation.current = conversationId
      setTurns(result.turns); setBookIds(result.conversation.selectedBookIds); setQuestion(''); setAnchor('')
    }).catch(error => { if (error.name !== 'AbortError') setPageError(error.message) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [conversationId, authLoading, user?.id, queryParameter, draftBook, draftPassage, location.key])
  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    if (!scrollBox.current) return
    if (pending) scrollBox.current.scrollTop = scrollBox.current.scrollHeight
    else scrollBox.current.querySelector('.reading-turn:last-child')?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [turns, pending])

  function cancel() {
    request.current?.abort()
    request.current = null
    if (pending) { setQuestion(pending.query); setFailed(pending) }
    setPending(null)
    setNotice('Search cancelled')
  }
  function newConversation() {
    if (request.current) cancel()
    setHistoryOpen(false)
    navigate('/explore')
  }
  function choose(turn, passageId) {
    setSourceTurn(turn)
    setActiveSource(passageId)
    if (matchMedia('(max-width: 1120px)').matches) setMobileSources(true)
    else setDesktopSources(true)
  }
  function fill(value) { setQuestion(value); setFailed(null); input.current?.focus() }
  async function submit(payload, guestRetryKey) {
    if (request.current || loading || authLoading) return
    if (!payload.query.trim()) { setPageError('Enter a question.'); return }
    if (!user && health?.guestEnabled === false) {
      navigate('/signin', { state: { next: askLink({ book: bookIds[0], passage: anchor }), question: payload.query } })
      return
    }
    setPending(payload); setPageError(''); setFailed(null)
    const controller = new AbortController()
    request.current = controller
    try {
      const turn = await api('/chat/query', { method: 'POST', body: payload, signal: controller.signal })
      if (controller.signal.aborted) return
      setQuestion(''); setAnchor(''); setSourceTurn(null); setActiveSource(null)
      setTurns(previous => {
        const match = turn.messageId && previous.some(item => item.messageId === turn.messageId)
        if (match) return previous.map(item => item.messageId === turn.messageId ? turn : item)
        if (guestRetryKey) return previous.map(item => item.localKey === guestRetryKey ? { ...turn, localKey: guestRetryKey } : item)
        return [...previous, { ...turn, localKey: payload.requestId }]
      })
      if (turn.conversationId && turn.conversationId !== conversationId) {
        loadedConversation.current = turn.conversationId
        navigate('/explore/' + turn.conversationId, { replace: true })
      }
      refreshHistory()
    } catch (error) {
      if (!controller.signal.aborted) { setPageError(error.message); setFailed(payload) }
    } finally {
      if (request.current === controller) { request.current = null; setPending(null) }
    }
  }
  function send() {
    const payload = { query: question.trim(), bookIds, requestId: crypto.randomUUID(), ...(conversationId ? { conversationId } : {}), ...(anchor ? { passageId: anchor } : {}) }
    if (failed && failed.query === payload.query && failed.passageId === payload.passageId && failed.conversationId === payload.conversationId
      && JSON.stringify(failed.bookIds) === JSON.stringify(payload.bookIds)) payload.requestId = failed.requestId
    return submit(payload)
  }
  function retry(turn) {
    return submit({
      query: turn.query, bookIds: turn.requestedBookIds || [], requestId: crypto.randomUUID(),
      ...(turn.conversationId ? { conversationId: turn.conversationId, retryMessageId: turn.messageId } : {}),
      ...(turn.selectedPassageId ? { passageId: turn.selectedPassageId } : {}),
    }, turn.localKey)
  }
  function toggleBook(slug, checked) {
    setBookIds(before => checked ? [...before, slug].slice(0, 3) : before.filter(item => item !== slug))
    if (anchor && !checked && anchor.startsWith(slug + ':')) setAnchor('')
  }
  const sidebar = <HistoryPanel list={list} current={conversationId} onNew={newConversation} onSelect={() => setHistoryOpen(false)}
    onEdit={entry => { setHistoryOpen(false); setManaged(entry) }} error={historyError} />
  if (conversationId && !authLoading && !user) return <main id="main" className="site-width interior"><h1>Sign in to your reading room</h1><Link className="btn primary" to="/signin" state={{ next: location.pathname }}>Sign in <ArrowRight size={17} /></Link></main>
  const composerNotice = health?.generationConfigured === false ? 'Passages only · AI interpretation unavailable'
    : health?.aiProvider === 'local' ? health.generationReady ? 'Local AI · interpretations cite the source passages' : 'Local AI is starting. Source passages are available.'
      : 'Source passages are shown with their editions.'
  return <div className={'workspace' + (desktopSources ? ' with-sources' : '')}>
    <header className="room-header">
      <div className="room-brand"><button className="icon-btn open-history" type="button" onClick={() => setHistoryOpen(true)} aria-label="Open conversations"><PanelLeft size={20} /></button><Brand /></div>
      <div className="room-title">Reading room</div><div className="room-head-actions"><ThemeButton />
        {user ? <Link to="/settings" className="room-account" aria-label="Profile and settings">{user.name.slice(0,1).toUpperCase()}</Link>
          : <Link to="/signin" className="btn secondary" state={{ next: location.pathname + location.search }}>Sign in</Link>}
      </div>
    </header>
    <aside className="workspace-sidebar" aria-label="Conversations">{sidebar}</aside>
    <main id="main" className="workspace-main">
      <div className="room-toolbar"><span>{list.find(item => item.id === conversationId)?.title || 'Reading desk'}</span>
        <button type="button" className={'text-btn show-sources' + (desktopSources ? ' is-expanded' : '')} onClick={() => {
          if (matchMedia('(max-width: 1120px)').matches) setMobileSources(true); else setDesktopSources(!desktopSources)
        }}><PanelRight size={17} /> Sources</button>
      </div>
      <div className="room-scroll" ref={scrollBox}>
        <div className="room-standard">
          {!turns.length && !loading && !pending && <Fade className="room-empty">
            <div className="room-emblem"><BookOpen size={26} strokeWidth={1.2} /></div>
            <p className="eyebrow">{draftTitle || 'ANUVADA READING ROOM'}</p>
            <h1>{draftTitle ? 'Read with a question.' : 'What’s on your mind?'}</h1>
            <p>Ask about any book, an everyday dilemma, or something you’re curious about.</p>
            <div className="room-suggestions">{(draftTitle ? ['What does ' + draftTitle + ' say about desire?', 'What does ' + draftTitle + ' say about self-discipline?'] : questionPrompts).map(value =>
              <button type="button" key={value} onClick={() => fill(value)}>{value}<ArrowUpRight size={15} /></button>)}</div>
          </Fade>}
          {loading && <div className="room-loading" role="status"><span className="spinner" /> Opening your conversation…</div>}
          {turns.map(turn => <Turn key={turn.messageId || turn.localKey} turn={turn} choose={choose} useQuestion={fill} onRetry={retry} busy={Boolean(pending)} isGuest={!user} />)}
          {pending && <div className="room-loading" role="status"><span className="spinner" /> Preparing your answer…</div>}
        </div>
      </div>
      <div className="composer-area">
        <div className="room-standard">
          <Alert>{pageError}</Alert>
          {failed && pageError && <button type="button" className="text-btn retry" onClick={() => submit(failed)}><RotateCw size={14} /> Retry question</button>}
          <form className="composer" onSubmit={event => { event.preventDefault(); void send() }}>
            {anchor && <div className="anchor"><span>{anchor.replaceAll('_', ' ').replace(':', ' · ')}</span><button type="button" className="icon-btn" onClick={() => setAnchor('')} aria-label="Remove passage filter"><X size={14} /></button></div>}
            <textarea ref={input} aria-label="Ask a question" placeholder="Ask a question or name a book…" value={question} rows={2} maxLength={1800}
              onChange={event => setQuestion(event.target.value)} onKeyDown={event => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); if (!pending && question.trim()) void send() }
              }} />
            <div className="composer-controls">
              <details className="book-picker"><summary><BookOpen size={15} />{bookIds.length === 1 ? books.find(book => book.slug === bookIds[0])?.title || label(bookIds[0]) : bookIds.length ? bookIds.length + ' texts selected' : 'Any book'}</summary>
                <div className="book-options"><p>Type any title in your question, or select library texts to search.</p>
                  <button type="button" className="text-btn" onClick={() => { setBookIds([]); setAnchor('') }}>Clear selected texts</button>
                  {books.map(book => <label key={book.slug}><input type="checkbox" checked={bookIds.includes(book.slug)} onChange={event => toggleBook(book.slug, event.target.checked)} />{book.title}</label>)}
                </div>
              </details>
              {pending ? <button type="button" className="send-button" onClick={cancel} aria-label="Cancel search"><Square size={15} fill="currentColor" /></button>
                : <button type="submit" className="send-button" disabled={!question.trim() || loading || authLoading} aria-label="Submit question"><ArrowUp size={20} /></button>}
            </div>
          </form>
          <p className="composer-note">{composerNotice}</p>
        </div>
      </div>
    </main>
    {desktopSources && <aside className="workspace-sources" aria-label="Source notes"><SourcePanel turn={panelTurn} active={activeSource} select={setActiveSource} close={() => setDesktopSources(false)} /></aside>}
    {historyOpen && <Drawer title="Conversations" onClose={() => setHistoryOpen(false)} side="left">{sidebar}</Drawer>}
    {mobileSources && <Drawer title="References" onClose={() => setMobileSources(false)} side="right"><SourcePanel turn={panelTurn} active={activeSource} select={setActiveSource} /></Drawer>}
    {managed && <ConversationDialog entry={managed} onClose={() => setManaged(null)} update={async (id, title) => {
      const result = await api('/chat/conversations/' + id, { method: 'PATCH', body: { title } })
      setList(items => items.map(item => item.id === id ? result.conversation : item))
    }} remove={async id => {
      await api('/chat/conversations/' + id, { method: 'DELETE' })
      setList(items => items.filter(item => item.id !== id))
      forgetSavedTurns(id)
      if (id === conversationId) newConversation()
    }} />}
  </div>
}
