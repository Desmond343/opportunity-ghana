import React, { useState } from 'react';
import { X } from 'lucide-react';
import { CHRISTMAS_SEASON_CONFIG, useChristmasSeason } from '../../config/christmasConfig';

export const ChristmasGreetingBanner: React.FC = () => {
  const { isActive, features } = useChristmasSeason();
  const [dismissed, setDismissed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(CHRISTMAS_SEASON_CONFIG.bannerDismissKey) === 'true';
    } catch {
      return false;
    }
  });

  if (!isActive || !features.greetingBanner || dismissed) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(CHRISTMAS_SEASON_CONFIG.bannerDismissKey, 'true');
    } catch {
      // Ignore storage failures
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 pt-2 pb-2 md:pb-3">
      <div
        role="region"
        aria-label="Seasonal Christmas greeting"
        className="relative overflow-hidden rounded-xl sm:rounded-2xl border border-emerald-200/80 dark:border-emerald-800/60 bg-gradient-to-r from-emerald-50/90 via-white to-amber-50/75 dark:from-[#0F1F1A] dark:via-[#141B29] dark:to-[#1F1A11] shadow-2xs transition-colors"
      >
        {/* Subtle festive Ghana + Christmas top hairline accent */}
        <div
          aria-hidden="true"
          className="h-[2px] w-full bg-gradient-to-r from-[#006B3F] via-[#FCD116] to-[#CE1126] opacity-85"
        />

        <div className="flex items-center justify-between gap-2.5 px-3 py-2 sm:px-4 sm:py-2.5">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
            <span
              aria-hidden="true"
              className="text-sm sm:text-base leading-none shrink-0"
            >
              🎄
            </span>
            <p className="text-[11px] sm:text-xs md:text-[13px] font-medium text-slate-700 dark:text-slate-200 leading-snug font-sans">
              <span className="font-bold text-[#006B3F] dark:text-emerald-300">
                Merry Christmas from Opportunity Ghana!
              </span>{' '}
              <span className="text-slate-600 dark:text-slate-300">
                May this season bring new opportunities, growth and success.
              </span>
            </p>
          </div>

          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss Christmas greeting"
            title="Dismiss greeting"
            className="min-w-[32px] min-h-[32px] -mr-1 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
