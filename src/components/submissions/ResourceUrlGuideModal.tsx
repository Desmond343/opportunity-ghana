import React, { useEffect, useRef } from 'react';
import {
  CloudUpload,
  ExternalLink,
  HardDrive,
  ShieldCheck,
  X
} from 'lucide-react';

interface ResourceUrlGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
}

const GOOGLE_DRIVE_STEPS: React.ReactNode[] = [
  <>
    Visit{' '}
    <a
      href="https://drive.google.com"
      target="_blank"
      rel="noopener noreferrer"
      className="font-semibold text-[#006B3F] dark:text-emerald-400 underline underline-offset-2 hover:text-[#005530] dark:hover:text-emerald-300"
    >
      https://drive.google.com
    </a>
    .
  </>,
  'Sign in to a Google account.',
  <>
    Click <strong>New</strong>, then <strong>File upload</strong>.
  </>,
  'Select the resource from your device.',
  'Wait for the upload to complete.',
  <>
    Right-click the uploaded file and select <strong>Share</strong>.
  </>,
  <>
    Under <strong>General access</strong>, change <strong>Restricted</strong> to{' '}
    <strong>Anyone with the link</strong>.
  </>,
  <>
    Set the permission to <strong>Viewer</strong>.
  </>,
  <>
    Click <strong>Copy link</strong>.
  </>,
  'Return to Opportunity Ghana and paste the link into the Resource URL field.'
];

const PRIVACY_GUIDANCE_ITEMS = [
  'The resource must be accessible to people who have the link.',
  'Select Viewer or read-only access — not Editor access.',
  'Test the link in an incognito or private browser window before submitting.',
  'The link must not require your personal account login to view.',
  'Only share materials you own or have permission to distribute.',
  'Do not share confidential, private, or copyrighted materials without permission.'
];

export const ResourceUrlGuideModal: React.FC<ResourceUrlGuideModalProps> = ({
  isOpen,
  onClose,
  returnFocusRef
}) => {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        returnFocusRef?.current?.focus();
      }
      return;
    }

    wasOpenRef.current = true;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      closeButtonRef.current?.focus();
    }, 0);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose, returnFocusRef]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 backdrop-blur-xs p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="resource-url-guide-title"
        aria-describedby="resource-url-guide-intro"
        className="flex w-full max-w-2xl max-h-[90vh] flex-col rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 px-5 py-4 sm:px-7 sm:py-5 shrink-0">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[#006B3F] dark:text-emerald-400">
              <CloudUpload className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="resource-url-guide-title"
                className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white leading-snug"
              >
                How to Get a URL for My Resource
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                Quick guide for turning a saved file into a shareable link
              </p>
            </div>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close guide"
            className="shrink-0 rounded-xl p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-7 sm:py-6 space-y-6">
          <p
            id="resource-url-guide-intro"
            className="text-sm leading-relaxed text-slate-600 dark:text-slate-300"
          >
            If you have PDF files, e-books, study notes, past questions, research papers, Word documents, or other educational materials saved on your phone or computer, you can upload them to a cloud storage service to generate a shareable URL for this form.
          </p>

          {/* Method 1: Google Drive */}
          <section className="rounded-2xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <HardDrive className="h-4 w-4 text-[#006B3F] dark:text-emerald-400 shrink-0" />
                <span>Method 1: Google Drive (Recommended)</span>
              </h3>
              <span className="inline-flex items-center rounded-md bg-emerald-100 dark:bg-emerald-900/60 px-2 py-0.5 text-[11px] font-bold text-[#006B3F] dark:text-emerald-300">
                Recommended
              </span>
            </div>

            <ol className="space-y-2 text-sm text-slate-700 dark:text-slate-200 pl-5 list-decimal marker:font-bold marker:text-[#006B3F] dark:marker:text-emerald-400">
              {GOOGLE_DRIVE_STEPS.map((step, index) => (
                <li key={index} className="leading-relaxed pl-1">
                  {step}
                </li>
              ))}
            </ol>

            <div className="pt-1">
              <a
                href="https://drive.google.com"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-[#006B3F] hover:bg-[#005530] px-4 py-2.5 text-sm font-bold text-white transition shadow-xs"
              >
                <span>Open Google Drive</span>
                <ExternalLink className="h-4 w-4" />
              </a>
            </div>
          </section>

          {/* Methods 2 & 3 */}
          <div className="grid gap-4 sm:grid-cols-2">
            {/* Method 2: Dropbox */}
            <section className="flex flex-col justify-between rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3">
              <div className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Method 2: Dropbox
                </h3>
                <p className="text-xs sm:text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  Upload your file to{' '}
                  <a
                    href="https://www.dropbox.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-[#006B3F] dark:text-emerald-400 underline underline-offset-2"
                  >
                    dropbox.com
                  </a>
                  , select <strong>Share</strong>, create a shared link with view-only access, and copy the link into the Resource URL field.
                </p>
              </div>
              <a
                href="https://www.dropbox.com"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-800 dark:text-slate-100 transition"
              >
                <span>Open Dropbox</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </section>

            {/* Method 3: Microsoft OneDrive */}
            <section className="flex flex-col justify-between rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3">
              <div className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Method 3: Microsoft OneDrive
                </h3>
                <p className="text-xs sm:text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  Upload your file to{' '}
                  <a
                    href="https://onedrive.live.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-[#006B3F] dark:text-emerald-400 underline underline-offset-2"
                  >
                    onedrive.live.com
                  </a>
                  , select <strong>Share</strong>, configure link access so anyone with the link can view, and copy the generated URL.
                </p>
              </div>
              <a
                href="https://onedrive.live.com"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-800 dark:text-slate-100 transition"
              >
                <span>Open OneDrive</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </section>
          </div>

          {/* Sharing & Privacy Guidance */}
          <section className="rounded-2xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/25 p-4 sm:p-5 space-y-3">
            <h3 className="text-sm sm:text-base font-extrabold text-amber-950 dark:text-amber-200 flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>Important Sharing &amp; Privacy Guidance</span>
            </h3>
            <ul className="space-y-2 text-xs sm:text-sm text-amber-950/90 dark:text-amber-100/90 pl-5 list-disc marker:text-amber-600 dark:marker:text-amber-400">
              {PRIVACY_GUIDANCE_ITEMS.map((item, idx) => (
                <li key={idx} className="leading-relaxed">
                  {item}
                </li>
              ))}
            </ul>
          </section>
        </div>

        {/* Footer */}
        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 px-5 py-3.5 sm:px-7 sm:py-4 shrink-0">
          <p className="text-xs text-slate-500 dark:text-slate-400 text-center sm:text-left">
            Your entered form information is kept safe while this guide is open.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex w-full sm:w-auto items-center justify-center rounded-xl bg-slate-900 dark:bg-amber-500 hover:bg-slate-800 dark:hover:bg-amber-400 px-5 py-2.5 text-sm font-bold text-white dark:text-slate-950 transition cursor-pointer shrink-0"
          >
            Close &amp; Return to Form
          </button>
        </div>
      </div>
    </div>
  );
};
