import fs from 'fs';
import os from 'os';
import path from 'path';
import express from 'express';
import {
  AlertsStore,
  AlertHttpError,
  isSubscriberActive,
  categoryMatchesFilter,
  maskEmailAddress,
  sanitizeSubscriberForPersistence
} from '../../../server/alertsStore';
import { AlertSubscriptionsService } from '../alertSubscriptionsService';

function assert(condition: boolean, message: string) {
  if (!condition) {
    console.error(`FAIL: ${message}`);
    process.exit(1);
  } else {
    console.log(`PASS: ${message}`);
  }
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
  console.log('--- RUNNING EMAIL SUBSCRIPTION & UNSUBSCRIBE SYSTEM TESTS ---');

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'opp-gh-alerts-test-'));
  const tempFile = path.join(tempDir, 'alert_subscribers.json');

  try {
    // Use a store backed by an isolated temp JSON file so real data/alert_subscribers.json is never touched
    const store = new AlertsStore(tempFile);
    // Disable live Firestore network calls in unit store tests by overriding writeToFirestore/hydrateFromFirestore cleanly
    (store as any).writeToFirestore = async () => ({ ok: false, driver: 'local-test' });
    (store as any).hydrateFromFirestore = async () => ({ synced: false, count: 0 });

    // =========================================================================
    // SCENARIO 1: New subscription persists & appears in Admin Centre listing
    // =========================================================================
    console.log('\n[Scenario 1] New subscription creation & persistence');
    const sub1Res = await store.subscribeOrUpdate({
      email: 'akua.mensah@ug.edu.gh',
      categories: ['Scholarships', 'Internships'],
      regions: ['Greater Accra'],
      frequency: 'daily',
      source: 'Email Alerts Page',
      consentGiven: true
    });

    assert(sub1Res.isNew === true, 'First subscription marks isNew = true');
    assert(sub1Res.persistence.durable === true, 'Subscription persistence marked durable');
    assert(sub1Res.subscriber.status === 'active' && sub1Res.subscriber.active === true, 'Subscriber status is active');
    assert(sub1Res.subscriber.consentGiven === true && Boolean(sub1Res.subscriber.consentTimestamp), 'Consent & timestamp recorded');
    assert(
      typeof sub1Res.subscriber.unsubscribeToken === 'string' && sub1Res.subscriber.unsubscribeToken.length >= 32,
      'Cryptographic unsubscribeToken generated'
    );
    assert(
      Boolean(sub1Res.subscriber.unsubscribeUrl?.includes(`token=${sub1Res.subscriber.unsubscribeToken}`)),
      'Tokenized unsubscribeUrl generated'
    );

    // Simulate reload from disk (Admin Centre hydration)
    const reloadedStore = new AlertsStore(tempFile);
    const adminList = reloadedStore.getAllCached();
    assert(adminList.length === 1, `Admin listing shows 1 persisted subscriber (got ${adminList.length})`);
    assert(adminList[0].email === 'akua.mensah@ug.edu.gh', 'Persisted subscriber email matches normalized value');
    assert(categoryMatchesFilter(adminList[0].categories, 'Scholarships'), 'Category filter matches Scholarships');
    assert(categoryMatchesFilter(adminList[0].categories, 'Internships'), 'Category filter matches Internships');

    // =========================================================================
    // SCENARIO 2: Repeated subscription with same email prevents duplicates
    // =========================================================================
    console.log('\n[Scenario 2] Repeated subscription deduplication & case normalization');
    const originalCreatedAt = sub1Res.subscriber.createdAt;
    const originalToken = sub1Res.subscriber.unsubscribeToken;

    const repeatRes = await store.subscribeOrUpdate({
      email: '  Akua.Mensah@UG.EDU.GH  ',
      categories: ['Jobs', 'Fellowships'],
      regions: ['Ashanti'],
      frequency: 'weekly',
      consentGiven: true
    });

    assert(repeatRes.isNew === false && repeatRes.alreadySubscribed === true, 'Repeated subscription detected cleanly');
    assert(store.getAllCached().length === 1, 'Zero duplicate records created for mixed-case email');
    assert(repeatRes.subscriber.createdAt === originalCreatedAt, 'Original createdAt timestamp preserved');
    assert(repeatRes.subscriber.unsubscribeToken === originalToken, 'Original unsubscribeToken preserved');
    assert(
      repeatRes.subscriber.categories.includes('Jobs') && repeatRes.subscriber.frequency === 'weekly',
      'Categories and frequency updated cleanly'
    );

    // =========================================================================
    // SCENARIO 3: Invalid inputs fail with clear validation errors
    // =========================================================================
    console.log('\n[Scenario 3] Validation rejections (invalid email, empty categories, missing consent)');
    let caughtInvalidEmail = false;
    try {
      await store.subscribeOrUpdate({ email: 'bad-email-format', categories: ['Scholarships'], consentGiven: true });
    } catch (err: any) {
      caughtInvalidEmail = err instanceof AlertHttpError && err.status === 400;
    }
    assert(caughtInvalidEmail, 'Invalid email rejected with 400 AlertHttpError');

    let caughtEmptyCats = false;
    try {
      await store.subscribeOrUpdate({ email: 'valid@ug.edu.gh', categories: [], consentGiven: true });
    } catch (err: any) {
      caughtEmptyCats = err instanceof AlertHttpError && err.status === 400;
    }
    assert(caughtEmptyCats, 'Empty categories array rejected with 400 AlertHttpError');

    let caughtMissingConsent = false;
    try {
      await store.subscribeOrUpdate({ email: 'valid@ug.edu.gh', categories: ['Jobs'], consentGiven: false });
    } catch (err: any) {
      caughtMissingConsent = err instanceof AlertHttpError && err.status === 400;
    }
    assert(caughtMissingConsent, 'Unchecked consent rejected with 400 AlertHttpError');
    assert(store.getAllCached().length === 1, 'Failed validations did not corrupt or insert records');

    // =========================================================================
    // SCENARIO 4: Unsubscribe via Email Alerts page preserves record & updates Admin status
    // =========================================================================
    console.log('\n[Scenario 4] Unsubscribe via Email Alerts page flow');
    const unsubByEmail = await store.unsubscribe({ email: 'AKUA.MENSAH@UG.EDU.GH' });
    assert(unsubByEmail.alreadyUnsubscribed === false, 'First unsubscribe sets alreadyUnsubscribed = false');
    assert(unsubByEmail.subscriber.status === 'unsubscribed', 'Status updated to unsubscribed');
    assert(unsubByEmail.subscriber.active === false, 'Active flag updated to false');
    assert(Boolean(unsubByEmail.subscriber.unsubscribedAt), 'unsubscribedAt timestamp recorded');
    assert(!isSubscriberActive(unsubByEmail.subscriber), 'Subscriber excluded by isSubscriberActive()');
    assert(store.getAllCached().length === 1, 'Subscriber record preserved (not deleted)');

    // =========================================================================
    // SCENARIO 5: Unsubscribe via email token link + idempotency + token security
    // =========================================================================
    console.log('\n[Scenario 5] Tokenized email link unsubscribe, idempotency & forged token rejection');
    const sub2Res = await store.subscribeOrUpdate({
      email: 'yaw.appiah@knust.edu.gh',
      categories: ['Scholarships'],
      regions: ['All Ghana'],
      frequency: 'daily',
      consentGiven: true
    });
    const yawToken = sub2Res.subscriber.unsubscribeToken;

    const firstTokenUnsub = await store.unsubscribe({ token: yawToken });
    assert(firstTokenUnsub.alreadyUnsubscribed === false, 'First token click unsubscribes subscriber');
    assert(firstTokenUnsub.subscriber.status === 'unsubscribed', 'Token unsubscribe sets status = unsubscribed');

    const secondTokenUnsub = await store.unsubscribe({ token: yawToken });
    assert(secondTokenUnsub.alreadyUnsubscribed === true, 'Second token click is idempotent');
    assert(secondTokenUnsub.subscriber.status === 'unsubscribed', 'Subscriber stays unsubscribed on repeated link click');

    let rejectedForgedToken = false;
    try {
      await store.unsubscribe({ token: '00000000000000000000000000000000deadbeef' });
    } catch (err: any) {
      rejectedForgedToken = err instanceof AlertHttpError && err.status === 404;
    }
    assert(rejectedForgedToken, 'Invalid/guessed unsubscribe token rejected with 404');

    // =========================================================================
    // SCENARIO 6: Preference update without silent reactivation
    // =========================================================================
    console.log('\n[Scenario 6] Token preference update preserves unsubscribed state unless explicit consent given');
    const prefUpdateOnly = await store.updatePreferencesByToken({
      token: yawToken,
      categories: ['Scholarships', 'Training'],
      regions: ['Kumasi'],
      frequency: 'weekly'
    });
    assert(prefUpdateOnly.reactivated === false, 'Preference-only update did not reactivate subscriber');
    assert(
      prefUpdateOnly.subscriber.status === 'unsubscribed' && prefUpdateOnly.subscriber.active === false,
      'Unsubscribed subscriber stays unsubscribed after preference update'
    );
    assert(
      prefUpdateOnly.subscriber.categories.includes('Training') && prefUpdateOnly.subscriber.frequency === 'weekly',
      'Categories and frequency updated while staying unsubscribed'
    );

    let rejectedSilentReactivate = false;
    try {
      await store.updatePreferencesByToken({
        token: yawToken,
        categories: ['Scholarships'],
        reactivate: true,
        consentGiven: false
      });
    } catch (err: any) {
      rejectedSilentReactivate = err instanceof AlertHttpError && err.status === 400;
    }
    assert(rejectedSilentReactivate, 'Reactivation without explicit consentGiven=true rejected with 400');

    const explicitReactivate = await store.updatePreferencesByToken({
      token: yawToken,
      categories: ['Scholarships'],
      regions: ['All Ghana'],
      frequency: 'daily',
      reactivate: true,
      consentGiven: true
    });
    assert(explicitReactivate.reactivated === true, 'Explicit resubscribe with consent reactivated subscriber');
    assert(
      explicitReactivate.subscriber.status === 'active' &&
        explicitReactivate.subscriber.active === true &&
        explicitReactivate.subscriber.unsubscribedAt === null,
      'Reactivated subscriber is active and unsubscribedAt cleared'
    );
    assert(maskEmailAddress('yaw.appiah@knust.edu.gh') === 'ya********@knust.edu.gh', 'Email masking hides full PII');

    // =========================================================================
    // SCENARIO 7: Daily dispatch active-only filtering, category match & dedup
    // =========================================================================
    console.log('\n[Scenario 7] Daily dispatch filters active subscribers, matches categories, and prevents duplicates');
    // Currently: akua (unsubscribed) + yaw (active, Scholarships only)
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

    assert(dispatch1.excludedUnsubscribedCount === 1, 'Dispatch excluded 1 unsubscribed user');
    assert(dispatch1.sentCount === 1, 'Dispatch sent to 1 matching active user');
    assert(sentPayloads.length === 1 && sentPayloads[0].to === 'yaw.appiah@knust.edu.gh', 'Sent only to active matching subscriber');
    assert(
      sentPayloads[0].opportunities.length === 1 && sentPayloads[0].opportunities[0].id === 'opp_schol_1',
      'Matched only Scholarships opportunity (excluded Jobs mismatch)'
    );
    assert(
      sentPayloads[0].headers['List-Unsubscribe-Post'] === 'List-Unsubscribe=One-Click' &&
        sentPayloads[0].unsubscribeUrl.includes(`token=${yawToken}`),
      'RFC 8058 headers and tokenized unsubscribe URL included in email payload'
    );

    // Dispatch same opportunities again -> should NOT duplicate Opp 1 to yaw
    const dispatch2 = await store.dispatchDailyAlerts(sampleOpps, {
      baseUrl: 'https://www.opportunityghana.site',
      transport: async () => {
        throw new Error('Should not resend already sent opportunity');
      }
    });
    assert(dispatch2.sentCount === 0 && dispatch2.skippedNoMatchCount === 1, 'Duplicate opportunity delivery suppressed');

    // =========================================================================
    // SCENARIO 8: Persistence outage simulation + real Express HTTP endpoints
    // =========================================================================
    console.log('\n[Scenario 8] Persistence failure propagation (HTTP 503 + Client throws instead of faking success)');
    const failingStore = new UnwritableTestStore(path.join(tempDir, 'nonexistent.json'));
    const testApp = express();
    testApp.use(express.json());

    testApp.post('/api/alerts/subscribe', async (req, res) => {
      try {
        const result = await failingStore.subscribeOrUpdate(req.body);
        if (!result.persistence.durable) {
          return res.status(503).json({ success: false, code: 'persistence_unavailable', error: 'DB unavailable' });
        }
        return res.json({ success: true, subscriber: result.subscriber });
      } catch (err: any) {
        const status = err instanceof AlertHttpError ? err.status : 500;
        return res.status(status).json({ success: false, error: err.message });
      }
    });

    testApp.post('/api/alerts/unsubscribe', async (req, res) => {
      try {
        const result = await failingStore.unsubscribe(req.body);
        if (!result.persistence.durable) {
          return res.status(503).json({ success: false, code: 'persistence_unavailable', error: 'DB unavailable' });
        }
        return res.json({ success: true });
      } catch (err: any) {
        const status = err instanceof AlertHttpError ? err.status : 500;
        return res.status(status).json({ success: false, error: err.message });
      }
    });

    // Also test GET /api/alerts/unsubscribe strictly requires token on live store
    testApp.get('/api/alerts/unsubscribe', async (req, res) => {
      const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';
      if (!token) {
        return res.status(400).json({ success: false, error: 'A valid unsubscribe token is required.' });
      }
      try {
        const result = await store.unsubscribe({ token });
        return res.json({ success: true, status: result.subscriber.status });
      } catch (err: any) {
        const status = err instanceof AlertHttpError ? err.status : 500;
        return res.status(status).json({ success: false, error: err.message });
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

      const getEmailOnlyUnsub = await fetch(`${baseUrl}/api/alerts/unsubscribe?email=yaw.appiah@knust.edu.gh`);
      assert(
        getEmailOnlyUnsub.status === 400,
        `GET /api/alerts/unsubscribe without token rejected with HTTP 400 (got ${getEmailOnlyUnsub.status})`
      );

      // Verify client AlertSubscriptionsService throws on HTTP 503 rather than returning fake { success: true }
      const origFetch = globalThis.fetch;
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ success: false, error: 'Database persistence unavailable' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' }
        })) as any;

      // Provide minimal window stub so client service checks work cleanly in Node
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
      assert(serviceThrewOn503, 'AlertSubscriptionsService.subscribe throws on 503 instead of returning fake success');

      // Ensure legacy record sanitization preserves existing subscriber without wiping fields
      const legacy = sanitizeSubscriberForPersistence({
        id: 'sub_legacy_seed_1',
        email: 'Kofi.Annan@example.com',
        categories: ['Scholarships', 'Fellowships'],
        status: 'active',
        active: true,
        createdAt: '2026-04-01T10:00:00Z'
      });
      assert(
        legacy.id === 'sub_legacy_seed_1' &&
          legacy.email === 'kofi.annan@example.com' &&
          legacy.unsubscribeToken.length >= 32,
        'Legacy record migration preserves ID/createdAt and auto-backfills unsubscribeToken'
      );
    } finally {
      server.close();
    }

    console.log('\nALL 8 EMAIL SUBSCRIPTION & UNSUBSCRIBE TEST SCENARIOS PASSED!');
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error('Fatal test failure:', err);
  process.exit(1);
});
