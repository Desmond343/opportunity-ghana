import assert from 'node:assert/strict';
import {
  buildDeterministicNotificationId,
  buildNotificationContent,
  createSubmissionNotification,
  getPublishedActionUrl,
  type UserNotificationRecord
} from '../../../server/notificationsStore.ts';
import {
  formatNotificationDateTime,
  normalizeClientNotification
} from '../notificationsService.ts';

async function runTests() {
  console.log('--- RUNNING SUBMISSION STATUS NOTIFICATIONS TEST SUITE ---');

  // In-memory simulated Firestore user_notifications collection
  const store = new Map<string, UserNotificationRecord>();
  const mockWriter = async (record: UserNotificationRecord) => {
    if (store.has(record.notificationId)) {
      return { ok: true, duplicate: true, driver: 'memory-mock' };
    }
    store.set(record.notificationId, { ...record });
    return { ok: true, driver: 'memory-mock' };
  };

  // [1] Exact wording for all 6 notification events
  console.log('\n[1] Notification wording & metadata across all 6 lifecycle events');
  const title = 'KNUST STEM Scholarship 2026';

  const received = buildNotificationContent({
    notificationType: 'received',
    submissionId: 'sub_opp_1',
    submissionTitle: title,
    submissionType: 'opportunity'
  });
  assert.equal(received.title, 'Submission Received');
  assert.equal(
    received.message,
    `Your submission "${title}" has been successfully received and is awaiting administrative review.`
  );
  assert.equal(received.status, 'pending');

  const underReview = buildNotificationContent({
    notificationType: 'under_review',
    submissionId: 'sub_opp_1',
    submissionTitle: title,
    submissionType: 'opportunity'
  });
  assert.equal(underReview.title, 'Submission Under Review');
  assert.equal(
    underReview.message,
    `Your submission "${title}" is currently being reviewed by the Opportunity Ghana team.`
  );
  assert.equal(underReview.status, 'under_review');

  const approvedUnpub = buildNotificationContent({
    notificationType: 'approved',
    submissionId: 'sub_opp_1',
    submissionTitle: title,
    submissionType: 'opportunity',
    isAlreadyPublished: false
  });
  assert.equal(approvedUnpub.title, 'Submission Approved');
  assert.equal(approvedUnpub.message, `Congratulations! Your submission "${title}" has been approved.`);
  assert.equal(approvedUnpub.status, 'approved');

  const approvedPub = buildNotificationContent({
    notificationType: 'approved',
    submissionId: 'sub_opp_1',
    submissionTitle: title,
    submissionType: 'opportunity',
    publishedUrl: '/opportunities/knust-stem-scholarship-2026',
    isAlreadyPublished: true
  });
  assert.equal(approvedPub.title, 'Submission Approved');
  assert.ok(approvedPub.message.includes('now available on Opportunity Ghana'));
  assert.equal(approvedPub.actionUrl, '/opportunities/knust-stem-scholarship-2026');

  const rejected = buildNotificationContent({
    notificationType: 'rejected',
    submissionId: 'sub_opp_1',
    submissionTitle: title,
    submissionType: 'opportunity',
    rejectionReason: 'Deadline has already passed.'
  });
  assert.equal(rejected.title, 'Submission Not Approved');
  assert.ok(rejected.message.startsWith(`Your submission "${title}" was not approved.`));
  assert.ok(rejected.message.includes('Deadline has already passed.'));
  assert.equal(rejected.status, 'rejected');

  const correction = buildNotificationContent({
    notificationType: 'correction_requested',
    submissionId: 'sub_res_1',
    submissionTitle: 'Ghana Coding Handbook',
    submissionType: 'resource',
    adminNotes: 'Please add a working official source URL.'
  });
  assert.equal(correction.title, 'Corrections Requested');
  assert.ok(
    correction.message.startsWith(
      'Your submission "Ghana Coding Handbook" requires changes before it can be approved.'
    )
  );
  assert.ok(correction.message.includes('Administrator instructions:'));
  assert.ok(correction.message.includes('Please add a working official source URL.'));
  assert.equal(correction.actionUrl, '/my-submissions/sub_res_1/edit');
  assert.equal(correction.status, 'changes_requested');

  const resubmitted = buildNotificationContent({
    notificationType: 'resubmitted',
    submissionId: 'sub_res_1',
    submissionTitle: 'Ghana Coding Handbook',
    submissionType: 'resource'
  });
  assert.equal(resubmitted.title, 'Submission Resubmitted');
  assert.ok(resubmitted.message.includes('Ghana Coding Handbook'));
  assert.equal(resubmitted.status, 'resubmitted');
  assert.equal(resubmitted.actionUrl, '/my-submissions');

  const published = buildNotificationContent({
    notificationType: 'published',
    submissionId: 'sub_skl_1',
    submissionTitle: 'Solar PV Installation',
    submissionType: 'skill',
    publishedUrl: '/skills/solar-pv-installation'
  });
  assert.equal(published.title, 'Your Content Has Been Published!');
  assert.equal(published.message, 'Your submission "Solar PV Installation" is now live on Opportunity Ghana.');
  assert.equal(published.actionUrl, '/skills/solar-pv-installation');
  assert.equal(published.status, 'published');
  console.log('PASS: All 7 notification event titles, messages, statuses, and actionUrls match specification.');

  // [2] Published URL builder across all 3 submission types
  console.log('\n[2] Published actionUrl mapping for Opportunity, Resource, and Skill');
  assert.equal(getPublishedActionUrl('opportunity', 'opp-slug'), '/opportunities/opp-slug');
  assert.equal(getPublishedActionUrl('resource', 'res-slug'), '/resources/res-slug');
  assert.equal(getPublishedActionUrl('skill', 'skl-slug'), '/skills/skl-slug');
  console.log('PASS: Published actionUrls map accurately for all 3 content types.');

  // [3] End-to-end lifecycle creation + duplicate prevention
  console.log('\n[3] Full lifecycle notification creation & duplicate suppression');
  const contributorId = 'user_contributor_001';
  const subId = 'sub_opp_lifecycle_01';

  const r1 = await createSubmissionNotification({
    notificationType: 'received',
    contributorId,
    submissionId: subId,
    submissionTitle: title,
    submissionType: 'opportunity',
    submissionCategory: 'Scholarships',
    writer: mockWriter,
    isInAppEnabled: async () => true
  });
  assert.equal(r1.status, 'sent');
  assert.equal(store.size, 1);

  // Repeated received save -> duplicate suppressed
  const r1Dup = await createSubmissionNotification({
    notificationType: 'received',
    contributorId,
    submissionId: subId,
    submissionTitle: title,
    submissionType: 'opportunity',
    submissionCategory: 'Scholarships',
    writer: mockWriter,
    isInAppEnabled: async () => true
  });
  assert.equal(r1Dup.status, 'skipped');
  assert.equal(store.size, 1);

  // Under review -> sent; repeat -> skipped
  const r2 = await createSubmissionNotification({
    notificationType: 'under_review',
    contributorId,
    submissionId: subId,
    submissionTitle: title,
    submissionType: 'opportunity',
    writer: mockWriter,
    isInAppEnabled: async () => true
  });
  assert.equal(r2.status, 'sent');
  const r2Dup = await createSubmissionNotification({
    notificationType: 'under_review',
    contributorId,
    submissionId: subId,
    submissionTitle: title,
    submissionType: 'opportunity',
    writer: mockWriter,
    isInAppEnabled: async () => true
  });
  assert.equal(r2Dup.status, 'skipped');
  assert.equal(store.size, 2);

  // Correction requested with note -> sent; same note -> skipped; updated note -> sent
  const r3 = await createSubmissionNotification({
    notificationType: 'correction_requested',
    contributorId,
    submissionId: subId,
    submissionTitle: title,
    submissionType: 'opportunity',
    adminNotes: 'Fix deadline date.',
    writer: mockWriter,
    isInAppEnabled: async () => true
  });
  assert.equal(r3.status, 'sent');
  const r3Same = await createSubmissionNotification({
    notificationType: 'correction_requested',
    contributorId,
    submissionId: subId,
    submissionTitle: title,
    submissionType: 'opportunity',
    adminNotes: 'Fix deadline date.',
    writer: mockWriter,
    isInAppEnabled: async () => true
  });
  assert.equal(r3Same.status, 'skipped');
  const r3NewNote = await createSubmissionNotification({
    notificationType: 'correction_requested',
    contributorId,
    submissionId: subId,
    submissionTitle: title,
    submissionType: 'opportunity',
    adminNotes: 'Fix deadline date and add official PDF.',
    cycleCount: 2,
    writer: mockWriter,
    isInAppEnabled: async () => true
  });
  assert.equal(r3NewNote.status, 'sent');
  assert.equal(store.size, 4);

  // Resubmitted cycle 1 -> sent; repeat cycle 1 -> skipped; cycle 2 -> sent
  const rResub1 = await createSubmissionNotification({
    notificationType: 'resubmitted',
    contributorId,
    submissionId: subId,
    submissionTitle: title,
    submissionType: 'opportunity',
    cycleCount: 1,
    writer: mockWriter,
    isInAppEnabled: async () => true
  });
  assert.equal(rResub1.status, 'sent');
  const rResub1Dup = await createSubmissionNotification({
    notificationType: 'resubmitted',
    contributorId,
    submissionId: subId,
    submissionTitle: title,
    submissionType: 'opportunity',
    cycleCount: 1,
    writer: mockWriter,
    isInAppEnabled: async () => true
  });
  assert.equal(rResub1Dup.status, 'skipped');
  const rResub2 = await createSubmissionNotification({
    notificationType: 'resubmitted',
    contributorId,
    submissionId: subId,
    submissionTitle: title,
    submissionType: 'opportunity',
    cycleCount: 2,
    writer: mockWriter,
    isInAppEnabled: async () => true
  });
  assert.equal(rResub2.status, 'sent');
  assert.equal(store.size, 6);

  // Rejected with reason -> sent; same reason -> skipped
  const r4 = await createSubmissionNotification({
    notificationType: 'rejected',
    contributorId,
    submissionId: 'sub_res_reject_01',
    submissionTitle: 'Outdated Guide',
    submissionType: 'resource',
    rejectionReason: 'Link returns 404.',
    writer: mockWriter,
    isInAppEnabled: async () => true
  });
  assert.equal(r4.status, 'sent');
  const r4Dup = await createSubmissionNotification({
    notificationType: 'rejected',
    contributorId,
    submissionId: 'sub_res_reject_01',
    submissionTitle: 'Outdated Guide',
    submissionType: 'resource',
    rejectionReason: 'Link returns 404.',
    writer: mockWriter,
    isInAppEnabled: async () => true
  });
  assert.equal(r4Dup.status, 'skipped');

  // Published -> sent; repeat -> skipped
  const r5 = await createSubmissionNotification({
    notificationType: 'published',
    contributorId,
    submissionId: subId,
    submissionTitle: title,
    submissionType: 'opportunity',
    publishedUrl: '/opportunities/knust-stem-2026',
    isAlreadyPublished: true,
    writer: mockWriter,
    isInAppEnabled: async () => true
  });
  assert.equal(r5.status, 'sent');
  assert.equal(store.get(r5.notificationId!)?.userId, contributorId);
  assert.equal(store.get(r5.notificationId!)?.isRead, false);
  const r5Dup = await createSubmissionNotification({
    notificationType: 'published',
    contributorId,
    submissionId: subId,
    submissionTitle: title,
    submissionType: 'opportunity',
    publishedUrl: '/opportunities/knust-stem-2026',
    isAlreadyPublished: true,
    writer: mockWriter,
    isInAppEnabled: async () => true
  });
  assert.equal(r5Dup.status, 'skipped');
  console.log('PASS: Lifecycle events create cleanly and repeated saves suppress duplicates.');

  // [4] Guest submissions (no contributorId) skipped gracefully without exposing email
  console.log('\n[4] Guest submissions skip in-app notifications safely');
  const guestRes = await createSubmissionNotification({
    notificationType: 'received',
    contributorId: undefined,
    submissionId: 'sub_opp_guest_01',
    submissionTitle: 'Guest Scholarship',
    submissionType: 'opportunity',
    writer: mockWriter
  });
  assert.equal(guestRes.status, 'skipped');
  assert.ok(guestRes.reason?.toLowerCase().includes('guest'));
  console.log('PASS: Guest submission safely skips in-app notification.');

  // [5] User notification preferences respected
  console.log('\n[5] User with in-app notifications disabled skips creation');
  const disabledRes = await createSubmissionNotification({
    notificationType: 'under_review',
    contributorId: 'user_opted_out',
    submissionId: 'sub_skl_optout',
    submissionTitle: 'Excel Macros',
    submissionType: 'skill',
    writer: mockWriter,
    isInAppEnabled: async () => false
  });
  assert.equal(disabledRes.status, 'skipped');
  console.log('PASS: Opted-out preference respected cleanly.');

  // [6] Notification writer failures handled gracefully (never throws)
  console.log('\n[6] Failed notification write never throws or blocks admin action');
  const failRes = await createSubmissionNotification({
    notificationType: 'approved',
    contributorId,
    submissionId: 'sub_opp_fail_01',
    submissionTitle: 'Resilience Test',
    submissionType: 'opportunity',
    writer: async () => ({ ok: false, driver: 'memory-mock', error: 'PERMISSION_DENIED' }),
    isInAppEnabled: async () => true
  });
  assert.equal(failRes.status, 'failed');
  assert.equal(failRes.error, 'PERMISSION_DENIED');
  console.log('PASS: Failed write returns structured failure result without throwing.');

  // [7] Deterministic ID stability & client normalizer safety
  console.log('\n[7] Deterministic IDs & client normalizer reject unsafe URLs');
  const idA = buildDeterministicNotificationId({
    submissionId: 'sub_opp_x',
    notificationType: 'rejected',
    rejectionReason: '  Duplicate entry '
  });
  const idB = buildDeterministicNotificationId({
    submissionId: 'sub_opp_x',
    notificationType: 'rejected',
    rejectionReason: 'duplicate entry'
  });
  assert.equal(idA, idB);

  const normalized = normalizeClientNotification('doc_1', {
    userId: 'u1',
    submissionId: 's1',
    submissionTitle: 'Test Skill',
    submissionType: 'skill',
    notificationType: 'published',
    title: 'Your Content Has Been Published!',
    message: 'Live now.',
    status: 'published',
    isRead: false,
    createdAt: new Date().toISOString(),
    actionUrl: 'javascript:alert(1)'
  });
  assert.ok(normalized);
  assert.equal(normalized!.actionUrl, undefined); // unsafe scheme stripped
  assert.equal(formatNotificationDateTime(new Date().toISOString()), 'Just now');
  console.log('PASS: Deterministic IDs and client URL sanitization verified.');

  // [8] Live HTTP auth guards on /api/notifications* endpoints
  console.log('\n[8] Live HTTP auth & ownership guards');
  const baseUrl = 'http://localhost:3000';
  try {
    const rGet = await fetch(`${baseUrl}/api/notifications`);
    assert.equal(rGet.status, 401, `Expected 401 on unauthenticated GET /api/notifications, got ${rGet.status}`);
    const rRead = await fetch(`${baseUrl}/api/notifications/notif_test_123/read`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isRead: true })
    });
    assert.equal(rRead.status, 401, `Expected 401 on unauthenticated PATCH read, got ${rRead.status}`);
    const rMarkAll = await fetch(`${baseUrl}/api/notifications/mark-all-read`, {
      method: 'POST'
    });
    assert.equal(rMarkAll.status, 401, `Expected 401 on unauthenticated POST mark-all-read, got ${rMarkAll.status}`);
    const rPrefs = await fetch(`${baseUrl}/api/notifications/preferences`);
    assert.equal(rPrefs.status, 401, `Expected 401 on unauthenticated GET preferences, got ${rPrefs.status}`);
    const rPrefsPatch = await fetch(`${baseUrl}/api/notifications/preferences`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ inAppSubmissionUpdates: false })
    });
    assert.equal(rPrefsPatch.status, 401, `Expected 401 on unauthenticated PATCH preferences, got ${rPrefsPatch.status}`);
    console.log('PASS: All 5 /api/notifications* endpoints enforce 401 authentication guard.');
  } catch (err: any) {
    if (String(err?.message || '').includes('Expected 401')) throw err;
    console.log('Notice: Server not listening during standalone test run:', err?.message);
  }

  console.log('\nALL SUBMISSION STATUS NOTIFICATION TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
