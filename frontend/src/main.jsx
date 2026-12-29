import React, { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import ProcessVisual from './ProcessVisual.jsx'
import IdeaSection from './IdeaSection.jsx'

const esc = s => s || ''

function Charts({ charts }) {
  if (!charts || !charts.length)
    return <p className="reason">لم نجد أرقامًا أو فئات، فلا حاجة لرسم بياني.</p>
  return charts.map((c, i) => (
    <div key={i} className="chart">
      <p className="reason">{c.reason}</p>
      {c.type === 'completeness' && (() => {
        const t = Math.max(c.filled + c.missing, 1), p = Math.round(c.filled / t * 100)
        return <svg viewBox="0 0 520 80" className="svg">
          <rect x="10" y="18" width="500" height="28" rx="14" fill="#FFE3EC" />
          <rect x="10" y="18" width={500 * p / 100} height="28" rx="14" fill="#00B894" />
          <text x="260" y="70" textAnchor="middle">مكتمل {p}% — معبأة {c.filled} من {t}، ناقصة {c.missing}</text>
        </svg>
      })()}
      {(c.type === 'bar' || c.type === 'line') && (() => {
        const max = Math.max(...c.data.map(d => d.value), 1), W = 520, H = 230, bw = W / c.data.length
        return <svg viewBox={`0 0 ${W} ${H + 44}`} className="svg">
          {c.type === 'bar' ? c.data.map((d, j) => {
            const bh = H * d.value / max
            return <g key={j}>
              <rect x={j * bw + 8} y={H - bh} width={bw - 16} height={bh} rx="7" fill="#7C5CFC" />
              <text x={j * bw + bw / 2} y={H - bh - 7} textAnchor="middle" fontWeight="bold">{d.value}</text>
              <text x={j * bw + bw / 2} y={H + 22} textAnchor="middle" fontSize="12">{d.label}</text>
            </g>
          }) : <>
            <polyline points={c.data.map((d, j) => `${j * bw + bw / 2},${H - H * d.value / max}`).join(' ')}
              fill="none" stroke="#7C5CFC" strokeWidth="3" />
            {c.data.map((d, j) => <g key={j}>
              <circle cx={j * bw + bw / 2} cy={H - H * d.value / max} r="5" fill="#00B894" />
              <text x={j * bw + bw / 2} y={H + 22} textAnchor="middle" fontSize="12">{d.label}</text>
            </g>)}
          </>}
        </svg>
      })()}
      {c.type === 'doughnut' && (() => {
        const total = c.data.reduce((a, d) => a + d.value, 0) || 1
        const cols = ['#7C5CFC', '#00B894', '#FFB020', '#FF6B9D', '#00A8E8', '#FF8A5B']
        let a0 = -Math.PI / 2
        const slices = c.data.map((d, j) => {
          const a1 = a0 + 2 * Math.PI * d.value / total
          const x0 = 130 + 100 * Math.cos(a0), y0 = 130 + 100 * Math.sin(a0)
          const x1 = 130 + 100 * Math.cos(a1), y1 = 130 + 100 * Math.sin(a1)
          const path = `M130 130 L${x0} ${y0} A100 100 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1} ${y1} Z`
          a0 = a1
          return <path key={j} d={path} fill={cols[j % 6]} />
        })
        return <svg viewBox="0 0 520 260" className="svg">{slices}
          <circle cx="130" cy="130" r="55" fill="#FFF9EE" />
          {c.data.map((d, j) => <text key={j} x="260" y={52 + j * 30} fill={cols[j % 6]}>■ {d.label}: {d.value}</text>)}
        </svg>
      })()}
    </div>
  ))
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
  return <div ref={ref} className="landing">
    <section className="story reveal">
      <span className="stamp bad">ناقص</span>
      <h2>المشكلة: أوراق ناقصة تضيع وقتك</h2>
      <p>توقيع منسي. تاريخ فارغ. مبلغ لم يُكتب. النموذج يعود إليك بعد أيام،
        وتبدأ الرحلة من جديد. خانة واحدة صغيرة توقف معاملة كاملة.</p>
    </section>
    <section className="story reveal">
      <span className="stamp ok">جاهزة ✓</span>
      <h2>الفكرة: افحص الورقة قبل أن ترسلها</h2>
      <p>صوّر النموذج أو ارفع ملف PDF، فيرسم الذكاء الاصطناعي مربعات ملونة حول كل خانة،
        يقرأ ما كُتب فيها، ويعلّم الناقص بالأحمر — ثم يحوّل البيانات إلى بطاقات ورسم بياني
        تفهمه في ثوانٍ.</p>
    </section>
    <section className="story reveal">
      <h2>ثلاثة أوضاع، مساعد واحد</h2>
      <div className="grid">
        <div className="field"><div className="q">فحص نموذج ورقي</div>
          خانات وإجابات ومربعات وتنبيه بالناقص، لصفحات متعددة دفعة واحدة.</div>
        <div className="field"><div className="q">مستند عربي وخط يد عربي</div>
          نموذج ATHR-OCR-v1 يحوّل العربي المطبوع والمخطوط إلى نص منظم.</div>
        <div className="field"><div className="q">خط يد إنجليزي</div>
          TrOCR يحوّل الملاحظات المكتوبة بخط اليد إلى نص مطبوع قابل للنسخ.</div>
      </div>
    </section>
    <section className="story reveal">
      <h2>العملية خطوة بخطوة</h2>
      <ol className="pipeline">
        <li><b>ارفع الورقة</b> — صورة أو PDF متعدد الصفحات.</li>
        <li><b>النموذج يحدد الخانات</b> — YOLO يرسم المربعات على المستند نفسه.</li>
        <li><b>نقرأ ونطابق</b> — كل خانة بإجابتها، والناقص يُعلَّم بالأحمر.</li>
        <li><b>إنفوجرافيك ورسم</b> — بطاقات ورسم يختاره النظام حسب نوع بياناتك.</li>
      </ol>
    </section>
    <section className="story reveal">
      <h2>النماذج والبيانات… والحدود بصدق</h2>
      <p>YOLO11n مضبوط على FUNSD، وATHR-OCR-v1 للعربي، وTrOCR لخط اليد.
        بيانات التدريب صغيرة وإنجليزية، والتدريب قصير على CPU — أرقامنا الحقيقية
        موثقة في README، لا أرقام مبالغ فيها.</p>
    </section>
    <section className="story cta reveal">
      <h2>ورقتك القادمة… جاهزة من أول مرة؟</h2>
      <button className="go" onClick={onTry}>جرّب المساعد الآن</button>
    </section>
  </div>
}

function App() {
  const [mode, setMode] = useState('form')
  const [view, setView] = useState('app')
  const [files, setFiles] = useState([])
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [page, setPage] = useState(0)
  const [error, setError] = useState('')

  async function analyze() {
    if (!files.length) { setError('اختر ملفًا أولًا'); return }
    setBusy(true); setError(''); setResult(null)
    const fd = new FormData()
    files.forEach(f => fd.append('files', f))
    const url = mode === 'form' ? '/api/analyze' : mode === 'athr' ? '/api/athr' : '/api/handwriting'
    try {
      const r = await fetch(url, { method: 'POST', body: fd })
      const d = await r.json()
      if (!r.ok) throw new Error(d.detail || 'حدث خطأ')
      setResult(d); setPage(0)
    } catch (e) { setError(String(e.message || e)) }
    setBusy(false)
  }

  return <div className="wrap">
    <div className="topbar">
      <div className="brand"><span className="brand-mark">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 3h9l4 4v14H6z"/><path d="M9 12l2 2 4-4"/></svg>
      </span>ورقتي جاهزة؟</div>
      <nav className="topnav">
        <button className={view === 'app' ? 'navlink active' : 'navlink'} onClick={() => setView('app')}>المساعد</button>
        <button className={view === 'idea' ? 'navlink active' : 'navlink'} onClick={() => setView('idea')}>كيف تعمل؟ / الفكرة</button>
      </nav>
    </div>
    <header className="hero">
      <div className="blob b1" /><div className="blob b2" /><div className="blob b3" />
      <div className="hero-grid">
        <div className="hero-overlay">
          <h1>ورقتي جاهزة؟</h1>
          <p>مساعد مكتبي ذكي يفهم المستندات من الصور: يكتشف الخانات الناقصة، يحوّل خط اليد والعربي إلى نص منظم، ويرسم البيانات إن احتاجت رسمًا.</p>
          <button className="hero-cta" onClick={() => setView('idea')}>كيف تعمل؟ اكتشف الفكرة</button>
        </div>
        <div className="process-wrap">
          <ProcessVisual />
          <span className="float-chip fc1">الاسم: سارة ✓</span>
          <span className="float-chip fc2">التوقيع: ناقص</span>
          <span className="float-chip fc3">المبلغ: ٣١٣٠</span>
        </div>
      </div>
      <div className="scroll-cue">مرّر لاكتشاف القصة<span>⌄</span></div>
    </header>

    {view === 'idea' ? <IdeaSection /> : <>
    <div className="tabs">
      {[['form', 'فحص نموذج ورقي'], ['athr', 'مستند عربي / خط يد عربي'], ['hand', 'خط يد إنجليزي إلى نص']].map(([m, label]) =>
        <button key={m} className={mode === m ? 'tab active' : 'tab'}
          onClick={() => { setMode(m); setResult(null) }}>{label}</button>)}
    </div>

    <section className="card upload">
      <label className="drop">
        <input type="file" multiple accept="image/*,.pdf" hidden
          onChange={e => setFiles([...e.target.files])} />
        <span className="drop-icon"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 16V4m0 0l-5 5m5-5l5 5"/><path d="M4 20h16"/></svg></span>
        <span>{files.length ? files.map(f => f.name).join('، ') : 'اسحب صورة أو PDF متعدد الصفحات، أو اضغط للاختيار'}</span>
      </label>
      <button className="go" disabled={busy} onClick={analyze}>
        {busy && <span className="spinner" />}{busy ? 'جارٍ التحليل…' : 'حلّل المستند'}</button>
      {error && <p className="alert">{error}</p>}
      <div className="legend">
        <span><i style={{ background: '#FFB020' }} />عنوان</span>
        <span><i style={{ background: '#7C5CFC' }} />خانة</span>
        <span><i style={{ background: '#00B894' }} />إجابة</span>
        <span><i style={{ background: '#FF3B5C' }} />خانة ناقصة</span>
      </div>
    </section>

    {busy && <section className="card"><div className="skeleton" /><div className="skeleton" /></section>}
    {!result && !busy && <section className="card empty">
      <svg width="54" height="54" viewBox="0 0 24 24" fill="none" stroke="#7C5CFC" strokeWidth="1.6" strokeLinecap="round"><path d="M6 3h9l4 4v14H6z"/><path d="M9 11h7M9 15h5"/></svg>
      <div>ارفع مستندك وستظهر هنا الخانات والرسوم والتنبيهات</div>
    </section>}
    {result && mode === 'form' && <>
      <section className="card"><h2>الملخص والرسوم</h2><Charts charts={result.charts} /></section>
      <section className="card">
        <div className="pager">
          <button onClick={() => setPage(Math.max(page - 1, 0))}>السابقة</button>
          <span>صفحة {page + 1} من {result.pages.length}</span>
          <button onClick={() => setPage(Math.min(page + 1, result.pages.length - 1))}>التالية</button>
        </div>
        <img className="page" src={result.pages[page].annotated} alt="المستند مع المربعات" />
      </section>
      <section className="card"><h2>الخانات المستخرجة</h2>
        <div className="grid">
          {result.fields.map((f, i) =>
            <div key={i} className={f.missing ? 'field missing' : 'field'}>
              <div className="q">{esc(f.question) || '(خانة)'}</div>
              {f.missing
                ? <><span className="chip bad">خانة ناقصة</span><div className="alert">لا إجابة بجانبها</div></>
                : <><span className="chip ok">مكتملة</span><div>{esc(f.answer)}</div></>}
              <small>صفحة {f.page}</small>
            </div>)}
        </div>
      </section>
    </>}

    {result && mode !== 'form' && <>
      <section className="card"><h2>النص المستخرج</h2>
        {result.available === false
          ? <p className="alert">{result.message}</p>
          : <>
            <textarea defaultValue={result.text} id="txt" />
            <button className="go" onClick={() => navigator.clipboard.writeText(document.getElementById('txt').value)}>نسخ النص</button>
          </>}
      </section>
      {result.annotated && <section className="card"><h2>الأسطر المكتشفة</h2>
        <img className="page" src={result.annotated} alt="الأسطر" /></section>}
      <section className="card"><h2>الرسم البياني</h2><Charts charts={result.charts} /></section>
    </>}

    <Landing onTry={() => window.scrollTo({ top: 0, behavior: 'smooth' })} />
    </>}
    <footer>نموذج أولي لمشروع مقرر SDA-AIE-212 — المعالجة محلية، ولا تُرفع مستنداتك لأي خادم خارجي.</footer>
  </div>
}

createRoot(document.getElementById('root')).render(<App />)
