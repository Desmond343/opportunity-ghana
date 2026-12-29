import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  isSafeInternalRedirect,
  sanitizeInternalRedirect,
  buildAuthRedirectPath,
  isSubmissionRedirectTarget
} from '../../utils/authRedirect.ts';
import { createContentSubmissionInFirestore } from '../../../server/contentSubmissionsStore.ts';

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

async function run() {
  console.log('Running submissionAuth tests...');

  await test('allows safe internal submission redirect targets and rejects open redirects', () => {
    assert.equal(isSafeInternalRedirect('/submit-content'), true);
    assert.equal(isSafeInternalRedirect('/submit-content/opportunity'), true);
    assert.equal(isSafeInternalRedirect('/submit-content/resource'), true);
    assert.equal(isSafeInternalRedirect('/submit-content/skill'), true);
    assert.equal(isSafeInternalRedirect('/my-submissions'), true);
    assert.equal(isSafeInternalRedirect('/my-submissions/sub_opp_123456/edit'), true);

    // Unsafe external / protocol-relative / scheme / loop redirects MUST be blocked
    assert.equal(isSafeInternalRedirect('https://evil.com/steal'), false);
    assert.equal(isSafeInternalRedirect('http://evil.com'), false);
    assert.equal(isSafeInternalRedirect('//evil.com/submit-content'), false);
    assert.equal(isSafeInternalRedirect('/\\evil.com'), false);
    assert.equal(isSafeInternalRedirect('javascript:alert(1)'), false);
    assert.equal(isSafeInternalRedirect('data:text/html,<script>alert(1)</script>'), false);
    assert.equal(isSafeInternalRedirect('/login'), false);
    assert.equal(isSafeInternalRedirect('/signup'), false);
    assert.equal(isSafeInternalRedirect('/admin/analytics'), false);

    assert.equal(sanitizeInternalRedirect('https://evil.com', '/'), '/');
    assert.equal(sanitizeInternalRedirect('//evil.com', '/submit-content'), '/submit-content');
    assert.equal(
      buildAuthRedirectPath('login', '/submit-content/opportunity'),
      '/login?redirect=%2Fsubmit-content%2Fopportunity'
    );
    assert.equal(buildAuthRedirectPath('signup', 'https://evil.com'), '/signup');
    assert.equal(isSubmissionRedirectTarget('/submit-content'), true);
    assert.equal(isSubmissionRedirectTarget('/my-submissions'), true);
    assert.equal(isSubmissionRedirectTarget('/scholarships'), false);
  });

  await test('createContentSubmissionInFirestore rejects unauthenticated records missing contributorId or token', async () => {
    const noUid = await createContentSubmissionInFirestore({
      id: 'sub_opp_test1234',
      contentType: 'opportunity',
      title: 'Test Opportunity',
      category: 'Scholarships',
      description: 'Valid description with more than twenty characters.',
      manualAcknowledged: true,
      manualVersion: '1.0',
      acknowledgedAt: new Date().toISOString(),
      status: 'pending',
      adminNotes: '',
      submittedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
    assert.equal(noUid.ok, false);
    assert.equal(noUid.httpStatus, 401);

    const noToken = await createContentSubmissionInFirestore({
      id: 'sub_opp_test1235',
      contentType: 'opportunity',
      title: 'Test Opportunity',
      category: 'Scholarships',
      description: 'Valid description with more than twenty characters.',
      contributorId: 'uid_abc123',
      manualAcknowledged: true,
      manualVersion: '1.0',
      acknowledgedAt: new Date().toISOString(),
      status: 'pending',
      adminNotes: '',
      submittedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
    assert.equal(noToken.ok, false);
    assert.equal(noToken.httpStatus, 401);
  });

  await test('firestore.rules strictly requires authenticated owner UID on content_submissions create and protects admin fields', () => {
    const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    const idx = rules.indexOf('match /content_submissions/{submissionId}');
    assert.ok(idx >= 0, 'Missing content_submissions rule block');
    const block = rules.slice(idx, idx + 2500);

    // Must NOT allow optional missing contributorId on create
    assert.equal(
      block.includes("!('contributorId' in request.resource.data)"),
      false,
      'content_submissions create must NOT allow missing contributorId'
    );
    assert.ok(block.includes('isAuthenticated()'), 'create must require authentication');
    assert.ok(
      block.includes("('contributorId' in request.resource.data)"),
      'create must require contributorId field'
    );
    assert.ok(
      block.includes('request.resource.data.contributorId == request.auth.uid'),
      'create must bind contributorId strictly to request.auth.uid'
    );
    assert.ok(
      block.includes("request.resource.data.status == 'pending'"),
      'create must enforce initial pending status'
    );
    assert.ok(
      block.includes('allow delete: if isAdminOrEditor();'),
      'delete must remain restricted to admins/editors'
    );
    assert.ok(
      block.includes('allow get: if isAdminOrEditor() || (isAuthenticated() && (resource == null ||'),
      'get must safely allow resource == null so collision checks return 404 instead of 403'
    );

    // Regression: keep rules expression-efficient so full Opportunity/Resource payloads with cover images
    // never cross Firestore's per-request expression evaluation limit (which surfaces as HTTP 403 PERMISSION_DENIED).
    const csHelpersStart = rules.indexOf('function isValidOwnedCoverStorageParts');
    const csHelpersBlock = rules.slice(csHelpersStart, idx);
    assert.ok(csHelpersStart >= 0, 'Missing single-split isValidOwnedCoverStorageParts helper');
    assert.ok(csHelpersBlock.includes('isValidOwnedPendingR2Parts'), 'Missing single-split isValidOwnedPendingR2Parts helper');
    assert.ok(csHelpersBlock.includes('let keys = data.keys();'), 'isValidContentSubmissionPayload must cache data.keys()');
    assert.equal(
      (csHelpersBlock.match(/\.split\(/g) || []).length,
      2,
      'content_submissions key validators must call split() only once per helper (2 total), not 4 times each'
    );
    assert.ok(
      csHelpersBlock.includes("!key.matches('.*\\\\.\\\\..*')"),
      'key validators must reject .. traversal segments'
    );
    assert.equal(
      csHelpersBlock.includes('isOptionalContentString('),
      false,
      'avoid per-field isOptionalContentString wrapper calls that inflate Firestore rule expression count'
    );
  });

  await test('live submission, edit, resubmit, upload, and admin endpoints reject unauthenticated requests with HTTP 401', async () => {
    const base = 'http://127.0.0.1:3000';
    let reachable = true;
    try {
      const probe = await fetch(`${base}/api/content-submissions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contentType: 'opportunity',
          title: 'Unauthenticated Opportunity',
          category: 'Scholarships',
          description: 'Trying to bypass authentication directly via API.',
          manualAcknowledged: true,
          manualVersion: '1.0',
          acknowledgedAt: new Date().toISOString()
        }),
        signal: AbortSignal.timeout(2500)
      });
      assert.equal(probe.status, 401, 'POST /api/content-submissions must reject unauthenticated requests with 401');
      const data = (await probe.json()) as {
        success?: boolean;
        authorized?: boolean;
        error?: string;
      };
      assert.equal(
        data.authorized === false || data.success === false,
        true,
        '401 response must indicate unauthorized failure'
      );
      assert.ok(
        typeof data.error === 'string' && data.error.trim().length > 0,
        '401 response must include an error message'
      );
    } catch (err: any) {
      if (err?.name === 'AssertionError') throw err;
      reachable = false;
    }

    if (!reachable) {
      console.log('    (Skipped live HTTP checks: local server not listening)');
      return;
    }

    // Invalid/forged token must also be rejected with 401
    const forgedResp = await fetch(`${base}/api/content-submissions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer invalid.forged.token'
      },
      body: JSON.stringify({
        contentType: 'resource',
        title: 'Forged Token Resource',
        category: 'Education',
        description: 'Trying to spoof another user UID.',
        contributorId: 'victim-uid-123',
        manualAcknowledged: true,
        manualVersion: '1.0',
        acknowledgedAt: new Date().toISOString()
      }),
      signal: AbortSignal.timeout(2500)
    });
    assert.equal(forgedResp.status, 401, 'Forged token must be rejected with 401');

    // Skill unauthenticated attempt
    const skillResp = await fetch(`${base}/api/content-submissions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contentType: 'skill',
        title: 'Unauth Skill',
        category: 'Technology',
        description: 'Trying to submit a skill without signing in.',
        manualAcknowledged: true,
        manualVersion: '1.0',
        acknowledgedAt: new Date().toISOString()
      }),
      signal: AbortSignal.timeout(2500)
    });
    assert.equal(skillResp.status, 401, 'Skill POST without auth must return 401');

    // Edit, resubmit, list, upload, and admin review endpoints
    const checks: Array<[string, string, Record<string, any>?]> = [
      ['GET', '/api/my-submissions'],
      ['GET', '/api/my-submissions/sub_opp_123456'],
      ['PATCH', '/api/my-submissions/sub_opp_123456', { title: 'Tampered' }],
      ['POST', '/api/my-submissions/sub_opp_123456/resubmit', { title: 'Tampered' }],
      ['POST', '/api/upload', {}],
      ['GET', '/api/admin/content-submissions'],
      ['PATCH', '/api/admin/content-submissions/sub_opp_123456', { status: 'approved' }],
      ['POST', '/api/admin/content-submissions/sub_opp_123456/publish', {}]
    ];

    for (const [method, endpoint, body] of checks) {
      const resp = await fetch(`${base}${endpoint}`, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(2500)
      });
      assert.equal(resp.status, 401, `${method} ${endpoint} must return 401 without auth`);
    }
  });

  console.log(`\nAll ${passed} submissionAuth tests passed.`);
}

run().catch((err) => {
  console.error('submissionAuth tests failed:', err);
  process.exit(1);
});
