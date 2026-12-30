import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/atkinson-hyperlegible/latin-400.css'
import '@fontsource/atkinson-hyperlegible/latin-700.css'
import '@fontsource/caveat/latin-600.css'
import './styles.css'
import Reader from './Reader.jsx'
import Concepts from './Concepts.jsx'
import Evaluation from './Evaluation.jsx'

const VIEWS = [['read', 'Read a page'], ['concepts', 'Course concepts'], ['evaluation', 'Data and evaluation']]
const fromHash = () => VIEWS.some(([v]) => v === location.hash.slice(1)) ? location.hash.slice(1) : 'read'

function App() {
  const [view, setView] = useState(fromHash)
  const [card, setCard] = useState(null)

  useEffect(() => {
    const onHash = () => setView(fromHash())
    addEventListener('hashchange', onHash)
    fetch('/api/model-card').then(r => r.ok ? r.json() : null).then(setCard).catch(() => {})
    return () => removeEventListener('hashchange', onHash)
  }, [])

  return <>
    <header className="top">
      <a className="brand" href="#read">Nibra</a>
      <nav aria-label="Sections">
        {VIEWS.map(([v, label]) =>
          <a key={v} href={`#${v}`} aria-current={view === v ? 'page' : undefined}>{label}</a>)}
      </nav>
    </header>
    <main>
      {/* the reader stays mounted so a result survives switching tabs */}
      <div hidden={view !== 'read'}><Reader /></div>
      {view === 'concepts' && <Concepts />}
      {view === 'evaluation' && <Evaluation card={card} />}
    </main>
    <footer>
      A prototype for SDA-AIE-212, Computer Vision Systems Development,{' '}
      <a href="https://github.com/SDAIAAcademy">SDAIA Academy</a>. English handwriting only.
    </footer>
  </>
}

createRoot(document.getElementById('root')).render(<App />)
