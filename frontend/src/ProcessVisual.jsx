import React from 'react'

// Animated illustration: paper -> scanning line -> colored boxes on fields
// -> extracted cards + chart. Pure SVG/CSS, respects prefers-reduced-motion.
export default function ProcessVisual() {
  const steps = ['ارفع الورقة', 'النموذج يحدد الخانات', 'نكتشف الناقص', 'إنفوجرافيك ورسم بياني']
  return (
    <div className="process">
      <svg viewBox="0 0 640 300" className="process-svg" role="img"
        aria-label="كيف تتم معالجة الورقة: مسح، مربعات ملونة على الخانات، ثم بطاقات ورسم بياني">
        {/* paper */}
        <g className="pv-paper">
          <rect x="60" y="30" width="230" height="240" rx="14" fill="#fff" />
          <rect x="84" y="54" width="120" height="16" rx="8" fill="#FFB020" className="pv-box" style={{ animationDelay: '.9s' }} />
          {[0, 1, 2, 3].map(i => (
            <g key={i}>
              <rect x="84" y={96 + i * 42} width="82" height="13" rx="6" fill="#D9D4F5" />
              {i !== 2 && <rect x="182" y={96 + i * 42} width="84" height="13" rx="6" fill="#CDEEE4" />}
            </g>
          ))}
          {/* detected boxes */}
          <rect x="78" y="48" width="132" height="28" rx="8" fill="none" stroke="#FFB020" strokeWidth="3" className="pv-box" style={{ animationDelay: '1s' }} />
          {[0, 1, 3].map(i => (
            <g key={i}>
              <rect x="78" y={90 + i * 42} width="94" height="25" rx="8" fill="none" stroke="#7C5CFC" strokeWidth="3" className="pv-box" style={{ animationDelay: `${1.2 + i * .25}s` }} />
              <rect x="176" y={90 + i * 42} width="96" height="25" rx="8" fill="none" stroke="#00B894" strokeWidth="3" className="pv-box" style={{ animationDelay: `${1.35 + i * .25}s` }} />
            </g>
          ))}
          {/* missing field */}
          <rect x="78" y={90 + 2 * 42} width="94" height="25" rx="8" fill="none" stroke="#FF3B5C" strokeWidth="3.5" className="pv-box pv-missing" style={{ animationDelay: '2s' }} />
          <text x="196" y={90 + 2 * 42 + 18} fontSize="15" fill="#FF3B5C" fontWeight="bold" className="pv-box" style={{ animationDelay: '2.2s' }}>ناقصة!</text>
          {/* scanning line */}
          <rect x="60" y="30" width="230" height="5" rx="2.5" fill="#00A8E8" className="pv-scan" />
        </g>

        {/* arrow */}
        <path d="M318 150h44m0 0l-12-12m12 12l-12 12" stroke="#fff" strokeWidth="5" fill="none" strokeLinecap="round" className="pv-box" style={{ animationDelay: '2.4s' }} />

        {/* result cards + chart */}
        <g className="pv-box" style={{ animationDelay: '2.6s' }}>
          <rect x="392" y="44" width="196" height="62" rx="14" fill="#fff" opacity=".96" />
          <rect x="410" y="60" width="90" height="12" rx="6" fill="#7C5CFC" />
          <rect x="410" y="82" width="130" height="11" rx="5" fill="#D9D4F5" />
          <circle cx="556" cy="75" r="14" fill="#00B894" />
          <path d="M549 75l5 5 9-10" stroke="#fff" strokeWidth="3.5" fill="none" strokeLinecap="round" />
        </g>
        <g className="pv-box" style={{ animationDelay: '2.9s' }}>
          <rect x="392" y="122" width="196" height="62" rx="14" fill="#fff" opacity=".96" />
          <rect x="410" y="138" width="80" height="12" rx="6" fill="#FF3B5C" />
          <rect x="410" y="160" width="110" height="11" rx="5" fill="#FFD3DC" />
          <circle cx="556" cy="153" r="14" fill="#FF3B5C" />
          <text x="556" y="160" textAnchor="middle" fontSize="17" fill="#fff" fontWeight="bold">!</text>
        </g>
        <g className="pv-box" style={{ animationDelay: '3.2s' }}>
          <rect x="392" y="200" width="196" height="74" rx="14" fill="#fff" opacity=".96" />
          {[46, 30, 58, 38].map((h, i) => (
            <rect key={i} x={420 + i * 40} y={262 - h} width="24" height={h} rx="6"
              fill={['#7C5CFC', '#FF6B9D', '#00B894', '#FFB020'][i]} className="pv-bar"
              style={{ animationDelay: `${3.3 + i * .15}s` }} />
          ))}
        </g>
      </svg>
      <ol className="process-steps">
        {steps.map((s, i) => <li key={i}><span>{i + 1}</span>{s}</li>)}
      </ol>
    </div>
  )
}
