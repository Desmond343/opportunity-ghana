import React from 'react';
import { useChristmasSeason } from '../../config/christmasConfig';

interface SnowflakeSpec {
  id: number;
  leftPercent: number;
  sizePx: number;
  fallDurationSec: number;
  fallDelaySec: number;
  swayDurationSec: number;
  swayPx: number;
  opacity: number;
  isCrystal?: boolean;
}

const SNOWFLAKES: SnowflakeSpec[] = [
  { id: 1, leftPercent: 4, sizePx: 4, fallDurationSec: 14, fallDelaySec: -3, swayDurationSec: 4.5, swayPx: 14, opacity: 0.72 },
  { id: 2, leftPercent: 9, sizePx: 6, fallDurationSec: 18, fallDelaySec: -11, swayDurationSec: 5.5, swayPx: -16, opacity: 0.6, isCrystal: true },
  { id: 3, leftPercent: 14, sizePx: 3.5, fallDurationSec: 12, fallDelaySec: -6, swayDurationSec: 3.8, swayPx: 10, opacity: 0.55 },
  { id: 4, leftPercent: 19, sizePx: 5, fallDurationSec: 16, fallDelaySec: -14, swayDurationSec: 4.8, swayPx: -12, opacity: 0.78 },
  { id: 5, leftPercent: 24, sizePx: 4, fallDurationSec: 13.5, fallDelaySec: -2, swayDurationSec: 4.2, swayPx: 15, opacity: 0.62 },
  { id: 6, leftPercent: 29, sizePx: 7, fallDurationSec: 20, fallDelaySec: -9, swayDurationSec: 6.0, swayPx: -18, opacity: 0.68, isCrystal: true },
  { id: 7, leftPercent: 34, sizePx: 3.5, fallDurationSec: 11.5, fallDelaySec: -7, swayDurationSec: 3.5, swayPx: 9, opacity: 0.5 },
  { id: 8, leftPercent: 39, sizePx: 5, fallDurationSec: 15.5, fallDelaySec: -13, swayDurationSec: 5.0, swayPx: -14, opacity: 0.75 },
  { id: 9, leftPercent: 44, sizePx: 4, fallDurationSec: 17, fallDelaySec: -4, swayDurationSec: 4.6, swayPx: 12, opacity: 0.58 },
  { id: 10, leftPercent: 49, sizePx: 6, fallDurationSec: 19, fallDelaySec: -16, swayDurationSec: 5.4, swayPx: -15, opacity: 0.7, isCrystal: true },
  { id: 11, leftPercent: 54, sizePx: 3.5, fallDurationSec: 12.5, fallDelaySec: -8, swayDurationSec: 3.9, swayPx: 11, opacity: 0.52 },
  { id: 12, leftPercent: 59, sizePx: 4.5, fallDurationSec: 15, fallDelaySec: -1, swayDurationSec: 4.7, swayPx: -13, opacity: 0.8 },
  { id: 13, leftPercent: 64, sizePx: 5.5, fallDurationSec: 17.5, fallDelaySec: -10, swayDurationSec: 5.2, swayPx: 16, opacity: 0.66 },
  { id: 14, leftPercent: 69, sizePx: 4, fallDurationSec: 13, fallDelaySec: -5, swayDurationSec: 4.1, swayPx: -11, opacity: 0.6 },
  { id: 15, leftPercent: 74, sizePx: 6.5, fallDurationSec: 21, fallDelaySec: -15, swayDurationSec: 5.8, swayPx: 18, opacity: 0.72, isCrystal: true },
  { id: 16, leftPercent: 79, sizePx: 3.5, fallDurationSec: 11.8, fallDelaySec: -9, swayDurationSec: 3.7, swayPx: -10, opacity: 0.48 },
  { id: 17, leftPercent: 84, sizePx: 5, fallDurationSec: 16.5, fallDelaySec: -3.5, swayDurationSec: 4.9, swayPx: 13, opacity: 0.76 },
  { id: 18, leftPercent: 89, sizePx: 4, fallDurationSec: 14.5, fallDelaySec: -12, swayDurationSec: 4.3, swayPx: -12, opacity: 0.64 },
  { id: 19, leftPercent: 94, sizePx: 6, fallDurationSec: 18.5, fallDelaySec: -6.5, swayDurationSec: 5.3, swayPx: 14, opacity: 0.68, isCrystal: true },
  { id: 20, leftPercent: 97, sizePx: 3.5, fallDurationSec: 12.8, fallDelaySec: -14, swayDurationSec: 3.8, swayPx: -9, opacity: 0.54 },
  { id: 21, leftPercent: 12, sizePx: 4.5, fallDurationSec: 19.5, fallDelaySec: -17, swayDurationSec: 5.1, swayPx: 12, opacity: 0.6 },
  { id: 22, leftPercent: 42, sizePx: 5, fallDurationSec: 20.5, fallDelaySec: -18, swayDurationSec: 5.6, swayPx: -14, opacity: 0.65 },
  { id: 23, leftPercent: 67, sizePx: 4, fallDurationSec: 16.2, fallDelaySec: -11.5, swayDurationSec: 4.4, swayPx: 11, opacity: 0.58 },
  { id: 24, leftPercent: 86, sizePx: 4.5, fallDurationSec: 17.8, fallDelaySec: -7.5, swayDurationSec: 4.9, swayPx: -13, opacity: 0.7 }
];

export const ChristmasSnowfall: React.FC = () => {
  const { isActive, prefersReducedMotion, isMobile, features } = useChristmasSeason();

  // Respect seasonal toggle, feature flag, and prefers-reduced-motion accessibility preference
  if (!isActive || !features.snowfall || prefersReducedMotion) {
    return null;
  }

  // Reduce snowflake count on mobile for lighter rendering and cleaner readability
  const activeFlakes = isMobile ? SNOWFLAKES.slice(0, 11) : SNOWFLAKES;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-[35] overflow-hidden select-none"
    >
      {activeFlakes.map((flake) => (
        <span
          key={flake.id}
          className="og-snowflake-fall"
          style={
            {
              left: `${flake.leftPercent}%`,
              animationDuration: `${flake.fallDurationSec}s`,
              animationDelay: `${flake.fallDelaySec}s`
            } as React.CSSProperties
          }
        >
          <span
            className={flake.isCrystal ? 'og-snowflake-sway og-snowflake-crystal' : 'og-snowflake-sway og-snowflake-dot'}
            style={
              {
                width: `${flake.sizePx}px`,
                height: `${flake.sizePx}px`,
                opacity: flake.opacity,
                animationDuration: `${flake.swayDurationSec}s`,
                '--snow-sway': `${flake.swayPx}px`
              } as React.CSSProperties
            }
          >
            {flake.isCrystal && (
              <svg viewBox="0 0 12 12" className="w-full h-full block" fill="none">
                <path
                  d="M6 1V11M1 6H11M2.5 2.5L9.5 9.5M9.5 2.5L2.5 9.5"
                  stroke="currentColor"
                  strokeWidth="1.25"
                  strokeLinecap="round"
                />
              </svg>
            )}
          </span>
        </span>
      ))}
    </div>
  );
};
