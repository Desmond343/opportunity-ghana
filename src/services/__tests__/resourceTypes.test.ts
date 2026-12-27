import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  RESOURCE_ADDITIONAL_INFO_MAX_LEN,
  SUBMISSION_RESOURCE_TYPES,
  SUBMISSION_RESOURCE_TYPE_OPTIONS,
  getResourceGroup,
  getResourceSubmissionDisplayGroups,
  getResourceTypeMeta,
  getResourceTypeSchema,
  isCourseLikeResourceType,
  matchesResourceGroupFilter,
  matchesResourceTypeFilter,
  normalizeToSubmissionResourceType,
  parseResourceAdditionalInfo,
  serializeResourceAdditionalInfo,
  validateResourceExtraFields,
  type ExtraResourceFieldKey
} from '../../utils/resourceTypeSchema.ts';
import {
  buildCanonicalPublishedEntity,
  buildValidatedContributorUpdates
} from '../../../server/contentSubmissionsRouter.ts';
import {
  CONTENT_SUBMISSION_TYPES,
  type ContentSubmissionRecord
} from '../../../server/contentSubmissionsStore.ts';
import { RESOURCE_CATEGORIES, RESOURCE_TYPES } from '../../data/categories.ts';

async function runTests() {
  console.log('--- RUNNING RESOURCE TYPES & DYNAMIC SUBMISSION FORM TEST SUITE ---');

  // [1] Strictly 3 main submission categories (no separate 'course' main category)
  assert.deepEqual([...CONTENT_SUBMISSION_TYPES], ['opportunity', 'resource', 'skill']);
  assert.equal((CONTENT_SUBMISSION_TYPES as readonly string[]).includes('course'), false);
  console.log('PASS: Main submission categories remain strictly opportunity, resource, skill.');

  // [2] Exact 6 canonical submission resource types and schemas
  const expectedTypes = [
    'course',
    'ebook_pdf',
    'tutorial_video',
    'research_report',
    'study_guide',
    'other_material'
  ];
  assert.deepEqual([...SUBMISSION_RESOURCE_TYPES], expectedTypes);
  assert.equal(SUBMISSION_RESOURCE_TYPE_OPTIONS.length, 6);

  for (const type of expectedTypes) {
    const schema = getResourceTypeSchema(type);
    assert.ok(schema, `Missing schema for resource type "${type}"`);
    assert.ok(schema!.sections.length >= 3, `${type} should have logical form sections`);
    assert.ok(
      schema!.fields.some((f) => f.key === 'title' && f.required),
      `${type} must require title`
    );
    assert.ok(
      schema!.fields.some((f) => f.key === 'originalSource' && f.required),
      `${type} must require originalSource`
    );
    assert.ok(
      schema!.fields.some((f) => f.key === 'category' && f.required),
      `${type} must require category`
    );
    assert.ok(
      schema!.fields.some((f) => f.key === 'description' && f.required),
      `${type} must require description`
    );
    assert.ok(
      schema!.fields.some((f) => f.key === 'accessUrl' && f.required && f.showUrlGuide),
      `${type} must require accessUrl and expose URL guide button`
    );
  }
  console.log('PASS: All 6 Resource Type schemas verified.');

  // [3] Round-trip serialize/parse across all 6 resource types
  for (const type of expectedTypes) {
    const schema = getResourceTypeSchema(type)!;
    const extras: Partial<Record<ExtraResourceFieldKey, string>> = {};
    for (const f of schema.fields) {
      if (f.storage !== 'extra') continue;
      if (f.type === 'select' && f.options?.length) {
        extras[f.key as ExtraResourceFieldKey] = f.options[0].value;
      } else if (f.type === 'date') {
        extras[f.key as ExtraResourceFieldKey] = '2026-11-15';
      } else if (f.type === 'url') {
        extras[f.key as ExtraResourceFieldKey] = 'https://official-example.org/resource-info';
      } else {
        extras[f.key as ExtraResourceFieldKey] = `Sample ${f.key}`;
      }
    }
    const notes = `Helpful notes for ${type}\nSecond line with details: Ghana focus`;
    const serialized = serializeResourceAdditionalInfo(type, extras, notes);
    assert.ok(
      serialized.length <= RESOURCE_ADDITIONAL_INFO_MAX_LEN,
      `${type} serialized length (${serialized.length}) exceeds cap ${RESOURCE_ADDITIONAL_INFO_MAX_LEN}`
    );

    const parsed = parseResourceAdditionalInfo(serialized);
    assert.equal(parsed.isStructured, true, `${type} should parse as structured`);
    assert.equal(parsed.resourceType, type, `${type} resourceType should round-trip`);
    assert.equal(parsed.notes, notes, `${type} notes should round-trip verbatim`);
    for (const [k, v] of Object.entries(extras)) {
      assert.equal(parsed.extras[k as ExtraResourceFieldKey], v, `${type}.${k} failed round-trip`);
    }
  }
  console.log('PASS: Round-trip serialization/parsing succeeded for all 6 resource types.');

  // [4] Switching resource type strips stale irrelevant fields
  const mixedExtras: Partial<Record<ExtraResourceFieldKey, string>> = {
    costType: 'paid',
    courseFee: 'GHS 450',
    certificateAvailability: 'Included Free',
    learningFormat: 'Live Online',
    fileFormat: 'PDF',
    publicationDate: '2026-09-01',
    sourceUrl: 'https://example.org/paper'
  };
  const ebookSerialized = serializeResourceAdditionalInfo('ebook_pdf', mixedExtras, '');
  const ebookParsed = parseResourceAdditionalInfo(ebookSerialized);
  assert.equal(ebookParsed.resourceType, 'ebook_pdf');
  assert.equal(ebookParsed.extras.fileFormat, 'PDF');
  assert.equal(ebookParsed.extras.publicationDate, '2026-09-01');
  assert.equal(ebookParsed.extras.sourceUrl, 'https://example.org/paper');
  assert.equal(ebookParsed.extras.costType, undefined);
  assert.equal(ebookParsed.extras.courseFee, undefined);
  assert.equal(ebookParsed.extras.certificateAvailability, undefined);
  console.log('PASS: Switching Resource Type strips stale fields from previous type.');

  // [5] Backward compatibility with legacy unstructured additionalInfo & legacy ResourceType slugs
  const legacyText = 'Includes downloadable practice sheets suitable for WASSCE revision.';
  const legacyParsed = parseResourceAdditionalInfo(legacyText);
  assert.equal(legacyParsed.isStructured, false);
  assert.equal(legacyParsed.resourceType, 'other_material');
  assert.deepEqual(legacyParsed.extras, {});
  assert.equal(legacyParsed.notes, legacyText);

  const legacyGroups = getResourceSubmissionDisplayGroups({
    category: RESOURCE_CATEGORIES[0],
    originalSource: 'Legacy Contributor',
    additionalInfo: legacyText
  });
  assert.ok(legacyGroups.flatMap((g) => g.rows).some((r) => r.key === 'notes' && r.value === legacyText));

  // Legacy type mappings & group helpers
  assert.equal(isCourseLikeResourceType('course'), true);
  assert.equal(isCourseLikeResourceType('certification'), true);
  assert.equal(isCourseLikeResourceType('training'), true);
  assert.equal(isCourseLikeResourceType('bootcamp'), true);
  assert.equal(isCourseLikeResourceType('workshop'), true);
  assert.equal(isCourseLikeResourceType('ebook_pdf'), false);
  assert.equal(isCourseLikeResourceType('tutorial_video'), false);
  assert.equal(isCourseLikeResourceType('research_report'), false);
  assert.equal(isCourseLikeResourceType('study_guide'), false);
  assert.equal(isCourseLikeResourceType('other_material'), false);
  assert.equal(isCourseLikeResourceType('learning_resource'), false);
  assert.equal(isCourseLikeResourceType('event'), false);

  assert.equal(normalizeToSubmissionResourceType('certification'), 'course');
  assert.equal(normalizeToSubmissionResourceType('training'), 'course');
  assert.equal(normalizeToSubmissionResourceType('bootcamp'), 'course');
  assert.equal(normalizeToSubmissionResourceType('workshop'), 'course');
  assert.equal(normalizeToSubmissionResourceType('learning_resource'), 'other_material');
  assert.equal(normalizeToSubmissionResourceType('event'), 'other_material');
  assert.equal(normalizeToSubmissionResourceType('ebook_pdf'), 'ebook_pdf');

  assert.equal(getResourceGroup('certification'), 'courses');
  assert.equal(getResourceGroup('study_guide'), 'materials');
  assert.equal(matchesResourceGroupFilter('course', 'courses'), true);
  assert.equal(matchesResourceGroupFilter('bootcamp', 'courses'), true);
  assert.equal(matchesResourceGroupFilter('ebook_pdf', 'courses'), false);
  assert.equal(matchesResourceGroupFilter('ebook_pdf', 'materials'), true);
  assert.equal(matchesResourceGroupFilter('learning_resource', 'materials'), true);
  assert.equal(matchesResourceGroupFilter('training', 'materials'), false);
  assert.equal(matchesResourceGroupFilter('research_report', 'all'), true);

  assert.equal(matchesResourceTypeFilter('learning_resource', 'other_material'), true);
  assert.equal(matchesResourceTypeFilter('training', 'course'), true);
  assert.equal(matchesResourceTypeFilter('workshop', 'course'), true);
  assert.equal(matchesResourceTypeFilter('ebook_pdf', 'course'), false);
  assert.equal(matchesResourceTypeFilter('ebook_pdf', 'ebook_pdf'), true);

  assert.equal(getResourceTypeMeta('course').isCourseLike, true);
  assert.equal(getResourceTypeMeta('research_report').label, 'Research Paper / Report');
  assert.equal(getResourceTypeMeta('ebook_pdf').group, 'materials');

  // Verify RESOURCE_TYPES retains all legacy ids and includes all 6 canonical types
  const catalogTypeIds = new Set(RESOURCE_TYPES.map((t) => t.id));
  for (const id of [
    ...expectedTypes,
    'certification',
    'training',
    'bootcamp',
    'workshop',
    'event',
    'learning_resource'
  ]) {
    assert.ok(catalogTypeIds.has(id), `RESOURCE_TYPES missing "${id}"`);
  }
  console.log('PASS: Legacy unstructured text & legacy ResourceType records remain backward-compatible.');

  // [6] Validation guards unsafe sourceUrl, bad publicationDate, and >3,000-char payloads
  assert.equal(
    validateResourceExtraFields('research_report', { sourceUrl: 'javascript:alert(1)' }, '').ok,
    false
  );
  assert.equal(
    validateResourceExtraFields('research_report', { publicationDate: 'not-a-date' }, '').ok,
    false
  );
  assert.equal(
    validateResourceExtraFields('research_report', { publicationDate: '2026-08-19' }, '').ok,
    true
  );
  assert.equal(
    validateResourceExtraFields('study_guide', {}, 'A'.repeat(3050)).ok,
    false
  );
  console.log('PASS: Validation rejects unsafe sourceUrl, malformed dates, and oversized payloads.');

  // [7] Contributor draft/resubmit validation handles structured additionalInfo safely
  const now = '2026-12-27T12:00:00.000Z';
  const validCourseAddInfo = serializeResourceAdditionalInfo(
    'course',
    {
      learningLevel: 'Beginner',
      learningFormat: 'Self-paced Online',
      duration: '6 weeks',
      costType: 'free_with_paid_certificate',
      courseFee: 'USD 49 certificate',
      certificateAvailability: 'Optional Paid Certificate',
      sourceUrl: 'https://academy.example.org/python-course'
    },
    'Great starting course for Ghanaian graduates.'
  );

  const baseCourseSub: ContentSubmissionRecord = {
    id: 'sub_res_1766778800_crs12345',
    contentType: 'resource',
    title: 'Python for Data Analysis',
    category: RESOURCE_CATEGORIES[0],
    description: 'Comprehensive beginner-friendly course covering Python, Pandas, and data visualisation.',
    originalSource: 'Open Data Academy',
    intendedAudience: 'University students and analysts',
    subjectOrTopic: 'Python, Data Analysis',
    accessUrl: 'https://academy.example.org/enrol/python',
    additionalInfo: validCourseAddInfo,
    contributorId: 'uid_contrib_res_1',
    manualAcknowledged: true,
    manualVersion: '1.0',
    acknowledgedAt: now,
    status: 'approved',
    adminNotes: '',
    submittedAt: now,
    createdAt: now,
    updatedAt: now
  };

  assert.equal(
    buildValidatedContributorUpdates(
      'resource',
      'uid_contrib_res_1',
      {
        additionalInfo: serializeResourceAdditionalInfo(
          'course',
          { sourceUrl: 'javascript:evil()' },
          ''
        )
      },
      baseCourseSub,
      false
    ).ok,
    false
  );
  assert.equal(
    buildValidatedContributorUpdates(
      'resource',
      'uid_contrib_res_1',
      { additionalInfo: validCourseAddInfo },
      baseCourseSub,
      true
    ).ok,
    true
  );
  console.log('PASS: Contributor validation safely enforces resourceType metadata & URL rules.');

  // [8] buildCanonicalPublishedEntity publishes real resourceType & fields for Course, E-book/PDF & Research Report
  const publishedCourse = buildCanonicalPublishedEntity(baseCourseSub, 'admin@opportunityghana.site');
  assert.equal(publishedCourse.collection, 'resources');
  assert.equal(publishedCourse.data.resourceType, 'course');
  assert.equal(publishedCourse.data.isFree, true);
  assert.equal(publishedCourse.data.costType, 'free_with_paid_certificate');
  assert.equal(publishedCourse.data.costDescription, 'USD 49 certificate');
  assert.equal(publishedCourse.data.hasCertificate, true);
  assert.equal(publishedCourse.data.certificateType, 'Optional Paid Certificate');
  assert.equal(publishedCourse.data.level, 'Beginner');
  assert.equal(publishedCourse.data.format, 'Self-paced Online');
  assert.equal(publishedCourse.data.duration, '6 weeks');
  assert.equal(publishedCourse.data.sourceUrl, 'https://academy.example.org/python-course');
  assert.equal(publishedCourse.data.verificationNotes, 'Great starting course for Ghanaian graduates.');

  const ebookSub: ContentSubmissionRecord = {
    ...baseCourseSub,
    id: 'sub_res_1766778800_ebk12345',
    title: 'Macroeconomics Open Textbook',
    originalSource: 'OpenStax Africa',
    accessUrl: 'https://drive.google.com/file/d/abc123/view',
    additionalInfo: serializeResourceAdditionalInfo(
      'ebook_pdf',
      {
        fileFormat: 'PDF',
        publicationDate: '2026-06-12',
        sourceUrl: 'https://openstax.org/macroeconomics'
      },
      'Free to download and share.'
    )
  };
  const publishedEbook = buildCanonicalPublishedEntity(ebookSub, 'admin@opportunityghana.site');
  assert.equal(publishedEbook.collection, 'resources');
  assert.equal(publishedEbook.data.resourceType, 'ebook_pdf');
  assert.equal(publishedEbook.data.author, 'OpenStax Africa');
  assert.equal(publishedEbook.data.fileFormat, 'PDF');
  assert.equal(publishedEbook.data.publicationDate, '2026-06-12');
  assert.equal(publishedEbook.data.sourceUrl, 'https://openstax.org/macroeconomics');
  assert.equal(publishedEbook.data.isFree, true);

  const reportSub: ContentSubmissionRecord = {
    ...baseCourseSub,
    id: 'sub_res_1766778800_rpt12345',
    title: 'Ghana Digital Skills Outlook 2026',
    originalSource: 'ISSER',
    accessUrl: 'https://isser.edu.gh/reports/digital-skills-2026.pdf',
    additionalInfo: serializeResourceAdditionalInfo(
      'research_report',
      {
        fileFormat: 'PDF Report',
        publicationDate: '2026-10-01',
        sourceUrl: 'https://isser.edu.gh/publications/digital-skills'
      },
      'Annual national report.'
    )
  };
  const publishedReport = buildCanonicalPublishedEntity(reportSub, 'admin@opportunityghana.site');
  assert.equal(publishedReport.collection, 'resources');
  assert.equal(publishedReport.data.resourceType, 'research_report');
  assert.equal(publishedReport.data.author, 'ISSER');
  assert.equal(publishedReport.data.fileFormat, 'PDF Report');
  assert.equal(publishedReport.data.publicationDate, '2026-10-01');
  assert.equal(publishedReport.data.sourceUrl, 'https://isser.edu.gh/publications/digital-skills');
  console.log('PASS: Canonical publishing maps Course, E-book/PDF, and Research Report fields accurately.');

  // [9] Non-regression checks on SubmissionFormFields & HomePage
  const formSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/submissions/SubmissionFormFields.tsx'),
    'utf8'
  );
  assert.ok(formSrc.includes("contentType === 'resource' && (") && formSrc.includes('<ResourceUrlGuideModal'));
  assert.ok(formSrc.includes('How to Get a URL for My Resource'));

  const homeSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/HomePage.tsx'),
    'utf8'
  );
  assert.ok(homeSrc.includes('showExtendedSections'), 'HomePage must preserve mobile-only section hiding');
  assert.ok(homeSrc.includes('/resources?group=courses'), 'HomePage must link to /resources?group=courses');
  assert.ok(homeSrc.includes('/resources?group=materials'), 'HomePage must link to /resources?group=materials');
  console.log('PASS: URL guide gating and HomePage mobile-only visibility + group links verified.');

  console.log('\nALL RESOURCE TYPES & DYNAMIC SUBMISSION FORM TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
