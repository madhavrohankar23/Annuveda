import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowDown, ArrowRight, ArrowUpRight, BookOpen, Compass, MoveDownRight, Search } from 'lucide-react'
import { askLink } from '../api'
import { BookCard, Fade } from '../components'
import { useSession } from '../session-context'

export function Home() {
  const { books } = useSession()
  const [question, setQuestion] = useState('')
  const navigate = useNavigate()
  const location = useLocation()
  useEffect(() => {
    if (location.hash === '#method') document.getElementById('method')?.scrollIntoView()
  }, [location.hash])
  return <main id="main" className="site-width home">
    <Fade className="hero">
      <div className="hero-copy">
        <p className="eyebrow hero-kicker"><span /> A READING ROOM FOR PHILOSOPHY</p>
        <h1>Wisdom,<br /><em>beyond words.</em></h1>
        <p className="hero-description">Bring a modern question to an ancient text. Read the passage it leads to, then explore what it could mean for you.</p>
        <form className="hero-search" onSubmit={event => { event.preventDefault(); navigate(askLink(), { state: { question: question.trim() } }) }}>
          <Search size={20} aria-hidden="true" />
          <input aria-label="Your question" placeholder="What’s on your mind?" value={question} onChange={event => setQuestion(event.target.value)} maxLength={1800} />
          <button aria-label="Explore this question" className="hero-go" type="submit"><ArrowRight size={21} /><span>Explore</span></button>
        </form>
        <div className="hero-actions"><Link to="/explore" className="btn primary">Start exploring <ArrowUpRight size={16} /></Link><Link to="/library" className="text-btn">Browse the library <ArrowRight size={15} /></Link></div>
      </div>
      <figure className="hero-art">
        <div className="art-view"><img src="/shitao.jpg" alt="Aged ink painting of a winding path through a mountain landscape" fetchPriority="high" /></div>
        <figcaption><span>Shitao, <em>Landscape Painted on the Double Ninth Festival</em></span><a href="https://www.metmuseum.org/art/collection/search/49183" target="_blank" rel="noreferrer" aria-label="View the original painting at The Met">1705 <ArrowUpRight size={13} /></a></figcaption>
      </figure>
    </Fade>
    <div className="home-index"><span>ANCIENT WISDOM. MODERN UNDERSTANDING.</span><a href="#collection">THE COLLECTION <ArrowDown size={13} /></a></div>
    <section id="collection" className="home-section">
      <div className="section-heading"><div><p className="eyebrow">THE LIBRARY</p><h2>Begin with a text.</h2></div><Link className="text-btn" to="/library">View the collection <ArrowUpRight size={16} /></Link></div>
      <div className="home-books">{books.slice(0, 3).map(book => <BookCard key={book.slug} book={book} compact />)}</div>
      {!books.length && <Link className="btn secondary" to="/library">Open the library <ArrowRight size={15} /></Link>}
    </section>
    <section className="home-section home-method" id="method">
      <div className="section-heading"><div><p className="eyebrow">HOW IT WORKS</p><h2>From question<br />to passage.</h2></div><p>Ask about any book. When a library passage informs the answer, you can open the edition and read it for yourself.</p></div>
      <div className="method-grid">
        <div><Compass size={23} /><h3>Ask a question</h3><p>Start with a dilemma, a philosophical idea, or a verse you already know.</p></div>
        <div><BookOpen size={23} /><h3>Read the passage</h3><p>Explore relevant excerpts with their translators, chapter and verse references, and source links.</p></div>
        <div><MoveDownRight size={23} /><h3>Consider an interpretation</h3><p>When available, AI adds a separate interpretation grounded in the displayed passages.</p></div>
      </div>
    </section>
  </main>
}
