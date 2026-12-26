import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Briefcase,
  CheckCircle2,
  ClipboardCopy,
  Home,
  Lightbulb,
  Loader2,
  Lock,
  LogIn,
  PlusCircle,
  UserPlus
} from 'lucide-react';
import { useAuth } from '../services/authContext';
import { buildAuthRedirectPath, savePendingAuthRedirect } from '../utils/authRedirect';
import { ContentSubmissionType } from '../types/database';
import {
  ManualAcknowledgement,
  getManualAcknowledgement,
  saveManualAcknowledgement
} from '../services/contentSubmissionsService';
import { SubmissionManualView } from '../components/submissions/SubmissionManualView';
import { SubmissionFormFields } from '../components/submissions/SubmissionFormFields';

interface SubmitContentPageProps {
  currentPath: string;
  onNavigate: (path: string) => void;
}

type SubmissionRouteView = 'manual' | 'select' | ContentSubmissionType;

function parseRouteView(pathname: string): SubmissionRouteView {
  const normalized = pathname.replace(/\/+$/, '').toLowerCase();
  if (normalized === '/submit-content/select') return 'select';
  if (normalized === '/submit-content/opportunity') return 'opportunity';
  if (normalized === '/submit-content/resource') return 'resource';
  if (normalized === '/submit-content/skill') return 'skill';
  return 'manual';
}

interface ConfirmationState {
  id: string;
  contentType: ContentSubmissionType;
  submittedAt: string;
}

const CATEGORY_CARDS: Array<{
  type: ContentSubmissionType;
  title: string;
  description: string;
  examples: string[];
  buttonLabel: string;
  icon: React.FC<{ className?: string }>;
  accentClasses: string;
  iconBgClasses: string;
}> = [
  {
    type: 'opportunity',
    title: 'Opportunity',
    description:
      'Submit scholarships, jobs, internships, grants, admissions and other programmes people can apply for.',
    examples: ['Scholarships & Fellowships', 'Jobs & Internships', 'Grants & Training Programmes'],
    buttonLabel: 'Submit an Opportunity',
    icon: Briefcase,
    accentClasses: 'hover:border-amber-400 dark:hover:border-amber-600',
    iconBgClasses: 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300'
  },
  {
    type: 'resource',
    title: 'Resource',
    description:
      'Share useful educational materials, study resources, guides, tools and learning materials.',
    examples: ['Study Guides & E-books', 'Tutorials & Videos', 'Templates & Toolkits'],
    buttonLabel: 'Submit a Resource',
    icon: BookOpen,
    accentClasses: 'hover:border-sky-400 dark:hover:border-sky-600',
    iconBgClasses: 'bg-sky-100 dark:bg-sky-900/40 text-sky-700 dark:text-sky-300'
  },
  {
    type: 'skill',
    title: 'Skill',
    description: 'Share skills and competencies that individuals can learn and develop.',
    examples: ['Python & Data Analytics', 'Digital Marketing & Design', 'Solar & Technical Trades'],
    buttonLabel: 'Submit a Skill',
    icon: Lightbulb,
    accentClasses: 'hover:border-emerald-400 dark:hover:border-emerald-600',
    iconBgClasses: 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300'
  }
];

