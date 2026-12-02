import React, { useEffect, useRef, useState } from 'react';
import { useChristmasSeason } from '../../config/christmasConfig';

const INITIAL_DELAY_MS = 5_000;        // Wait ~5 seconds after opening site
const FLIGHT_INTERVAL_MS = 120_000;    // Wait 120 seconds (2 minutes) between successive flights
const DESKTOP_FLIGHT_DURATION_MS = 11_000;
const MOBILE_FLIGHT_DURATION_MS = 8_500;

interface ReindeerProps {
  x: number;
  y: number;
  bodyColor: string;
  bellyColor: string;
  isLead?: boolean;
  phaseDelay?: string;
}

const Reindeer: React.FC<ReindeerProps> = ({
  x,
  y,
  bodyColor,
  bellyColor,
  isLead = false,
  phaseDelay = '0s'
}) => (
  <g transform={`translate(${x}, ${y})`}>
    {/* Back/far legs */}
    <g className="og-reindeer-legs-b" style={{ animationDelay: phaseDelay }}>
      <path
        d="M15 20L11 29L8.5 31"
        stroke={bodyColor}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M33 20L38 28.5L41.5 30"
        stroke={bodyColor}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>

    {/* Torso */}
    <ellipse cx="26" cy="18" rx="13" ry="6.2" fill={bodyColor} />
    <ellipse cx="26" cy="20.2" rx="9" ry="3.2" fill={bellyColor} opacity="0.7" />

    {/* Little fluffy tail */}
    <path d="M38.5 16C41 14 42.5 14.5 42 16.8C41.2 17.8 39.4 17.8 38.5 16Z" fill="#FEF3C7" />

    {/* Front/near legs */}
    <g className="og-reindeer-legs-a" style={{ animationDelay: phaseDelay }}>
      <path
        d="M18 20.5L13.5 29L10.5 30.2"
        stroke={bodyColor}
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M35 20.5L40 28L43.5 29"
        stroke={bodyColor}
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Hooves */}
      <circle cx="10.2" cy="30.2" r="1.1" fill="#1F2937" />
      <circle cx="43.8" cy="29" r="1.1" fill="#1F2937" />
    </g>

    {/* Neck, Head & Antlers (subtle living nod) */}
    <g className="og-reindeer-head" style={{ animationDelay: phaseDelay }}>
      {/* Neck */}
      <path
        d="M15 17C12.5 14 11 10.5 10.5 8.5L14.5 7.5C16 10.5 17.5 13 19.5 15Z"
        fill={bodyColor}
      />

      {/* Festive red & gold harness collar */}
      <path
        d="M13.5 14.2C15.5 15.2 17.5 14.8 18.8 13.5"
        stroke="#CE1126"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="13.8" cy="15.2" r="1.4" fill="#FCD116" />

      {/* Antlers */}
      <path
        d="M12.5 5.5C13 2.5 15 0.8 17.5 0.5M14.2 3.2L12.5 1.2M15.8 2L17.2 3.5"
        stroke="#451A03"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        d="M14.5 5.8C15.8 3.2 18 2 20.2 2M17 3.2L16.2 1.2"
        stroke="#451A03"
        strokeWidth="1.2"
        strokeLinecap="round"
      />

      {/* Ear */}
      <ellipse cx="14.5" cy="6.6" rx="2.2" ry="1.1" transform="rotate(20 14.5 6.6)" fill={bodyColor} />

      {/* Head & Snout facing LEFT */}
      <ellipse cx="10" cy="8.2" rx="5.2" ry="3.3" transform="rotate(-12 10 8.2)" fill={bodyColor} />
      <ellipse cx="6.2" cy="9.1" rx="2.8" ry="2.1" fill={bellyColor} opacity="0.65" />

      {/* Eye */}
      <circle cx="9.6" cy="7.2" r="0.9" fill="#111827" />
      <circle cx="9.3" cy="6.9" r="0.3" fill="#FFFFFF" />

      {/* Nose (Rudolph's glowing red nose on lead reindeer!) */}
      {isLead ? (
        <>
          <circle cx="3.6" cy="8.8" r="2.6" fill="#EF4444" opacity="0.35" />
          <circle cx="3.6" cy="8.8" r="1.65" fill="#CE1126" />
          <circle cx="3.2" cy="8.4" r="0.5" fill="#FCA5A5" />
        </>
      ) : (
        <circle cx="3.8" cy="8.8" r="1.2" fill="#1F2937" />
      )}
    </g>
  </g>
);

