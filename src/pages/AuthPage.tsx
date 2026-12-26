import React, { useState, useEffect } from 'react';
import { useAuth } from '../services/authContext';
import { isValidAuthEmail, normalizeAuthEmail } from '../services/firebase/authService';
import { EDUCATION_LEVELS } from '../data/categories';
import {
  ArrowRight,
  ExternalLink,
  Copy,
  Check,
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
  X
} from 'lucide-react';

import {
  buildAuthRedirectPath,
  consumePendingAuthRedirect,
  isSubmissionRedirectTarget,
  resolveAuthRedirectTarget,
  savePendingAuthRedirect
} from '../utils/authRedirect';

interface AuthPageProps {
  mode: 'login' | 'signup';
  onNavigate: (path: string) => void;
  queryString?: string;
}

type ErrorAction = 'forgot-password' | 'switch-to-login' | 'switch-to-signup' | null;

interface AuthErrorFeedback {
  message: string;
  action: ErrorAction;
}

export function mapAuthError(err: any, isLogin: boolean): AuthErrorFeedback {
  const code: string = err?.code || '';

  switch (code) {
    case 'auth/invalid-credential':
      return {
        message: isLogin
          ? 'Incorrect email address or password. Please check your details and try again, or reset your password.'
          : 'Unable to complete registration with these credentials. Please check your email and password and try again.',
        action: isLogin ? 'forgot-password' : null
      };
    case 'auth/wrong-password':
      return {
        message: 'Incorrect password for this account. Please try again or use Forgot Password to reset it.',
        action: 'forgot-password'
      };
    case 'auth/user-not-found':
      return {
        message: 'No account was found with this email address. Please check for typos or create a new account.',
        action: 'switch-to-signup'
      };
    case 'auth/email-already-in-use':
      return {
        message: 'An account with this email address already exists. Please sign in instead, or reset your password if you forgot it.',
        action: 'switch-to-login'
      };
    case 'auth/invalid-email':
      return {
        message: 'Please enter a valid email address (for example, name@example.com).',
        action: null
      };
    case 'auth/missing-password':
      return {
        message: 'Please enter your password to continue.',
        action: null
      };
    case 'auth/weak-password':
      return {
        message: 'Password is too weak. Please use at least 6 characters (8+ with letters and numbers recommended).',
        action: null
      };
    case 'auth/user-disabled':
      return {
        message: 'This account has been disabled. Please contact Opportunity Ghana support for assistance.',
        action: null
      };
    case 'auth/too-many-requests':
      return {
        message: 'Too many unsuccessful attempts. For security, please wait a few minutes or reset your password.',
        action: 'forgot-password'
      };
    case 'auth/network-request-failed':
      return {
        message: 'Network connection error. Please check your internet connection and try again.',
        action: null
      };
    case 'auth/operation-not-allowed':
      return {
        message: 'Email/password sign-in is currently unavailable in Firebase Console for project "opportunity-ghana". Please contact the administrator.',
        action: null
      };
    case 'auth/not-initialized':
      return {
        message: 'Authentication service is not ready yet. Please refresh the page and try again.',
        action: null
      };
    default:
      return {
        message: err?.message || 'Authentication error. Please try again.',
        action: null
      };
  }
}

