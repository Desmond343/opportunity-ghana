import { useState, useEffect } from 'react';

export type ChristmasSeasonMode = 'auto' | 'enabled' | 'disabled';

export interface ChristmasSeasonConfig {
  /**
   * Master switch for the entire Christmas experience.
   * - 'auto': Automatically activates between seasonStart and seasonEnd each year.
   * - 'enabled': Always active regardless of date.
   * - 'disabled': Completely disables all Christmas decorations & animations site-wide.
   */
  mode: ChristmasSeasonMode;
  seasonStart: { month: number; day: number }; // 1-indexed month (12 = December)
  seasonEnd: { month: number; day: number };   // 1-indexed month (1 = January)
  bannerDismissKey: string;
  localOverrideKey: string;
  features: {
    snowfall: boolean;
    navbarSantaHat: boolean;
    lightsBar: boolean;
    greetingBanner: boolean;
    heroDecor: boolean;
    santaFlight: boolean;
  };
}

export const CHRISTMAS_SEASON_CONFIG: ChristmasSeasonConfig = {
  mode: 'auto',
  seasonStart: { month: 12, day: 1 },
  seasonEnd: { month: 1, day: 6 },
  bannerDismissKey: 'og_christmas_banner_dismissed_2026',
  localOverrideKey: 'og_christmas_season_override',
  features: {
    snowfall: true,
    navbarSantaHat: true,
    lightsBar: true,
    greetingBanner: true,
    heroDecor: true,
    santaFlight: true
  }
};

function isDateInSeasonalWindow(
  date: Date,
  start: { month: number; day: number },
  end: { month: number; day: number }
): boolean {
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const currentMD = month * 100 + day;
  const startMD = start.month * 100 + start.day;
  const endMD = end.month * 100 + end.day;

  if (startMD <= endMD) {
    return currentMD >= startMD && currentMD <= endMD;
  }
  // Wraps across year-end (e.g. Dec 1 -> Jan 6)
  return currentMD >= startMD || currentMD <= endMD;
}

export function getChristmasLocalOverride(): ChristmasSeasonMode | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.localStorage.getItem(CHRISTMAS_SEASON_CONFIG.localOverrideKey);
    if (val === 'enabled' || val === 'disabled' || val === 'auto') {
      return val;
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

export function setChristmasLocalOverride(mode: ChristmasSeasonMode | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!mode || mode === 'auto') {
      window.localStorage.removeItem(CHRISTMAS_SEASON_CONFIG.localOverrideKey);
    } else {
      window.localStorage.setItem(CHRISTMAS_SEASON_CONFIG.localOverrideKey, mode);
    }
    window.dispatchEvent(new CustomEvent('christmas-config-changed'));
  } catch {
    // Ignore storage access errors
  }
}

export function isChristmasSeasonActive(now: Date = new Date()): boolean {
  const effectiveMode = getChristmasLocalOverride() ?? CHRISTMAS_SEASON_CONFIG.mode;
  if (effectiveMode === 'disabled') return false;
  if (effectiveMode === 'enabled') return true;
  return isDateInSeasonalWindow(
    now,
    CHRISTMAS_SEASON_CONFIG.seasonStart,
    CHRISTMAS_SEASON_CONFIG.seasonEnd
  );
}

export function useChristmasSeason() {
  const [isActive, setIsActive] = useState<boolean>(() => isChristmasSeasonActive());
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const [isMobile, setIsMobile] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(max-width: 767px)').matches;
  });

  useEffect(() => {
    const refresh = () => setIsActive(isChristmasSeasonActive());
    window.addEventListener('christmas-config-changed', refresh);
    window.addEventListener('storage', refresh);

    const motionMq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    const mobileMq = window.matchMedia ? window.matchMedia('(max-width: 767px)') : null;

    const handleMotionChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    const handleMobileChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);

    if (motionMq) {
      setPrefersReducedMotion(motionMq.matches);
      motionMq.addEventListener('change', handleMotionChange);
    }
    if (mobileMq) {
      setIsMobile(mobileMq.matches);
      mobileMq.addEventListener('change', handleMobileChange);
    }

    return () => {
      window.removeEventListener('christmas-config-changed', refresh);
      window.removeEventListener('storage', refresh);
      motionMq?.removeEventListener('change', handleMotionChange);
      mobileMq?.removeEventListener('change', handleMobileChange);
    };
  }, []);

  return {
    isActive,
    prefersReducedMotion,
    isMobile,
    features: CHRISTMAS_SEASON_CONFIG.features
  };
}
