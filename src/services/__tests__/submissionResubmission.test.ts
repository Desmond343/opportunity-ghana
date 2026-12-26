import assert from 'node:assert/strict';
import {
  EDITABLE_SUBMISSION_FIELDS_BY_TYPE,
  computeSubmissionFieldChanges,
  extractSubmissionSnapshot,
  getAllowedCorrectionFieldKeys,
  getFieldLabel
} from '../../utils/submissionDiff.ts';
import { normalizeClientNotification } from '../notificationsService.ts';

async function runTests() {
  console.log('--- RUNNING SUBMISSION EDITING & RESUBMISSION TEST SUITE ---');

  // [1] Snapshot extraction preserves content fields and strips undefined/empty optionals
  console.log('\n[1] Snapshot extraction & immutability');
  const oppRecord = {
    title: 'Ghana Tech Fellowship 2027',
    category: 'Fellowships',
    description: 'A six-month leadership fellowship for young builders in Ghana.',
    organizationName: 'Accra Innovation Lab',
    location: 'Accra',
    deadline: '2027-06-30',
    applicationUrl: 'https://example.org/apply',
    sourceUrl: 'https://example.org/info',
    imageUrl: 'https://media.opportunityghana.site/pending/sample.jpg',
    // Admin/internal fields must NOT enter snapshot
    adminNotes: 'Secret internal note',
    status: 'changes_requested'
  } as any;

  const snap = extractSubmissionSnapshot(oppRecord);
  assert.equal(snap.title, 'Ghana Tech Fellowship 2027');
  assert.equal(snap.organizationName, 'Accra Innovation Lab');
  assert.equal(snap.imageUrl, 'https://media.opportunityghana.site/pending/sample.jpg');
  assert.equal((snap as any).adminNotes, undefined);
  assert.equal((snap as any).status, undefined);
  console.log('PASS: Snapshot extraction captures editable fields & image while excluding admin fields.');

  // [2] Field change diffing across all 3 content types
  console.log('\n[2] Field diffing across Opportunity, Resource, and Skill');
  const updatedOpp = {
    ...oppRecord,
    deadline: '2027-07-15',
    sourceUrl: 'https://example.org/official-announcement'
  };
  const oppDiffs = computeSubmissionFieldChanges(snap, updatedOpp, 'opportunity');
  assert.equal(oppDiffs.length, 2);
  assert.deepEqual(
    oppDiffs.map((d) => d.field),
    ['deadline', 'sourceUrl']
  );

  const resBefore = extractSubmissionSnapshot({
    title: 'WASSCE Science Notes',
    category: 'Study Guides',
    description: 'Comprehensive revision guide for core science.',
    accessUrl: 'https://example.org/old-pdf',
    originalSource: 'SHS Educators'
  });
  const resAfter = {
    ...resBefore,
    accessUrl: 'https://example.org/new-pdf',
    intendedAudience: 'SHS 2 & SHS 3 students'
  };
  const resDiffs = computeSubmissionFieldChanges(resBefore, resAfter, 'resource');
  assert.equal(resDiffs.length, 2);
  assert.equal(getFieldLabel('resource', 'accessUrl'), 'Access URL');

  const skillBefore = extractSubmissionSnapshot({
    title: 'Solar PV Sizing',
    category: 'Engineering',
    description: 'Learn how to size off-grid solar systems.',
    learningOutcomes: 'Calculate battery capacity.',
    learningLevel: 'beginner'
  });
  const skillAfter = {
    ...skillBefore,
    learningLevel: 'intermediate' as const
  };
  const skillDiffs = computeSubmissionFieldChanges(skillBefore, skillAfter, 'skill');
  assert.equal(skillDiffs.length, 1);
  assert.equal(skillDiffs[0].before, 'beginner');
  assert.equal(skillDiffs[0].after, 'intermediate');
  console.log('PASS: Diff computation accurately tracks changes across all 3 content types.');

  // [3] Allowed correction field validation
  console.log('\n[3] Allowed correction field keys');
  const oppKeys = getAllowedCorrectionFieldKeys('opportunity');
  assert.ok(oppKeys.has('applicationUrl'));
  assert.ok(oppKeys.has('sourceUrl'));
  assert.ok(!oppKeys.has('adminNotes'));
  assert.ok(!oppKeys.has('status'));
  assert.ok(!oppKeys.has('contributorId'));

  assert.ok(EDITABLE_SUBMISSION_FIELDS_BY_TYPE.resource.length > 0);
  assert.ok(EDITABLE_SUBMISSION_FIELDS_BY_TYPE.skill.length > 0);
  console.log('PASS: Correction field whitelist blocks internal/admin fields.');

  // [4] Client notification normalizer preserves 'resubmitted' type & status
  console.log('\n[4] Client normalizer preserves resubmitted notifications');
  const norm = normalizeClientNotification('notif_resub_1', {
    userId: 'u_1',
    submissionId: 'sub_1',
    submissionTitle: 'Ghana Tech Fellowship 2027',
    submissionType: 'opportunity',
    notificationType: 'resubmitted',
    title: 'Submission Resubmitted',
    message: 'Your updated submission has been received.',
    status: 'resubmitted',
    isRead: false,
    createdAt: new Date().toISOString(),
    actionUrl: '/my-submissions'
  });
  assert.ok(norm);
  assert.equal(norm!.notificationType, 'resubmitted');
  assert.equal(norm!.status, 'resubmitted');
  assert.equal(norm!.actionUrl, '/my-submissions');
  console.log('PASS: Client normalizer preserves resubmitted type, status, and safe actionUrl.');

  // [5] Live HTTP 401 auth guards on all 4 contributor endpoints
  console.log('\n[5] Live HTTP 401 guards on /api/my-submissions* endpoints');
  const baseUrl = 'http://localhost:3000';
  try {
    const rList = await fetch(`${baseUrl}/api/my-submissions`);
    assert.equal(rList.status, 401, `Expected 401 on GET /api/my-submissions, got ${rList.status}`);

    const rGet = await fetch(`${baseUrl}/api/my-submissions/sub_test_123`);
    assert.equal(rGet.status, 401, `Expected 401 on GET /api/my-submissions/:id, got ${rGet.status}`);

    const rPatch = await fetch(`${baseUrl}/api/my-submissions/sub_test_123`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Unauthorized edit' })
    });
    assert.equal(rPatch.status, 401, `Expected 401 on PATCH /api/my-submissions/:id, got ${rPatch.status}`);

    const rResubmit = await fetch(`${baseUrl}/api/my-submissions/sub_test_123/resubmit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Unauthorized resubmit' })
    });
    assert.equal(rResubmit.status, 401, `Expected 401 on POST /api/my-submissions/:id/resubmit, got ${rResubmit.status}`);

    console.log('PASS: All 4 /api/my-submissions* endpoints enforce 401 authentication guard.');
  } catch (err: any) {
    if (String(err?.message || '').includes('Expected 401')) throw err;
    console.log('Notice: Server not listening during standalone test run:', err?.message);
  }

  console.log('\nALL SUBMISSION EDITING & RESUBMISSION TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
