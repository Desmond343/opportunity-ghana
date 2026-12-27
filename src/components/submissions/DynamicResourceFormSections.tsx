import React from 'react';
import {
  BookOpen,
  CheckCircle2,
  FileText,
  FolderOpen,
  GraduationCap,
  Info,
  Link2,
  PlayCircle,
  ScrollText,
  SlidersHorizontal
} from 'lucide-react';
import { RESOURCE_CATEGORIES } from '../../data/categories';
import {
  ExtraResourceFieldKey,
  RESOURCE_ADDITIONAL_INFO_MAX_LEN,
  ResourceFieldSectionId,
  ResourceFieldSpec,
  ResourceTypeSchema,
  SubmissionResourceType,
  serializeResourceAdditionalInfo
} from '../../utils/resourceTypeSchema';

export interface ResourceBaseFieldValues {
  title: string;
  category: string;
  description: string;
  intendedAudience: string;
  subjectOrTopic: string;
  accessUrl: string;
  originalSource: string;
}

interface DynamicResourceFormSectionsProps {
  schema: ResourceTypeSchema;
  baseValues: ResourceBaseFieldValues;
  extraValues: Partial<Record<ExtraResourceFieldKey, string>>;
  notes: string;
  onBaseChange: (key: keyof ResourceBaseFieldValues, value: string) => void;
  onExtraChange: (key: ExtraResourceFieldKey, value: string) => void;
  onNotesChange: (value: string) => void;
  highlightedSet: Set<string>;
  getInputClass: (fieldKey: string) => string;
  renderAttentionBadge: (fieldKey: string) => React.ReactNode;
  renderUrlGuideButton: () => React.ReactNode;
}

const LABEL_CLASS = 'block text-sm font-semibold text-slate-800 dark:text-slate-100 mb-1.5';
const HINT_CLASS = 'mt-1 text-xs text-slate-500 dark:text-slate-400';

const SECTION_ICONS: Record<ResourceFieldSectionId, React.FC<{ className?: string }>> = {
  basic: BookOpen,
  details: SlidersHorizontal,
  access: Link2,
  supporting: Info
};

export function getResourceTypeIcon(type: SubmissionResourceType): React.FC<{ className?: string }> {
  switch (type) {
    case 'course':
      return GraduationCap;
    case 'ebook_pdf':
      return FileText;
    case 'tutorial_video':
      return PlayCircle;
    case 'research_report':
      return ScrollText;
    case 'study_guide':
      return BookOpen;
    case 'other_material':
    default:
      return FolderOpen;
  }
}

export const DynamicResourceFormSections: React.FC<DynamicResourceFormSectionsProps> = ({
  schema,
  baseValues,
  extraValues,
  notes,
  onBaseChange,
  onExtraChange,
  onNotesChange,
  highlightedSet,
  getInputClass,
  renderAttentionBadge,
  renderUrlGuideButton
}) => {
  const serializedPreview = serializeResourceAdditionalInfo(schema.type, extraValues, notes);
  const charCount = serializedPreview.length;
  const nearLimit = charCount >= Math.floor(RESOURCE_ADDITIONAL_INFO_MAX_LEN * 0.8);
  const overLimit = charCount > RESOURCE_ADDITIONAL_INFO_MAX_LEN;
  const TypeIcon = getResourceTypeIcon(schema.type);

  const getFieldValue = (spec: ResourceFieldSpec): string => {
    if (spec.storage === 'base') {
      if (spec.key === 'additionalInfo') return '';
      return baseValues[spec.key as keyof ResourceBaseFieldValues] || '';
    }
    return extraValues[spec.key as ExtraResourceFieldKey] || '';
  };

  const setFieldValue = (spec: ResourceFieldSpec, value: string) => {
    if (spec.storage === 'base') {
      if (spec.key === 'additionalInfo') return;
      onBaseChange(spec.key as keyof ResourceBaseFieldValues, value);
    } else {
      onExtraChange(spec.key as ExtraResourceFieldKey, value);
    }
  };

  const renderField = (spec: ResourceFieldSpec) => {
    const inputId = `res-field-${spec.key}`;
    const value = getFieldValue(spec);
    const colClass = spec.colSpan === 2 ? 'sm:col-span-2' : '';
    const isHighlighted = highlightedSet.has(spec.key);
    const fieldClass = getInputClass(spec.key);

    if (spec.key === 'category') {
      return (
        <div key={spec.key} className={colClass}>
          <label htmlFor={inputId} className={LABEL_CLASS}>
            {spec.label} <span className="text-rose-600">*</span>
            {renderAttentionBadge('category')}
          </label>
          <select
            id={inputId}
            required
            value={value}
            onChange={(e) => setFieldValue(spec, e.target.value)}
            className={fieldClass}
          >
            <option value="">Select a category...</option>
            {RESOURCE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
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
            rows={spec.rows || 4}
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

        {spec.hint && <p className={HINT_CLASS}>{spec.hint}</p>}

        {spec.showUrlGuide && renderUrlGuideButton()}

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
      {/* Selected Resource Type indicator banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200/80 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-3 text-xs">
        <div className="flex items-center gap-2 text-emerald-950 dark:text-emerald-200">
          <TypeIcon className="h-4 w-4 shrink-0 text-[#006B3F] dark:text-emerald-400" />
          <span>
            Showing fields for <strong>{schema.label}</strong> — {schema.tagline}
          </span>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-white/80 dark:bg-slate-900/70 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#006B3F] dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60">
          <CheckCircle2 className="h-3 w-3" />
          {schema.group === 'courses' ? 'Course Resource' : 'Educational Material'}
        </span>
      </div>

      {schema.sections.map((section) => {
        const sectionFields = schema.fields.filter((f) => f.section === section.id);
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
                  <label htmlFor="res-additional-notes" className={LABEL_CLASS}>
                    Additional Information / Notes{' '}
                    <span className="text-slate-400 font-normal">(optional)</span>
                    {renderAttentionBadge('additionalInfo')}
                  </label>
                  <textarea
                    id="res-additional-notes"
                    rows={3}
                    maxLength={2500}
                    value={notes}
                    onChange={(e) => onNotesChange(e.target.value)}
                    placeholder="Add any helpful context, language notes, licensing details, or usage tips."
                    className={getInputClass('additionalInfo')}
                  />
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-500 dark:text-slate-400">
                      Leave optional fields blank if the provider or author has not specified them.
                    </span>
                    {(nearLimit || overLimit) && (
                      <span
                        className={`font-semibold tabular-nums ${
                          overLimit
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        Resource details &amp; notes: {charCount.toLocaleString()} /{' '}
                        {RESOURCE_ADDITIONAL_INFO_MAX_LEN.toLocaleString()} chars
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
