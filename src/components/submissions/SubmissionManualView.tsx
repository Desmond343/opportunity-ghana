import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Ban,
  BookOpen,
  Briefcase,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  FileCheck2,
  Lightbulb,
  Lock,
  LogIn,
  ShieldCheck,
  UserPlus
} from 'lucide-react';
import { SUBMISSION_MANUAL_VERSION } from '../../services/contentSubmissionsService';

interface SubmissionManualViewProps {
  onAgreeAndContinue: () => void;
  redirectNotice?: string | null;
  isAuthenticated?: boolean;
  onSignIn?: () => void;
  onCreateAccount?: () => void;
}

const OPPORTUNITY_EXAMPLES = [
  'Scholarships (local and international)',
  'Jobs and graduate trainee roles',
  'Internships and National Service placements',
  'Grants and seed funding',
  'Fellowships',
  'University, TVET, nursing, and college admissions',
  'Structured training programmes and bootcamps with enrolment',
  'Competitions, hackathons, and pitch challenges',
  'Government youth and employment programmes',
  'Study abroad and exchange programmes',
  'Entrepreneurship accelerators and incubators'
];

const RESOURCE_EXAMPLES = [
  'Study guides and revision handbooks',
  'Free e-books and downloadable textbooks',
  'Lecture notes and course handouts',
  'Written tutorials and step-by-step walkthroughs',
  'Educational videos and recorded talks',
  'Practical toolkits and checklists',
  'Research papers and policy briefs',
  'Templates (CVs, business plans, grant proposals)',
  'Online reference materials and documentation',
  'Learning platforms and open courseware libraries'
];

const SKILL_EXAMPLES = [
  'Python programming',
  'Digital marketing',
  'Data analytics',
  'Graphic and UI/UX design',
  'Project management',
  'Financial literacy and accounting',
  'Solar installation and renewable energy',
  'Software and web development',
  'Tailoring, fashion, and cosmetology',
  'Public speaking and communication',
  'Agribusiness management',
  'Copywriting and content creation'
];

const VERIFICATION_POINTS = [
  'Every submission must link to an official, verifiable source whenever one exists.',
  'Application, access, and reference URLs must be active, direct, and safe (no broken or shortened redirect links).',
  'Organisations, institutions, and original authors must be accurately named and attributed.',
  'Deadlines, locations, eligibility rules, and funding details must never be fabricated or exaggerated.',
  'Where dates or fees may change, clearly indicate that details are subject to confirmation on the official site.',
  'Our editorial team independently verifies submitted information before approving any listing for publication.'
];

const PROHIBITED_ITEMS = [
  'Scams, fraudulent schemes, phishing links, or fake recruitment notices.',
  'Spam, keyword stuffing, or promotional SEO backlinks.',
  'Misleading, fabricated, or unverified claims (such as fake "guaranteed jobs" or "free money").',
  'Duplicate submissions of items already published or currently under review.',
  'Expired opportunities whose application window has permanently closed.',
  'Pirated books, copyrighted materials shared without permission, or cracked software.',
  'Hate speech, harassment, discriminatory content, or harmful material.',
  'Unrelated commercial advertisements or personal referral links.',
  'Listings requesting illegal or unverified upfront application fees or personal banking details.'
];

const REVIEW_STEPS = [
  {
    step: '1',
    title: 'Read and acknowledge this manual',
    detail: 'Confirm that you understand the differences between Opportunities, Resources, and Skills.'
  },
  {
    step: '2',
    title: 'Select the right content category',
    detail: 'Choose Opportunity, Resource, or Skill so your submission opens the matching form.'
  },
  {
    step: '3',
    title: 'Complete the submission form',
    detail: 'Provide accurate, clear, and complete details along with official verification links.'
  },
  {
    step: '4',
    title: 'Submission saved for review',
    detail: 'Your entry is securely stored with a unique reference ID and marked as Pending Review.'
  },
  {
    step: '5',
    title: 'Editorial verification',
    detail: 'An Opportunity Ghana reviewer checks source authenticity, link safety, clarity, and relevance.'
  },
  {
    step: '6',
    title: 'Review decision or edits',
    detail: 'The team may edit minor details, request corrections, approve, or reject with a reason.'
  },
  {
    step: '7',
    title: 'Publication',
    detail: 'Only approved submissions are published to the live Opportunities, Resources, or Skills directory.'
  },
  {
    step: '8',
    title: 'Ongoing quality monitoring',
    detail: 'Published items continue to be reviewed for accuracy, active links, and updated deadlines.'
  }
];

