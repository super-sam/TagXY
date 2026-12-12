export function TagXYLogo({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="16" fill="#0f172a" />
      <rect
        x="1.5"
        y="1.5"
        width="61"
        height="61"
        rx="14.5"
        stroke="#334155"
        strokeWidth="3"
      />
      {/* XY Crosshair ticks */}
      <line x1="32" y1="8" x2="32" y2="15" stroke="#38bdf8" strokeWidth="3" strokeLinecap="round" />
      <line x1="32" y1="49" x2="32" y2="56" stroke="#38bdf8" strokeWidth="3" strokeLinecap="round" />
      <line x1="8" y1="28" x2="15" y2="28" stroke="#38bdf8" strokeWidth="3" strokeLinecap="round" />
      <line x1="49" y1="28" x2="56" y2="28" stroke="#38bdf8" strokeWidth="3" strokeLinecap="round" />
      {/* Geometric Map Pin */}
      <path
        d="M32 14C23.7157 14 17 20.7157 17 29C17 39.2 32 52 32 52C32 52 47 39.2 47 29C47 20.7157 40.2843 14 32 14Z"
        fill="#0ea5e9"
        fillOpacity="0.18"
        stroke="#38bdf8"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
      {/* Inner XY Reticle */}
      <circle cx="32" cy="28.5" r="6" stroke="#f8fafc" strokeWidth="2.8" />
      <circle cx="32" cy="28.5" r="2" fill="#f59e0b" />
    </svg>
  );
}
