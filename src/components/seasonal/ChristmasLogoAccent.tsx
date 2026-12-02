import React from 'react';
import { useChristmasSeason } from '../../config/christmasConfig';

interface ChristmasLogoAccentProps {
  children: React.ReactNode;
}

export const ChristmasLogoAccent: React.FC<ChristmasLogoAccentProps> = ({ children }) => {
  const { isActive, features } = useChristmasSeason();

  if (!isActive || !features.navbarSantaHat) {
    return <>{children}</>;
  }

  return (
    <span className="relative inline-flex shrink-0">
      {children}
      {/* Small, tasteful Santa hat perched neatly on top-left corner of the brand icon */}
      <svg
        aria-hidden="true"
        viewBox="0 0 36 32"
        className="pointer-events-none select-none absolute -top-2.5 -left-1.5 w-5 h-5 sm:w-6 sm:h-6 -rotate-12 drop-shadow-xs z-10"
        fill="none"
      >
        {/* Cap main body */}
        <path
          d="M7 21C7.5 11.5 14.5 5 23.5 5.5C27.5 5.7 30.5 7.5 31.5 9.5C27.5 9.8 24.5 12 24 15.5C23.7 17.5 24 19.5 24.5 21H7Z"
          fill="#CE1126"
        />
        {/* Subtle shading fold */}
        <path
          d="M17.5 7.5C21.5 6.8 25.5 7.8 29 9.5C25.5 9.8 22.8 11.5 21.8 14.2C20.2 11.6 18.8 9.2 17.5 7.5Z"
          fill="#9E0B1C"
          opacity="0.45"
        />
        {/* White fluffy brim */}
        <rect
          x="4.5"
          y="19.5"
          width="22.5"
          height="5.5"
          rx="2.75"
          fill="#FFFFFF"
          stroke="#CBD5E1"
          strokeWidth="0.9"
        />
        {/* White pom-pom */}
        <circle
          cx="31.5"
          cy="10"
          r="3.2"
          fill="#FFFFFF"
          stroke="#CBD5E1"
          strokeWidth="0.9"
        />
      </svg>
    </span>
  );
};
