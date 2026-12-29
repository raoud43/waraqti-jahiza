import React from 'react'

// Animated illustration: handwritten English page -> scanning line ->
// heading/line/paragraph labels appear -> formatted document + summary + chart.
// Pure SVG/CSS, respects prefers-reduced-motion.
const squiggle = (x, y, w) =>
  `M${x} ${y} q ${w * .12} -7 ${w * .24} 0 t ${w * .24} 0 t ${w * .24} 0 t ${w * .24} 0`

export default function ProcessVisual() {
  const steps = ['صوّر الصفحة', 'نسمّي العناوين والأسطر والفقرات', 'نقرأ خط اليد', 'مستند منسّق وملخص']
  const ink = '#4A4E7A'
  return (
    <div className="process">
      <svg viewBox="0 0 640 300" className="process-svg" role="img"
        aria-label="كيف تتم قراءة الصفحة: مسح، وسوم على العنوان والأسطر والفقرة، ثم مستند منسّق وملخص ورسم بياني">
        {/* handwritten page */}
        <g className="pv-paper">
          <rect x="56" y="26" width="236" height="248" rx="14" fill="#fff" />
          {/* heading handwriting */}
          <path d={squiggle(84, 66, 150)} fill="none" stroke={ink} strokeWidth="4.5" strokeLinecap="round" />
          {/* lines */}
          {[0, 1].map(i => (
            <path key={i} d={squiggle(84, 106 + i * 30, 182 - i * 34)} fill="none"
              stroke={ink} strokeWidth="3.2" strokeLinecap="round" opacity=".85" />
          ))}
          {/* paragraph */}
          {[0, 1, 2].map(i => (
            <path key={i} d={squiggle(84, 182 + i * 28, 186 - (i === 2 ? 70 : 0))} fill="none"
              stroke={ink} strokeWidth="3.2" strokeLinecap="round" opacity=".85" />
          ))}
          {/* detected label boxes */}
          <g className="pv-box" style={{ animationDelay: '1s' }}>
            <rect x="76" y="46" width="168" height="34" rx="8" fill="none" stroke="#FFB020" strokeWidth="3" />
            <rect x="76" y="30" width="52" height="18" rx="6" fill="#FFB020" />
            <text x="102" y="44" textAnchor="middle" fontSize="12.5" fontWeight="bold" fill="#fff">عنوان</text>
          </g>
          {[0, 1].map(i => (
            <g key={i} className="pv-box" style={{ animationDelay: `${1.25 + i * .25}s` }}>
              <rect x="76" y={90 + i * 30} width={198 - i * 34} height="26" rx="8" fill="none" stroke="#7C5CFC" strokeWidth="3" />
              <rect x="76" y={76 + i * 30} width="40" height="17" rx="6" fill="#7C5CFC" />
              <text x="96" y={89 + i * 30} textAnchor="middle" fontSize="12" fontWeight="bold" fill="#fff">سطر</text>
            </g>
          ))}
          <g className="pv-box" style={{ animationDelay: '1.85s' }}>
            <rect x="76" y="164" width="202" height="96" rx="8" fill="none" stroke="#00B894" strokeWidth="3" />
            <rect x="76" y="148" width="46" height="17" rx="6" fill="#00B894" />
            <text x="99" y="161" textAnchor="middle" fontSize="12" fontWeight="bold" fill="#fff">فقرة</text>
          </g>
          {/* scanning line */}
          <rect x="56" y="26" width="236" height="5" rx="2.5" fill="#00A8E8" className="pv-scan" />
        </g>

        {/* arrow */}
        <path d="M318 150h44m0 0l-12-12m12 12l-12 12" stroke="#fff" strokeWidth="5" fill="none"
          strokeLinecap="round" className="pv-box" style={{ animationDelay: '2.3s' }} />

        {/* formatted document */}
        <g className="pv-box" style={{ animationDelay: '2.5s' }}>
          <rect x="392" y="36" width="200" height="108" rx="14" fill="#fff" opacity=".97" />
          <rect x="412" y="54" width="104" height="14" rx="7" fill="#FFB020" />
          {[0, 1, 2].map(i => (
            <rect key={i} x="412" y={82 + i * 20} width={160 - (i === 2 ? 52 : 0)} height="10" rx="5" fill="#D9D4F5" />
          ))}
        </g>
        {/* summary card */}
        <g className="pv-box" style={{ animationDelay: '2.85s' }}>
          <rect x="392" y="158" width="200" height="52" rx="14" fill="#fff" opacity=".97" />
          <circle cx="424" cy="184" r="13" fill="#00B894" />
          <path d="M418 184l4.5 4.5 8-9" stroke="#fff" strokeWidth="3.2" fill="none" strokeLinecap="round" />
          <rect x="448" y="170" width="76" height="11" rx="5" fill="#00B894" />
          <rect x="448" y="189" width="118" height="10" rx="5" fill="#CDEEE4" />
        </g>
        {/* chart card */}
        <g className="pv-box" style={{ animationDelay: '3.15s' }}>
          <rect x="392" y="222" width="200" height="56" rx="14" fill="#fff" opacity=".97" />
          {[30, 18, 40, 24].map((h, i) => (
            <rect key={i} x={424 + i * 40} y={268 - h} width="23" height={h} rx="6"
              fill={['#7C5CFC', '#FF6B9D', '#00B894', '#FFB020'][i]} className="pv-bar"
              style={{ animationDelay: `${3.25 + i * .15}s` }} />
          ))}
        </g>
      </svg>
      <ol className="process-steps">
        {steps.map((s, i) => <li key={i}><span>{i + 1}</span>{s}</li>)}
      </ol>
    </div>
  )
}
