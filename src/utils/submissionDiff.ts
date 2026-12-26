import type {
  ContentSubmission,
  ContentSubmissionSnapshot,
  ContentSubmissionType
} from '../types/database.ts';

export interface SubmissionFieldMeta {
  key: keyof ContentSubmissionSnapshot;
  label: string;
}

export const EDITABLE_SUBMISSION_FIELDS_BY_TYPE: Record<ContentSubmissionType, SubmissionFieldMeta[]> = {
  opportunity: [
    { key: 'title', label: 'Title' },
    { key: 'category', label: 'Opportunity Category' },
    { key: 'organizationName', label: 'Organisation or Provider' },
    { key: 'location', label: 'Location or Availability' },
    { key: 'description', label: 'Description' },
    { key: 'eligibilityRequirements', label: 'Eligibility Requirements' },
    { key: 'deadline', label: 'Deadline' },
    { key: 'fundingType', label: 'Funding Type' },
    { key: 'fundingAmount', label: 'Funding Amount' },
    { key: 'applicationUrl', label: 'Official Application URL' },
    { key: 'sourceUrl', label: 'Source or Verification URL' },
    { key: 'contactInfo', label: 'Contact Information' },
    { key: 'additionalInfo', label: 'Additional Information' },
    { key: 'imageUrl', label: 'Cover Image' }
  ],
  resource: [
    { key: 'title', label: 'Title' },
    { key: 'category', label: 'Resource Category' },
    { key: 'description', label: 'Description' },
    { key: 'intendedAudience', label: 'Intended Audience' },
    { key: 'subjectOrTopic', label: 'Subject or Topic' },
    { key: 'accessUrl', label: 'Access URL' },
    { key: 'originalSource', label: 'Original Source or Attribution' },
    { key: 'additionalInfo', label: 'Additional Information' },
    { key: 'imageUrl', label: 'Cover Image' }
  ],
  skill: [
    { key: 'title', label: 'Skill Name' },
    { key: 'category', label: 'Skill Category' },
    { key: 'description', label: 'Description' },
    { key: 'learningOutcomes', label: 'What Users Can Learn or Achieve' },
    { key: 'learningLevel', label: 'Recommended Learning Level' },
    { key: 'relatedLearningResources', label: 'Related Learning Resources' },
    { key: 'additionalInfo', label: 'Additional Information' },
    { key: 'imageUrl', label: 'Cover Image' }
  ]
};

export const ALL_SNAPSHOT_KEYS: Array<keyof ContentSubmissionSnapshot> = [
  'title',
  'category',
  'description',
  'primaryUrl',
  'sourceUrl',
  'organizationName',
  'eligibilityRequirements',
  'location',
  'deadline',
  'fundingType',
  'fundingAmount',
  'applicationUrl',
  'contactInfo',
  'intendedAudience',
  'subjectOrTopic',
  'accessUrl',
  'originalSource',
  'learningOutcomes',
  'learningLevel',
  'relatedLearningResources',
  'additionalInfo',
  'imageUrl',
  'imageFileName'
];

export function getFieldLabel(contentType: ContentSubmissionType, fieldKey: string): string {
  const fields = EDITABLE_SUBMISSION_FIELDS_BY_TYPE[contentType] || [];
  const found = fields.find((f) => f.key === fieldKey);
  return found ? found.label : fieldKey;
}

export function extractSubmissionSnapshot(
  source: Partial<ContentSubmission> | Partial<ContentSubmissionSnapshot>
): ContentSubmissionSnapshot {
  const snap: ContentSubmissionSnapshot = {
    title: String(source.title || ''),
    category: String(source.category || ''),
    description: String(source.description || '')
  };

  for (const key of ALL_SNAPSHOT_KEYS) {
    if (key === 'title' || key === 'category' || key === 'description') continue;
    const raw = (source as Record<string, unknown>)[key];
    if (typeof raw === 'string' && raw.length > 0) {
      (snap as unknown as Record<string, string>)[key] = raw;
    }
  }
  return snap;
}

export interface SubmissionFieldDiff {
  field: keyof ContentSubmissionSnapshot;
  label: string;
  before: string;
  after: string;
}

export function computeSubmissionFieldChanges(
  before: Partial<ContentSubmissionSnapshot> | undefined | null,
  after: Partial<ContentSubmissionSnapshot> | Partial<ContentSubmission>,
  contentType: ContentSubmissionType
): SubmissionFieldDiff[] {
  if (!before) return [];
  const fields = EDITABLE_SUBMISSION_FIELDS_BY_TYPE[contentType] || [];
  const changes: SubmissionFieldDiff[] = [];

  for (const meta of fields) {
    const prevVal = String((before as Record<string, unknown>)[meta.key] ?? '').trim();
    const nextVal = String((after as Record<string, unknown>)[meta.key] ?? '').trim();
    if (prevVal !== nextVal) {
      changes.push({
        field: meta.key,
        label: meta.label,
        before: prevVal,
        after: nextVal
      });
    }
  }

  return changes;
}

export function getAllowedCorrectionFieldKeys(contentType: ContentSubmissionType): Set<string> {
  return new Set((EDITABLE_SUBMISSION_FIELDS_BY_TYPE[contentType] || []).map((f) => f.key));
}