export const AuthPage: React.FC<AuthPageProps> = ({ mode, onNavigate, queryString }) => {
  const { loginWithPassword, loginWithGoogle, signup } = useAuth();
  const [isLogin, setIsLogin] = useState(mode === 'login');
  const redirectTarget = resolveAuthRedirectTarget(queryString);
  const showSubmissionNotice = isSubmissionRedirectTarget(redirectTarget);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [educationLevel, setEducationLevel] = useState('Undergraduate (Bachelor)');
  const [university, setUniversity] = useState('');
  const [course, setCourse] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorAction, setErrorAction] = useState<ErrorAction>(null);
  const [unauthorizedDomain, setUnauthorizedDomain] = useState<string | null>(null);
  const [copiedDomain, setCopiedDomain] = useState(false);

  // Keep form mode strictly synchronized with route prop changes (/login <-> /signup)
  useEffect(() => {
    setIsLogin(mode === 'login');
    setErrorMsg(null);
    setErrorAction(null);
    setUnauthorizedDomain(null);
    setPassword('');
    setConfirmPassword('');
    setLoading(false);
  }, [mode]);

  // Persist validated redirect destination for resilience across mode switches / OAuth / refresh
  useEffect(() => {
    if (redirectTarget) {
      savePendingAuthRedirect(redirectTarget);
    }
  }, [redirectTarget]);

  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
  const passwordsMatch = !isLogin && confirmPassword.length > 0 && password === confirmPassword;
  const passwordsMismatch = !isLogin && confirmPassword.length > 0 && password !== confirmPassword;

  const completeAuthRedirect = () => {
    const target = consumePendingAuthRedirect() || redirectTarget || '/';
    onNavigate(target);
  };

  const switchMode = (targetLogin: boolean, syncUrl = true) => {
    setIsLogin(targetLogin);
    setErrorMsg(null);
    setErrorAction(null);
    setUnauthorizedDomain(null);
    setPassword('');
    setConfirmPassword('');
    if (syncUrl) {
      const targetPath = buildAuthRedirectPath(targetLogin ? 'login' : 'signup', redirectTarget);
      if (typeof window !== 'undefined' && (window.location.pathname + window.location.search) !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
    }
  };

  const handleCopyDomain = async (domainToCopy: string) => {
    try {
      await navigator.clipboard.writeText(domainToCopy);
      setCopiedDomain(true);
      setTimeout(() => setCopiedDomain(false), 2500);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  };

  const handleForgotPassword = () => {
    const cleanEmail = normalizeAuthEmail(email);
    onNavigate(cleanEmail ? `/forgot-password?email=${encodeURIComponent(cleanEmail)}` : '/forgot-password');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;

    setErrorMsg(null);
    setErrorAction(null);
    setUnauthorizedDomain(null);

    const cleanEmail = normalizeAuthEmail(email);

    if (!cleanEmail || !isValidAuthEmail(cleanEmail)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    if (isLogin) {
      if (!password) {
        setErrorMsg('Please enter your password.');
        return;
      }
    } else {
      if (!name.trim()) {
        setErrorMsg('Please enter your full name.');
        return;
      }
      if (!password || password.length < 6) {
        setErrorMsg('Password must be at least 6 characters long.');
        return;
      }
      if (!confirmPassword) {
        setErrorMsg('Please confirm your password.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match. Please re-enter both password fields.');
        return;
      }
    }

    setLoading(true);
    try {
      if (isLogin) {
        await loginWithPassword(cleanEmail, password);
      } else {
        await signup(
          {
            email: cleanEmail,
            name: name.trim(),
            educationLevel,
            university: university.trim(),
            course: course.trim(),
            role: 'user'
          },
          password
        );
      }
      completeAuthRedirect();
    } catch (err: any) {
      const feedback = mapAuthError(err, isLogin);
      if (
        err?.code === 'auth/invalid-credential' ||
        err?.code === 'auth/wrong-password' ||
        err?.code === 'auth/user-not-found' ||
        err?.code === 'auth/email-already-in-use' ||
        err?.code === 'auth/weak-password'
      ) {
        console.warn('[Opportunity Ghana] Auth rejected:', err?.code, err?.message);
      } else {
        console.error('[Opportunity Ghana] Auth submission error:', err);
      }
      setErrorMsg(feedback.message);
      setErrorAction(feedback.action);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (loading) return;
    setLoading(true);
    setErrorMsg(null);
    setErrorAction(null);
    setUnauthorizedDomain(null);
    try {
      await loginWithGoogle();
      completeAuthRedirect();
    } catch (err: any) {
      const isUnauthorizedDomain =
        err?.code === 'auth/unauthorized-domain' ||
        err?.message?.includes('unauthorized-domain');
      const isPopupClosed =
        err?.code === 'auth/popup-closed-by-user' ||
        err?.message?.includes('popup-closed-by-user');

      if (isUnauthorizedDomain) {
        console.warn(
          `[Opportunity Ghana] Firebase OAuth domain authorization required: The domain "${currentHost}" must be added to Authorized domains in Firebase Console (opportunity-ghana).`
        );
        setUnauthorizedDomain(currentHost || (typeof window !== 'undefined' ? window.location.hostname : 'this-app-domain'));
      } else if (isPopupClosed) {
        console.info('[Opportunity Ghana] Google sign-in popup dismissed by user.');
      } else {
        console.error('[Opportunity Ghana] Google sign-in error:', err);
        const feedback = mapAuthError(err, true);
        setErrorMsg(feedback.message);
        setErrorAction(feedback.action);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-12 space-y-6">
      {/* Official Brand Logo */}
      <div className="text-center space-y-2.5">
        <div className="flex justify-center pb-1">
          <img
            src="/icon-192.png"
            alt="Opportunity Ghana"
            className="w-16 h-16 sm:w-[76px] sm:h-[76px] rounded-2xl object-contain bg-white border border-slate-200/80 dark:border-slate-700/80 shadow-xs"
          />
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-slate-100">
          {isLogin ? 'Welcome Back' : 'Create Your Account'}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {isLogin
            ? 'Sign in to save opportunities, configure alerts, and track deadlines.'
            : 'Create your free account to save opportunities and receive personalized alerts.'}
        </p>
      </div>

      {/* Contextual Notice when redirected from Content Submission */}
      {showSubmissionNotice && (
        <div
          role="status"
          className="rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/90 dark:bg-emerald-950/40 p-4 text-xs leading-relaxed text-emerald-950 dark:text-emerald-200 space-y-2"
        >
          <p className="font-semibold">
            Please sign in or create an Opportunity Ghana account to submit content. Registration is free and gives you access to our content submission features.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-0.5">
            <button
              type="button"
              onClick={() => switchMode(true)}
              className={`text-[11px] font-bold cursor-pointer ${
                isLogin
                  ? 'text-[#006B3F] dark:text-emerald-300 underline underline-offset-2'
                  : 'text-slate-700 dark:text-slate-300 hover:underline'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode(false)}
              className={`text-[11px] font-bold cursor-pointer ${
                !isLogin
                  ? 'text-[#006B3F] dark:text-emerald-300 underline underline-offset-2'
                  : 'text-slate-700 dark:text-slate-300 hover:underline'
              }`}
            >
              Create an Account
            </button>
          </div>
        </div>
      )}

      {/* Main Card */}
      <div className="bg-white dark:bg-[#141B29] rounded-3xl border border-slate-200/90 dark:border-slate-800 p-6 sm:p-8 shadow-xs space-y-5">
        {/* Unauthorized Domain Guide Card */}
        {unauthorizedDomain && (
          <div className="p-4 rounded-2xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200/90 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 space-y-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="text-xs font-bold text-amber-950 dark:text-amber-100">
                  Firebase Domain Authorization Required
                </h3>
                <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                  Google OAuth requires the current application domain to be authorized in your Firebase Project (<strong>opportunity-ghana</strong>).
                </p>
              </div>
            </div>

            <div className="p-2.5 bg-white/90 dark:bg-slate-800/90 rounded-xl border border-amber-200 dark:border-amber-800 flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-700 dark:text-slate-200 truncate select-all">
                {unauthorizedDomain}
              </span>
              <button
                type="button"
                onClick={() => handleCopyDomain(unauthorizedDomain)}
                className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-amber-100 dark:bg-amber-900/60 hover:bg-amber-200 dark:hover:bg-amber-800 text-amber-900 dark:text-amber-200 flex items-center gap-1 transition-colors shrink-0 cursor-pointer"
              >
                {copiedDomain ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-amber-800 dark:text-amber-300" />
                    <span>Copy Domain</span>
                  </>
                )}
              </button>
            </div>

            <div className="text-[11px] text-amber-800 dark:text-amber-300 space-y-1 bg-amber-100/50 dark:bg-amber-950/60 p-2.5 rounded-xl">
              <p className="font-semibold text-amber-950 dark:text-amber-200">To authorize Google Sign-In:</p>
              <ol className="list-decimal list-inside space-y-0.5 text-[10px] pl-1 text-amber-900 dark:text-amber-300">
                <li>Open Firebase Console &gt; Authentication &gt; Settings</li>
                <li>Under <strong>Authorized domains</strong>, click <strong>Add domain</strong></li>
                <li>Paste the copied domain above and save</li>
              </ol>
              <a
                href="https://console.firebase.google.com/project/opportunity-ghana/authentication/settings"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 mt-1 text-[11px] font-bold text-emerald-800 dark:text-emerald-400 hover:underline"
              >
                Open Firebase Console Settings <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <div className="pt-1 border-t border-amber-200/60 dark:border-amber-800/60 text-[11px] text-amber-900 dark:text-amber-300">
              <strong>Tip:</strong> Email &amp; Password sign-in below works immediately without domain authorization!
            </div>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs leading-relaxed space-y-2"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <span className="font-semibold">{errorMsg}</span>
            </div>

            {errorAction === 'forgot-password' && (
              <div className="flex flex-wrap items-center gap-3 pl-6 pt-0.5">
                <button
                  type="button"
                  onClick={handleForgotPassword}
                  className="text-xs font-bold text-emerald-800 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  Reset Password →
                </button>
              </div>
            )}

            {errorAction === 'switch-to-login' && (
              <div className="flex flex-wrap items-center gap-3 pl-6 pt-0.5">
                <button
                  type="button"
                  onClick={() => switchMode(true)}
                  className="text-xs font-bold text-emerald-800 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  Sign In with This Email →
                </button>
                <button
                  type="button"
                  onClick={handleForgotPassword}
                  className="text-xs font-semibold text-slate-700 dark:text-slate-300 hover:underline cursor-pointer"
                >
                  Forgot Password?
                </button>
              </div>
            )}

            {errorAction === 'switch-to-signup' && (
              <div className="flex flex-wrap items-center gap-3 pl-6 pt-0.5">
                <button
                  type="button"
                  onClick={() => switchMode(false)}
                  className="text-xs font-bold text-emerald-800 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  Create an Account →
                </button>
              </div>
            )}
          </div>
        )}

        {/* Google Sign In Button */}
        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={loading}
          className="w-full py-2.5 px-4 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-60 disabled:cursor-not-allowed text-slate-700 dark:text-slate-200 font-semibold text-xs rounded-xl flex items-center justify-center gap-2 shadow-2xs transition-colors cursor-pointer"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24Z"
            />
            <path
              fill="#FBBC05"
              d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98Z"
            />
          </svg>
          <span>Continue with Google</span>
        </button>

        <div className="flex items-center gap-3">
          <div className="flex-1 h-px bg-slate-200 dark:bg-slate-700" />
          <span className="text-[10px] text-slate-400 dark:text-slate-500 font-bold uppercase tracking-wider">or with email</span>
          <div className="flex-1 h-px bg-slate-200 dark:bg-slate-700" />
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {!isLogin && (
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Full Name</label>
              <input
                type="text"
                autoComplete="name"
                required
                placeholder="Enter your full name"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (errorMsg) {
                    setErrorMsg(null);
                    setErrorAction(null);
                  }
                }}
                className="w-full text-xs p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Email Address</label>
            <input
              type="email"
              autoComplete="email"
              required
              placeholder="Enter your email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errorMsg) {
                  setErrorMsg(null);
                  setErrorAction(null);
                }
              }}
              className="w-full text-xs p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">Password</label>
              {isLogin && (
                <button
                  type="button"
                  onClick={handleForgotPassword}
                  className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 hover:underline cursor-pointer transition-colors"
                >
                  Forgot Password?
                </button>
              )}
            </div>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete={isLogin ? 'current-password' : 'new-password'}
                required
                placeholder={isLogin ? 'Enter password' : 'Create password (min. 6 characters)'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errorMsg) {
                    setErrorMsg(null);
                    setErrorAction(null);
                  }
                }}
                className="w-full text-xs p-2.5 pr-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer transition-colors"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {isLogin && (
              <div className="mt-2 flex items-center justify-between pt-0.5">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Can't sign in?</span>
                <button
                  type="button"
                  onClick={handleForgotPassword}
                  className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 hover:underline cursor-pointer flex items-center gap-1"
                >
                  <span>Forgot Password?</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>

          {!isLogin && (
            <>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Confirm Password</label>
                <div className="relative">
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    placeholder="Re-enter your password"
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      if (errorMsg) {
                        setErrorMsg(null);
                        setErrorAction(null);
                      }
                    }}
                    className={`w-full text-xs p-2.5 pr-10 rounded-xl border bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 ${
                      passwordsMismatch
                        ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/20'
                        : passwordsMatch
                        ? 'border-emerald-400 dark:border-emerald-700 focus:ring-emerald-500/20'
                        : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-500/20'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer transition-colors"
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {confirmPassword.length > 0 && (
                  <div className="mt-1.5 flex items-center gap-1.5 text-[11px]">
                    {passwordsMatch ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span className="text-emerald-700 dark:text-emerald-400 font-medium">Passwords match</span>
                      </>
                    ) : (
                      <>
                        <X className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                        <span className="text-rose-600 dark:text-rose-400 font-medium">Passwords do not match</span>
                      </>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Education Level</label>
                <select
                  value={educationLevel}
                  onChange={(e) => setEducationLevel(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  {EDUCATION_LEVELS.filter(l => l !== 'All Education Levels').map((l) => (
                    <option key={l} value={l} className="dark:bg-slate-900">
                      {l}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">University / Institution</label>
                <input
                  type="text"
                  placeholder="e.g. University of Ghana, KNUST, UCC, TVET"
                  value={university}
                  onChange={(e) => setUniversity(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Programme / Course of Study</label>
                <input
                  type="text"
                  placeholder="e.g. Computer Science, Business Administration, Accounting"
                  value={course}
                  onChange={(e) => setCourse(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-70 disabled:cursor-not-allowed text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{isLogin ? 'Signing In...' : 'Creating Account...'}</span>
              </>
            ) : isLogin ? (
              'Sign In to Opportunity Ghana'
            ) : (
              'Create Account'
            )}
          </button>
        </form>

        <div className="pt-2 text-center">
          <button
            type="button"
            onClick={() => switchMode(!isLogin)}
            className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
          >
            {isLogin
              ? "Don't have an account? Sign up here"
              : 'Already have an account? Sign in'}
          </button>
        </div>
      </div>
    </div>
  );
};