const ACKNOWLEDGEMENT_TEXT =
  'I confirm that I have read and understood the Opportunity Ghana Content Submission Manual. I understand the differences between opportunities, resources and skills, and agree to submit accurate and verifiable information.';

export const SubmissionManualView: React.FC<SubmissionManualViewProps> = ({
  onAgreeAndContinue,
  redirectNotice,
  isAuthenticated = true,
  onSignIn,
  onCreateAccount
}) => {
  const [agreed, setAgreed] = useState(false);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-10 shadow-xs">
        <div className="flex flex-wrap items-center gap-3 text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
          <BookOpen className="h-4 w-4" />
          <span>Submission Guidelines · Manual v{SUBMISSION_MANUAL_VERSION}</span>
        </div>
        <h1 className="mt-3 text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          Opportunity Ghana – Content Submission Manual
        </h1>
        <p className="mt-3 max-w-3xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
          Please read this short manual carefully before submitting content. It explains what qualifies as an Opportunity, an Educational Resource, or a Skill, and outlines our verification standards.
        </p>

        {!isAuthenticated && (
          <div className="mt-5 rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/90 dark:bg-emerald-950/35 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Lock className="h-5 w-5 shrink-0 mt-0.5 text-[#006B3F] dark:text-emerald-400" />
              <p className="text-sm leading-relaxed text-emerald-950 dark:text-emerald-100">
                Please sign in or create an Opportunity Ghana account to submit content. Registration is free and gives you access to our content submission features.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onSignIn && (
                <button
                  type="button"
                  onClick={onSignIn}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#006B3F] hover:bg-[#005530] px-4 py-2 text-xs font-bold text-white transition cursor-pointer"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  <span>Sign In</span>
                </button>
              )}
              {onCreateAccount && (
                <button
                  type="button"
                  onClick={onCreateAccount}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#006B3F] dark:border-emerald-600 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 px-4 py-2 text-xs font-bold text-[#006B3F] dark:text-emerald-300 transition cursor-pointer"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Create an Account</span>
                </button>
              )}
            </div>
          </div>
        )}

        {redirectNotice && (
          <div className="mt-5 flex items-start gap-3 rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 p-4 text-sm text-amber-900 dark:text-amber-200">
            <AlertCircle className="h-5 w-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <span>{redirectNotice}</span>
          </div>
        )}
      </div>

      {/* Section A: Introduction */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">
            <Compass className="h-5 w-5" />
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            A. Introduction
          </h2>
        </div>
        <div className="mt-4 space-y-3 text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-300">
          <p>
            Opportunity Ghana welcomes contributions that genuinely help students, graduates, job seekers, entrepreneurs, and lifelong learners in Ghana discover verified pathways. You can submit three distinct types of content:
          </p>
          <ul className="grid gap-2 sm:grid-cols-3 pt-1">
            <li className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-4 py-3 font-semibold text-slate-900 dark:text-white">
              1. Opportunities
            </li>
            <li className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-4 py-3 font-semibold text-slate-900 dark:text-white">
              2. Educational Resources
            </li>
            <li className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-4 py-3 font-semibold text-slate-900 dark:text-white">
              3. Skills
            </li>
          </ul>
          <p className="font-medium text-slate-800 dark:text-slate-200">
            Important: Submitting content does not publish it automatically. Every submission is placed in a review queue and must be verified and approved by the Opportunity Ghana editorial team before appearing on the website.
          </p>
        </div>
      </section>

      {/* Sections B, C, D */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* B. Opportunity */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs flex flex-col">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">
              <Briefcase className="h-5 w-5" />
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              B. What Counts as an Opportunity?
            </h2>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            An <strong>Opportunity</strong> is a concrete programme, role, funding award, admission, or competition that an eligible person can actively apply for or enrol in.
          </p>
          <ul className="mt-4 space-y-1.5 text-sm text-slate-600 dark:text-slate-300 flex-1">
            {OPPORTUNITY_EXAMPLES.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <div className="mt-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <strong>Required details:</strong> Title, category, offering organisation, description, eligibility, location/availability, official application URL, and verification source URL.
            <br />
            <span className="text-rose-600 dark:text-rose-400 font-semibold">Not an opportunity:</span> Articles, general tutorials, blog posts, or study guides.
          </div>
        </section>

        {/* C. Resource */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs flex flex-col">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-100 dark:bg-sky-900/40 text-sky-700 dark:text-sky-300">
              <BookOpen className="h-5 w-5" />
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              C. What Counts as a Resource?
            </h2>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            An <strong>Educational Resource</strong> is useful learning material, a reference, guide, or tool that helps people study, prepare, or complete tasks at their own pace.
          </p>
          <ul className="mt-4 space-y-1.5 text-sm text-slate-600 dark:text-slate-300 flex-1">
            {RESOURCE_EXAMPLES.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-sky-600 dark:text-sky-400" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <div className="mt-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <strong>Key standard:</strong> Every resource must state its clear purpose, description, direct access link, and original source or attribution.
            <br />
            <span className="text-rose-600 dark:text-rose-400 font-semibold">Not a resource:</span> Job vacancies, scholarship calls, or standalone skill definitions.
          </div>
        </section>

        {/* D. Skill */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs flex flex-col">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300">
              <Lightbulb className="h-5 w-5" />
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              D. What Counts as a Skill?
            </h2>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            A <strong>Skill</strong> is a competency, craft, or practical ability that individuals can learn, practise, and develop for work, enterprise, or personal growth.
          </p>
          <ul className="mt-4 space-y-1.5 text-sm text-slate-600 dark:text-slate-300 flex-1">
            {SKILL_EXAMPLES.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <div className="mt-4 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/30 p-3 text-xs leading-relaxed text-emerald-900 dark:text-emerald-200">
            <strong>Python example (know the difference):</strong>
            <ul className="mt-1 space-y-0.5 list-disc list-inside">
              <li><strong>Python</strong> → Submit as a <strong>Skill</strong></li>
              <li><strong>A Python tutorial or guide</strong> → Submit as a <strong>Resource</strong></li>
              <li><strong>A free Python training programme open for enrolment</strong> → Submit as an <strong>Opportunity</strong></li>
            </ul>
          </div>
        </section>
      </div>

      {/* Section E: Category Selection Guide */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-xs">
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">
          E. Category Selection Guide
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          Use this simple three-question decision guide before choosing a form:
        </p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
                <th className="py-2.5 pr-4 font-bold">If the item is…</th>
                <th className="py-2.5 pr-4 font-bold">Select Category</th>
                <th className="py-2.5 font-bold">Quick Example</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-600 dark:text-slate-300">
              <tr>
                <td className="py-3 pr-4">Something people can <strong>apply for, register for, or enrol in</strong></td>
                <td className="py-3 pr-4 font-semibold text-amber-700 dark:text-amber-400">Opportunity</td>
                <td className="py-3">Mastercard Foundation Scholars Program; Paid Data Analyst Internship</td>
              </tr>
              <tr>
                <td className="py-3 pr-4">A <strong>guide, book, video, template, or study tool</strong> people read or use</td>
                <td className="py-3 pr-4 font-semibold text-sky-700 dark:text-sky-400">Resource</td>
                <td className="py-3">WASSCE Past Questions Guide; Free CV Template Pack; SQL Cheat Sheet</td>
              </tr>
              <tr>
                <td className="py-3 pr-4">A <strong>competency or ability</strong> people can build over time</td>
                <td className="py-3 pr-4 font-semibold text-emerald-700 dark:text-emerald-400">Skill</td>
                <td className="py-3">Python; Solar Panel Installation; Financial Modeling; Digital Marketing</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Sections F, G, H */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          {/* F. Submission Requirements */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                <FileCheck2 className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                F. Submission Requirements
              </h2>
            </div>
            <ul className="mt-4 space-y-2 text-sm text-slate-600 dark:text-slate-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-slate-500 dark:text-slate-400" />
                <span><strong>Accurate:</strong> Double-check titles, dates, names, and links before submitting.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-slate-500 dark:text-slate-400" />
                <span><strong>Relevant:</strong> Useful to learners, students, professionals, or founders in Ghana (or open globally to Ghanaians).</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-slate-500 dark:text-slate-400" />
                <span><strong>Verifiable:</strong> Include official web pages or original attributions so our team can confirm every claim.</span>
              </li>
            </ul>
          </section>

          {/* G. Verification and Authenticity */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                G. Verification and Authenticity
              </h2>
            </div>
            <ul className="mt-4 space-y-2 text-sm text-slate-600 dark:text-slate-300">
              {VERIFICATION_POINTS.map((point) => (
                <li key={point} className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        {/* H. Prohibited Submissions */}
        <section className="rounded-2xl border border-rose-200/80 dark:border-rose-900/50 bg-white dark:bg-slate-900 p-6 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300">
              <Ban className="h-5 w-5" />
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              H. Prohibited Submissions
            </h2>
          </div>
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
            The following content is strictly not permitted and will be rejected during editorial review:
          </p>
          <ul className="mt-4 space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
            {PROHIBITED_ITEMS.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <Ban className="h-4 w-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Section I: Review and Publishing Process */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">
            <ClipboardCheck className="h-5 w-5" />
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            I. Review and Publishing Process
          </h2>
        </div>
        <ol className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {REVIEW_STEPS.map((item) => (
            <li
              key={item.step}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4"
            >
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 dark:bg-amber-500 text-xs font-bold text-white dark:text-slate-950">
                {item.step}
              </span>
              <h3 className="mt-2.5 text-sm font-bold text-slate-900 dark:text-white">
                {item.title}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {item.detail}
              </p>
            </li>
          ))}
        </ol>
      </section>

      {/* Mandatory Acknowledgement Gate */}
      <section className="rounded-3xl border-2 border-amber-300 dark:border-amber-700/70 bg-amber-50/70 dark:bg-amber-950/25 p-6 sm:p-8 shadow-sm">
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">
          Mandatory Acknowledgement
        </h2>

        {!isAuthenticated ? (
          <div className="mt-4 space-y-4">
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-white dark:bg-slate-900 p-5 flex items-start gap-3">
              <Lock className="h-5 w-5 shrink-0 mt-0.5 text-[#006B3F] dark:text-emerald-400" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  Sign in required to proceed to submission forms
                </p>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Please sign in or create an Opportunity Ghana account to submit content. Registration is free and gives you access to our content submission features.
                </p>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              {onSignIn && (
                <button
                  type="button"
                  onClick={onSignIn}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#006B3F] hover:bg-[#005530] px-6 py-3 text-sm font-bold text-white transition cursor-pointer"
                >
                  <LogIn className="h-4 w-4" />
                  <span>Sign In</span>
                </button>
              )}
              {onCreateAccount && (
                <button
                  type="button"
                  onClick={onCreateAccount}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-6 py-3 text-sm font-bold text-slate-800 dark:text-slate-100 transition cursor-pointer"
                >
                  <UserPlus className="h-4 w-4" />
                  <span>Create an Account</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
              You must check the box below to unlock the category selection page and submission forms.
            </p>

            <label className="mt-5 flex items-start gap-3 cursor-pointer rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 sm:p-5 transition hover:border-amber-400">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                className="mt-1 h-5 w-5 shrink-0 rounded border-slate-300 text-amber-600 focus:ring-amber-500"
              />
              <span className="text-sm sm:text-base font-medium leading-relaxed text-slate-800 dark:text-slate-100">
                {ACKNOWLEDGEMENT_TEXT}
              </span>
            </label>

            <p className="mt-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Note: Checking this box confirms that you have read our editorial submission guidelines. It is not a substitute for any legally required consent, licensing permission, or privacy agreement.
            </p>

            <div className="mt-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {agreed
                  ? 'Acknowledgement ready. Click below to choose what you want to submit.'
                  : 'Please tick the confirmation checkbox above to continue.'}
              </span>
              <button
                type="button"
                disabled={!agreed}
                onClick={onAgreeAndContinue}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-amber-500 px-6 py-3.5 text-sm font-bold text-white dark:text-slate-950 transition hover:bg-slate-800 dark:hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
              >
                <span>I Have Read and Agree – Continue</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
};
