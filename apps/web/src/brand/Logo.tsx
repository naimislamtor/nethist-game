// Nethist Game logo: a glossy badge with an "N" and a gold die.
export function LogoMark({ size = 64 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" aria-label="Nethist Game" role="img">
      <defs>
        <linearGradient id="lg-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8b5cf6" />
          <stop offset=".55" stopColor="#6d28d9" />
          <stop offset="1" stopColor="#db2777" />
        </linearGradient>
        <radialGradient id="lg-shine" cx=".3" cy=".2" r=".7">
          <stop offset="0" stopColor="#fff" stopOpacity=".55" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="lg-n" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#e9ddff" />
        </linearGradient>
        <linearGradient id="lg-die" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffe48a" />
          <stop offset=".6" stopColor="#ffb020" />
          <stop offset="1" stopColor="#e07800" />
        </linearGradient>
      </defs>
      <rect x="6" y="10" width="108" height="104" rx="30" fill="#2a0e5c" />
      <rect x="6" y="6" width="108" height="104" rx="30" fill="url(#lg-bg)" />
      <rect x="6" y="6" width="108" height="104" rx="30" fill="url(#lg-shine)" />
      <path d="M30 88 V32 h14 l26 36 V32 h14 v56 H70 L44 52 v36 Z" fill="#3b0f77" opacity=".45" transform="translate(0 4)" />
      <path d="M30 88 V32 h14 l26 36 V32 h14 v56 H70 L44 52 v36 Z" fill="url(#lg-n)" />
      <g transform="translate(80 14) rotate(14)">
        <rect x="0" y="0" width="30" height="30" rx="8" fill="#8a4b00" transform="translate(0 3)" />
        <rect x="0" y="0" width="30" height="30" rx="8" fill="url(#lg-die)" stroke="#fff4c7" strokeWidth="1.5" />
        <circle cx="9" cy="9" r="3" fill="#5a2a00" />
        <circle cx="15" cy="15" r="3" fill="#5a2a00" />
        <circle cx="21" cy="21" r="3" fill="#5a2a00" />
      </g>
      <path d="M22 100 l3 -7 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3 Z" fill="#ffe48a" opacity=".9" transform="scale(.8) translate(4 10)" />
    </svg>
  );
}

export function Logo({ size = 64, stacked = false }: { size?: number; stacked?: boolean }) {
  return (
    <div className={`logo ${stacked ? "stacked" : ""}`}>
      <LogoMark size={size} />
      <div className="wordmark">
        <b>NETHIST</b>
        <span>GAME</span>
      </div>
    </div>
  );
}
