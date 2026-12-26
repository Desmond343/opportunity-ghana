import React, { useEffect, useState } from 'react';
import { ShieldCheck, X, Check } from 'lucide-react';
import {
  getAnalyticsConsentStatus,
  setAnalyticsConsentStatus,
  isPrivacySignalActive,
  trackPageView,
  type AnalyticsConsentStatus
} from '../../services/analyticsService';

interface AnalyticsConsentControlProps {
  currentPath: string;
  isInternalUser: boolean;
  userId?: string;
}

export const OPEN_ANALYTICS_PREFS_EVENT = 'og-open-analytics-prefs';

export const AnalyticsConsentControl: React.FC<AnalyticsConsentControlProps> = ({
  currentPath,
  isInternalUser,
  userId
}) => {
  const [consent, setConsent] = useState<AnalyticsConsentStatus>(() => getAnalyticsConsentStatus());
  const [dntActive, setDntActive] = useState<boolean>(() => isPrivacySignalActive());
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    setDntActive(isPrivacySignalActive());

    const handleConsentChange = () => {
      setConsent(getAnalyticsConsentStatus());
    };
    const handleOpenModal = () => {
      setDntActive(isPrivacySignalActive());
      setConsent(getAnalyticsConsentStatus());
      setModalOpen(true);
    };

    window.addEventListener('og-analytics-consent-changed', handleConsentChange);
    window.addEventListener(OPEN_ANALYTICS_PREFS_EVENT, handleOpenModal);
    return () => {
      window.removeEventListener('og-analytics-consent-changed', handleConsentChange);
      window.removeEventListener(OPEN_ANALYTICS_PREFS_EVENT, handleOpenModal);
    };
  }, []);

  const handleAccept = () => {
    setAnalyticsConsentStatus('granted');
    setConsent('granted');
    setBannerDismissed(true);
    setModalOpen(false);
    trackPageView(currentPath, document.title, { isInternalUser, userId, force: true });
  };

  const handleDecline = () => {
    setAnalyticsConsentStatus('denied');
    setConsent('denied');
    setBannerDismissed(true);
    setModalOpen(false);
  };

  const showBanner = consent === 'unset' && !dntActive && !bannerDismissed && !modalOpen && !isInternalUser;

  return (
    <>
      {showBanner && (
        <aside
          aria-label="Analytics privacy notice"
          className="fixed bottom-20 md:bottom-4 left-3 right-3 sm:right-auto sm:max-w-sm z-40 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-[#141B29]/95 backdrop-blur-md shadow-xl p-4"
        >
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-[#006B3F] dark:text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div className="space-y-2.5 flex-1 min-w-0">
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Privacy-First Analytics
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed mt-0.5">
                  We use anonymous, first-party visit counts to understand which scholarships and resources help visitors most. No passwords, form entries, or ad tracking.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleAccept}
                  className="flex-1 py-1.5 px-3 rounded-lg bg-[#006B3F] hover:bg-emerald-800 text-white text-[11px] font-bold transition-colors cursor-pointer"
                >
                  Accept
                </button>
                <button
                  type="button"
                  onClick={handleDecline}
                  className="flex-1 py-1.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-semibold transition-colors cursor-pointer"
                >
                  Decline
                </button>
              </div>
            </div>
          </div>
        </aside>
      )}

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="analytics-prefs-title"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-700 shadow-2xl p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-[#006B3F] dark:text-emerald-400 flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h2
                    id="analytics-prefs-title"
                    className="text-sm font-extrabold text-slate-900 dark:text-slate-100"
                  >
                    Privacy &amp; Analytics Preferences
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Manage first-party audience measurement
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close privacy preferences"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <p>
                Opportunity Ghana uses lightweight, first-party analytics to measure overall visits, popular pages, traffic sources, and general device categories in accordance with privacy best practices and Ghana&apos;s Data Protection Act.
              </p>
              <ul className="space-y-1.5 text-[11px] bg-slate-50 dark:bg-slate-800/70 rounded-xl p-3 border border-slate-200 dark:border-slate-700">
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-[#006B3F] dark:text-emerald-400 shrink-0" />
                  <span>Query strings, passwords, and form contents are never recorded.</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-[#006B3F] dark:text-emerald-400 shrink-0" />
                  <span>Only coarse country/region headers and device types are aggregated.</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-[#006B3F] dark:text-emerald-400 shrink-0" />
                  <span>Browser Do Not Track and Global Privacy Control signals are honored.</span>
                </li>
              </ul>

              {dntActive ? (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-3 text-[11px] text-amber-800 dark:text-amber-300">
                  Your browser is sending a Do Not Track or Global Privacy Control signal. Analytics tracking is automatically disabled.
                </div>
              ) : (
                <div className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                    Current preference
                  </span>
                  <span
                    className={`text-[11px] font-bold ${
                      consent === 'granted'
                        ? 'text-[#006B3F] dark:text-emerald-400'
                        : consent === 'denied'
                        ? 'text-slate-500 dark:text-slate-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {consent === 'granted'
                      ? 'Enabled'
                      : consent === 'denied'
                      ? 'Disabled'
                      : 'Not selected'}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={handleDecline}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
              >
                Disable Analytics
              </button>
              <button
                type="button"
                onClick={handleAccept}
                disabled={dntActive}
                className="px-4 py-2 rounded-xl bg-[#006B3F] hover:bg-emerald-800 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-bold text-white cursor-pointer"
              >
                Allow Analytics
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