export const SubmitContentPage: React.FC<SubmitContentPageProps> = ({
  currentPath,
  onNavigate
}) => {
  const { currentUser, getIdToken, authInitialized } = useAuth();
  const [acknowledgement, setAcknowledgement] = useState<ManualAcknowledgement | null>(() =>
    getManualAcknowledgement()
  );
  const [redirectNotice, setRedirectNotice] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<ConfirmationState | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);

  const requestedView = parseRouteView(currentPath);

  const redirectToAuth = (mode: 'login' | 'signup', targetOverride?: string) => {
    const safeTarget = targetOverride || (requestedView === 'manual' ? '/submit-content' : `/submit-content/${requestedView}`);
    savePendingAuthRedirect(safeTarget);
    onNavigate(buildAuthRedirectPath(mode, safeTarget));
  };

  // Guard: Prevent authenticated users from bypassing the manual via direct navigation to /select or any form route
  useEffect(() => {
    const freshAck = getManualAcknowledgement();
    if (freshAck && !acknowledgement) {
      setAcknowledgement(freshAck);
    }
    if (currentUser && requestedView !== 'manual' && !freshAck) {
      setRedirectNotice(
        'Please read and acknowledge the Opportunity Ghana Content Submission Manual before accessing the submission form.'
      );
      onNavigate('/submit-content');
    }
  }, [currentUser, requestedView, acknowledgement, onNavigate]);

  // Clear confirmation when user explicitly switches route
  useEffect(() => {
    if (requestedView === 'manual') {
      setConfirmation(null);
    }
  }, [requestedView]);

  const handleAgreeAndContinue = () => {
    if (!currentUser) {
      redirectToAuth('login', '/submit-content');
      return;
    }
    const ack = saveManualAcknowledgement();
    setAcknowledgement(ack);
    setRedirectNotice(null);
    setConfirmation(null);
    onNavigate('/submit-content/select');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectType = (type: ContentSubmissionType) => {
    if (!currentUser) {
      redirectToAuth('login', `/submit-content/${type}`);
      return;
    }
    if (!getManualAcknowledgement()) {
      setRedirectNotice(
        'Please read and acknowledge the Opportunity Ghana Content Submission Manual before accessing the submission form.'
      );
      onNavigate('/submit-content');
      return;
    }
    setConfirmation(null);
    onNavigate(`/submit-content/${type}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSuccess = (res: ConfirmationState) => {
    setConfirmation(res);
    setCopiedRef(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCopyRef = async (refId: string) => {
    try {
      await navigator.clipboard.writeText(refId);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 2500);
    } catch {}
  };

  const typeLabel =
    confirmation?.contentType === 'opportunity'
      ? 'Opportunity'
      : confirmation?.contentType === 'resource'
      ? 'Educational Resource'
      : 'Skill';

  const activeAck = acknowledgement || getManualAcknowledgement();
  const effectiveView: SubmissionRouteView =
    requestedView !== 'manual' && currentUser && !activeAck ? 'manual' : requestedView;

  // Show loading spinner while Firebase Auth resolves on direct URL visit/refresh
  if (!authInitialized && requestedView !== 'manual') {
    return (
      <div className="min-h-[60vh] flex items-center justify-center px-4">
        <div className="text-center space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-[#006B3F] dark:text-emerald-400 mx-auto" />
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Verifying your Opportunity Ghana account...
          </p>
        </div>
      </div>
    );
  }

  // Strictly block direct navigation to category selection or any submission form while unauthenticated
  if (!currentUser && requestedView !== 'manual') {
    return (
      <div className="min-h-[70vh] bg-slate-50 dark:bg-slate-950 py-12 px-4 sm:px-6 flex items-center justify-center">
        <div className="w-full max-w-lg rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 sm:p-10 text-center shadow-sm space-y-6">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-[#006B3F] dark:text-emerald-400">
            <Lock className="h-7 w-7" />
          </div>
          <div className="space-y-2.5">
            <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              Account Required to Submit Content
            </h1>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Your Opportunity Ghana account is required to submit content. Sign in or register for free to share opportunities, resources and skills with our community.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => redirectToAuth('login')}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[#006B3F] hover:bg-[#005530] px-6 py-3 text-sm font-bold text-white transition cursor-pointer"
            >
              <LogIn className="h-4 w-4" />
              <span>Sign In</span>
            </button>
            <button
              type="button"
              onClick={() => redirectToAuth('signup')}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 px-6 py-3 text-sm font-bold text-slate-800 dark:text-slate-100 transition cursor-pointer"
            >
              <UserPlus className="h-4 w-4" />
              <span>Create an Account</span>
            </button>
          </div>
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => onNavigate('/submit-content')}
              className="text-xs font-semibold text-[#006B3F] dark:text-emerald-400 hover:underline cursor-pointer"
            >
              Read the Content Submission Manual first →
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 py-8 sm:py-12 px-4 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl">
        {/* Progress Step Indicator */}
        {!confirmation && (
          <div className="mb-6 flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span
              className={`rounded-full px-3 py-1 ${
                effectiveView === 'manual'
                  ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'
                  : 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
              }`}
            >
              1. Submission Manual
            </span>
            <ArrowRight className="h-3.5 w-3.5" />
            <span
              className={`rounded-full px-3 py-1 ${
                effectiveView === 'select'
                  ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'
                  : effectiveView !== 'manual'
                  ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
              }`}
            >
              2. Select Category
            </span>
            <ArrowRight className="h-3.5 w-3.5" />
            <span
              className={`rounded-full px-3 py-1 ${
                effectiveView === 'opportunity' || effectiveView === 'resource' || effectiveView === 'skill'
                  ? 'bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
              }`}
            >
              3. Submit Details
            </span>
          </div>
        )}

        {/* Confirmation Screen */}
        {confirmation ? (
          <div className="rounded-3xl border border-emerald-200 dark:border-emerald-800/70 bg-white dark:bg-slate-900 p-8 sm:p-12 text-center shadow-sm">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-300">
              <CheckCircle2 className="h-9 w-9" />
            </div>
            <h1 className="mt-5 text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
              Submission Received for Review
            </h1>
            <p className="mt-3 max-w-xl mx-auto text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-300">
              Thank you for contributing a <strong>{typeLabel}</strong> to Opportunity Ghana. Your submission is currently <strong>pending editorial review</strong> and has not been published yet. Once verified and approved by our team, it will appear on the website.
            </p>

            <div className="mt-6 inline-flex flex-col sm:flex-row items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-5 py-3.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Reference ID
              </span>
              <code className="font-mono text-sm font-bold text-slate-900 dark:text-amber-300 select-all">
                {confirmation.id}
              </code>
              <button
                type="button"
                onClick={() => handleCopyRef(confirmation.id)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                <ClipboardCopy className="h-3.5 w-3.5" />
                <span>{copiedRef ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setConfirmation(null);
                  onNavigate('/submit-content/select');
                }}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-amber-500 px-6 py-3 text-sm font-bold text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-amber-400 transition w-full sm:w-auto"
              >
                <PlusCircle className="h-4 w-4" />
                <span>Submit Another Item</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/')}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-6 py-3 text-sm font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition w-full sm:w-auto"
              >
                <Home className="h-4 w-4" />
                <span>Return to Home</span>
              </button>
            </div>
          </div>
        ) : effectiveView === 'manual' ? (
          <SubmissionManualView
            onAgreeAndContinue={handleAgreeAndContinue}
            redirectNotice={redirectNotice}
            isAuthenticated={Boolean(currentUser)}
            onSignIn={() => redirectToAuth('login', '/submit-content')}
            onCreateAccount={() => redirectToAuth('signup', '/submit-content')}
          />
        ) : effectiveView === 'select' ? (
          <div className="space-y-6">
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-10 shadow-xs">
              <button
                type="button"
                onClick={() => onNavigate('/submit-content')}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 dark:text-slate-300 hover:text-amber-700 dark:hover:text-amber-400 transition"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Review Submission Manual</span>
              </button>
              <h1 className="mt-3 text-3xl font-extrabold text-slate-900 dark:text-white">
                What would you like to submit?
              </h1>
              <p className="mt-2 max-w-2xl text-sm sm:text-base text-slate-600 dark:text-slate-300">
                Choose the category that best matches your submission. Each category opens a tailored form with only the relevant fields.
              </p>
            </div>

            <div className="grid gap-6 md:grid-cols-3">
              {CATEGORY_CARDS.map((card) => {
                const Icon = card.icon;
                return (
                  <div
                    key={card.type}
                    className={`flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs transition ${card.accentClasses}`}
                  >
                    <div className={`flex h-12 w-12 items-center justify-center rounded-2xl ${card.iconBgClasses}`}>
                      <Icon className="h-6 w-6" />
                    </div>
                    <h2 className="mt-4 text-xl font-bold text-slate-900 dark:text-white">
                      {card.title}
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300 flex-1">
                      {card.description}
                    </p>
                    <ul className="mt-4 space-y-1.5 text-xs text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800 pt-3">
                      {card.examples.map((ex) => (
                        <li key={ex}>• {ex}</li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={() => handleSelectType(card.type)}
                      className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-amber-500 px-4 py-3 text-sm font-bold text-white dark:text-slate-950 transition hover:bg-slate-800 dark:hover:bg-amber-400"
                    >
                      <span>{card.buttonLabel}</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <SubmissionFormFields
            contentType={effectiveView}
            acknowledgement={activeAck!}
            defaultEmail={currentUser?.email || ''}
            defaultName={currentUser?.name || ''}
            userId={currentUser?.id}
            getAuthToken={getIdToken}
            onBack={() => onNavigate('/submit-content/select')}
            onSuccess={handleSuccess}
          />
        )}
      </div>
    </div>
  );
};
