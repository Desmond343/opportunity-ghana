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
  PlusCircle
} from 'lucide-react';
import { useAuth } from '../services/authContext';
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
  const { currentUser, getIdToken } = useAuth();
  const [acknowledgement, setAcknowledgement] = useState<ManualAcknowledgement | null>(() =>
    getManualAcknowledgement()
  );
  const [redirectNotice, setRedirectNotice] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<ConfirmationState | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);

  const requestedView = parseRouteView(currentPath);

  // Guard: Prevent bypassing the manual via direct navigation to /select or any form route
  useEffect(() => {
    const freshAck = getManualAcknowledgement();
    if (freshAck && !acknowledgement) {
      setAcknowledgement(freshAck);
    }
    if (requestedView !== 'manual' && !freshAck) {
      setRedirectNotice(
        'Please read and acknowledge the Opportunity Ghana Content Submission Manual before accessing the submission form.'
      );
      onNavigate('/submit-content');
    }
  }, [requestedView, acknowledgement, onNavigate]);

  // Clear confirmation when user explicitly switches route
  useEffect(() => {
    if (requestedView === 'manual') {
      setConfirmation(null);
    }
  }, [requestedView]);

  const handleAgreeAndContinue = () => {
    const ack = saveManualAcknowledgement();
    setAcknowledgement(ack);
    setRedirectNotice(null);
    setConfirmation(null);
    onNavigate('/submit-content/select');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectType = (type: ContentSubmissionType) => {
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
    requestedView !== 'manual' && !activeAck ? 'manual' : requestedView;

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
            getAuthToken={getIdToken}
            onBack={() => onNavigate('/submit-content/select')}
            onSuccess={handleSuccess}
          />
        )}
      </div>
    </div>
  );
};
