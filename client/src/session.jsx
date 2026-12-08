import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { api } from './api'
import { Session } from './session-context'

const uiTheme = () => localStorage.getItem('anuvada-theme') || 'system'

export function SessionProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [guestTheme, setGuestTheme] = useState(uiTheme)
  const [bookmarks, setBookmarks] = useState([])
  const [savedError, setSavedError] = useState('')
  const [notice, setNotice] = useState(() => {
    const savedNotice = sessionStorage.getItem('anuvada-notice') || ''
    sessionStorage.removeItem('anuvada-notice')
    return savedNotice
  })
  const [health, setHealth] = useState(null)
  const [books, setBooks] = useState([])
  const navigate = useNavigate()
  const location = useLocation()
  const theme = user?.preferences?.theme || guestTheme

  async function refreshBooks() {
    const result = await api('/books')
    setBooks(result.books)
  }
  useEffect(() => {
    if (health?.aiProvider !== 'local' || (health.generationReady && health.activeEmbeddings?.indexed === health.activeEmbeddings?.total)) return
    const controller = new AbortController()
    const timer = setInterval(() => {
      api('/health', { signal: controller.signal }).then(setHealth).catch(() => {})
    }, 4000)
    return () => { clearInterval(timer); controller.abort() }
  }, [health?.aiProvider, health?.generationReady, health?.activeEmbeddings?.indexed, health?.activeEmbeddings?.total])
  useEffect(() => {
    const controller = new AbortController()
    const sessionSignal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)])
    api('/auth/me', { signal: sessionSignal }).then(result => setUser(result.user))
      .catch(() => {}).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    api('/books', { signal: controller.signal }).then(result => setBooks(result.books)).catch(() => {})
    api('/health', { signal: controller.signal }).then(setHealth).catch(() => {})
    return () => controller.abort()
  }, [])
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => { document.documentElement.dataset.theme = theme === 'system' ? mq.matches ? 'dark' : 'light' : theme }
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [theme])
  useEffect(() => {
    if (!user?.id) { setBookmarks([]); setSavedError(''); return }
    const controller = new AbortController()
    api('/bookmarks', { signal: controller.signal }).then(result => { setSavedError(''); setBookmarks(result.bookmarks) })
      .catch(error => { if (error.name !== 'AbortError') setSavedError(error.message) })
    return () => controller.abort()
  }, [user?.id])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 3600)
    return () => clearTimeout(timer)
  }, [notice])
  async function changeTheme(next) {
    try {
      if (user) {
        const result = await api('/auth/profile', { method: 'PATCH', body: { preferences: { theme: next } } })
        setUser(result.user)
      } else {
        localStorage.setItem('anuvada-theme', next)
        setGuestTheme(next)
      }
    } catch (error) { setNotice(error.message) }
  }
  async function signOut() {
    await api('/auth/logout', { method: 'POST' })
    leaveSession('Signed out')
  }
  function leaveSession(message) {
    sessionStorage.setItem('anuvada-notice', message)
    window.location.replace('/')
  }
  async function toggleSaved(target, snapshot) {
    if (!user) {
      navigate('/signin', { state: { next: location.pathname + location.search } })
      return
    }
    const old = bookmarks.find(item => target.passageId ? item.passageId === target.passageId : item.messageId === target.messageId)
    try {
      if (old) {
        await api('/bookmarks/' + old.id, { method: 'DELETE' })
        setBookmarks(items => items.filter(item => item.id !== old.id))
        setNotice('Removed from Saved wisdom')
      } else {
        const saved = await api('/bookmarks', { method: 'POST', body: target })
        setBookmarks(items => [{ ...saved, ...snapshot }, ...items.filter(item => item.id !== saved.id)])
        setNotice('Saved to your collection')
      }
    } catch (error) { setNotice(error.message) }
  }
  function forgetSavedTurns(conversationId) {
    setBookmarks(items => items.filter(item => !item.explanation || (conversationId && item.explanation.conversationId !== conversationId)))
  }
  return <Session.Provider value={{
    user, setUser, loading, theme, changeTheme, signOut, leaveSession, notice, setNotice, bookmarks, savedError, toggleSaved, forgetSavedTurns, books, refreshBooks, health,
  }}>
    {children}
    <div className="toast-slot" role="status" aria-live="polite">{notice && <div className="toast">{notice}</div>}</div>
  </Session.Provider>
}
