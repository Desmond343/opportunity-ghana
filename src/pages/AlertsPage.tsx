import React, { useState, useEffect, useRef } from 'react';
import { Mail, CheckCircle2, ShieldCheck, UserMinus, AlertCircle, MapPin, Sliders, Info } from 'lucide-react';
import { OPPORTUNITY_CATEGORIES, GHANA_REGIONS } from '../data/categories';
import { AlertSubscriptionsService } from '../services/alertSubscriptionsService';
import { useAuth } from '../services/authContext';

export const AlertsPage: React.FC<{ onNavigate: (path: string) => void }> = () => {
  const { currentUser } = useAuth();
  const [email, setEmail] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [preferenceToken, setPreferenceToken] = useState<string | null>(null);
  const [tokenStatus, setTokenStatus] = useState<'pending_verification' | 'active' | 'unsubscribed'>('active');
  const [loadingTokenPrefs, setLoadingTokenPrefs] = useState(false);

  const [frequency, setFrequency] = useState<'instant' | 'daily' | 'weekly'>('daily');
  const [selectedCats, setSelectedCats] = useState<string[]>([
    'Scholarships',
    'Jobs',
    'Internships',
    'Grants',
    'Training'
  ]);
  const [selectedRegion, setSelectedRegion] = useState('All Ghana');
  const [consentGiven, setConsentGiven] = useState(true);
  const [saved, setSaved] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [unsubscribing, setUnsubscribing] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState('');
  const [unsubscribedStatus, setUnsubscribedStatus] = useState(false);
  const [infoMessage, setInfoMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [verificationPending, setVerificationPending] = useState(false);
  const [verificationExpired, setVerificationExpired] = useState(false);
  const [verificationSendFailed, setVerificationSendFailed] = useState(false);
  const [resendingVerification, setResendingVerification] = useState(false);
  const [resendCooldownSeconds, setResendCooldownSeconds] = useState(0);
  const [errorHeading, setErrorHeading] = useState('Unable to process');
  const [successHeading, setSuccessHeading] = useState('Preferences Saved Successfully');

  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const urlHandledRef = useRef(false);

  const scheduleBannerReset = () => {
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => setSaved(false), 6000);
  };

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (resendCooldownSeconds <= 0) return;
    const timer = setInterval(() => {
      setResendCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldownSeconds]);

  // Prefill email if logged in and not in token mode
  useEffect(() => {
    if (currentUser?.email && !email && !preferenceToken) {
      setEmail(currentUser.email);
    }
  }, [currentUser, email, preferenceToken]);

  const loadTokenPreferences = async (token: string, skipStatusReset = false) => {
    setLoadingTokenPrefs(true);
    try {
      const prefs = await AlertSubscriptionsService.getPreferencesByToken(token);
      setMaskedEmail(prefs.maskedEmail || '');
      if (Array.isArray(prefs.categories) && prefs.categories.length > 0) {
        setSelectedCats(prefs.categories);
      }
      if (Array.isArray(prefs.regions) && prefs.regions.length > 0) {
        setSelectedRegion(prefs.regions[0]);
      }
      if (prefs.frequency) {
        setFrequency(prefs.frequency);
      }
      setTokenStatus(prefs.status);
      if (!skipStatusReset) {
        if (prefs.status === 'unsubscribed') {
          setUnsubscribedStatus(true);
          setConsentGiven(false);
          setFeedbackMessage(
            'Your subscription is currently unsubscribed. Updating categories below will not reactivate emails unless you choose to resubscribe.'
          );
        } else {
          setUnsubscribedStatus(false);
          setConsentGiven(true);
        }
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Preference link is invalid or expired.');
      setPreferenceToken(null);
    } finally {
      setLoadingTokenPrefs(false);
    }
  };

  useEffect(() => {
    if (urlHandledRef.current) return;
    urlHandledRef.current = true;

    try {
      const params = new URLSearchParams(window.location.search);
      const token = params.get('token')?.trim();
      const urlEmail = params.get('email')?.trim();
      const action = params.get('action')?.trim();
      const verifyStatus = params.get('status')?.trim();

      if (action === 'verify') {
        if (token && token.length >= 32) {
          // Immediately remove the single-use verification token from the URL bar
          try {
            window.history.replaceState({}, '', '/alerts');
          } catch {}
          handleEmailVerification(token);
          return;
        }
        if (verifyStatus === 'verified') {
          setSaved(true);
          setSuccessHeading('Email Verified');
          setFeedbackMessage('Your email address has been successfully verified.');
          setVerificationPending(false);
          setVerificationExpired(false);
        } else if (verifyStatus === 'already_verified') {
          setSaved(true);
          setSuccessHeading('Already Verified');
          setFeedbackMessage('This email address is already verified.');
          setVerificationPending(false);
          setVerificationExpired(false);
        } else if (verifyStatus === 'expired') {
          setVerificationExpired(true);
          setErrorMessage('This verification link has expired. Request a new verification email.');
        } else if (verifyStatus === 'invalid') {
          setVerificationExpired(true);
          setErrorMessage('This verification link is invalid or has already been used. Request a new verification email.');
        } else if (verifyStatus === 'error') {
          setErrorMessage('Unable to verify your email address right now. Please try again in a moment.');
        }
        try {
          window.history.replaceState({}, '', '/alerts');
        } catch {}
        return;
      }

      if (token && token.length >= 16) {
        setPreferenceToken(token);
        if (action === 'unsubscribe') {
          handleTokenUnsubscribe(token);
        } else {
          loadTokenPreferences(token);
        }
        return;
      }

      if (urlEmail) {
        setEmail(urlEmail);
        if (action === 'unsubscribe') {
          // Security: never auto-unsubscribe via unauthenticated email query parameter.
          // Prompt the user to confirm explicitly via the Unsubscribe button.
          setInfoMessage(
            `Please click "Unsubscribe" below to confirm unsubscribing ${urlEmail} from Opportunity Ghana email alerts.`
          );
        }
      }
    } catch {}
  }, []);

  const handleEmailVerification = async (token: string) => {
    setLoadingTokenPrefs(true);
    setErrorMessage('');
    setInfoMessage('');
    setSaved(false);
    setVerificationPending(false);
    setVerificationExpired(false);
    try {
      const res = await AlertSubscriptionsService.verifyEmail(token);
      setSaved(true);
      setSuccessHeading(res.alreadyVerified ? 'Already Verified' : 'Email Verified');
      setFeedbackMessage(res.message || 'Your email address has been successfully verified.');
      setUnsubscribedStatus(false);
    } catch (err: any) {
      if (err?.code === 'verification_expired' || err?.code === 'invalid_token') {
        setVerificationExpired(true);
      }
      setErrorMessage(err?.message || 'This verification link has expired. Request a new verification email.');
    } finally {
      setLoadingTokenPrefs(false);
    }
  };

  const handleResendVerification = async () => {
    const cleanEmail = email.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!cleanEmail || !emailRegex.test(cleanEmail)) {
      setErrorHeading('Invalid Email Address');
      setErrorMessage('Please enter a valid email address in the form below to request a new verification email.');
      return;
    }
    if (resendingVerification || resendCooldownSeconds > 0) return;
    setResendingVerification(true);
    setErrorMessage('');
    setErrorHeading('Unable to process');
    try {
      const res = await AlertSubscriptionsService.resendVerification(cleanEmail);
      if (res.alreadyVerified) {
        setVerificationPending(false);
        setVerificationExpired(false);
        setVerificationSendFailed(false);
        setResendCooldownSeconds(0);
        setSaved(true);
        setSuccessHeading('Already Verified');
        setFeedbackMessage(res.message || 'This email address is already verified.');
      } else if (res.sent) {
        setVerificationPending(true);
        setVerificationExpired(false);
        setVerificationSendFailed(false);
        setInfoMessage(
          res.message ||
            'The verification email has been accepted for processing. Please check your inbox and spam folder to complete registration.'
        );
        if (typeof res.retryAfterSeconds === 'number' && res.retryAfterSeconds > 0) {
          setResendCooldownSeconds(Math.ceil(res.retryAfterSeconds));
        }
      } else {
        // Non-enumerating response for unknown email addresses
        setVerificationPending(true);
        setVerificationExpired(false);
        setVerificationSendFailed(false);
        setInfoMessage(
          res.message ||
            'If this email address is pending verification, a verification email will be accepted for processing.'
        );
      }
    } catch (err: any) {
      if (err?.code === 'rate_limited' || err?.status === 429) {
        const waitSec =
          typeof err?.retryAfterSeconds === 'number' && err.retryAfterSeconds > 0
            ? Math.ceil(err.retryAfterSeconds)
            : 0;
        if (waitSec > 0) setResendCooldownSeconds(waitSec);
        setErrorHeading('Please Wait');
        setErrorMessage(
          err?.message ||
            (waitSec > 0
              ? `Please wait ${waitSec} second${waitSec === 1 ? '' : 's'} before requesting another verification email.`
              : 'Please wait a moment before requesting another verification email.')
        );
      } else if (err?.code === 'email_send_failed' || err?.code === 'email_service_unconfigured') {
        setVerificationPending(false);
        setVerificationSendFailed(true);
        setErrorHeading('Verification Email Not Sent');
        setErrorMessage(
          err?.message ||
            'Your email registration is saved as unverified, but the verification email could not be sent. Please try again.'
        );
      } else {
        setErrorHeading(err?.code === 'invalid_email' ? 'Invalid Email Address' : 'Unable to process');
        setErrorMessage(err?.message || 'Failed to resend verification email. Please try again.');
      }
    } finally {
      setResendingVerification(false);
    }
  };

  const handleTokenUnsubscribe = async (token: string) => {
    if (unsubscribing || submitting) return;
    setUnsubscribing(true);
    setErrorMessage('');
    setInfoMessage('');
    setSaved(false);
    try {
      const res = await AlertSubscriptionsService.unsubscribe({ token });
      setUnsubscribedStatus(true);
      setTokenStatus('unsubscribed');
      setConsentGiven(false);
      setFeedbackMessage(res.message || 'You have been successfully unsubscribed from email alerts.');
      await loadTokenPreferences(token, true);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not process your unsubscribe request.');
    } finally {
      setUnsubscribing(false);
    }
  };

  const handleEmailUnsubscribe = async (targetEmail: string) => {
    if (unsubscribing || submitting) return;
    if (preferenceToken) {
      await handleTokenUnsubscribe(preferenceToken);
      return;
    }

    const clean = targetEmail.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!clean || !emailRegex.test(clean)) {
      setErrorMessage('Please enter a valid email address to unsubscribe.');
      return;
    }

    setUnsubscribing(true);
    setErrorMessage('');
    setInfoMessage('');
    setSaved(false);
    try {
      const res = await AlertSubscriptionsService.unsubscribe({ email: clean });
      setUnsubscribedStatus(true);
      setFeedbackMessage(res.message || 'You have been successfully unsubscribed from email alerts.');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not process unsubscribe request.');
    } finally {
      setUnsubscribing(false);
    }
  };

  const exitTokenMode = () => {
    setPreferenceToken(null);
    setMaskedEmail('');
    setTokenStatus('active');
    setConsentGiven(true);
    setUnsubscribedStatus(false);
    setFeedbackMessage('');
    setErrorMessage('');
    setInfoMessage('');
    if (currentUser?.email) setEmail(currentUser.email);
    try {
      window.history.replaceState({}, '', '/alerts');
    } catch {}
  };

  const toggleCategory = (catId: string) => {
    setSelectedCats((prev) =>
      prev.includes(catId) ? prev.filter((c) => c !== catId) : [...prev, catId]
    );
  };

  const selectAllCategories = () => {
    setSelectedCats(OPPORTUNITY_CATEGORIES.map((c) => c.id));
  };

  const clearAllCategories = () => {
    setSelectedCats([]);
  };

  const handleTokenPreferenceSubmit = async (reactivate: boolean) => {
    if (!preferenceToken || submitting || unsubscribing) return;
    setErrorMessage('');
    setInfoMessage('');
    setSaved(false);

    if (selectedCats.length === 0) {
      setErrorMessage('Please select at least one opportunity category to receive relevant updates.');
      return;
    }

    if (reactivate && !consentGiven) {
      setErrorMessage('Please confirm your consent to reactivate Opportunity Ghana email alerts.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await AlertSubscriptionsService.updatePreferences({
        token: preferenceToken,
        categories: selectedCats,
        regions: [selectedRegion],
        frequency,
        reactivate,
        consentGiven: reactivate ? true : undefined
      });
      setTokenStatus(res.preferences.status);
      setUnsubscribedStatus(res.preferences.status === 'unsubscribed');
      setFeedbackMessage(res.message);
      setSaved(true);
      scheduleBannerReset();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to update alert preferences. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || unsubscribing) return;

    if (preferenceToken) {
      await handleTokenPreferenceSubmit(tokenStatus === 'active' || consentGiven);
      return;
    }

    setErrorMessage('');
    setInfoMessage('');
    setSaved(false);
    const cleanEmail = email.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!cleanEmail || !emailRegex.test(cleanEmail)) {
      setErrorMessage('Please enter a valid email address (e.g. name@domain.com).');
      return;
    }

    if (!consentGiven) {
      setErrorMessage('Please confirm your consent to receive Opportunity Ghana email alerts.');
      return;
    }

    if (selectedCats.length === 0) {
      setErrorMessage('Please select at least one opportunity category to receive relevant updates.');
      return;
    }

    setSubmitting(true);
    setErrorHeading('Unable to process');
    try {
      const res = await AlertSubscriptionsService.subscribe({
        email: cleanEmail,
        categories: selectedCats,
        regions: [selectedRegion],
        frequency,
        source: 'Email Alerts Page',
        userId: currentUser?.id,
        consentGiven: true
      });
      setVerificationExpired(false);
      if (res.verificationRequired) {
        setSaved(false);
        setUnsubscribedStatus(false);
        if (res.emailSent) {
          setVerificationPending(true);
          setVerificationSendFailed(false);
          setInfoMessage(
            res.message ||
              'The verification email has been accepted for processing. Please check your inbox and spam folder to complete registration.'
          );
          if (typeof res.retryAfterSeconds === 'number' && res.retryAfterSeconds > 0) {
            setResendCooldownSeconds(Math.ceil(res.retryAfterSeconds));
          }
        } else {
          // Email was NOT accepted by the provider — never show a fake "email sent" banner
          setVerificationPending(false);
          setVerificationSendFailed(true);
          setInfoMessage('');
          setErrorHeading('Verification Email Not Sent');
          setErrorMessage(
            res.message ||
              'Your email registration is saved as unverified, but the verification email could not be sent. Please try again.'
          );
        }
      } else if (res.alreadyVerified) {
        setVerificationPending(false);
        setVerificationSendFailed(false);
        setSaved(true);
        setSuccessHeading('Already Verified');
        setFeedbackMessage(res.message || 'This email address is already verified.');
        setUnsubscribedStatus(false);
        scheduleBannerReset();
      } else {
        setVerificationPending(false);
        setVerificationSendFailed(false);
        setSuccessHeading('Preferences Saved Successfully');
        setFeedbackMessage(res.message || 'Your email alert preferences have been successfully updated.');
        setSaved(true);
        setUnsubscribedStatus(false);
        scheduleBannerReset();
      }
    } catch (err: any) {
      if (err?.code === 'rate_limited' || err?.status === 429) {
        const waitSec =
          typeof err?.retryAfterSeconds === 'number' && err.retryAfterSeconds > 0
            ? Math.ceil(err.retryAfterSeconds)
            : 0;
        if (waitSec > 0) setResendCooldownSeconds(waitSec);
        setErrorHeading('Please Wait');
      } else if (err?.code === 'invalid_email') {
        setErrorHeading('Invalid Email Address');
      } else {
        setErrorHeading('Unable to process');
      }
      setErrorMessage(err?.message || 'Failed to update alert preferences. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const isBusy = submitting || unsubscribing || loadingTokenPrefs;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Editorial Header */}
      <div className="border-b border-slate-200 dark:border-slate-800 pb-5">
        <div className="flex items-center gap-2 mb-1">
          <Mail className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
          <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
            Verified Email Dispatch Engine
          </span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight">
          Email Opportunity Alert Preferences
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
          Stay ahead with verified opportunity alerts delivered straight to your email. Choose your target opportunity categories and location preferences to receive curated updates as soon as deadlines are verified by our editors.
        </p>
      </div>

      {/* Info / verification pending banner */}
      {infoMessage && (
        <div className="p-4 bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 rounded-2xl text-sky-900 dark:text-sky-200 text-xs sm:text-sm font-semibold flex items-start gap-3 animate-in fade-in">
          <Info className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-bold">
              {verificationPending ? 'Verification Email Accepted' : 'Action Confirmation Required'}
            </p>
            <p className="text-xs text-sky-800 dark:text-sky-300 mt-0.5">{infoMessage}</p>
            {verificationPending && (
              <button
                type="button"
                disabled={resendingVerification || resendCooldownSeconds > 0}
                onClick={handleResendVerification}
                className="mt-2 text-xs font-bold text-sky-700 dark:text-sky-300 underline hover:text-sky-900 dark:hover:text-sky-100 cursor-pointer disabled:opacity-60 disabled:no-underline"
              >
                {resendingVerification
                  ? 'Sending...'
                  : resendCooldownSeconds > 0
                  ? `Resend available in ${resendCooldownSeconds}s`
                  : 'Resend verification email'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Unsubscribed banner */}
      {unsubscribedStatus && (
        <div className="p-4 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 rounded-2xl text-amber-900 dark:text-amber-200 text-xs sm:text-sm font-semibold flex items-start gap-3 animate-in fade-in">
          <UserMinus className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Subscription Status: Unsubscribed</p>
            <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">
              {feedbackMessage || 'You have been unsubscribed from email alerts. You will no longer receive alert emails unless you explicitly choose to resubscribe.'}
            </p>
          </div>
        </div>
      )}

      {/* Success banner */}
      {saved && (
        <div className="p-4 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-2xl text-emerald-900 dark:text-emerald-200 text-xs sm:text-sm font-semibold flex items-start gap-3 animate-in fade-in">
          <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">{successHeading}</p>
            <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-0.5">
              {feedbackMessage || 'Your email alert preferences are active. Verified matching opportunities will be dispatched to your inbox.'}
            </p>
          </div>
        </div>
      )}

      {/* Error banner */}
      {errorMessage && (
        <div className="p-4 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 rounded-2xl text-rose-900 dark:text-rose-200 text-xs sm:text-sm font-semibold flex items-start gap-3 animate-in fade-in">
          <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-bold">{errorHeading}</p>
            <p className="text-xs text-rose-800 dark:text-rose-300 mt-0.5">{errorMessage}</p>
            {(verificationExpired || verificationSendFailed) && (
              <button
                type="button"
                disabled={resendingVerification || resendCooldownSeconds > 0}
                onClick={handleResendVerification}
                className="mt-2 text-xs font-bold text-rose-700 dark:text-rose-300 underline hover:text-rose-900 dark:hover:text-rose-100 cursor-pointer disabled:opacity-60 disabled:no-underline"
              >
                {resendingVerification
                  ? 'Sending...'
                  : resendCooldownSeconds > 0
                  ? `Retry available in ${resendCooldownSeconds}s`
                  : verificationSendFailed
                  ? 'Retry verification email'
                  : 'Request a new verification email'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Subscription & Preference Form */}
      <form onSubmit={handleSave} className="bg-white dark:bg-[#141B29] rounded-3xl border border-slate-200/90 dark:border-slate-800 p-6 sm:p-8 shadow-xs space-y-6">
        {/* Email Address */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Mail className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span>Email Address <span className="text-rose-600">*</span></span>
            </label>
            {preferenceToken && (
              <button
                type="button"
                onClick={exitTokenMode}
                disabled={isBusy}
                className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                Use a different email
              </button>
            )}
          </div>

          {preferenceToken ? (
            <input
              type="text"
              readOnly
              value={loadingTokenPrefs ? 'Loading subscriber...' : maskedEmail || 'Verified subscriber link'}
              className="w-full text-xs sm:text-sm p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 focus:outline-none"
            />
          ) : (
            <input
              type="email"
              required
              disabled={isBusy}
              placeholder="e.g. kwame.mensah@ug.edu.gh"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setErrorMessage('');
              }}
              className="w-full text-xs sm:text-sm p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:opacity-60"
            />
          )}
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            We only send verified educational and career opportunity alerts. No spam or third-party sharing.
          </p>
        </div>

        {/* Opportunity Categories Selection */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-slate-400" />
              <span>Target Opportunity Categories ({selectedCats.length} selected)</span>
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={selectAllCategories}
                className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer disabled:opacity-50"
              >
                Select All
              </button>
              <span className="text-slate-300 dark:text-slate-600 text-[11px]">•</span>
              <button
                type="button"
                disabled={isBusy}
                onClick={clearAllCategories}
                className="text-[11px] font-bold text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 hover:underline cursor-pointer disabled:opacity-50"
              >
                Clear All
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 pt-1">
            {OPPORTUNITY_CATEGORIES.map((cat) => {
              const active = selectedCats.includes(cat.id);
              return (
                <button
                  type="button"
                  key={cat.id}
                  disabled={isBusy}
                  onClick={() => toggleCategory(cat.id)}
                  className={`p-3 rounded-xl border text-left text-xs transition-all cursor-pointer flex items-center justify-between gap-2 disabled:opacity-60 ${
                    active
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-950 dark:text-emerald-100 font-bold shadow-xs'
                      : 'bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 font-medium'
                  }`}
                >
                  <span className="truncate">{cat.name}</span>
                  {active ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <div className="w-4 h-4 rounded-full border border-slate-300 dark:border-slate-600 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Location & Region Preference */}
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2 flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-slate-400" />
            <span>Primary Location Preference</span>
          </label>
          <select
            value={selectedRegion}
            disabled={isBusy}
            onChange={(e) => setSelectedRegion(e.target.value)}
            className="w-full text-xs sm:text-sm p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 disabled:opacity-60"
          >
            <option value="All Ghana">All Ghana (Nationwide & Regional)</option>
            <option value="Remote / Online">Remote / Online Only</option>
            <optgroup label="Ghana Regions">
              {GHANA_REGIONS.filter((r) => r !== 'All Ghana' && r !== 'Remote / Online').map((r) => (
                <option key={r} value={r}>
                  {r} Region
                </option>
              ))}
            </optgroup>
          </select>
        </div>

        {/* Dispatch Frequency */}
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2">
            Dispatch Frequency
          </label>
          <div className="grid grid-cols-3 gap-2.5">
            {[
              { id: 'daily', label: 'Daily Digest', desc: 'Curated daily recap' },
              { id: 'weekly', label: 'Weekly Summary', desc: 'Weekend roundup' },
              { id: 'instant', label: 'Instant Drops', desc: 'As openings verify' }
            ].map((f) => {
              const isSelected = frequency === f.id;
              return (
                <button
                  type="button"
                  key={f.id}
                  disabled={isBusy}
                  onClick={() => setFrequency(f.id as any)}
                  className={`p-3 rounded-xl border text-left cursor-pointer transition-all disabled:opacity-60 ${
                    isSelected
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-400 dark:border-emerald-600 text-emerald-900 dark:text-emerald-100 font-bold'
                      : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <p className="text-xs font-bold">{f.label}</p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">{f.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Consent Checkbox */}
        <div className="pt-2">
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              disabled={isBusy}
              checked={consentGiven}
              onChange={(e) => {
                setConsentGiven(e.target.checked);
                if (e.target.checked) setErrorMessage('');
              }}
              className="mt-0.5 rounded text-emerald-700 focus:ring-emerald-600 cursor-pointer"
            />
            <span className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {preferenceToken && tokenStatus === 'unsubscribed'
                ? 'I agree to reactivate and receive verified email notifications matching my selected opportunity preferences from Opportunity Ghana.'
                : 'I agree to receive verified email notifications matching my selected opportunity preferences from Opportunity Ghana. I can update my preferences or unsubscribe at any time with one click.'}
            </span>
          </label>
        </div>

        {/* Action Buttons */}
        {preferenceToken && tokenStatus === 'unsubscribed' ? (
          <div className="flex flex-col sm:flex-row gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleTokenPreferenceSubmit(false)}
              className="flex-1 py-3.5 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 text-slate-800 dark:text-slate-200 font-bold text-xs sm:text-sm rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              <span>{submitting ? 'Saving...' : 'Update Preferences Only (Keep Unsubscribed)'}</span>
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleTokenPreferenceSubmit(true)}
              className="flex-1 py-3.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-bold text-xs sm:text-sm rounded-xl shadow-xs transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{submitting ? 'Activating...' : 'Resubscribe & Activate Email Alerts'}</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="submit"
              disabled={isBusy}
              className="flex-1 py-3.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-bold text-xs sm:text-sm rounded-xl shadow-xs transition-colors cursor-pointer flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{submitting ? 'Saving Preferences...' : 'Save & Activate Email Alerts'}</span>
            </button>

            {(email || preferenceToken) && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleEmailUnsubscribe(email)}
                className="px-5 py-3.5 border border-slate-200 dark:border-slate-700 hover:border-rose-300 dark:hover:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-600 dark:text-slate-400 hover:text-rose-700 dark:hover:text-rose-300 font-semibold text-xs sm:text-sm rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                <UserMinus className="w-4 h-4 text-slate-400 hover:text-rose-600" />
                <span>{unsubscribing ? 'Processing...' : 'Unsubscribe'}</span>
              </button>
            )}
          </div>
        )}
      </form>

      {/* Unsubscribe Information Card */}
      <div className="p-6 bg-slate-50 dark:bg-slate-900/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">
            Need to pause or cancel email notifications?
          </h2>
          <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Every email sent by Opportunity Ghana includes an instant one-click unsubscribe link at the footer. You can also unsubscribe on this page anytime.
          </p>
        </div>
        <button
          type="button"
          disabled={isBusy}
          onClick={() => {
            if (preferenceToken) {
              handleTokenUnsubscribe(preferenceToken);
            } else if (email.trim()) {
              handleEmailUnsubscribe(email);
            } else {
              setErrorMessage('Enter your email address in the form above to unsubscribe.');
            }
          }}
          className="text-xs font-bold text-rose-600 hover:text-rose-700 dark:text-rose-400 underline shrink-0 cursor-pointer disabled:opacity-50"
        >
          {unsubscribing ? 'Processing...' : 'Unsubscribe email now'}
        </button>
      </div>
    </div>
  );
};
