import React from 'react';
import {
  Briefcase,
  FileCheck2,
  HeartHandshake,
  Info,
  Send,
  Sparkles,
  CheckCircle2
} from 'lucide-react';
import {
  BaseSubmissionFieldKey,
  ExtraOpportunityFieldKey,
  OPPORTUNITY_ADDITIONAL_INFO_MAX_LEN,
  OpportunityCategorySchema,
  OpportunityFieldSectionId,
  OpportunityFieldSpec,
  serializeOpportunityAdditionalInfo
} from '../../utils/opportunityCategorySchema';

export interface OpportunityBaseFieldValues {
  title: string;
  organizationName: string;
  location: string;
  description: string;
  eligibilityRequirements: string;
  deadline: string;
  fundingType: string;
  fundingAmount: string;
  applicationUrl: string;
  sourceUrl: string;
  contactInfo: string;
}

interface DynamicOpportunityFormSectionsProps {
  schema: OpportunityCategorySchema;
  baseValues: OpportunityBaseFieldValues;
  extraValues: Partial<Record<ExtraOpportunityFieldKey, string>>;
  notes: string;
  isDeadlineRolling: boolean;
  onBaseChange: (key: keyof OpportunityBaseFieldValues, value: string) => void;
  onExtraChange: (key: ExtraOpportunityFieldKey, value: string) => void;
  onNotesChange: (value: string) => void;
  onRollingToggle: (rolling: boolean) => void;
  highlightedSet: Set<string>;
  getInputClass: (fieldKey: string) => string;
  renderAttentionBadge: (fieldKey: string) => React.ReactNode;
}

const LABEL_CLASS = 'block text-sm font-semibold text-slate-800 dark:text-slate-100 mb-1.5';
const HINT_CLASS = 'mt-1 text-xs text-slate-500 dark:text-slate-400';

