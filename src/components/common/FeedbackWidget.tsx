import React, { useState, useEffect, useRef } from 'react';
import {
  MessageSquarePlus,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Send
} from 'lucide-react';
import { useAuth } from '../../services/authContext';
import type { FeedbackCategory } from '../../types/database';
import { FEEDBACK_CATEGORIES, FeedbackService } from '../../services/feedbackService';

interface FeedbackWidgetProps {
  currentPath: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const FeedbackWidget: React.FC<FeedbackWidgetProps> = ({ currentPath }) => {
  const { currentUser, getIdToken } = useAuth();
  const [isOpen, setIsOpen] = useState(false);

  const [category, setCategory] = useState<FeedbackCategory | ''>('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [affectedPage, setAffectedPage] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState(''); // honeypot

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submittingRef = useRef(false);

  // Sync email when modal opens or user signs in
  useEffect(() => {
    if (isOpen && currentUser?.email && !email) {
      setEmail(currentUser.email);
    }
  }, [isOpen, currentUser?.email]);

  // Lock body scroll & handle Escape key while modal is open
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submittingRef.current) {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const resetForm = () => {
    setCategory('');
    setSubject('');
    setMessage('');
    setAffectedPage('');
    setEmail(currentUser?.email || '');
    setWebsite('');
    setFieldErrors({});
    setSubmitError(null);
  };

  const openModal = () => {
    setSuccessMessage(null);
    setSubmitError(null);
    if (currentUser?.email && !email) {
      setEmail(currentUser.email);
    }
    setIsOpen(true);
  };

  const closeModal = () => {
    if (submittingRef.current) return;
    setIsOpen(false);
    setSubmitError(null);
    setSuccessMessage(null);
  };

  const validateForm = (): boolean => {
    const errors: Record<string, string> = {};

    if (!category || !FEEDBACK_CATEGORIES.includes(category as FeedbackCategory)) {
      errors.category = 'Please select the type of feedback.';
    }
    if (subject.trim().length < 3) {
      errors.subject = 'Please enter a brief subject (at least 3 characters).';
    }
    if (message.trim().length < 10) {
      errors.message = 'Please share a bit more detail (at least 10 characters).';
    }
    if (email.trim() && !EMAIL_REGEX.test(email.trim())) {
      errors.email = 'Please enter a valid email address or leave this field blank.';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    setSubmitError(null);
    setSuccessMessage(null);

    if (!validateForm()) return;

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const token = currentUser ? await getIdToken().catch(() => null) : null;
      const result = await FeedbackService.submitFeedback(
        {
          category: category as FeedbackCategory,
          subject: subject.trim(),
          message: message.trim(),
          affectedPage: affectedPage.trim(),
          email: email.trim(),
          website
        },
        token
      );
      resetForm();
      setSuccessMessage(result.message);
    } catch (err: any) {
      setSubmitError(
        err?.message || 'Unable to submit your feedback right now. Please try again in a moment.'
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const cleanCurrentRoute = currentPath.split('?')[0] || '/';

  return (
    <>
      {/* Subtle, accessible floating Feedback button */}
      <button
        type="button"
        onClick={openModal}
        aria-label="Open feedback and problem reporting form"
        className="fixed bottom-20 md:bottom-6 right-4 md:right-6 z-40 inline-flex items-center gap-2 rounded-full bg-[#006B3F] hover:bg-[#005632] active:scale-[0.98] text-white px-3.5 py-2.5 md:px-4 md:py-2.5 text-xs md:text-sm font-bold shadow-lg shadow-emerald-950/20 border border-emerald-500/30 transition-all cursor-pointer touch-manipulation"
      >
        <MessageSquarePlus className="w-4 h-4 shrink-0" />
        <span>Feedback</span>
      </button>

      {/* Modal Overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4"
          onClick={closeModal}
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="feedback-modal-title"
            aria-describedby="feedback-modal-description"
            onClick={(e) => e.stopPropagation()}
            className="relative w-full sm:max-w-lg max-h-[92vh] sm:max-h-[88vh] flex flex-col bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 px-5 py-4 sm:px-6 sm:py-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0F141F]/80 shrink-0">
              <div className="space-y-1">
                <h2
                  id="feedback-modal-title"
                  className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white tracking-tight"
                >
                  We&apos;d Love to Hear From You!
                </h2>
                <p
                  id="feedback-modal-description"
                  className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed"
                >
                  Your feedback helps us improve Opportunity Ghana. Tell us about your experience, suggest improvements or report a problem.
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                disabled={submitting}
                aria-label="Close feedback form"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="overflow-y-auto px-5 py-5 sm:px-6 flex-1">
              {successMessage ? (
                <div className="py-6 text-center space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70 text-[#006B3F] dark:text-emerald-400 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div className="space-y-1.5 max-w-sm mx-auto">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Feedback Received
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {successMessage}
                    </p>
                  </div>
                  <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setSuccessMessage(null)}
                      className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      Send Another
                    </button>
                    <button
                      type="button"
                      onClick={closeModal}
                      className="px-5 py-2 rounded-xl bg-[#006B3F] hover:bg-[#005632] text-white text-xs font-bold transition-colors cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                </div>
              ) : (
                <form id="feedback-form" onSubmit={handleSubmit} noValidate className="space-y-4">
                  {/* Honeypot field */}
                  <div className="hidden" aria-hidden="true">
                    <label htmlFor="fb-website">Website</label>
                    <input
                      id="fb-website"
                      type="text"
                      name="website"
                      value={website}
                      onChange={(e) => setWebsite(e.target.value)}
                      tabIndex={-1}
                      autoComplete="off"
                    />
                  </div>

                  {submitError && (
                    <div
                      role="alert"
                      className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/70 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{submitError}</span>
                    </div>
                  )}

                  {/* Type of Feedback */}
                  <div className="space-y-1">
                    <label
                      htmlFor="feedback-category"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-200"
                    >
                      Type of Feedback <span className="text-rose-600">*</span>
                    </label>
                    <select
                      id="feedback-category"
                      value={category}
                      onChange={(e) => {
                        setCategory(e.target.value as FeedbackCategory | '');
                        setFieldErrors((prev) => ({ ...prev, category: '' }));
                      }}
                      disabled={submitting}
                      aria-invalid={Boolean(fieldErrors.category)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0F141F] border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:bg-white dark:focus:bg-[#141B29] focus:border-[#006B3F] focus:ring-2 focus:ring-emerald-600/15 outline-hidden"
                    >
                      <option value="">Select a category...</option>
                      {FEEDBACK_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                    {fieldErrors.category && (
                      <p className="text-xs text-rose-600 dark:text-rose-400">{fieldErrors.category}</p>
                    )}
                  </div>

                  {/* Subject */}
                  <div className="space-y-1">
                    <label
                      htmlFor="feedback-subject"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-200"
                    >
                      Subject <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="feedback-subject"
                      type="text"
                      maxLength={160}
                      value={subject}
                      onChange={(e) => {
                        setSubject(e.target.value);
                        setFieldErrors((prev) => ({ ...prev, subject: '' }));
                      }}
                      disabled={submitting}
                      placeholder="Brief summary of your feedback or issue"
                      aria-invalid={Boolean(fieldErrors.subject)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0F141F] border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:bg-white dark:focus:bg-[#141B29] focus:border-[#006B3F] focus:ring-2 focus:ring-emerald-600/15 outline-hidden"
                    />
                    {fieldErrors.subject && (
                      <p className="text-xs text-rose-600 dark:text-rose-400">{fieldErrors.subject}</p>
                    )}
                  </div>

                  {/* Message */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="feedback-message"
                        className="block text-xs font-bold text-slate-700 dark:text-slate-200"
                      >
                        Your Message <span className="text-rose-600">*</span>
                      </label>
                      <span className="text-[11px] text-slate-400 tabular-nums">
                        {message.length}/4000
                      </span>
                    </div>
                    <textarea
                      id="feedback-message"
                      rows={4}
                      maxLength={4000}
                      value={message}
                      onChange={(e) => {
                        setMessage(e.target.value);
                        setFieldErrors((prev) => ({ ...prev, message: '' }));
                      }}
                      disabled={submitting}
                      placeholder="Please explain your experience, suggestion, or the problem you encountered in detail so our team can understand and help effectively..."
                      aria-invalid={Boolean(fieldErrors.message)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0F141F] border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:bg-white dark:focus:bg-[#141B29] focus:border-[#006B3F] focus:ring-2 focus:ring-emerald-600/15 outline-hidden leading-relaxed resize-y"
                    />
                    {fieldErrors.message && (
                      <p className="text-xs text-rose-600 dark:text-rose-400">{fieldErrors.message}</p>
                    )}
                  </div>

                  {/* Affected Page / Feature (Optional) */}
                  <div className="space-y-1">
                    <label
                      htmlFor="feedback-page"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-200"
                    >
                      Page or Feature Affected{' '}
                      <span className="font-normal text-slate-400">(optional)</span>
                    </label>
                    <input
                      id="feedback-page"
                      type="text"
                      maxLength={250}
                      value={affectedPage}
                      onChange={(e) => setAffectedPage(e.target.value)}
                      disabled={submitting}
                      placeholder={`e.g. ${cleanCurrentRoute === '/' ? 'Homepage, Search, or Email Alerts' : cleanCurrentRoute}`}
                      className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0F141F] border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:bg-white dark:focus:bg-[#141B29] focus:border-[#006B3F] focus:ring-2 focus:ring-emerald-600/15 outline-hidden"
                    />
                  </div>

                  {/* Email Address (Optional for guests, auto-populated for signed-in users) */}
                  <div className="space-y-1">
                    <label
                      htmlFor="feedback-email"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-200"
                    >
                      Email Address{' '}
                      <span className="font-normal text-slate-400">(optional — if you&apos;d like a response)</span>
                    </label>
                    <input
                      id="feedback-email"
                      type="email"
                      maxLength={254}
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setFieldErrors((prev) => ({ ...prev, email: '' }));
                      }}
                      disabled={submitting}
                      placeholder="you@example.com"
                      aria-invalid={Boolean(fieldErrors.email)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#0F141F] border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:bg-white dark:focus:bg-[#141B29] focus:border-[#006B3F] focus:ring-2 focus:ring-emerald-600/15 outline-hidden"
                    />
                    {fieldErrors.email && (
                      <p className="text-xs text-rose-600 dark:text-rose-400">{fieldErrors.email}</p>
                    )}
                  </div>
                </form>
              )}
            </div>

            {/* Footer actions */}
            {!successMessage && (
              <div className="px-5 py-3.5 sm:px-6 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0F141F]/80 flex items-center justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={submitting}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="feedback-form"
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#006B3F] hover:bg-[#005632] disabled:opacity-60 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Submitting...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>Submit Feedback</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
