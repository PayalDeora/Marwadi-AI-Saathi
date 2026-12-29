'use client';

/**
 * Handcrafted SVG decorative motifs inspired by the Royal Rajasthan / Padharo Mhare Des
 * reference template: lush marigold flower torans, mirrorwork (shisha) beads,
 * colorful hanging latkan tassels, scalloped Mehrab arches, and palace domes.
 */

export function ToranGarland({ className = '' }: { className?: string }) {
  return (
    <div className={`pointer-events-none w-full overflow-hidden leading-none ${className}`} aria-hidden="true">
      <svg
        viewBox="0 0 1200 34"
        preserveAspectRatio="none"
        className="block h-[24px] w-full sm:h-[30px]"
        fill="none"
      >
        <defs>
          <linearGradient id="toran-gold" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#B8731E" />
            <stop offset="50%" stopColor="#F5CE75" />
            <stop offset="100%" stopColor="#B8731E" />
          </linearGradient>
        </defs>
        {/* Top brass embroidered cord */}
        <path d="M0 3h1200" stroke="url(#toran-gold)" strokeWidth="2.8" />
        {/* Repeating bandhani scallops with marigold flowers, emerald leaves & shisha mirrors */}
        {Array.from({ length: 15 }).map((_, i) => {
          const x = i * 80;
          return (
            <g key={i}>
              <path
                d={`M${x} 3 Q${x + 40} 26 ${x + 80} 3`}
                stroke="#B8291E"
                strokeWidth="2.1"
                fill="rgba(245, 164, 42, 0.14)"
              />
              <path
                d={`M${x + 6} 3 Q${x + 40} 21 ${x + 74} 3`}
                stroke="#F5B43B"
                strokeWidth="1.2"
                strokeDasharray="2 3"
              />
              {/* Marigold cluster center */}
              <circle cx={x + 40} cy={17} r="5.2" fill="#EF8C1A" stroke="#FCD67D" strokeWidth="1" />
              <circle cx={x + 40} cy={17} r="2.6" fill="#C95912" />
              <circle cx={x + 40} cy={17} r="1.1" fill="#FFF4C2" />
              {/* Emerald side bead drops */}
              <circle cx={x + 28} cy={14} r="2.2" fill="#176B3C" />
              <circle cx={x + 52} cy={14} r="2.2" fill="#176B3C" />
              {/* Shisha mirror diamond & magenta drop */}
              <circle cx={x + 40} cy={26.5} r="2.8" fill="#FDF6E2" stroke="#D4A449" strokeWidth="1" />
              <path d={`M${x} 3l3.6 4.6L${x} 12l-3.6-4.4z`} fill="#A81E52" stroke="#F5C96B" strokeWidth="0.8" />
              <circle cx={x} cy={16} r="2.4" fill="#EF8C1A" />
              <circle cx={x} cy={21} r="1.7" fill="#176B3C" />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function HangingLatkan({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 74"
      className={`pointer-events-none select-none ${className}`}
      fill="none"
      aria-hidden="true"
    >
      <path d="M14 0v14" stroke="#D4A449" strokeWidth="1.6" />
      <circle cx="14" cy="18" r="5" fill="#FDF3DE" stroke="#B8291E" strokeWidth="1.4" />
      <circle cx="14" cy="18" r="2.2" fill="#F2CE7E" />
      <path d="M14 23v8" stroke="#D4A449" strokeWidth="1.4" />
      {/* Umbrella dome */}
      <path d="M5 42c1-7 4-11 9-11s8 4 9 11H5Z" fill="#B8291E" stroke="#F5C96B" strokeWidth="1.2" />
      <path d="M6 39h16" stroke="#F5C96B" strokeWidth="1" strokeDasharray="1.8 1.8" />
      {/* Tassels */}
      <circle cx="7" cy="48" r="2.5" fill="#176B3C" />
      <circle cx="14" cy="52" r="2.8" fill="#EF8C1A" />
      <circle cx="21" cy="48" r="2.5" fill="#A81E52" />
      <circle cx="14" cy="60" r="2.2" fill="#FDF3DE" stroke="#D4A449" strokeWidth="0.9" />
      <path d="M14 62l-2.5 8h5l-2.5-8Z" fill="#B8291E" />
    </svg>
  );
}

export function MehrabCrown({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 180 28"
      className={`pointer-events-none select-none ${className}`}
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M8 24H52C62 24 68 18 76 12C82 7 86 4 90 2C94 4 98 7 104 12C112 18 118 24 128 24H172"
        stroke="#B8291E"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M66 22C74 22 80 14 90 8C100 14 106 22 114 22"
        stroke="#EF8C1A"
        strokeWidth="1.4"
      />
      <circle cx="90" cy="14" r="3.4" fill="#FDF3DE" stroke="#D4A449" strokeWidth="1.1" />
      <circle cx="90" cy="14" r="1.3" fill="#176B3C" />
      <circle cx="52" cy="24" r="2.4" fill="#EF8C1A" />
      <circle cx="128" cy="24" r="2.4" fill="#EF8C1A" />
      <path d="M90 0l2.2 3-2.2 3-2.2-3z" fill="#A81E52" />
    </svg>
  );
}

export function CornerLotus({
  className = '',
  flip = false,
}: {
  className?: string;
  flip?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={`pointer-events-none select-none ${className}`}
      style={flip ? { transform: 'scaleX(-1)' } : undefined}
      fill="none"
      aria-hidden="true"
    >
      <path d="M6 6h40M6 6v40" stroke="#B8291E" strokeWidth="1.5" opacity="0.6" />
      <path d="M12 12c10 0 18 4 22 10-6 2-12-2-16-6" stroke="#176B3C" strokeWidth="1.3" opacity="0.55" />
      <path d="M12 12c0 10 4 18 10 22 2-6-2-12-6-16" stroke="#176B3C" strokeWidth="1.3" opacity="0.55" />
      <circle cx="10" cy="10" r="3.4" fill="#EF8C1A" stroke="#FDF3DE" strokeWidth="0.9" />
      <circle cx="24" cy="12" r="1.9" fill="#A81E52" opacity="0.7" />
      <circle cx="12" cy="24" r="1.9" fill="#A81E52" opacity="0.7" />
    </svg>
  );
}

export function HangingLantern({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 42 108"
      className={`pointer-events-none select-none ${className}`}
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="lantern-halo" cx="50%" cy="62%" r="48%">
          <stop offset="0%" stopColor="#FFE89C" stopOpacity="0.9" />
          <stop offset="45%" stopColor="#FF9D2E" stopOpacity="0.38" />
          <stop offset="100%" stopColor="#FF9D2E" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="lantern-glass" x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stopColor="#FFF7C8" />
          <stop offset="55%" stopColor="#FFB845" />
          <stop offset="100%" stopColor="#D93D59" />
        </linearGradient>
      </defs>
      {/* Hanging brass chain */}
      <path d="M21 0v28" stroke="#F0C25B" strokeWidth="1.4" strokeDasharray="3 2" />
      {/* Pulsing warm glow */}
      <circle cx="21" cy="64" r="20" fill="url(#lantern-halo)" />
      {/* Ornate brass dome cap */}
      <path d="M13 42c0-7 4-11 8-13 4 2 8 6 8 13H13Z" fill="#D49B35" stroke="#FFE294" strokeWidth="1" />
      <circle cx="21" cy="27" r="2.2" fill="#FFE294" />
      {/* Glowing stained glass body */}
      <path d="M13 42h16l3 22-11 12-11-12 3-22Z" fill="url(#lantern-glass)" stroke="#B87A1F" strokeWidth="1.3" />
      {/* Decorative fretwork ribs */}
      <path d="M21 42v34M16 42l1 22M26 42l-1 22M11 64h20" stroke="#7A2E14" strokeWidth="0.9" opacity="0.7" />
      {/* Bottom finial & tiny crimson bead */}
      <path d="M21 76v8" stroke="#F0C25B" strokeWidth="1.3" />
      <circle cx="21" cy="87" r="2.6" fill="#C91D5E" stroke="#F6C96E" strokeWidth="0.9" />
      <path d="M21 90l-2 6h4l-2-6Z" fill="#EF8C1A" />
    </svg>
  );
}

/**
 * Iconic Jodhpur landmark showcase featuring the real sunset photograph of
 * Mehrangarh Fort & Jaswant Thada framed in an ornate glowing gold & rani-pink
 * royal stage border inspired by the uploaded festival stage reference.
 */
export function MehrangarhFort({ className = '' }: { className?: string }) {
  return (
    <div
      className={`pointer-events-none relative w-full overflow-hidden rounded-[2rem] border-2 border-[#f2c464] shadow-[0_24px_65px_rgba(24,6,30,0.45),0_0_40px_rgba(239,140,26,0.18)] ${className}`}
      aria-hidden="true"
    >
      {/* Real high-res Mehrangarh Fort & Jaswant Thada sunset photo */}
      <div className="relative h-[220px] w-full sm:h-[270px] lg:h-[310px]">
        <img
          src="/mehrangarh-fort.jpg"
          alt="Mehrangarh Fort and Jaswant Thada in Jodhpur glowing at sunset"
          className="h-full w-full object-cover object-[50%_52%]"
          draggable={false}
        />
        {/* Luminous golden-hour & twilight plum atmospheric framing */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(35,10,42,0.28) 0%, rgba(255,155,66,0.06) 40%, rgba(28,8,34,0.72) 100%)',
          }}
        />
        {/* Subtle top royal magenta/gold stage spotlight kiss */}
        <div
          className="absolute inset-x-0 top-0 h-20"
          style={{
            background:
              'radial-gradient(ellipse 35% 100% at 22% 0%, rgba(217,27,92,0.32), transparent 72%), radial-gradient(ellipse 35% 100% at 78% 0%, rgba(255,184,77,0.32), transparent 72%)',
          }}
        />
        <CornerLotus className="absolute left-3 top-3 h-11 w-11 opacity-90" />
        <CornerLotus flip className="absolute right-3 top-3 h-11 w-11 opacity-90" />

        {/* Inner ornate gold trim line */}
        <div className="absolute inset-2.5 rounded-[1.45rem] border border-[#f5d078]/45" />

        {/* Floating scalloped heritage caption */}
        <div className="absolute inset-x-0 bottom-5 flex flex-col items-center justify-center gap-1.5 px-4 text-center">
          <span className="royal-placard rounded-full px-4 py-1 text-xs font-bold tracking-wide sm:text-sm">
            ✦ मेहरानगढ़ क़िला एवं जसवंत थड़ा · जोधपुर ✦
          </span>
          <p className="text-xs font-medium tracking-wide text-[#ffeec7] drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)] sm:text-sm">
            जहाँ हर पत्थर मारवाड़ की शान और आत्मीयता की कहानी सुनाता है
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * Compact subtle Mehrangarh Fort horizon silhouette placed gently behind the
 * live Rajasthani avatar inside the golden Jharokha arch.
 */
export function MehrangarhBackdrop({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 320 140"
      className={`pointer-events-none select-none ${className}`}
      fill="none"
      aria-hidden="true"
    >
      <circle cx="160" cy="68" r="52" fill="#F5C76B" opacity="0.24" />
      <path
        d="M0 140V108c28-2 52-10 74-18 18-6 36-8 56-8h60c20 0 38 2 56 8 22 8 46 16 74 18v32H0Z"
        fill="#C98A42"
        opacity="0.2"
      />
      <path
        d="M52 104V78h16v-8h14v8h12V60h18v-10h12v10h16V46c0-6 6-10 12-12 6 2 12 6 12 12v14h16V48c0-5 5-9 10-11 5 2 10 6 10 11v12h16v18h18v-10h14v10h18v26H52Z"
        fill="#B66B30"
        opacity="0.26"
      />
      <path
        d="M52 78h16v-8h14v8h12V60h18v-10h12v10h16V46c0-6 6-10 12-12 6 2 12 6 12 12v14h16V48c0-5 5-9 10-11 5 2 10 6 10 11v12h16v18h18v-10h14v10h18"
        stroke="#8C481E"
        strokeWidth="1.2"
        opacity="0.28"
      />
      {/* Tiny warm glowing fort windows */}
      {[96, 114, 146, 158, 174, 186, 212].map((x) => (
        <rect key={x} x={x} y="68" width="4" height="7" rx="1.5" fill="#FFE08B" opacity="0.55" />
      ))}
    </svg>
  );
}

export function PalaceHorizon({ className = '' }: { className?: string }) {
  return <MehrangarhFort className={className} />;
}
