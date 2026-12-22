import fs from 'fs';
import os from 'os';
import path from 'path';
import express from 'express';
import {
  AlertsStore,
  AlertHttpError,
  VERIFICATION_MESSAGES,
  VERIFICATION_RESEND_COOLDOWN_MS,
  VERIFICATION_MAX_SENDS_PER_WINDOW,
  isSubscriberActive,
  isSubscriberVerified,
  categoryMatchesFilter,
  maskEmailAddress,
  sanitizeSubscriberForPersistence,
  sendVerificationEmail,
  resolveAppBaseUrl,
  toPublicSubscriberView,
  toAdminSubscriberView,
  type VerificationEmailPayload
} from '../../../server/alertsStore';
import { AlertSubscriptionsService } from '../alertSubscriptionsService';

function assert(condition: boolean, message: string) {
  if (!condition) {
    console.error(`FAIL: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  } else {
    console.log(`PASS: ${message}`);
  }
}

function extractTokenFromUrl(url: string): string {
  const parsed = new URL(url);
  return parsed.searchParams.get('token') || '';
}

class UnwritableTestStore extends AlertsStore {
  override async writeToFirestore() {
    return { ok: false, driver: 'none', error: 'Simulated Firestore outage' };
  }
  override persistToDisk() {
    return false;
  }
}

async function runTests() {
  console.log('--- RUNNING EMAIL VERIFICATION, SUBSCRIPTION & UNSUBSCRIBE TESTS ---');

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'opp-gh-alerts-test-'));
  const tempFile = path.join(tempDir, 'alert_subscribers.json');

  try {
    // Use a store backed by an isolated temp JSON file so real data/alert_subscribers.json is never touched
    const store = new AlertsStore(tempFile);
    (store as any).writeToFirestore = async () => ({ ok: false, driver: 'local-test' });
    (store as any).hydrateFromFirestore = async () => ({ synced: false, count: 0 });

    const capturedVerificationEmails: VerificationEmailPayload[] = [];
    const verificationTransport = async (payload: VerificationEmailPayload) => {
      capturedVerificationEmails.push(payload);
    };

    // =========================================================================
    // SCENARIO 1 & 2: New email sends verification & stays INACTIVE before verify
    // =========================================================================
    console.log('\n[Scenario 1 & 2] New registration sends verification email and stays unverified/inactive');
    const sub1Res = await store.subscribeOrUpdate(
      {
        email: 'akua.mensah@ug.edu.gh',
        categories: ['Scholarships', 'Internships'],
        regions: ['Greater Accra'],
        frequency: 'daily',
        source: 'Email Alerts Page',
        consentGiven: true
      },
      { verificationTransport }
    );

    assert(sub1Res.isNew === true, 'First registration marks isNew = true');
    assert(sub1Res.verificationRequired === true, 'Verification is required for new email');
    assert(sub1Res.emailSent === true, 'Verification email handed to transport');
    assert(sub1Res.message === VERIFICATION_MESSAGES.sent, 'Exact pre-verification message returned');
    assert(sub1Res.persistence.durable === true, 'Subscription persistence marked durable');
    assert(
      sub1Res.subscriber.status === 'pending_verification' &&
        sub1Res.subscriber.active === false &&
        sub1Res.subscriber.emailVerified === false,
      'New email remains pending_verification / inactive / unverified before clicking link'
    );
    assert(!isSubscriberActive(sub1Res.subscriber), 'Unverified subscriber excluded by isSubscriberActive()');
    assert(!isSubscriberVerified(sub1Res.subscriber), 'Unverified subscriber excluded by isSubscriberVerified()');
    assert(capturedVerificationEmails.length === 1, 'Exactly 1 verification email generated');
    assert(capturedVerificationEmails[0].to === 'akua.mensah@ug.edu.gh', 'Verification email addressed to exact email');

    const akuaRawToken = extractTokenFromUrl(capturedVerificationEmails[0].verificationUrl);
    assert(akuaRawToken.length >= 32, 'Secure verification token embedded in link');
    assert(
      Boolean(sub1Res.subscriber.verificationTokenHash && sub1Res.subscriber.verificationTokenHash !== akuaRawToken),
      'Verification token stored as SHA-256 hash (not plaintext)'
    );

    // Ensure public/admin views never leak verificationTokenHash or internal rate-limit fields
    const pubView = toPublicSubscriberView(sub1Res.subscriber) as Record<string, any>;
    const adminView = toAdminSubscriberView(sub1Res.subscriber) as Record<string, any>;
    assert(!('verificationTokenHash' in pubView), 'Public view strips verificationTokenHash');
    assert(!('verificationSendCount' in pubView), 'Public view strips verificationSendCount');
    assert(!('unsubscribeToken' in pubView), 'Public view strips unsubscribeToken');
    assert(!('verificationTokenHash' in adminView), 'Admin view strips verificationTokenHash');
    assert(!('verificationSendCount' in adminView), 'Admin view strips verificationSendCount');

    // Simulate reload from disk
    const reloadedStore = new AlertsStore(tempFile);
    const adminList = reloadedStore.getAllCached();
    assert(adminList.length === 1, `Admin listing shows 1 persisted subscriber (got ${adminList.length})`);
    assert(adminList[0].status === 'pending_verification', 'Reloaded subscriber stays pending_verification');
    assert(categoryMatchesFilter(adminList[0].categories, 'Scholarships'), 'Category filter matches Scholarships');

    // Cannot bypass verification via preferences update
    let blockedPrefActivate = false;
    try {
      await store.updatePreferencesByToken({
        token: sub1Res.subscriber.unsubscribeToken,
        categories: ['Scholarships'],
        reactivate: true,
        consentGiven: true
      });
    } catch (err: any) {
      blockedPrefActivate = err instanceof AlertHttpError && err.status === 403 && err.code === 'verification_required';
    }
    assert(blockedPrefActivate, 'Unverified subscriber cannot self-activate via preferences endpoint (HTTP 403)');

    // =========================================================================
    // SCENARIO 3: Valid verification link activates registration
    // =========================================================================
    console.log('\n[Scenario 3] Valid verification link activates registration');
    const verifyRes = await store.verifyEmailByToken(akuaRawToken);
    assert(verifyRes.alreadyVerified === false, 'First verification sets alreadyVerified = false');
    assert(verifyRes.message === VERIFICATION_MESSAGES.verified, 'Exact verification success message returned');
    assert(
      verifyRes.subscriber.status === 'active' &&
        verifyRes.subscriber.active === true &&
        verifyRes.subscriber.emailVerified === true &&
        Boolean(verifyRes.subscriber.emailVerifiedAt),
      'Verified subscriber is now active and emailVerified = true'
    );
    assert(isSubscriberActive(verifyRes.subscriber), 'Verified subscriber included by isSubscriberActive()');
    assert(!verifyRes.subscriber.verificationTokenHash, 'Verification token hash cleared after use');

    // =========================================================================
    // SCENARIO 4: Expired verification link cannot activate registration
    // =========================================================================
    console.log('\n[Scenario 4] Expired verification link rejected');
    await store.subscribeOrUpdate(
      {
        email: 'expired.user@ug.edu.gh',
        categories: ['Scholarships'],
        consentGiven: true
      },
      { verificationTransport }
    );
    const expiredRawToken = extractTokenFromUrl(capturedVerificationEmails[1].verificationUrl);
    // Backdate token expiration in store
    const expiredRec = store.getMap().get('expired.user@ug.edu.gh')!;
    expiredRec.verificationTokenExpiresAt = new Date(Date.now() - 60 * 1000).toISOString();
    store.getMap().set(expiredRec.email, expiredRec);

    let caughtExpired = false;
    try {
      await store.verifyEmailByToken(expiredRawToken);
    } catch (err: any) {
      caughtExpired =
        err instanceof AlertHttpError &&
        err.status === 410 &&
        err.code === 'verification_expired' &&
        err.message === VERIFICATION_MESSAGES.expired;
    }
    assert(caughtExpired, 'Expired verification link rejected with HTTP 410 and exact expired message');
    assert(
      store.getMap().get('expired.user@ug.edu.gh')!.status === 'pending_verification',
      'Expired link did not activate email'
    );

    // =========================================================================
    // SCENARIO 5: Verification link cannot be reused
    // =========================================================================
    console.log('\n[Scenario 5] Single-use verification link cannot be reused');
    let caughtReuse = false;
    try {
      await store.verifyEmailByToken(akuaRawToken);
    } catch (err: any) {
      caughtReuse = err instanceof AlertHttpError && err.status === 400 && err.code === 'invalid_token';
    }
    assert(caughtReuse, 'Reusing already-used verification token rejected with HTTP 400 invalid_token');

    // =========================================================================
    // SCENARIO 6: Resending verification works securely (rotation + rate limit)
    // =========================================================================
    console.log('\n[Scenario 6] Secure resend verification (token rotation, cooldown, hourly cap, unknown email)');
    // Backdate last send past cooldown to allow resend
    const pendingRec = store.getMap().get('expired.user@ug.edu.gh')!;
    pendingRec.verificationSentAt = new Date(Date.now() - VERIFICATION_RESEND_COOLDOWN_MS - 5000).toISOString();
    pendingRec.verificationSendCount = 1;
    store.getMap().set(pendingRec.email, pendingRec);

    const resendRes = await store.resendVerificationEmail('expired.user@ug.edu.gh', { verificationTransport });
    assert(resendRes.sent === true && resendRes.message === VERIFICATION_MESSAGES.sent, 'Resend succeeds after cooldown');

    // Immediate second resend must hit 60s cooldown (429)
    let caughtCooldown = false;
    try {
      await store.resendVerificationEmail('expired.user@ug.edu.gh', { verificationTransport });
    } catch (err: any) {
      caughtCooldown = err instanceof AlertHttpError && err.status === 429 && err.code === 'rate_limited';
    }
    assert(caughtCooldown, 'Immediate resend rejected by 60s cooldown (HTTP 429)');

    // Hourly cap (max 5 sends/hour)
    const capRec = store.getMap().get('expired.user@ug.edu.gh')!;
    capRec.verificationSentAt = new Date(Date.now() - VERIFICATION_RESEND_COOLDOWN_MS - 5000).toISOString();
    capRec.verificationSendCount = VERIFICATION_MAX_SENDS_PER_WINDOW;
    capRec.verificationWindowStartedAt = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    store.getMap().set(capRec.email, capRec);

    let caughtHourlyCap = false;
    try {
      await store.resendVerificationEmail('expired.user@ug.edu.gh', { verificationTransport });
    } catch (err: any) {
      caughtHourlyCap = err instanceof AlertHttpError && err.status === 429 && err.code === 'rate_limited';
    }
    assert(caughtHourlyCap, 'Resend blocked when hourly limit reached (HTTP 429)');

    // Unknown email returns generic success message (prevents email enumeration)
    const unknownResend = await store.resendVerificationEmail('not.registered@ug.edu.gh', { verificationTransport });
    assert(
      unknownResend.sent === false &&
        unknownResend.matchedSubscriber === false &&
        !unknownResend.message.includes('not registered'),
      'Unknown email resend returns generic message without leaking registration status'
    );

    // Resend rotated token invalidates old token; new token works
    const newExpiredToken = extractTokenFromUrl(capturedVerificationEmails[2].verificationUrl);
    assert(newExpiredToken !== expiredRawToken, 'Resend rotated to a brand-new verification token');

    // Old token still fails
    let oldTokenInvalid = false;
    try {
      await store.verifyEmailByToken(expiredRawToken);
    } catch (err: any) {
      oldTokenInvalid = err instanceof AlertHttpError && err.status === 400;
    }
    assert(oldTokenInvalid, 'Old verification token rejected after resend rotation');

    // =========================================================================
    // SCENARIO 7: Duplicate active verified registration prevented
    // =========================================================================
    console.log('\n[Scenario 7] Duplicate email registration deduplication & already-verified message');
    const originalCreatedAt = verifyRes.subscriber.createdAt;
    const originalUnsubToken = verifyRes.subscriber.unsubscribeToken;

    const dupRes = await store.subscribeOrUpdate(
      {
        email: '  Akua.Mensah@UG.EDU.GH  ',
        categories: ['Jobs', 'Fellowships'],
        regions: ['Ashanti'],
        frequency: 'weekly',
        consentGiven: true
      },
      { verificationTransport }
    );

    assert(dupRes.isNew === false && dupRes.alreadySubscribed === true, 'Duplicate active registration detected');
    assert(dupRes.alreadyVerified === true, 'alreadyVerified = true returned for verified active subscriber');
    assert(dupRes.verificationRequired === false, 'No unnecessary verification email sent to already-verified email');
    assert(dupRes.message === VERIFICATION_MESSAGES.alreadyVerified, 'Exact already-verified message returned');
    assert(dupRes.subscriber.createdAt === originalCreatedAt, 'Original createdAt timestamp preserved');
    assert(dupRes.subscriber.unsubscribeToken === originalUnsubToken, 'Original unsubscribeToken preserved');
    assert(
      store.getAllCached().filter((s) => s.email === 'akua.mensah@ug.edu.gh').length === 1,
      'Zero duplicate records created for mixed-case email'
    );

    // Resending verification for already-verified email returns alreadyVerified message
    const resendAlreadyVerified = await store.resendVerificationEmail('akua.mensah@ug.edu.gh', { verificationTransport });
    assert(
      resendAlreadyVerified.alreadyVerified === true &&
        resendAlreadyVerified.message === VERIFICATION_MESSAGES.alreadyVerified,
      'Resend for already-verified email returns exact already-verified message'
    );

    // =========================================================================
    // SCENARIO 8 & 9: Unverified NEVER receive alerts; Legacy active DO receive alerts
    // =========================================================================
    console.log('\n[Scenario 8 & 9] Unverified excluded & legacy active subscribers continue receiving alerts');
    // Seed a legacy active subscriber with NO emailVerified field (matches existing production records)
    const legacySub = sanitizeSubscriberForPersistence({
      id: 'sub_legacy_seed_1',
      email: 'kofi.annan@example.com',
      categories: ['Scholarships', 'Fellowships'],
      status: 'active',
      active: true,
      consentGiven: true,
      createdAt: '2026-04-01T10:00:00Z'
    });
    assert(isSubscriberVerified(legacySub), 'Legacy active subscriber without emailVerified stays treated as verified');
    assert(isSubscriberActive(legacySub), 'Legacy active subscriber remains active');
    store.getMap().set(legacySub.email, legacySub);

    const sampleOpps = [
      {
        id: 'opp_schol_1',
        title: 'Mastercard Foundation Scholars Program at UG',
        slug: 'mastercard-ug',
        category: 'Scholarships',
        region: 'Greater Accra',
        status: 'published',
        deadline: '2099-12-31'
      },
      {
        id: 'opp_job_1',
        title: 'Graduate Software Engineer — Accra',
        slug: 'grad-swe-accra',
        category: 'Jobs',
        region: 'Greater Accra',
        status: 'published',
        deadline: '2099-12-31'
      }
    ];

    const sentPayloads: any[] = [];
    const dispatch1 = await store.dispatchDailyAlerts(sampleOpps, {
      baseUrl: 'https://www.opportunityghana.site',
      transport: async (payload) => {
        sentPayloads.push(payload);
      }
    });

    const recipientEmails = sentPayloads.map((p) => p.to).sort();
    assert(
      !recipientEmails.includes('expired.user@ug.edu.gh'),
      'Unverified pending subscriber NEVER received opportunity alert'
    );
    assert(recipientEmails.includes('akua.mensah@ug.edu.gh'), 'Verified active subscriber received alert');
    assert(recipientEmails.includes('kofi.annan@example.com'), 'Legacy active subscriber continued receiving alert');
    assert(dispatch1.sentCount === 2, `Expected 2 emails sent (verified + legacy), got ${dispatch1.sentCount}`);
    assert(dispatch1.excludedUnsubscribedCount === 1, 'Pending unverified user counted as excluded');

    // Duplicate opportunity delivery suppressed
    const dispatch2 = await store.dispatchDailyAlerts(sampleOpps, {
      baseUrl: 'https://www.opportunityghana.site',
      transport: async () => {
        throw new Error('Should not resend already sent opportunity');
      }
    });
    assert(dispatch2.sentCount === 0 && dispatch2.skippedNoMatchCount === 2, 'Duplicate opportunity delivery suppressed');

    // =========================================================================
    // SCENARIO 10: Existing unsubscribe functionality & preference controls still work
    // =========================================================================
    console.log('\n[Scenario 10] Existing unsubscribe & validation checks still work');
    let caughtInvalidEmail = false;
    try {
      await store.subscribeOrUpdate({ email: 'bad-email-format', categories: ['Scholarships'], consentGiven: true });
    } catch (err: any) {
      caughtInvalidEmail = err instanceof AlertHttpError && err.status === 400;
    }
    assert(caughtInvalidEmail, 'Invalid email rejected with 400 AlertHttpError');

    const unsubByEmail = await store.unsubscribe({ email: 'AKUA.MENSAH@UG.EDU.GH' });
    assert(unsubByEmail.alreadyUnsubscribed === false, 'Unsubscribe sets alreadyUnsubscribed = false');
    assert(unsubByEmail.subscriber.status === 'unsubscribed' && unsubByEmail.subscriber.active === false, 'Status updated to unsubscribed');
    assert(!isSubscriberActive(unsubByEmail.subscriber), 'Unsubscribed user excluded by isSubscriberActive()');

    // Token unsubscribe idempotency
    const secondUnsub = await store.unsubscribe({ token: unsubByEmail.subscriber.unsubscribeToken });
    assert(secondUnsub.alreadyUnsubscribed === true, 'Second unsubscribe call is idempotent');

    // Unsubscribed user re-registering via subscribeOrUpdate (after cooldown) must verify email again
    const akuaRec = store.getMap().get('akua.mensah@ug.edu.gh')!;
    akuaRec.verificationSentAt = new Date(Date.now() - VERIFICATION_RESEND_COOLDOWN_MS - 5000).toISOString();
    store.getMap().set(akuaRec.email, akuaRec);

    const resubAttempt = await store.subscribeOrUpdate(
      { email: 'akua.mensah@ug.edu.gh', categories: ['Scholarships'], consentGiven: true },
      { verificationTransport }
    );
    assert(
      resubAttempt.verificationRequired === true && resubAttempt.subscriber.status === 'pending_verification',
      'Unsubscribed user re-subscribing must verify email ownership again'
    );

    // Forged unsubscribe token rejected
    let rejectedForgedToken = false;
    try {
      await store.unsubscribe({ token: '00000000000000000000000000000000deadbeef' });
    } catch (err: any) {
      rejectedForgedToken = err instanceof AlertHttpError && err.status === 404;
    }
    assert(rejectedForgedToken, 'Invalid/guessed unsubscribe token rejected with 404');

    // Email masking check
    assert(maskEmailAddress('yaw.appiah@knust.edu.gh') === 'ya********@knust.edu.gh', 'Email masking hides full PII');

    // =========================================================================
    // HTTP CONTRACT CHECK: Express endpoints & 503 failure propagation
    // =========================================================================
    console.log('\n[HTTP Checks] Express verification, resend & 503 propagation');
    const failingStore = new UnwritableTestStore(path.join(tempDir, 'nonexistent.json'));
    const testApp = express();
    testApp.use(express.json());

    testApp.post('/api/alerts/subscribe', async (req, res) => {
      try {
        const result = await failingStore.subscribeOrUpdate(req.body);
        if (!result.persistence.durable) {
          return res.status(503).json({ success: false, code: 'persistence_unavailable', error: 'DB unavailable' });
        }
        return res.json({ success: true, subscriber: toPublicSubscriberView(result.subscriber) });
      } catch (err: any) {
        const status = err instanceof AlertHttpError ? err.status : 500;
        return res.status(status).json({ success: false, code: err.code, error: err.message });
      }
    });

    testApp.post('/api/alerts/verify', async (req, res) => {
      try {
        const result = await store.verifyEmailByToken(req.body?.token);
        return res.json({
          success: true,
          alreadyVerified: result.alreadyVerified,
          subscriber: toPublicSubscriberView(result.subscriber),
          message: result.message
        });
      } catch (err: any) {
        const status = err instanceof AlertHttpError ? err.status : 500;
        return res.status(status).json({ success: false, code: err.code, error: err.message });
      }
    });

    const server = testApp.listen(0);
    const addr = server.address() as any;
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const failSubResp = await fetch(`${baseUrl}/api/alerts/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'outage@ug.edu.gh', categories: ['Scholarships'], consentGiven: true })
      });
      assert(failSubResp.status === 503, `Unwritable store returned HTTP 503 instead of fake 200 (got ${failSubResp.status})`);

      const verifyNewResp = await fetch(`${baseUrl}/api/alerts/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: newExpiredToken })
      });
      const verifyNewJson = await verifyNewResp.json();
      assert(
        verifyNewResp.status === 200 &&
          verifyNewJson.success === true &&
          verifyNewJson.message === VERIFICATION_MESSAGES.verified &&
          !('verificationTokenHash' in verifyNewJson.subscriber),
        'POST /api/alerts/verify activates account and omits token hash'
      );

      // Verify client AlertSubscriptionsService throws on HTTP 503 (never falls back to unverified client write)
      const origFetch = globalThis.fetch;
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ success: false, error: 'Database persistence unavailable' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' }
        })) as any;

      if (typeof (globalThis as any).window === 'undefined') {
        (globalThis as any).window = { dispatchEvent: () => true, location: { origin: 'https://www.opportunityghana.site' } };
      }

      let serviceThrewOn503 = false;
      try {
        await AlertSubscriptionsService.subscribe({
          email: 'client.test@ug.edu.gh',
          categories: ['Scholarships'],
          consentGiven: true
        });
      } catch (err: any) {
        serviceThrewOn503 = Boolean(err?.message);
      } finally {
        globalThis.fetch = origFetch;
      }
      assert(serviceThrewOn503, 'AlertSubscriptionsService.subscribe throws on 503 (no unverified Firestore bypass)');
    } finally {
      server.close();
    }

    // =========================================================================
    // SCENARIO 11: Brevo API format, acceptance vs failure, cooldown rollback & proxy URL safety
    // =========================================================================
    console.log('\n[Scenario 11] Brevo delivery format, failure rollback, retryAfterSeconds & proxy URL safety');
    const origAppUrl = process.env.APP_URL;
    const origPublicAppUrl = process.env.PUBLIC_APP_URL;
    delete process.env.APP_URL;
    delete process.env.PUBLIC_APP_URL;
    const safeBaseUrl = resolveAppBaseUrl('www.opportunityghana.site, internal-proxy.local', 'https, http');
    if (origAppUrl !== undefined) process.env.APP_URL = origAppUrl;
    if (origPublicAppUrl !== undefined) process.env.PUBLIC_APP_URL = origPublicAppUrl;
    assert(
      safeBaseUrl === 'https://www.opportunityghana.site',
      `resolveAppBaseUrl strips multi-hop proxy values (got ${safeBaseUrl})`
    );

    const origBrevoKey = process.env.BREVO_API_KEY;
    const origBrevoEmail = process.env.BREVO_SENDER_EMAIL;
    const origBrevoName = process.env.BREVO_SENDER_NAME;
    const origFetch2 = globalThis.fetch;
    let brevoCalls: Array<{ url: string; headers: Record<string, string>; body: any }> = [];
    let simulateBrevoReject = true;

    try {
      process.env.BREVO_API_KEY = 'xkeysib-test-placeholder-key';
      process.env.BREVO_SENDER_EMAIL = 'verified@opportunityghana.site';
      process.env.BREVO_SENDER_NAME = 'Opportunity Ghana';

      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url === 'https://api.brevo.com/v3/smtp/email') {
          const hdrs: Record<string, string> = {};
          new Headers(init?.headers || {}).forEach((v, k) => (hdrs[k] = v));
          brevoCalls.push({ url, headers: hdrs, body: JSON.parse(String(init?.body || '{}')) });
          if (simulateBrevoReject) {
            return new Response(
              JSON.stringify({ code: 'invalid_parameter', message: 'Sender email is not validated' }),
              { status: 400, headers: { 'Content-Type': 'application/json' } }
            );
          }
          return new Response(JSON.stringify({ messageId: '<20261222.brevo-test@smtp-relay.brevo.com>' }), {
            status: 201,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        return origFetch2(input, init);
      }) as any;

      // 11a. Initial subscription fails in Brevo -> honest failure status, NO false "sent", NO cooldown lockout
      const failBrevoSub = await store.subscribeOrUpdate({
        email: 'brevo.test@ug.edu.gh',
        categories: ['Scholarships'],
        consentGiven: true
      });
      assert(
        failBrevoSub.emailSent === false &&
          failBrevoSub.deliveryStatus === 'failed' &&
          failBrevoSub.message === VERIFICATION_MESSAGES.sendFailed &&
          failBrevoSub.subscriber.status === 'pending_verification' &&
          failBrevoSub.subscriber.active === false &&
          failBrevoSub.subscriber.verificationSentAt === null &&
          (failBrevoSub.subscriber.verificationSendCount || 0) === 0,
        'Failed Brevo send reports failure honestly and does NOT lock user into cooldown'
      );
      assert(
        brevoCalls.length === 1 &&
          brevoCalls[0].headers['api-key'] === 'xkeysib-test-placeholder-key' &&
          brevoCalls[0].body.sender?.email === 'verified@opportunityghana.site' &&
          brevoCalls[0].body.to?.[0]?.email === 'brevo.test@ug.edu.gh' &&
          Boolean(brevoCalls[0].body.htmlContent && brevoCalls[0].body.textContent),
        'Brevo request matches v3/smtp/email schema with api-key, sender, recipient, htmlContent & textContent'
      );

      // 11b. Immediate retry right after failed send is NOT blocked by 60s cooldown!
      simulateBrevoReject = false;
      const retryOk = await store.resendVerificationEmail('brevo.test@ug.edu.gh');
      assert(
        retryOk.sent === true &&
          retryOk.deliveryStatus === 'accepted' &&
          retryOk.retryAfterSeconds === 60 &&
          retryOk.subscriber?.verificationEmailStatus === 'accepted' &&
          retryOk.subscriber?.verificationEmailProvider === 'brevo' &&
          retryOk.subscriber?.verificationEmailMessageId === '<20261222.brevo-test@smtp-relay.brevo.com>',
        'Immediate retry after failed send succeeds through Brevo and records accepted messageId'
      );
      const brevoPubView = toPublicSubscriberView(retryOk.subscriber!) as Record<string, any>;
      assert(
        !('verificationEmailMessageId' in brevoPubView) && !('verificationEmailError' in brevoPubView),
        'Public view strips internal verificationEmailMessageId and verificationEmailError'
      );

      // 11c. Immediate resend AFTER an accepted send IS blocked with exact retryAfterSeconds
      let caughtWithRetryAfter = false;
      try {
        await store.resendVerificationEmail('brevo.test@ug.edu.gh');
      } catch (err: any) {
        caughtWithRetryAfter =
          err instanceof AlertHttpError &&
          err.status === 429 &&
          err.code === 'rate_limited' &&
          typeof err.retryAfterSeconds === 'number' &&
          err.retryAfterSeconds >= 1 &&
          err.retryAfterSeconds <= 60;
      }
      assert(
        caughtWithRetryAfter,
        'Resend immediately after accepted Brevo email is blocked with 429 and exact retryAfterSeconds'
      );

      // Direct unconfigured check when neither BREVO_API_KEY nor RESEND_API_KEY is set
      delete process.env.BREVO_API_KEY;
      const unconfRes = await sendVerificationEmail(
        'unconf@ug.edu.gh',
        'a'.repeat(64),
        new Date(Date.now() + 60_000).toISOString()
      );
      assert(
        unconfRes.sent === false && unconfRes.deliveryStatus === 'unconfigured' && unconfRes.provider === 'unconfigured',
        'sendVerificationEmail returns unconfigured when neither BREVO_API_KEY nor RESEND_API_KEY is set'
      );
    } finally {
      globalThis.fetch = origFetch2;
      if (origBrevoKey !== undefined) process.env.BREVO_API_KEY = origBrevoKey;
      else delete process.env.BREVO_API_KEY;
      if (origBrevoEmail !== undefined) process.env.BREVO_SENDER_EMAIL = origBrevoEmail;
      else delete process.env.BREVO_SENDER_EMAIL;
      if (origBrevoName !== undefined) process.env.BREVO_SENDER_NAME = origBrevoName;
      else delete process.env.BREVO_SENDER_NAME;
    }

    console.log('\nALL 11 EMAIL VERIFICATION, BREVO DELIVERY, SUBSCRIPTION & UNSUBSCRIBE TEST SCENARIOS PASSED!');
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error('Fatal test failure:', err);
  process.exit(1);
});
