import React, { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import ProcessVisual from './ProcessVisual.jsx'
import IdeaSection from './IdeaSection.jsx'

const LABEL_AR = { heading: 'عنوان', line: 'سطر', paragraph: 'فقرة' }
const LABEL_COLOR = { heading: '#FFB020', line: '#7C5CFC', paragraph: '#00B894' }
const pct = v => (v == null ? '' : `${Math.round(v <= 1 ? v * 100 : v)}٪`)

/* ---------- chart: inline SVG, only when the backend found numbers ---------- */
function Chart({ chart, chartReason }) {
  if (!chart) return <p className="reason">{chartReason || 'لا أرقام في الصفحة، فلا حاجة لرسم بياني.'}</p>
  const labels = chart.labels || [], values = chart.values || []
  const cols = ['#7C5CFC', '#00B894', '#FFB020', '#FF6B9D', '#00A8E8', '#FF8A5B']
  return (
    <div className="chart">
      {chart.title && <h3 className="chart-title" dir="auto">{chart.title}</h3>}
      {chart.type === 'kpi' && (
        <div className="kpi-grid">
          {values.map((v, i) => (
            <div key={i} className="kpi" style={{ borderTopColor: cols[i % cols.length] }}>
              <div className="kpi-value">{v}</div>
              <div className="kpi-label" dir="auto">{labels[i] || ''}</div>
            </div>
          ))}
        </div>
      )}
      {(chart.type === 'bar' || chart.type === 'line') && (() => {
        const max = Math.max(...values, 1), W = 560, H = 230, bw = W / Math.max(values.length, 1)
        const y = v => H - (H - 24) * v / max
        return (
          <svg viewBox={`0 0 ${W} ${H + 46}`} className="svg" role="img" aria-label={chart.title || 'رسم بياني'}>
            <line x1="0" y1={H} x2={W} y2={H} stroke="#ECEAF7" strokeWidth="2" />
            {chart.type === 'bar'
              ? values.map((v, j) => (
                <g key={j}>
                  <rect x={j * bw + 10} y={y(v)} width={Math.max(bw - 20, 8)} height={H - y(v)} rx="8" fill={cols[j % cols.length]} />
                  <text x={j * bw + bw / 2} y={y(v) - 8} textAnchor="middle" fontWeight="bold" fill="#232946">{v}</text>
                  <text x={j * bw + bw / 2} y={H + 24} textAnchor="middle" fontSize="12.5" fill="#6B7194">{labels[j] || ''}</text>
                </g>
              ))
              : <>
                <polyline points={values.map((v, j) => `${j * bw + bw / 2},${y(v)}`).join(' ')}
                  fill="none" stroke="#7C5CFC" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
                {values.map((v, j) => (
                  <g key={j}>
                    <circle cx={j * bw + bw / 2} cy={y(v)} r="5.5" fill="#00B894" stroke="#fff" strokeWidth="2" />
                    <text x={j * bw + bw / 2} y={y(v) - 12} textAnchor="middle" fontWeight="bold" fill="#232946">{v}</text>
                    <text x={j * bw + bw / 2} y={H + 24} textAnchor="middle" fontSize="12.5" fill="#6B7194">{labels[j] || ''}</text>
                  </g>
                ))}
              </>}
          </svg>
        )
      })()}
      {chart.type === 'pie' && (() => {
        const total = values.reduce((a, v) => a + v, 0) || 1
        let a0 = -Math.PI / 2
        const slices = values.map((v, j) => {
          const a1 = a0 + 2 * Math.PI * v / total
          const x0 = 140 + 105 * Math.cos(a0), y0 = 140 + 105 * Math.sin(a0)
          const x1 = 140 + 105 * Math.cos(a1), y1 = 140 + 105 * Math.sin(a1)
          const path = values.length === 1
            ? null
            : `M140 140 L${x0} ${y0} A105 105 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1} ${y1} Z`
          a0 = a1
          return path
            ? <path key={j} d={path} fill={cols[j % cols.length]} stroke="#fff" strokeWidth="2.5" />
            : <circle key={j} cx="140" cy="140" r="105" fill={cols[0]} />
        })
        return (
          <svg viewBox="0 0 560 280" className="svg" role="img" aria-label={chart.title || 'رسم دائري'}>
            {slices}
            {values.map((v, j) => (
              <g key={j}>
                <rect x="292" y={42 + j * 34} width="15" height="15" rx="4" fill={cols[j % cols.length]} />
                <text x="318" y={55 + j * 34} fontSize="15" fill="#232946">
                  {labels[j] || ''}: {v} ({Math.round(v / total * 100)}٪)
                </text>
              </g>
            ))}
          </svg>
        )
      })()}
      {(chart.reason || chartReason) && <p className="reason">{chart.reason || chartReason}</p>}
    </div>
  )
}

/* ---------- simple Markdown rendering for the formatted document ---------- */
function DocumentView({ md }) {
  const blocks = (md || '').split(/\n{2,}/).map(b => b.trim()).filter(Boolean)
  if (!blocks.length) return <p className="reason">لا نص مقروء في هذه الصفحة.</p>
  return (
    <div className="doc" dir="ltr">
      {blocks.map((b, i) => {
        const lines = b.split('\n').map(l => l.trim()).filter(Boolean)
        if (lines.every(l => /^[-*•]\s/.test(l)))
          return <ul key={i}>{lines.map((l, j) => <li key={j}>{l.replace(/^[-*•]\s/, '')}</li>)}</ul>
        const h = b.match(/^(#{1,3})\s+(.*)$/s)
        if (h && lines.length === 1) {
          const Tag = `h${h[1].length + 2}` // # -> h3 inside the card
          return <Tag key={i}>{h[2]}</Tag>
        }
        return <p key={i}>{lines.map(l => l.replace(/^#{1,3}\s+/, '')).join(' ')}</p>
      })}
    </div>
  )
}

function download(name, text, type) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}

function useReveal() {
  const ref = useRef(null)
  useEffect(() => {
    const els = ref.current?.querySelectorAll('.reveal') || []
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('shown'); io.unobserve(e.target) }
    }), { threshold: .15 })
    els.forEach(el => io.observe(el))
    return () => io.disconnect()
  }, [])
  return ref
}

function Landing({ onTry }) {
  const ref = useReveal()
  return (
    <div ref={ref} className="landing">
      <section className="story reveal">
        <h2>المشكلة: ملاحظاتك حبيسة الورق</h2>
        <p>صفحة مكتوبة بخط اليد في محاضرة أو اجتماع… لكي تستخدمها لاحقًا عليك إعادة كتابتها
          حرفًا حرفًا، أو تظل صورة في جوالك لا تبحث فيها ولا تنسخ منها ولا تلخّصها.</p>
      </section>
      <section className="story reveal">
        <span className="stamp ok">جاهزة</span>
        <h2>الفكرة: صوّر الصفحة، واستلم مستندًا</h2>
        <p>نماذج رؤية حاسوبية تسمّي كل جزء في الصفحة — هذا عنوان، وهذا سطر، وهذه فقرة —
          ثم تقرأ خط اليد الإنجليزي وتعيد بناء الصفحة مستندًا رقميًا منسّقًا، مع ملخص قصير،
          ورسم بياني فقط إن وُجدت أرقام تستحق الرسم.</p>
      </section>
      <section className="story reveal">
        <h2>ماذا تستلم؟</h2>
        <div className="grid">
          <div className="field"><div className="q">صفحة موسومة</div>
            صورتك نفسها بمربعات ملونة حول العناوين والأسطر والفقرات، مع نسبة ثقة النموذج بكل وسم.</div>
          <div className="field"><div className="q">مستند منسّق</div>
            النص المقروء بعناوينه وفقراته، قابل للتحرير والنسخ والتنزيل بصيغتي Markdown ونص عادي.</div>
          <div className="field"><div className="q">ملخص ورسم عند الحاجة</div>
            ملخص سريع لمحتوى الصفحة، ورسم بياني يختاره النظام حسب نوع الأرقام — أو جملة تشرح لماذا لا رسم.</div>
        </div>
      </section>
      <section className="story reveal">
        <h2>العملية خطوة بخطوة</h2>
        <ol className="pipeline">
          <li><b>صوّر أو ارفع</b> — صورة صفحة بخط يد إنجليزي، أو ملف PDF.</li>
          <li><b>بوابة تصنيف</b> — نتأكد أولًا أن الصورة صفحة مكتوبة فعلًا، لا صورة عشوائية.</li>
          <li><b>توسيم الأجزاء</b> — نموذج كشف يرسم المربعات: عنوان / سطر / فقرة.</li>
          <li><b>قراءة خط اليد</b> — نموذج TrOCR يحوّل كل جزء إلى نص مطبوع.</li>
          <li><b>مستند وملخص ورسم</b> — تنسيق حسب الوسوم، وملخص، ورسم إن وُجدت أرقام.</li>
        </ol>
      </section>
      <section className="story reveal">
        <h2>النطاق والحدود… بصدق</h2>
        <p><b>خط يد إنجليزي حاليًا</b> — هذا نطاق المشروع الآن. خط اليد العربي عمل مستقبلي
          يحتاج بيانات ونموذجًا عربيًا. والخط المزدحم جدًا أو الصورة المائلة والمظلمة قد تخفض
          دقة القراءة، لذلك المستند قابل للتحرير: راجعه وصحّح ما يحتاج تصحيحًا.</p>
      </section>
      <section className="story cta reveal">
        <h2>صفحتك القادمة… مستند جاهز؟</h2>
        <button className="go" onClick={onTry}>جرّب قراءة صفحة الآن</button>
      </section>
    </div>
  )
}

function App() {
  const [view, setView] = useState('app')
  const [files, setFiles] = useState([])
  const [drag, setDrag] = useState(false)
  const [busy, setBusy] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [result, setResult] = useState(null)
  const [page, setPage] = useState(0)
  const [error, setError] = useState('')
  const [docText, setDocText] = useState('')
  const [editing, setEditing] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!busy) return
    setElapsed(0)
    const t = setInterval(() => setElapsed(s => s + 1), 1000)
    return () => clearInterval(t)
  }, [busy])

  const addFiles = list => setFiles(prev => [...prev, ...[...list]])

  async function read() {
    if (!files.length) { setError('اختر صورة صفحة أولًا، أو صوّرها بالكاميرا.'); return }
    setBusy(true); setError(''); setResult(null); setCopied(false)
    const fd = new FormData()
    files.forEach(f => fd.append('files', f))
    try {
      const r = await fetch('/api/read', { method: 'POST', body: fd })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.detail || d.message || 'حدث خطأ أثناء القراءة، حاول مرة أخرى.')
      setResult(d); setPage(0)
      setDocText(d.document_md || d.pages?.[0]?.document_md || '')
      setEditing(false)
    } catch (e) { setError(String(e.message || e)) }
    setBusy(false)
  }

  const pages = result?.pages || []
  const cur = pages[Math.min(page, Math.max(pages.length - 1, 0))] || {}
  const summary = result?.summary || cur.summary || ''
  const chart = result?.chart ?? cur.chart ?? null
  const chartReason = result?.chart_reason || cur.chart_reason || ''
  const scrollToTool = () => document.getElementById('tool')?.scrollIntoView({ behavior: 'smooth' })

  return (
    <div className="wrap">
      <div className="topbar">
        <div className="brand"><span className="brand-mark">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 3h9l4 4v14H6z" /><path d="M9 12l2 2 4-4" /></svg>
        </span>ورقتي جاهزة؟</div>
        <nav className="topnav">
          <button className={view === 'app' ? 'navlink active' : 'navlink'} onClick={() => setView('app')}>الأداة</button>
          <button className={view === 'idea' ? 'navlink active' : 'navlink'} onClick={() => setView('idea')}>كيف تعمل؟ / الفكرة</button>
        </nav>
      </div>

      <header className="hero">
        <div className="blob b1" /><div className="blob b2" /><div className="blob b3" />
        <div className="hero-grid">
          <div className="hero-overlay">
            <span className="scope-badge">خط يد إنجليزي حاليًا</span>
            <h1>ورقتي جاهزة؟</h1>
            <p>صوّر صفحة مكتوبة بخط اليد بالإنجليزية، فتسمّي نماذج الرؤية الحاسوبية كل عنوان
              وسطر وفقرة فيها، وتحوّلها إلى مستند رقمي منسّق مع ملخص — ورسم بياني فقط إن وُجدت أرقام.</p>
            <div className="hero-actions">
              <button className="hero-cta" onClick={() => { setView('app'); setTimeout(scrollToTool, 60) }}>اقرأ صفحتي</button>
              <button className="hero-cta ghost" onClick={() => setView('idea')}>كيف تعمل؟</button>
            </div>
          </div>
          <div className="process-wrap">
            <ProcessVisual />
            <span className="float-chip fc1">عنوان</span>
            <span className="float-chip fc2">فقرة</span>
            <span className="float-chip fc3">ملخص جاهز</span>
          </div>
        </div>
        <div className="scroll-cue">مرّر لاكتشاف القصة<span>⌄</span></div>
      </header>

      {view === 'idea' ? <IdeaSection /> : <>
        <section className="card upload" id="tool">
          <h2>اقرأ صفحة بخط اليد</h2>
          <p className="tool-note">خط يد إنجليزي حاليًا — صورة واضحة بإضاءة جيدة تعطي قراءة أدق.</p>
          <label className={drag ? 'drop drag' : 'drop'}
            onDragOver={e => { e.preventDefault(); setDrag(true) }}
            onDragLeave={() => setDrag(false)}
            onDrop={e => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files) }}>
            <input type="file" multiple accept="image/*,.pdf" hidden
              onChange={e => { addFiles(e.target.files); e.target.value = '' }} />
            <span className="drop-icon">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 16V4m0 0l-5 5m5-5l5 5" /><path d="M4 20h16" /></svg>
            </span>
            <span>اسحب صورة الصفحة أو ملف PDF هنا، أو اضغط للاختيار</span>
          </label>
          <div className="upload-actions">
            <label className="ghost-btn">
              <input type="file" accept="image/*" capture="environment" hidden
                onChange={e => { addFiles(e.target.files); e.target.value = '' }} />
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
              صوّر بالكاميرا
            </label>
            {files.length > 0 && (
              <span className="file-chips">
                {files.map((f, i) => (
                  <span key={i} className="file-chip" dir="auto">{f.name}
                    <button aria-label={`إزالة ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}>×</button>
                  </span>
                ))}
              </span>
            )}
          </div>
          <button className="go" disabled={busy} onClick={read}>
            {busy && <span className="spinner" />}{busy ? 'جارٍ قراءة الصفحة…' : 'اقرأ الصفحة'}
          </button>
          {busy && <p className="reason">الخادم المجاني قد يكون بطيئًا خصوصًا في أول تشغيل — القراءة قد تأخذ دقيقة أو أكثر. ({elapsed} ثانية)</p>}
          {error && <p className="alert">{error}</p>}
          <div className="legend">
            {Object.entries(LABEL_AR).map(([k, ar]) => (
              <span key={k}><i style={{ background: LABEL_COLOR[k] }} />{ar}</span>
            ))}
          </div>
        </section>

        {busy && <section className="card"><div className="skeleton" /><div className="skeleton" /></section>}
        {!result && !busy && (
          <section className="card empty">
            <svg width="54" height="54" viewBox="0 0 24 24" fill="none" stroke="#7C5CFC" strokeWidth="1.6" strokeLinecap="round"><path d="M6 3h9l4 4v14H6z" /><path d="M9 11h7M9 15h5" /></svg>
            <div>ارفع صفحة بخط يد إنجليزي، وستظهر هنا الصفحة الموسومة والمستند المنسّق والملخص</div>
          </section>
        )}

        {result && <>
          {result.message && <section className="card"><p className="notice">{result.message}</p></section>}

          {summary && (
            <section className="card summary-card">
              <h2>الملخص</h2>
              <p dir="auto">{summary}</p>
            </section>
          )}

          <section className="card">
            <div className="card-head">
              <h2>المستند المنسّق</h2>
              <div className="toolbar">
                <button className="ghost-btn" onClick={() => setEditing(!editing)}>
                  {editing ? 'عرض منسّق' : 'تحرير النص'}
                </button>
                <button className="ghost-btn" onClick={async () => {
                  await navigator.clipboard.writeText(docText).catch(() => {})
                  setCopied(true); setTimeout(() => setCopied(false), 2000)
                }}>{copied ? 'تم النسخ' : 'نسخ'}</button>
                <button className="ghost-btn" onClick={() => download('document.md', docText, 'text/markdown')}>تنزيل .md</button>
                <button className="ghost-btn" onClick={() =>
                  download('document.txt', docText.replace(/^#{1,6}\s+/gm, ''), 'text/plain')}>تنزيل .txt</button>
              </div>
            </div>
            {editing
              ? <textarea className="doc-edit" dir="ltr" value={docText} onChange={e => setDocText(e.target.value)} />
              : <DocumentView md={docText} />}
          </section>

          <section className="card">
            <h2>الرسم البياني</h2>
            <Chart chart={chart} chartReason={chartReason} />
          </section>

          <section className="card">
            <div className="card-head">
              <h2>الصفحة الموسومة</h2>
              {pages.length > 1 && (
                <div className="pager">
                  <button onClick={() => setPage(Math.max(page - 1, 0))}>السابقة</button>
                  <span>صفحة {page + 1} من {pages.length}</span>
                  <button onClick={() => setPage(Math.min(page + 1, pages.length - 1))}>التالية</button>
                </div>
              )}
            </div>
            {cur.gate?.rejected
              ? <div className="gate-card">
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16.5v.5" /></svg>
                  <div>
                    <b>لم نتعرّف على هذه الصورة كصفحة مكتوبة</b>
                    <p>{cur.gate.message || 'جرّب صورة أوضح لصفحة بخط يد إنجليزي، بإضاءة جيدة ودون ميلان.'}</p>
                  </div>
                </div>
              : cur.annotated
                ? <img className="page" src={cur.annotated} alt="الصفحة مع مربعات العناوين والأسطر والفقرات" />
                : <p className="reason">لا صورة موسومة لهذه الصفحة.</p>}
            {cur.regions?.length > 0 && (
              <>
                <h3 className="regions-title">الأجزاء المكتشفة في هذه الصفحة</h3>
                <div className="regions">
                  {cur.regions.map((r, i) => (
                    <div key={i} className="region" style={{ borderInlineStartColor: LABEL_COLOR[r.label] || '#7C5CFC' }}>
                      <span className="chip" style={{ background: `${LABEL_COLOR[r.label] || '#7C5CFC'}22`, color: '#232946' }}>
                        {LABEL_AR[r.label] || r.label}{r.confidence != null ? ` · ${pct(r.confidence)}` : ''}
                      </span>
                      <span className="region-text" dir="ltr">{r.text || ''}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>
        </>}

        <Landing onTry={scrollToTool} />
      </>}
      <footer>نموذج أولي لمشروع مقرر SDA-AIE-212 — خط يد إنجليزي حاليًا، والخط العربي عمل مستقبلي.</footer>
    </div>
  )
}

createRoot(document.getElementById('root')).render(<App />)
