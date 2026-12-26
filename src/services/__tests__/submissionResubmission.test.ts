import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  EDITABLE_SUBMISSION_FIELDS_BY_TYPE,
  computeSubmissionFieldChanges,
  extractSubmissionSnapshot,
  getAllowedCorrectionFieldKeys,
  getFieldLabel
} from '../../utils/submissionDiff.ts';
import { normalizeClientNotification } from '../notificationsService.ts';
import {
  buildValidatedContributorUpdates,
  validateCoverImageUpdates
} from '../../../server/contentSubmissionsRouter.ts';
import type { ContentSubmissionRecord } from '../../../server/contentSubmissionsStore.ts';

function extractRuleArray(rulesText: string, markerRegex: RegExp): Set<string> {
  const match = rulesText.match(markerRegex);
  assert.ok(match, `Could not find rule block matching ${markerRegex}`);
  return new Set([...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1]));
}

function makeBaseSubmission(
  contentType: 'opportunity' | 'resource' | 'skill',
  overrides: Partial<ContentSubmissionRecord> = {}
): ContentSubmissionRecord {
  const now = '2026-12-26T10:00:00.000Z';
  const id =
    contentType === 'opportunity'
      ? 'sub_opp_1766778800_a1b2c3d4'
      : contentType === 'resource'
      ? 'sub_res_1766778800_b2c3d4e5'
      : 'sub_skl_1766778800_c3d4e5f6';

  const base: ContentSubmissionRecord = {
    id,
    contentType,
    title:
      contentType === 'opportunity'
        ? 'Ghana Tech Fellowship 2027'
        : contentType === 'resource'
        ? 'WASSCE Science Revision Guide'
        : 'Solar PV System Sizing',
    category:
      contentType === 'opportunity'
        ? 'Fellowships'
        : contentType === 'resource'
        ? 'Education'
        : 'Vocational & Technical Trades',
    description: 'A detailed verified community submission describing value for learners across Ghana.',
    contributorId: 'uid_contributor_1',
    contributorName: 'Ama Mensah',
    contributorEmail: 'ama@example.com',
    manualAcknowledged: true,
    manualVersion: '1.0',
    acknowledgedAt: now,
    status: 'changes_requested',
    adminNotes: 'Please clarify the requested details and resubmit.',
    correctionInstructions: 'Please clarify the requested details and resubmit.',
    correctionRequestedAt: now,
    correctionRequestedBy: 'admin@opportunityghana.site',
    correctionRequestCount: 1,
    originalData: {
      title: 'Original Title',
      category: 'Original Category',
      description: 'Original description before administrator correction request.'
    },
    submissionHistory: [
      { event: 'submitted', timestamp: now, actor: 'Ama Mensah' },
      { event: 'correction_requested', timestamp: now, actor: 'admin@opportunityghana.site' }
    ],
    submittedAt: now,
    createdAt: now,
    updatedAt: now
  };

  if (contentType === 'opportunity') {
    base.organizationName = 'Accra Innovation Lab';
    base.eligibilityRequirements = 'Open to Ghanaian nationals aged 18 to 30 years.';
    base.location = 'Accra, Ghana';
    base.applicationUrl = 'https://example.org/apply';
    base.sourceUrl = 'https://example.org/source';
    base.primaryUrl = 'https://example.org/apply';
  } else if (contentType === 'resource') {
    base.originalSource = 'SHS Educators Ghana';
    base.accessUrl = 'https://example.org/resource';
    base.primaryUrl = 'https://example.org/resource';
  } else {
    base.learningOutcomes = 'Learners will be able to size panels, inverters, and batteries.';
    base.learningLevel = 'beginner';
  }

  return { ...base, ...overrides };
}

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

  // [5] Cover replacement bug fix, no-op cover stripping, ownership validation & firestore.rules parity
  console.log('\n[5] Correction/resubmit payload & firestore.rules parity across Opportunity, Resource, and Skill');
  const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const hasAllKeys = extractRuleArray(
    rulesText,
    /function isValidContentSubmissionPayload[\s\S]*?hasAll\(\[([\s\S]*?)\]\)/
  );
  const hasOnlyKeys = extractRuleArray(
    rulesText,
    /function isValidContentSubmissionPayload[\s\S]*?hasOnly\(\[([\s\S]*?)\]\)/
  );
  const blockedKeys = extractRuleArray(
    rulesText,
    /function isOwnerCorrectionUpdateAllowed[\s\S]*?affectedKeys\(\)\.hasAny\(\[([\s\S]*?)\]\)/
  );

  // Verify firestore.rules passes path wildcard submissionId and safely guards legacy null fields
  assert.ok(
    rulesText.includes('isOwnerCorrectionUpdateAllowed(resource.data, request.resource.data, submissionId)'),
    'firestore.rules must pass submissionId path wildcard into isOwnerCorrectionUpdateAllowed'
  );
  assert.ok(
    rulesText.includes('isValidOwnedPendingR2Key(next.pendingImageKey, request.auth.uid, submissionId)'),
    'firestore.rules must validate pendingImageKey against submissionId path wildcard'
  );
  assert.ok(
    rulesText.includes("(!('originalData' in existing) || existing.originalData == null || next.originalData == existing.originalData)"),
    'firestore.rules must tolerate legacy null originalData while still locking non-null originalData'
  );
  assert.ok(
    rulesText.includes("existing.resubmissionCount == null"),
    'firestore.rules must tolerate legacy null resubmissionCount for initial resubmission transition to 1'
  );

  const nowIso = '2026-12-26T12:00:00.000Z';

  for (const contentType of ['opportunity', 'resource', 'skill'] as const) {
    const existing = makeBaseSubmission(contentType, {
      pendingImageKey: `pending/uid_contributor_1/${makeBaseSubmission(contentType).id}/old_cover.webp`,
      imageFileName: 'old_cover.webp',
      imageUploadedAt: '2026-12-26T09:00:00.000Z'
    });
    const uid = existing.contributorId!;

    // 5a. Replacing cover image while sending imageUrl:'' and imageStorageKey:'' MUST preserve pendingImageKey
    const newPendingKey = `pending/${uid}/${existing.id}/new_cover.webp`;
    const replaceBody = {
      title: existing.title,
      category: existing.category,
      description: 'Updated verified description with clear details for Ghanaian learners.',
      pendingImageKey: newPendingKey,
      imageFileName: 'new_cover.webp',
      imageUploadedAt: nowIso,
      imageUrl: '',
      imageStorageKey: '',
      // Attempted admin-field tampering in request body must be ignored completely
      status: 'approved',
      adminNotes: 'Tampered',
      contributorId: 'attacker_uid',
      originalData: { title: 'Spoofed' },
      resubmissionCount: 99
    };

    const rawCoverCheck = validateCoverImageUpdates(contentType, uid, existing.id, replaceBody, existing, false);
    assert.equal(rawCoverCheck.ok, true, `${contentType} replace cover should pass validation`);
    if (rawCoverCheck.ok) {
      assert.equal(rawCoverCheck.fields.pendingImageKey, newPendingKey);
      assert.equal(rawCoverCheck.fields.imageFileName, 'new_cover.webp');
      assert.equal(rawCoverCheck.fields.imageUploadedAt, nowIso);
    }

    const resUpdate = buildValidatedContributorUpdates(contentType, uid, replaceBody, existing, true);
    assert.equal(resUpdate.ok, true, `${contentType} resubmit with replacement cover should succeed`);
    if (resUpdate.ok) {
      assert.equal(resUpdate.updates.pendingImageKey, newPendingKey);
      assert.equal(resUpdate.updates.imageFileName, 'new_cover.webp');
      assert.equal(resUpdate.updates.imageUploadedAt, nowIso);
      // No-op empty imageUrl/imageStorageKey must NOT enter updateMask when absent on existing
      assert.equal('imageUrl' in resUpdate.updates, false);
      assert.equal('imageStorageKey' in resUpdate.updates, false);

      // Verify full merged resubmit payload satisfies firestore.rules constraints
      const patchUpdates: Record<string, any> = {
        ...resUpdate.updates,
        status: 'resubmitted',
        resubmittedAt: nowIso,
        resubmissionCount: (existing.resubmissionCount || 0) + 1,
        lastModifiedAt: nowIso,
        updatedAt: nowIso,
        previousSubmissionData: extractSubmissionSnapshot(existing),
        submissionHistory: [...(existing.submissionHistory || []), { event: 'resubmitted', timestamp: nowIso }]
      };

      for (const k of Object.keys(patchUpdates)) {
        assert.ok(!blockedKeys.has(k), `${contentType} resubmit must NOT touch blocked key "${k}"`);
        assert.ok(hasOnlyKeys.has(k), `${contentType} resubmit key "${k}" must be allowed by hasOnly`);
      }

      const merged = { ...existing, ...patchUpdates };
      for (const reqKey of hasAllKeys) {
        assert.ok(reqKey in merged, `${contentType} merged doc missing required key "${reqKey}"`);
      }
      assert.equal(merged.status, 'resubmitted');
      assert.equal(merged.resubmissionCount, 1);
      assert.equal(merged.contributorId, uid);
      assert.equal(merged.adminNotes, existing.adminNotes);
      assert.deepEqual(merged.originalData, existing.originalData);
    }

    // 5b. Text-only edit keeping existing cover image must NOT emit any cover fields in updateMask
    const keepBody = {
      title: existing.title,
      category: existing.category,
      description: 'Updated description without changing the uploaded cover image at all.',
      pendingImageKey: existing.pendingImageKey,
      imageFileName: existing.imageFileName,
      imageUploadedAt: existing.imageUploadedAt
    };
    const keepUpdate = buildValidatedContributorUpdates(contentType, uid, keepBody, existing, true);
    assert.equal(keepUpdate.ok, true, `${contentType} text-only resubmit should succeed`);
    if (keepUpdate.ok) {
      assert.equal('pendingImageKey' in keepUpdate.updates, false);
      assert.equal('imageFileName' in keepUpdate.updates, false);
      assert.equal('imageUploadedAt' in keepUpdate.updates, false);
      assert.equal('imageUrl' in keepUpdate.updates, false);
      assert.equal('imageStorageKey' in keepUpdate.updates, false);
    }

    // 5c. Removing existing pending cover image clears ONLY keys that actually existed
    const removeUpdate = buildValidatedContributorUpdates(
      contentType,
      uid,
      {
        title: existing.title,
        category: existing.category,
        description: 'Updated description while explicitly removing cover image.',
        removeImage: true
      },
      existing,
      true
    );
    assert.equal(removeUpdate.ok, true, `${contentType} removeImage resubmit should succeed`);
    if (removeUpdate.ok) {
      assert.equal(removeUpdate.updates.pendingImageKey, '');
      assert.equal(removeUpdate.updates.imageFileName, '');
      assert.equal(removeUpdate.updates.imageUploadedAt, '');
      assert.equal('imageUrl' in removeUpdate.updates, false);
      assert.equal('imageStorageKey' in removeUpdate.updates, false);
    }

    // 5d. Cross-user and cross-submission pendingImageKey MUST be rejected
    const wrongUid = validateCoverImageUpdates(
      contentType,
      uid,
      existing.id,
      { pendingImageKey: `pending/other_user/${existing.id}/stolen.webp`, imageUrl: '', imageStorageKey: '' },
      existing,
      false
    );
    assert.equal(wrongUid.ok, false, `${contentType} must reject another user's pendingImageKey`);

    const wrongSub = validateCoverImageUpdates(
      contentType,
      uid,
      existing.id,
      { pendingImageKey: `pending/${uid}/sub_opp_other_999/stolen.webp`, imageUrl: '', imageStorageKey: '' },
      existing,
      false
    );
    assert.equal(wrongSub.ok, false, `${contentType} must reject another submission's pendingImageKey`);
  }
  console.log('PASS: Opportunity, Resource, and Skill resubmissions preserve replacement pendingImageKey, strip no-op cover fields, ignore tampered admin fields, enforce ownership, and match firestore.rules.');

  // [6] Live HTTP 401 auth guards on all 4 contributor endpoints
  console.log('\n[6] Live HTTP 401 guards on /api/my-submissions* endpoints');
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
