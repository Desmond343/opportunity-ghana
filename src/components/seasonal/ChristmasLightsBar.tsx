import React from 'react';
import { useChristmasSeason } from '../../config/christmasConfig';

interface LightBulbSpec {
  x: number;
  y: number;
  color: string;
  glowColor: string;
  delay: string;
  duration: string;
}

const DESKTOP_BULBS: LightBulbSpec[] = [
  { x: 40, y: 12, color: '#CE1126', glowColor: 'rgba(206, 17, 38, 0.55)', delay: '0s', duration: '4.2s' },
  { x: 105, y: 17, color: '#FCD116', glowColor: 'rgba(252, 209, 22, 0.6)', delay: '0.7s', duration: '4.6s' },
  { x: 170, y: 13, color: '#10B981', glowColor: 'rgba(16, 185, 129, 0.55)', delay: '1.4s', duration: '4.0s' },
  { x: 235, y: 17, color: '#FEF3C7', glowColor: 'rgba(253, 230, 138, 0.6)', delay: '2.1s', duration: '4.8s' },
  { x: 300, y: 12, color: '#CE1126', glowColor: 'rgba(206, 17, 38, 0.55)', delay: '0.4s', duration: '4.4s' },
  { x: 365, y: 17, color: '#FCD116', glowColor: 'rgba(252, 209, 22, 0.6)', delay: '1.1s', duration: '4.1s' },
  { x: 430, y: 13, color: '#10B981', glowColor: 'rgba(16, 185, 129, 0.55)', delay: '1.8s', duration: '4.7s' },
  { x: 495, y: 17, color: '#FEF3C7', glowColor: 'rgba(253, 230, 138, 0.6)', delay: '2.5s', duration: '4.3s' },
  { x: 560, y: 12, color: '#CE1126', glowColor: 'rgba(206, 17, 38, 0.55)', delay: '0.9s', duration: '4.5s' },
  { x: 625, y: 17, color: '#FCD116', glowColor: 'rgba(252, 209, 22, 0.6)', delay: '1.6s', duration: '4.0s' },
  { x: 690, y: 13, color: '#10B981', glowColor: 'rgba(16, 185, 129, 0.55)', delay: '2.3s', duration: '4.9s' },
  { x: 755, y: 17, color: '#FEF3C7', glowColor: 'rgba(253, 230, 138, 0.6)', delay: '0.2s', duration: '4.3s' },
  { x: 820, y: 12, color: '#CE1126', glowColor: 'rgba(206, 17, 38, 0.55)', delay: '1.3s', duration: '4.6s' },
  { x: 885, y: 17, color: '#FCD116', glowColor: 'rgba(252, 209, 22, 0.6)', delay: '2.0s', duration: '4.2s' },
  { x: 950, y: 13, color: '#10B981', glowColor: 'rgba(16, 185, 129, 0.55)', delay: '0.6s', duration: '4.7s' },
  { x: 1015, y: 17, color: '#FEF3C7', glowColor: 'rgba(253, 230, 138, 0.6)', delay: '1.5s', duration: '4.1s' },
  { x: 1080, y: 12, color: '#CE1126', glowColor: 'rgba(206, 17, 38, 0.55)', delay: '2.4s', duration: '4.5s' },
  { x: 1145, y: 17, color: '#FCD116', glowColor: 'rgba(252, 209, 22, 0.6)', delay: '0.8s', duration: '4.4s' },
  { x: 1210, y: 13, color: '#10B981', glowColor: 'rgba(16, 185, 129, 0.55)', delay: '1.9s', duration: '4.8s' }
];

export const ChristmasLightsBar: React.FC = () => {
  const { isActive, prefersReducedMotion, isMobile, features } = useChristmasSeason();

  if (!isActive || !features.lightsBar) {
    return null;
  }

  // On mobile, space out bulbs cleanly to avoid crowding
  const bulbs = isMobile
    ? DESKTOP_BULBS.filter((_, idx) => idx % 2 === 0)
    : DESKTOP_BULBS;

  return (
    <div
      aria-hidden="true"
      className="w-full h-5 sm:h-6 overflow-hidden pointer-events-none select-none relative z-10 bg-transparent"
    >
      <svg
        viewBox="0 0 1250 28"
        preserveAspectRatio="none"
        className="w-full h-full block"
        fill="none"
      >
        {/* Delicate scalloped string wire */}
        <path
          d="M0 4 Q 65 18, 130 6 T 260 6 T 390 6 T 520 6 T 650 6 T 780 6 T 910 6 T 1040 6 T 1170 6 T 1250 10"
          className="stroke-slate-400/55 dark:stroke-slate-600/70"
          strokeWidth="1.25"
        />
        {bulbs.map((bulb, idx) => (
          <g key={idx} transform={`translate(${bulb.x}, ${bulb.y})`}>
            {/* Tiny metallic socket */}
            <rect
              x="-2.2"
              y="-5"
              width="4.4"
              height="3.5"
              rx="1"
              className="fill-slate-600 dark:fill-slate-500"
            />
            {/* Warm glowing bulb */}
            <circle
              cx="0"
              cy="2.2"
              r={isMobile ? 4.2 : 3.6}
              fill={bulb.color}
              className={prefersReducedMotion ? '' : 'og-light-bulb'}
              style={
                {
                  '--bulb-glow': bulb.glowColor,
                  animationDelay: prefersReducedMotion ? undefined : bulb.delay,
                  animationDuration: prefersReducedMotion ? undefined : bulb.duration
                } as React.CSSProperties
              }
            />
          </g>
        ))}
      </svg>
    </div>
  );
};
