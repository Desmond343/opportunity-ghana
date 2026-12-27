import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { OPPORTUNITY_CATEGORIES } from '../../data/categories.ts';
import {
  OPPORTUNITY_ADDITIONAL_INFO_MAX_LEN,
  getAllOpportunityCategorySchemas,
  getOpportunityBaseFieldLabel,
  getOpportunityCategorySchema,
  getOpportunitySubmissionDisplayGroups,
  parseOpportunityAdditionalInfo,
  serializeOpportunityAdditionalInfo,
  validateOpportunityExtraFields,
  type ExtraOpportunityFieldKey
} from '../../utils/opportunityCategorySchema.ts';
import {
  buildCanonicalPublishedEntity,
  buildValidatedContributorUpdates
} from '../../../server/contentSubmissionsRouter.ts';
import type { ContentSubmissionRecord } from '../../../server/contentSubmissionsStore.ts';

async function runTests() {
  console.log('--- RUNNING CATEGORY-SPECIFIC OPPORTUNITY FORM TEST SUITE ---');

  // [1] Exact 12 categories match OPPORTUNITY_CATEGORIES (no invented, no removed)
  const expectedNames = OPPORTUNITY_CATEGORIES.map((c) => c.name);
  const schemas = getAllOpportunityCategorySchemas();
  assert.equal(schemas.length, expectedNames.length, 'Schema count must match OPPORTUNITY_CATEGORIES exactly');
  for (const name of expectedNames) {
    const schema = getOpportunityCategorySchema(name);
    assert.ok(schema, `Missing schema for category "${name}"`);
    assert.ok(schema!.sections.length >= 4, `Category "${name}" should have logically grouped sections`);
    assert.ok(
      schema!.fields.some((f) => f.key === 'title' && f.required),
      `Category "${name}" must require title`
    );
    assert.ok(
      schema!.fields.some((f) => f.key === 'organizationName' && f.required),
      `Category "${name}" must require organizationName`
    );
    assert.ok(
      schema!.fields.some((f) => f.key === 'description' && f.required),
      `Category "${name}" must require description`
    );
    assert.ok(
      schema!.fields.some((f) => f.key === 'eligibilityRequirements' && f.required),
      `Category "${name}" must require eligibilityRequirements`
    );
    assert.ok(
      schema!.fields.some((f) => f.key === 'applicationUrl' && f.required),
      `Category "${name}" must require applicationUrl`
    );
    assert.ok(
      schema!.fields.some((f) => f.key === 'sourceUrl' && f.required),
      `Category "${name}" must require sourceUrl`
    );
  }
  console.log(`PASS: All ${expectedNames.length} exact platform categories verified.`);

  // [2] Round-trip serialize/parse across all 12 categories & category-switch isolation
  for (const name of expectedNames) {
    const schema = getOpportunityCategorySchema(name)!;
    const extras: Partial<Record<ExtraOpportunityFieldKey, string>> = {};
    for (const f of schema.fields) {
      if (f.storage !== 'extra') continue;
      if (f.type === 'select' && f.options?.length) {
        extras[f.key as ExtraOpportunityFieldKey] = f.options[0].value;
      } else if (f.type === 'date') {
        extras[f.key as ExtraOpportunityFieldKey] = '2027-08-15';
      } else if (f.type === 'url') {
        extras[f.key as ExtraOpportunityFieldKey] = 'https://official-example.org/info';
      } else if (f.type === 'textarea') {
        extras[f.key as ExtraOpportunityFieldKey] = 'Line one detail\nLine two detail';
      } else {
        extras[f.key as ExtraOpportunityFieldKey] = `Sample ${f.key}`;
      }
    }
    const notes = `Notes for ${name}\nSecond note line`;
    const serialized = serializeOpportunityAdditionalInfo(name, extras, notes);
    assert.ok(
      serialized.length <= OPPORTUNITY_ADDITIONAL_INFO_MAX_LEN,
      `Serialized ${name} exceeded ${OPPORTUNITY_ADDITIONAL_INFO_MAX_LEN} chars (${serialized.length})`
    );
    const parsed = parseOpportunityAdditionalInfo(serialized);
    assert.equal(parsed.isStructured, true, `${name} should parse as structured`);
    assert.equal(parsed.notes, notes, `${name} notes should round-trip identically`);
    for (const [k, v] of Object.entries(extras)) {
      assert.equal(parsed.extras[k as ExtraOpportunityFieldKey], v, `${name}.${k} failed round-trip`);
    }
  }
  console.log('PASS: Round-trip serialization/parsing succeeded for all 12 categories.');

  // [3] Switching category strips stale irrelevant extra fields from serialized output
  const staleExtras: Partial<Record<ExtraOpportunityFieldKey, string>> = {
    employmentType: 'Full-time',
    salary: '8,000',
    salaryCurrency: 'GHS',
    studyLevel: "Master's",
    tuition: '100% covered',
    duration: '2 years'
  };
  const scholarshipSerialized = serializeOpportunityAdditionalInfo('Scholarships', staleExtras, '');
  const scholarshipParsed = parseOpportunityAdditionalInfo(scholarshipSerialized);
  assert.equal(scholarshipParsed.extras.studyLevel, "Master's");
  assert.equal(scholarshipParsed.extras.tuition, '100% covered');
  assert.equal(scholarshipParsed.extras.employmentType, undefined);
  assert.equal(scholarshipParsed.extras.salary, undefined);
  console.log('PASS: Switching category cleanly excludes stale fields from other categories.');

  // [4] Validation rejects bad employerWebsite URL and oversized additionalInfo (>3000 chars)
  const badUrlCheck = validateOpportunityExtraFields('Jobs', { employerWebsite: 'javascript:alert(1)' }, '');
  assert.equal(badUrlCheck.ok, false, 'Must reject unsafe employerWebsite URL');
  const hugeCheck = validateOpportunityExtraFields('Jobs', { responsibilities: 'A'.repeat(3200) }, '');
  assert.equal(hugeCheck.ok, false, 'Must reject additionalInfo exceeding 3,000 chars');
  assert.equal(getOpportunityBaseFieldLabel('Jobs', 'organizationName'), 'Employer / Organisation');
  assert.equal(getOpportunityBaseFieldLabel('Scholarships', 'organizationName'), 'Institution / Awarding Body');
  assert.equal(getOpportunityBaseFieldLabel('Competitions', 'organizationName'), 'Organising Body');
  console.log('PASS: Validation guards unsafe URLs & 3,000-char limit; tailored labels resolve cleanly.');

  // [5] Backward compatibility with legacy unstructured plain-text additionalInfo
  const legacyText = 'Priority is given to applicants from northern regions. Contact desk open 9am–4pm.';
  const legacyParsed = parseOpportunityAdditionalInfo(legacyText);
  assert.equal(legacyParsed.isStructured, false);
  assert.deepEqual(legacyParsed.extras, {});
  assert.equal(legacyParsed.notes, legacyText);

  const legacySub = {
    category: 'Scholarships',
    deadline: '2027-05-01',
    fundingType: 'Fully Funded',
    eligibilityRequirements: 'Open to Ghanaian graduates.',
    additionalInfo: legacyText
  };
  const legacyGroups = getOpportunitySubmissionDisplayGroups(legacySub);
  const allLegacyRows = legacyGroups.flatMap((g) => g.rows);
  assert.ok(allLegacyRows.some((r) => r.key === 'notes' && r.value === legacyText));
  assert.ok(!allLegacyRows.some((r) => r.key === 'salary'), 'Legacy scholarship must not show irrelevant Job fields');
  console.log('PASS: Legacy unstructured additionalInfo remains 100% backward-compatible.');

  // [6] buildCanonicalPublishedEntity maps Job & Scholarship extras to canonical Opportunity fields
  const now = '2026-12-27T12:00:00.000Z';
  const jobAdditional = serializeOpportunityAdditionalInfo(
    'Jobs',
    {
      employmentType: 'Full-time',
      workArrangement: 'Hybrid',
      experienceLevel: '3–5 years',
      educationLevel: "Bachelor's degree",
      salary: '9,000',
      salaryCurrency: 'GHS',
      salaryFrequency: 'month',
      responsibilities: 'Build APIs\nMentor junior engineers',
      skills: 'TypeScript, Node.js, PostgreSQL',
      benefits: 'Health insurance, Annual bonus',
      visaSupport: 'Not provided',
      employerWebsite: 'https://example.com.gh',
      applicationMethod: 'external_portal',
      applicationInstructions: 'Upload CV and cover letter on portal.',
      documentsRequired: 'Updated CV\nCover letter',
      sourceName: 'Official Careers Page'
    },
    'Verified from company careers page.'
  );

  const jobSub: ContentSubmissionRecord = {
    id: 'sub_opp_1766778800_job12345',
    contentType: 'opportunity',
    title: 'Senior Backend Engineer',
    category: 'Jobs',
    description: 'Join our Accra engineering team building reliable digital payment services across Ghana.',
    organizationName: 'GhanaPay Tech',
    location: 'Accra, Ghana',
    eligibilityRequirements: 'BSc Computer Science or equivalent\n3+ years backend engineering experience',
    deadline: '2027-03-31',
    applicationUrl: 'https://example.com.gh/apply',
    sourceUrl: 'https://example.com.gh/careers',
    contactInfo: 'careers@example.com.gh, +233 30 200 1111',
    additionalInfo: jobAdditional,
    contributorId: 'uid_contrib_1',
    manualAcknowledged: true,
    manualVersion: '1.0',
    acknowledgedAt: now,
    status: 'approved',
    adminNotes: '',
    submittedAt: now,
    createdAt: now,
    updatedAt: now
  };

  const publishedJob = buildCanonicalPublishedEntity(jobSub, 'admin@opportunityghana.site');
  assert.equal(publishedJob.collection, 'opportunities');
  assert.equal(publishedJob.data.employmentType, 'Full-time');
  assert.equal(publishedJob.data.workArrangement, 'Hybrid');
  assert.equal(publishedJob.data.experienceLevel, '3–5 years');
  assert.equal(publishedJob.data.salary, '9,000');
  assert.equal(publishedJob.data.salaryCurrency, 'GHS');
  assert.equal(publishedJob.data.salaryFrequency, 'month');
  assert.deepEqual(publishedJob.data.responsibilities, ['Build APIs', 'Mentor junior engineers']);
  assert.deepEqual(publishedJob.data.skills, ['TypeScript', 'Node.js', 'PostgreSQL']);
  assert.deepEqual(publishedJob.data.benefits, ['Health insurance', 'Annual bonus']);
  assert.deepEqual(publishedJob.data.documentsRequired, ['Updated CV', 'Cover letter']);
  assert.equal(publishedJob.data.employerWebsite, 'https://example.com.gh');
  assert.equal(publishedJob.data.applicationMethod, 'external_portal');
  assert.equal(publishedJob.data.contactEmail, 'careers@example.com.gh');
  assert.equal(publishedJob.data.isDeadlineSpecified, true);
  assert.equal(publishedJob.data.verificationNotes, 'Verified from company careers page.');
  // Legacy aliases retained
  assert.ok(Array.isArray(publishedJob.data.eligibility) && publishedJob.data.eligibility.length === 2);
  assert.equal(publishedJob.data.officialUrl, 'https://example.com.gh/apply');
  console.log('PASS: buildCanonicalPublishedEntity populates canonical Opportunity fields & legacy aliases.');

  // [7] Contributor resubmit validation accepts category-specific additionalInfo & rejects unsafe employerWebsite
  const badResubmit = buildValidatedContributorUpdates(
    'opportunity',
    'uid_contrib_1',
    {
      additionalInfo: serializeOpportunityAdditionalInfo('Jobs', { employerWebsite: 'javascript:evil()' }, '')
    },
    jobSub,
    false
  );
  assert.equal(badResubmit.ok, false, 'Contributor update must reject unsafe employerWebsite inside additionalInfo');

  const okResubmit = buildValidatedContributorUpdates(
    'opportunity',
    'uid_contrib_1',
    { additionalInfo: jobAdditional },
    jobSub,
    true
  );
  assert.equal(okResubmit.ok, true, 'Contributor resubmit with valid category-specific additionalInfo must pass');
  console.log('PASS: Contributor validation handles category-specific additionalInfo safely.');

  // [8] Non-regression: ResourceUrlGuideModal remains strictly gated on contentType === 'resource'
  const formSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/submissions/SubmissionFormFields.tsx'),
    'utf8'
  );
  assert.ok(formSrc.includes("contentType === 'resource' && (") && formSrc.includes('<ResourceUrlGuideModal'));
  assert.ok(formSrc.includes('How to Get a URL for My Resource'));
  console.log('PASS: Resource URL guide button & modal remain intact and strictly scoped to Resources.');

  console.log('\nALL CATEGORY-SPECIFIC OPPORTUNITY FORM TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
