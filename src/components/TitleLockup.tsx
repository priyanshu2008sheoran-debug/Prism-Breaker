export function TitleLockup() {
  return (
    <div className="flex flex-col items-center select-none">
      <svg
        viewBox="0 0 640 156"
        className="w-[min(86vw,560px)] h-auto drop-shadow-[0_0_24px_rgba(0,240,255,0.28)]"
        role="img"
        aria-label="Prism Breaker"
      >
        <defs>
          <linearGradient id="pb-cyan-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="42%" stopColor="#67E8F9" />
            <stop offset="100%" stopColor="#00F0FF" />
          </linearGradient>
          <linearGradient id="pb-mag-grad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#00F0FF" />
            <stop offset="52%" stopColor="#B06BFF" />
            <stop offset="100%" stopColor="#FF2E93" />
          </linearGradient>
          <linearGradient id="pb-prism-facet" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#00F0FF" />
            <stop offset="50%" stopColor="#B06BFF" />
            <stop offset="100%" stopColor="#FF2E93" />
          </linearGradient>
        </defs>

        {/* Minimal geometric prism crest centered above wordmark */}
        <g transform="translate(320, 28)">
          <polygon
            points="0,-20 28,0 0,20 -28,0"
            fill="#070B16"
            stroke="url(#pb-prism-facet)"
            strokeWidth="2.5"
          />
          <polygon points="0,-10 14,0 0,10 -14,0" fill="url(#pb-prism-facet)" opacity="0.9" />
          <line x1="-88" y1="0" x2="-38" y2="0" stroke="#00F0FF" strokeWidth="1.5" opacity="0.65" />
          <line x1="38" y1="0" x2="88" y2="0" stroke="#FF2E93" strokeWidth="1.5" opacity="0.65" />
        </g>

        {/* Primary display title: PRISM */}
        <text
          x="320"
          y="102"
          textAnchor="middle"
          fontFamily="Outfit, sans-serif"
          fontWeight="800"
          fontSize="74"
          letterSpacing="12"
          fill="url(#pb-cyan-grad)"
        >
          PRISM
        </text>

        {/* Secondary geometric underline accent */}
        <rect x="116" y="114" width="408" height="2" rx="1" fill="url(#pb-mag-grad)" opacity="0.8" />

        {/* Sub-wordmark: BREAKER */}
        <text
          x="324"
          y="144"
          textAnchor="middle"
          fontFamily="Outfit, sans-serif"
          fontWeight="700"
          fontSize="26"
          letterSpacing="19"
          fill="#E2E8F0"
        >
          BREAKER
        </text>
      </svg>
    </div>
  );
}
