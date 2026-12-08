import '@fontsource-variable/inter'
import '@fontsource/instrument-serif/400.css'
import '@fontsource/instrument-serif/400-italic.css'
import './styles.css'
import { createRoot } from 'react-dom/client'
import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Link, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { MotionConfig } from 'framer-motion'
import { ArrowRight } from 'lucide-react'
import { SessionProvider } from './session'
import { useSession } from './session-context'
import { Footer, Header } from './components'
import { Home } from './pages/Home'
const page = (loader, name) => lazy(() => loader().then(module => ({ default: module[name] })))
const Workspace = page(() => import('./pages/Workspace'), 'Workspace')
const Library = page(() => import('./pages/Library'), 'Library')
const BookDetail = page(() => import('./pages/Library'), 'BookDetail')
const AuthPage = page(() => import('./pages/Account'), 'AuthPage')
const Privacy = page(() => import('./pages/Account'), 'Privacy')
const Saved = page(() => import('./pages/Account'), 'Saved')
const SettingsPage = page(() => import('./pages/Account'), 'SettingsPage')
const Admin = page(() => import('./pages/Admin'), 'Admin')

function Protected({ children, admin = false }) {
  const { user, loading } = useSession()
  const location = useLocation()
  if (loading) return <main id="main" className="site-width interior"><p role="status">Opening your account…</p></main>
  if (!user) return <Navigate to="/signin" replace state={{ next: location.pathname + location.search }} />
  if (admin && user.role !== 'admin') return <main id="main" className="site-width interior"><h1>Access restricted</h1><p>This page is available to administrators.</p><Link className="text-btn" to="/settings">Back to settings</Link></main>
  return children
}

function Layout() { return <div className="site-shell"><Header /><Outlet /><Footer /></div> }
function NotFound() {
  return <main id="main" className="site-width interior"><h1>Page not found</h1><p>Return to the collection or start a new question.</p><Link className="btn primary" to="/library">Open library <ArrowRight size={16} /></Link></main>
}
function App() {
  const location = useLocation()
  useEffect(() => {
    if (!location.hash) window.scrollTo(0, 0)
    const names = { library: 'Library', explore: 'Reading room', saved: 'Saved wisdom', signin: 'Sign in', signup: 'Create an account', privacy: 'Privacy', settings: 'Settings', admin: 'Administration' }
    const name = names[location.pathname.split('/')[1]]
    document.title = name ? name + ' — Anuvada' : 'Anuvada — Ancient Wisdom. Modern Understanding.'
  }, [location.pathname, location.hash])
  return <MotionConfig reducedMotion="user"><SessionProvider>
    <a className="skip-link" href="#main">Skip to content</a>
    <Suspense fallback={<main id="main" className="site-width interior"><p role="status">Opening Anuvada…</p></main>}><Routes>
      <Route path="/explore/:conversationId?" element={<Workspace />} />
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="library" element={<Library />} /><Route path="library/:bookId" element={<BookDetail />} />
        <Route path="signin" element={<AuthPage key="signin" />} /><Route path="signup" element={<AuthPage key="signup" signup />} />
        <Route path="saved" element={<Protected><Saved /></Protected>} /><Route path="settings" element={<Protected><SettingsPage /></Protected>} />
        <Route path="admin" element={<Protected admin><Admin /></Protected>} />
        <Route path="privacy" element={<Privacy />} /><Route path="*" element={<NotFound />} />
      </Route>
    </Routes></Suspense>
  </SessionProvider></MotionConfig>
}
const root = import.meta.hot?.data.root || createRoot(document.getElementById('root'))
if (import.meta.hot) import.meta.hot.data.root = root
root.render(<BrowserRouter><App /></BrowserRouter>)