export const ChristmasSantaFlight: React.FC = () => {
  const { isActive, prefersReducedMotion, isMobile, features } = useChristmasSeason();
  const [isFlying, setIsFlying] = useState(false);
  const [flightId, setFlightId] = useState(0);

  const initialTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flightEndTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nextFlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingWhenVisibleRef = useRef(false);

  const flightDurationMs = isMobile ? MOBILE_FLIGHT_DURATION_MS : DESKTOP_FLIGHT_DURATION_MS;

  useEffect(() => {
    const clearAllTimers = () => {
      if (initialTimerRef.current) clearTimeout(initialTimerRef.current);
      if (flightEndTimerRef.current) clearTimeout(flightEndTimerRef.current);
      if (nextFlightTimerRef.current) clearTimeout(nextFlightTimerRef.current);
      initialTimerRef.current = null;
      flightEndTimerRef.current = null;
      nextFlightTimerRef.current = null;
    };

    if (!isActive || !features.santaFlight || prefersReducedMotion) {
      clearAllTimers();
      setIsFlying(false);
      pendingWhenVisibleRef.current = false;
      return;
    }

    const triggerFlight = () => {
      // If tab is currently hidden, defer cleanly until visitor returns to tab
      if (typeof document !== 'undefined' && document.hidden) {
        pendingWhenVisibleRef.current = true;
        return;
      }

      pendingWhenVisibleRef.current = false;
      setFlightId((prev) => prev + 1);
      setIsFlying(true);

      const duration = window.innerWidth < 768 ? MOBILE_FLIGHT_DURATION_MS : DESKTOP_FLIGHT_DURATION_MS;
      if (flightEndTimerRef.current) clearTimeout(flightEndTimerRef.current);

      flightEndTimerRef.current = setTimeout(() => {
        setIsFlying(false);
        // Wait strictly 120 seconds before starting the next flight
        if (nextFlightTimerRef.current) clearTimeout(nextFlightTimerRef.current);
        nextFlightTimerRef.current = setTimeout(triggerFlight, FLIGHT_INTERVAL_MS);
      }, duration);
    };

    const handleVisibilityChange = () => {
      if (!document.hidden && pendingWhenVisibleRef.current) {
        triggerFlight();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    // Wait ~5 seconds on initial website visit before first flight
    initialTimerRef.current = setTimeout(triggerFlight, INITIAL_DELAY_MS);

    return () => {
      clearAllTimers();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isActive, features.santaFlight, prefersReducedMotion]);

  if (!isActive || !features.santaFlight || prefersReducedMotion || !isFlying) {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      className="fixed top-0 left-0 right-0 h-[50px] sm:h-[60px] z-[45] pointer-events-none overflow-hidden select-none"
    >
      <div
        key={flightId}
        className="og-santa-flight-track absolute top-[3px] sm:top-[4px] left-0 w-[205px] sm:w-[275px] h-[42px] sm:h-[54px]"
        style={{ animationDuration: `${flightDurationMs}ms` }}
      >
        <div className="og-santa-bob w-full h-full">
          <svg
            viewBox="0 0 360 72"
            className="w-full h-full block drop-shadow-[0_2px_4px_rgba(15,23,42,0.18)]"
            fill="none"
          >
            {/* Golden Harness Reins linking Santa's hands to all 3 reindeer */}
            <path
              d="M236 33 Q 204 39, 173 34 Q 140 37, 113 33 Q 82 37, 50 34"
              stroke="#FCD116"
              strokeWidth="1.25"
              strokeLinecap="round"
              opacity="0.9"
            />
            <path
              d="M236 34.5 Q 204 42, 173 36.5 Q 140 40, 113 35.5 Q 82 40, 50 36.5"
              stroke="#D97706"
              strokeWidth="0.9"
              strokeLinecap="round"
              opacity="0.7"
            />

            {/* Lead Reindeer (Rudolph) at front-left */}
            <Reindeer x={14} y={20} bodyColor="#9A5328" bellyColor="#E7C39B" isLead={true} phaseDelay="0s" />
            {/* Second Reindeer */}
            <Reindeer x={76} y={18} bodyColor="#7C3F1D" bellyColor="#D6AE84" phaseDelay="0.18s" />
            {/* Third Reindeer */}
            <Reindeer x={138} y={20} bodyColor="#8D4B24" bellyColor="#E0BC94" phaseDelay="0.32s" />

            {/* =====================================================
                SANTA'S BAG OF COLOURFUL CHRISTMAS PRESENTS
               ===================================================== */}
            <g transform="translate(263, 12)">
              {/* Wrapped gift boxes peeking from sack */}
              <g transform="rotate(-12 10 10)">
                <rect x="4" y="3" width="11" height="10" rx="1.5" fill="#006B3F" />
                <rect x="8.5" y="3" width="2" height="10" fill="#FCD116" />
                <rect x="4" y="7" width="11" height="2" fill="#FCD116" />
              </g>
              <g transform="rotate(14 18 10)">
                <rect x="14" y="4" width="10" height="9" rx="1.5" fill="#FCD116" />
                <rect x="18" y="4" width="2" height="9" fill="#CE1126" />
                <rect x="14" y="7.5" width="10" height="2" fill="#CE1126" />
              </g>
              <g transform="rotate(4 13 6)">
                <rect x="9" y="0" width="9" height="8" rx="1.5" fill="#2563EB" />
                <rect x="12.5" y="0" width="2" height="8" fill="#FFFFFF" />
              </g>
              {/* Overflowing Gift Sack */}
              <path
                d="M3 14C2 9 7 7 15 7C23 7 28 10 27 17C26.5 23 24 28 15 28C6 28 3.5 22 3 14Z"
                fill="#92400E"
              />
              <path
                d="M6 12C11 14 19 14 24 12"
                stroke="#FCD116"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </g>

            {/* =====================================================
                SANTA CLAUS SEATED IN THE SLEIGH (HOLDING REINS)
               ===================================================== */}
            <g transform="translate(232, 10)">
              {/* Red coat torso */}
              <path
                d="M12 18C12 14 24 14 26 20L27 32H11L12 18Z"
                fill="#CE1126"
              />
              {/* Black belt & gold buckle */}
              <rect x="11.5" y="25" width="15" height="3" rx="0.8" fill="#111827" />
              <rect x="15" y="24.6" width="4.2" height="3.8" rx="0.6" fill="none" stroke="#FCD116" strokeWidth="1.1" />
              {/* White coat fur trim */}
              <rect x="11" y="29.5" width="16" height="3" rx="1.5" fill="#FFFFFF" />

              {/* Extended arm & mitten holding reins */}
              <path
                d="M15 20L5 22.5"
                stroke="#CE1126"
                strokeWidth="4.2"
                strokeLinecap="round"
              />
              <circle cx="8" cy="21.8" r="1.9" fill="#FFFFFF" />
              <circle cx="4.5" cy="22.8" r="2.2" fill="#1F2937" />

              {/* Santa Head & Beard facing LEFT */}
              <circle cx="17.5" cy="11.5" r="4.8" fill="#FDBA74" />
              {/* Rosy cheek & eye */}
              <circle cx="15.5" cy="12" r="1.1" fill="#F87171" opacity="0.65" />
              <circle cx="14.7" cy="10.4" r="0.8" fill="#111827" />
              {/* Fluffy white beard & mustache */}
              <path
                d="M12.5 13C12 17 15 20 19 19.5C22.2 19 23.5 16 22 13C19.5 14 15 14 12.5 13Z"
                fill="#FFFFFF"
              />
              <path
                d="M12.2 12.4C13.8 11.4 15.8 11.8 17 12.8"
                stroke="#FFFFFF"
                strokeWidth="1.8"
                strokeLinecap="round"
              />

              {/* Santa Hat */}
              <path
                d="M13 8.8C13.5 3.8 19.5 1.8 25.2 4.2C27.2 5.1 28.4 6.6 28.8 8.2C26.4 7.6 24 8.2 22.8 9.2L13 8.8Z"
                fill="#CE1126"
              />
              <rect x="12.2" y="7.8" width="11.2" height="2.6" rx="1.3" fill="#FFFFFF" />
              <circle cx="29" cy="8.3" r="2" fill="#FFFFFF" />
            </g>

            {/* =====================================================
                ORNATE CRIMSON & GOLD CHRISTMAS SLEIGH
               ===================================================== */}
            <g transform="translate(204, 30)">
              {/* Gold runners underneath */}
              <path
                d="M8 21C3 21 0 17.5 2 14C3.5 11.5 7 12.5 6.8 15"
                stroke="#FCD116"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              <path
                d="M8 21L94 21C98 21 101 19 102 16.5"
                stroke="#FCD116"
                strokeWidth="2.6"
                strokeLinecap="round"
              />
              {/* Runner struts */}
              <line x1="25" y1="15" x2="23" y2="21" stroke="#EAB308" strokeWidth="2.2" strokeLinecap="round" />
              <line x1="76" y1="15" x2="78" y2="21" stroke="#EAB308" strokeWidth="2.2" strokeLinecap="round" />

              {/* Crimson sleigh body */}
              <path
                d="M12 6C16 14 26 17 42 17H86C94 17 98 11 97 2C91 4 86 7 82 10H36C29 10 25 3 18 2C14 1.4 10.5 3 12 6Z"
                fill="#CE1126"
              />
              {/* Deep shadow panel */}
              <path
                d="M20 12.5C27 15.5 36 16.5 46 16.5H85C90 16.5 93.5 13.5 95 9.5C89 12.5 83 13 77 13H24L20 12.5Z"
                fill="#9E0B1C"
              />
              {/* Gold top rim trim */}
              <path
                d="M12.5 5.2C16 2 23 2.5 28 7C31 9.5 35 10 40 10H82C86.5 10 91 5.5 96.8 2.4"
                stroke="#FCD116"
                strokeWidth="1.9"
                strokeLinecap="round"
              />
              {/* Decorative golden star emblem on sleigh side */}
              <path
                d="M56 11.2L57.1 13.4L59.5 13.7L57.7 15.3L58.2 17.6L56 16.5L53.8 17.6L54.3 15.3L52.5 13.7L54.9 13.4L56 11.2Z"
                fill="#FCD116"
              />
            </g>

            {/* =====================================================
                SUBTLE MAGICAL STARDUST & SPARKLE TRAIL
               ===================================================== */}
            <g>
              <path
                d="M312 30L313.2 33L316 34L313.2 35L312 38L310.8 35L308 34L310.8 33L312 30Z"
                fill="#FCD116"
                className="og-stardust-sparkle"
              />
              <circle cx="322" cy="40" r="1.6" fill="#FDE68A" className="og-stardust-sparkle" style={{ animationDelay: '0.3s' }} />
              <path
                d="M331 24L332 26.5L334.5 27.5L332 28.5L331 31L330 28.5L327.5 27.5L330 26.5L331 24Z"
                fill="#FCD116"
                className="og-stardust-sparkle"
                style={{ animationDelay: '0.6s' }}
              />
              <circle cx="339" cy="36" r="1.4" fill="#FCD116" className="og-stardust-sparkle" style={{ animationDelay: '0.2s' }} />
              <circle cx="347" cy="29" r="1.1" fill="#FDE68A" className="og-stardust-sparkle" style={{ animationDelay: '0.8s' }} />
              <circle cx="353" cy="38" r="1" fill="#FCD116" className="og-stardust-sparkle" style={{ animationDelay: '0.5s' }} />
            </g>
          </svg>
        </div>
      </div>
    </div>
  );
};
