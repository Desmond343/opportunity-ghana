import React from 'react';
import { useChristmasSeason } from '../../config/christmasConfig';

export const ChristmasHeroDecor: React.FC = () => {
  const { isActive, prefersReducedMotion, features } = useChristmasSeason();

  if (!isActive || !features.heroDecor) {
    return null;
  }

  const starClass = prefersReducedMotion
    ? 'pointer-events-none select-none'
    : 'pointer-events-none select-none og-festive-twinkle';

  return (
    <div aria-hidden="true" className="pointer-events-none select-none">
      {/* Subtle peripheral 4-point festive stars tucked into open hero margins */}
      <svg
        viewBox="0 0 24 24"
        className={`${starClass} hidden lg:block absolute top-8 left-8 w-4 h-4 text-[#FCD116]/75 dark:text-[#FCD116]/65`}
        style={{ animationDelay: '0s' }}
        fill="currentColor"
      >
        <path d="M12 1L14.3 9.7L23 12L14.3 14.3L12 23L9.7 14.3L1 12L9.7 9.7L12 1Z" />
      </svg>

      <svg
        viewBox="0 0 24 24"
        className={`${starClass} hidden lg:block absolute top-10 right-10 w-3.5 h-3.5 text-emerald-600/45 dark:text-emerald-400/50`}
        style={{ animationDelay: '1.2s' }}
        fill="currentColor"
      >
        <path d="M12 1L14.3 9.7L23 12L14.3 14.3L12 23L9.7 14.3L1 12L9.7 9.7L12 1Z" />
      </svg>

      <svg
        viewBox="0 0 24 24"
        className={`${starClass} hidden xl:block absolute bottom-24 left-8 w-3.5 h-3.5 text-[#CE1126]/45 dark:text-rose-400/50`}
        style={{ animationDelay: '2.1s' }}
        fill="currentColor"
      >
        <path d="M12 1L14.3 9.7L23 12L14.3 14.3L12 23L9.7 14.3L1 12L9.7 9.7L12 1Z" />
      </svg>

      <svg
        viewBox="0 0 24 24"
        className={`${starClass} hidden xl:block absolute top-1/2 right-7 w-3 h-3 text-[#FCD116]/70 dark:text-[#FCD116]/60`}
        style={{ animationDelay: '0.8s' }}
        fill="currentColor"
      >
        <path d="M12 1L14.3 9.7L23 12L14.3 14.3L12 23L9.7 14.3L1 12L9.7 9.7L12 1Z" />
      </svg>

      {/* Elegant minimalist Christmas tree tucked in the open bottom-right corner on xl+ screens */}
      <div className="hidden xl:block absolute bottom-5 right-6 z-0 w-[86px] h-[112px] opacity-90 dark:opacity-85">
        <svg viewBox="0 0 96 124" className="w-full h-full block" fill="none">
          {/* Soft ground snow shadow */}
          <ellipse
            cx="48"
            cy="115"
            rx="28"
            ry="4.5"
            className="fill-slate-300/45 dark:fill-slate-700/40"
          />

          {/* Tree trunk */}
          <rect x="42" y="96" width="12" height="17" rx="2.5" fill="#6D4C41" />

          {/* Lower pine tier */}
          <path
            d="M48 44L82 98C83 99.6 81.8 101.5 79.8 101.5H16.2C14.2 101.5 13 99.6 14 98L48 44Z"
            fill="#005632"
          />
          {/* Middle pine tier */}
          <path
            d="M48 28L74 71C75 72.6 73.8 74.5 71.9 74.5H24.1C22.2 74.5 21 72.6 22 71L48 28Z"
            fill="#006B3F"
          />
          {/* Top pine tier */}
          <path
            d="M48 15L66 47C66.9 48.5 65.8 50.5 64 50.5H32C30.2 50.5 29.1 48.5 30 47L48 15Z"
            fill="#059669"
          />

          {/* Subtle garland curves */}
          <path
            d="M36 42C44 46 52 46 60 42"
            stroke="#FCD116"
            strokeWidth="1.2"
            strokeLinecap="round"
            opacity="0.7"
          />
          <path
            d="M28 65C41 71 55 71 68 65"
            stroke="#FCD116"
            strokeWidth="1.2"
            strokeLinecap="round"
            opacity="0.65"
          />
          <path
            d="M22 90C39 97 57 97 74 90"
            stroke="#FCD116"
            strokeWidth="1.2"
            strokeLinecap="round"
            opacity="0.6"
          />

          {/* Subtle ornaments & glowing lights */}
          <circle cx="42" cy="39" r="2.2" fill="#CE1126" />
          <circle cx="54" cy="43" r="2" fill="#FCD116" className={prefersReducedMotion ? '' : 'og-festive-twinkle'} />
          <circle cx="37" cy="60" r="2.3" fill="#FCD116" className={prefersReducedMotion ? '' : 'og-festive-twinkle'} style={{ animationDelay: '1.1s' }} />
          <circle cx="50" cy="64" r="2.5" fill="#CE1126" />
          <circle cx="60" cy="61" r="2" fill="#FEF3C7" className={prefersReducedMotion ? '' : 'og-festive-twinkle'} style={{ animationDelay: '0.6s' }} />
          <circle cx="30" cy="84" r="2.5" fill="#CE1126" />
          <circle cx="45" cy="88" r="2.3" fill="#FEF3C7" className={prefersReducedMotion ? '' : 'og-festive-twinkle'} style={{ animationDelay: '1.6s' }} />
          <circle cx="59" cy="83" r="2.6" fill="#FCD116" />
          <circle cx="66" cy="91" r="2.1" fill="#CE1126" />

          {/* Gentle glowing gold topper star */}
          <path
            d="M48 3L50.3 9.2L56.8 9.6L51.8 13.7L53.4 20L48 16.5L42.6 20L44.2 13.7L39.2 9.6L45.7 9.2L48 3Z"
            fill="#FCD116"
            className={prefersReducedMotion ? '' : 'og-tree-star'}
          />
        </svg>
      </div>
    </div>
  );
};
