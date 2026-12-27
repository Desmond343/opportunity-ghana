import React, { useEffect, useRef, useState } from 'react';
import { Opportunity } from '../../types/database';
import { ArrowUpRight } from 'lucide-react';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface RevealOnScrollProps {
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
}

export const RevealOnScroll: React.FC<RevealOnScrollProps> = ({
  children,
  className = '',
  delayMs = 0
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(() => {
    if (typeof window === 'undefined') return true;
    return prefersReducedMotion() || typeof IntersectionObserver === 'undefined';
  });

  useEffect(() => {
    if (visible) return;
    const node = ref.current;
    if (!node) {
      setVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.05, rootMargin: '0px 0px -24px 0px' }
    );

    observer.observe(node);

    // Fallback safety so content never remains hidden on unusual viewports
    const fallbackTimer = setTimeout(() => setVisible(true), 1200);

    return () => {
      observer.disconnect();
      clearTimeout(fallbackTimer);
    };
  }, [visible]);

  return (
    <div
      ref={ref}
      style={delayMs > 0 && visible ? { transitionDelay: `${delayMs}ms` } : undefined}
      className={`og-reveal ${visible ? 'og-reveal-visible' : ''} ${className}`}
    >
      {children}
    </div>
  );
};

interface AnimatedStatNumberProps {
  value: number;
  suffix?: string;
  durationMs?: number;
}

export const AnimatedStatNumber: React.FC<AnimatedStatNumberProps> = ({
  value,
  suffix = '',
  durationMs = 850
}) => {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [displayValue, setDisplayValue] = useState(() =>
    prefersReducedMotion() ? value : 0
  );
  const hasAnimatedRef = useRef(false);

  useEffect(() => {
    if (value <= 0) {
      setDisplayValue(0);
      return;
    }

    if (prefersReducedMotion()) {
      setDisplayValue(value);
      return;
    }

    const node = ref.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setDisplayValue(value);
      return;
    }

    let rafId: number | null = null;

    const startAnimation = () => {
      if (hasAnimatedRef.current) {
        setDisplayValue(value);
        return;
      }
      hasAnimatedRef.current = true;
      const startTime = performance.now();

      const step = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(elapsed / durationMs, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        setDisplayValue(Math.round(eased * value));
        if (progress < 1) {
          rafId = requestAnimationFrame(step);
        } else {
          setDisplayValue(value);
        }
      };

      rafId = requestAnimationFrame(step);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          startAnimation();
          observer.disconnect();
        }
      },
      { threshold: 0.2 }
    );

    observer.observe(node);

    return () => {
      observer.disconnect();
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [value, durationMs]);

  return (
    <span ref={ref} className="tabular-nums">
      {displayValue.toLocaleString()}
      {suffix}
    </span>
  );
};

interface LiveHighlightsTickerProps {
  opportunities: Opportunity[];
  onNavigate: (path: string) => void;
}

export const LiveHighlightsTicker: React.FC<LiveHighlightsTickerProps> = ({
  opportunities,
  onNavigate
}) => {
  if (!opportunities || opportunities.length === 0) return null;

  const items = opportunities.slice(0, 10);
  const loopItems = [...items, ...items];

  const handleOpen = (opp: Opportunity) => {
    if (opp.customNavigationPath) {
      onNavigate(opp.customNavigationPath);
    } else if (opp.category === 'Admissions' && opp.institutionSlug) {
      onNavigate(`/institutions/${opp.institutionSlug}`);
    } else {
      onNavigate(`/opportunities/${opp.slug}`);
    }
  };

  return (
    <div
      aria-label="Latest verified opportunities highlights"
      className="og-marquee-viewport relative w-full overflow-hidden border-b border-slate-200/80 dark:border-slate-800/80 bg-white/85 dark:bg-[#0F141F]/90 backdrop-blur-md"
    >
      {/* Subtle left/right edge fades */}
      <div className="pointer-events-none absolute inset-y-0 left-0 w-10 sm:w-20 bg-gradient-to-r from-white dark:from-[#0F141F] to-transparent z-10" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-10 sm:w-20 bg-gradient-to-l from-white dark:from-[#0F141F] to-transparent z-10" />

      <div className="og-marquee-track py-2 sm:py-2.5 flex items-center gap-6 sm:gap-8">
        {loopItems.map((opp, idx) => (
          <button
            key={`${opp.id}-${idx}`}
            type="button"
            onClick={() => handleOpen(opp)}
            className="group inline-flex items-center gap-2 text-xs whitespace-nowrap shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#006B3F] dark:focus-visible:ring-emerald-400 rounded-md px-1"
          >
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#006B3F] dark:text-[#FCD116]">
              {opp.category}
            </span>
            <span className="font-medium text-slate-700 dark:text-slate-200 group-hover:text-[#006B3F] dark:group-hover:text-emerald-300 transition-colors max-w-[260px] sm:max-w-[340px] truncate">
              {opp.title}
            </span>
            {opp.organizationName && (
              <span className="hidden sm:inline text-slate-400 dark:text-slate-500">
                — {opp.organizationName}
              </span>
            )}
            <ArrowUpRight className="w-3 h-3 text-slate-400 dark:text-slate-500 group-hover:text-[#006B3F] dark:group-hover:text-[#FCD116] transition-colors shrink-0" />
          </button>
        ))}
      </div>
    </div>
  );
};