const SECTION_ICONS: Record<OpportunityFieldSectionId, React.FC<{ className?: string }>> = {
  basic: Briefcase,
  details: Sparkles,
  eligibility: FileCheck2,
  benefits: HeartHandshake,
  application: Send,
  supporting: Info
};

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const DynamicOpportunityFormSections: React.FC<DynamicOpportunityFormSectionsProps> = ({
  schema,
  baseValues,
  extraValues,
  notes,
  isDeadlineRolling,
  onBaseChange,
  onExtraChange,
  onNotesChange,
  onRollingToggle,
  highlightedSet,
  getInputClass,
  renderAttentionBadge
}) => {
  const serializedPreview = serializeOpportunityAdditionalInfo(schema.category, extraValues, notes);
  const charCount = serializedPreview.length;
  const nearLimit = charCount >= Math.floor(OPPORTUNITY_ADDITIONAL_INFO_MAX_LEN * 0.8);
  const overLimit = charCount > OPPORTUNITY_ADDITIONAL_INFO_MAX_LEN;

  const getFieldValue = (spec: OpportunityFieldSpec): string => {
    if (spec.storage === 'base') {
      if (spec.key === 'category' || spec.key === 'additionalInfo') return '';
      return baseValues[spec.key as keyof OpportunityBaseFieldValues] || '';
    }
    return extraValues[spec.key as ExtraOpportunityFieldKey] || '';
  };

  const setFieldValue = (spec: OpportunityFieldSpec, value: string) => {
    if (spec.storage === 'base') {
      if (spec.key === 'title' || spec.key === 'category') return;
      onBaseChange(spec.key as keyof OpportunityBaseFieldValues, value);
    } else {
      onExtraChange(spec.key as ExtraOpportunityFieldKey, value);
    }
  };

  const renderField = (spec: OpportunityFieldSpec) => {
    const inputId = `opp-field-${spec.key}`;
    const value = getFieldValue(spec);
    const colClass = spec.colSpan === 2 ? 'sm:col-span-2' : '';
    const isHighlighted = highlightedSet.has(spec.key);
    const fieldClass = getInputClass(spec.key);

    // Special handling for optional deadline field (supports Rolling toggle + legacy non-ISO text dates)
    if (spec.key === 'deadline' && spec.allowRollingToggle) {
      const hasLegacyNonIso = Boolean(value && !ISO_DATE_REGEX.test(value) && value.toLowerCase() !== 'rolling');
      return (
        <div key={spec.key} className={colClass}>
          <label htmlFor={inputId} className={LABEL_CLASS}>
            {spec.label}{' '}
            <span className="text-slate-400 font-normal">(optional)</span>
            {renderAttentionBadge(spec.key)}
          </label>
          <input
            id={inputId}
            type={hasLegacyNonIso ? 'text' : 'date'}
            disabled={isDeadlineRolling}
            value={isDeadlineRolling ? '' : value}
            onChange={(e) => onBaseChange('deadline', e.target.value)}
            placeholder={hasLegacyNonIso ? 'e.g. 30 June 2027' : undefined}
            className={`${fieldClass} ${isDeadlineRolling ? 'opacity-50 cursor-not-allowed' : ''}`}
          />
          <label className="mt-2 inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isDeadlineRolling}
              onChange={(e) => onRollingToggle(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-[#006B3F] focus:ring-[#006B3F]"
            />
            <span>Rolling / No fixed deadline specified</span>
          </label>
          {spec.hint && !isDeadlineRolling && <p className={HINT_CLASS}>{spec.hint}</p>}
        </div>
      );
    }

    return (
      <div key={spec.key} className={colClass}>
        <label htmlFor={inputId} className={LABEL_CLASS}>
          {spec.label}{' '}
          {spec.required ? (
            <span className="text-rose-600">*</span>
          ) : (
            <span className="text-slate-400 font-normal">(optional)</span>
          )}
          {renderAttentionBadge(spec.key)}
        </label>

        {spec.type === 'textarea' ? (
          <textarea
            id={inputId}
            rows={spec.rows || 3}
            required={spec.required}
            maxLength={spec.maxLength}
            value={value}
            onChange={(e) => setFieldValue(spec, e.target.value)}
            placeholder={spec.placeholder}
            className={fieldClass}
          />
        ) : spec.type === 'select' ? (
          <select
            id={inputId}
            required={spec.required}
            value={value}
            onChange={(e) => setFieldValue(spec, e.target.value)}
            className={fieldClass}
          >
            <option value="">Not specified / Select option...</option>
            {(spec.options || []).map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        ) : spec.type === 'checkbox' ? (
          <label className="mt-1 inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              id={inputId}
              type="checkbox"
              checked={value === 'true'}
              onChange={(e) => setFieldValue(spec, e.target.checked ? 'true' : '')}
              className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-[#006B3F] focus:ring-[#006B3F]"
            />
            <span>{spec.checkboxLabel || spec.label}</span>
          </label>
        ) : (
          <input
            id={inputId}
            type={spec.type}
            required={spec.required}
            maxLength={spec.maxLength}
            value={value}
            onChange={(e) => setFieldValue(spec, e.target.value)}
            placeholder={spec.placeholder}
            className={fieldClass}
          />
        )}

        {spec.hint && (
          <p className={HINT_CLASS}>{spec.hint}</p>
        )}
        {isHighlighted && spec.storage === 'base' && (
          <p className="mt-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
            Please review this field carefully based on the administrator’s note.
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Category indicator banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200/80 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-3 text-xs">
        <div className="flex items-center gap-2 text-emerald-950 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#006B3F] dark:text-emerald-400" />
          <span>
            Showing tailored form fields for <strong>{schema.category}</strong> — {schema.tagline}
          </span>
        </div>
      </div>

      {schema.sections.map((section) => {
        // Title is rendered in the shared top row; skip 'title' here so it isn't duplicated
        const sectionFields = schema.fields.filter(
          (f) => f.section === section.id && f.key !== 'title' && f.key !== ('category' as BaseSubmissionFieldKey)
        );
        const Icon = SECTION_ICONS[section.id] || Info;
        const isSupporting = section.id === 'supporting';

        if (sectionFields.length === 0 && !isSupporting) return null;

        return (
          <fieldset
            key={section.id}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 p-5 sm:p-6 space-y-5"
          >
            <div className="flex items-start gap-3 border-b border-slate-200/80 dark:border-slate-700/80 pb-3.5">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[#006B3F] dark:text-emerald-400">
                <Icon className="h-4 w-4" />
              </div>
              <div>
                <legend className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-snug">
                  {section.title}
                </legend>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {section.description}
                </p>
              </div>
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              {sectionFields.map(renderField)}

              {isSupporting && (
                <div className="sm:col-span-2">
                  <label htmlFor="opp-additional-notes" className={LABEL_CLASS}>
                    Additional Information / Notes{' '}
                    <span className="text-slate-400 font-normal">(optional)</span>
                    {renderAttentionBadge('additionalInfo')}
                  </label>
                  <textarea
                    id="opp-additional-notes"
                    rows={3}
                    maxLength={2500}
                    value={notes}
                    onChange={(e) => onNotesChange(e.target.value)}
                    placeholder="Add any extra context, special instructions, or notes that may help reviewers and applicants."
                    className={getInputClass('additionalInfo')}
                  />
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-500 dark:text-slate-400">
                      Leave optional fields blank if the provider has not disclosed that information.
                    </span>
                    {(nearLimit || overLimit) && (
                      <span
                        className={`font-semibold tabular-nums ${
                          overLimit
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        Category details &amp; notes: {charCount.toLocaleString()} /{' '}
                        {OPPORTUNITY_ADDITIONAL_INFO_MAX_LEN.toLocaleString()} chars
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
};
