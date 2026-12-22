import fs from 'fs';
import os from 'os';
import path from 'path';
import express from 'express';
import {
  AlertsStore,
  AlertHttpError,
  SUBSCRIPTION_MESSAGES,
  isSubscriberActive,
  categoryMatchesFilter,
  maskEmailAddress,
  resolveAppBaseUrl,
  sanitizeSubscriberForPersistence,
  toPublicSubscriberView,
  toAdminSubscriberView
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

const FIRESTORE_ALLOWED_FIELDS = new Set([
  'id',
  'userId',
  'email',
  'phone',
  'whatsappEnabled',
  'categories',
  'regions',
  'frequency',
  'status',
  'active',
  'source',
  'consentGiven',
  'consentTimestamp',
  'unsubscribeToken',
  'unsubscribeUrl',
  'lastAlertSentAt',
  'lastAlertTitle',
  'sentOpportunityIds',
  'alertsCount',
  'unsubscribedAt',
  'createdAt',
  'updatedAt'
]);

class UnwritableTestStore extends AlertsStore {
  override async writeToFirestore() {
    return { ok: false, driver: 'none', error: 'Simulated Firestore outage' };
  }
  override persistToDisk() {
    return false;
  }
}

async function runTests() {
  console.log('--- RUNNING DIRECT-ACTIVE EMAIL SUBSCRIPTION & PERSISTENCE TESTS ---');

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'opp-gh-alerts-test-'));
  const tempFile = path.join(tempDir, 'alert_subscribers.json');

  try {
    // Isolated temp JSON store so real data/alert_subscribers.json is never touched
    const store = new AlertsStore(tempFile);
    (store as any).writeToFirestore = async () => ({ ok: true, driver: 'mock-firestore' });
    (store as any).hydrateFromFirestore = async () => ({ synced: true, count: store.getAllCached().length });

    // 1. New email saves directly as ACTIVE with exact firestore.rules 22-field schema
    console.log('\n[1] New email saves directly as active matching firestore.rules schema');
    const sub1Res = await store.subscribeOrUpdate({
      email: '  Akua.Mensah@UG.EDU.GH  ',
      categories: ['Scholarships', 'Internships'],
      regions: ['Greater Accra'],
      frequency: 'daily',
      source: 'Email Alerts Page',
      consentGiven: true
    });

    assert(sub1Res.isNew === true, 'First registration marks isNew = true');
    assert(sub1Res.alreadySubscribed === false, 'First registration marks alreadySubscribed = false');
    assert(sub1Res.message === SUBSCRIPTION_MESSAGES.saved, 'Exact saved confirmation message returned');
    assert(
      sub1Res.message ===
        'Your subscription has been saved successfully! You will receive opportunity alerts based on your selected preferences.',
      'Confirmation text matches required copy verbatim'
    );
    assert(
      sub1Res.persistence.durable === true && sub1Res.persistence.firestoreSynced === true,
      'Persistence marked durable and firestoreSynced = true'
    );
    assert(
      sub1Res.subscriber.email === 'akua.mensah@ug.edu.gh',
      'Email normalized (trimmed & lowercased)'
    );
    assert(
      sub1Res.subscriber.status === 'active' && sub1Res.subscriber.active === true,
      'New subscriber saved immediately as active'
    );
    assert(isSubscriberActive(sub1Res.subscriber), 'New subscriber immediately included by isSubscriberActive()');

    const persistedKeys = Object.keys(sub1Res.subscriber);
    const disallowedKeys = persistedKeys.filter((k) => !FIRESTORE_ALLOWED_FIELDS.has(k));
    assert(
      disallowedKeys.length === 0,
      `Persisted subscriber contains only firestore.rules allowed fields (disallowed: ${disallowedKeys.join(', ') || 'none'})`
    );

    // 2. Duplicate email (mixed-case + whitespace) updates preferences cleanly without creating duplicates
    console.log('\n[2] Duplicate email deduplication & preference updates');
    const originalId = sub1Res.subscriber.id;
    const originalCreatedAt = sub1Res.subscriber.createdAt;
    const originalUnsubToken = sub1Res.subscriber.unsubscribeToken;

    const dupRes = await store.subscribeOrUpdate({
      email: 'AKUA.MENSAH@ug.edu.gh ',
      categories: ['Jobs', 'Fellowships'],
      regions: ['Ashanti'],
      frequency: 'weekly',
      consentGiven: true
    });

    assert(dupRes.isNew === false && dupRes.alreadySubscribed === true, 'Duplicate active email detected');
    assert(dupRes.subscriber.id === originalId, 'Original subscriber id preserved');
    assert(dupRes.subscriber.createdAt === originalCreatedAt, 'Original createdAt timestamp preserved');
    assert(dupRes.subscriber.unsubscribeToken === originalUnsubToken, 'Original unsubscribeToken preserved');
    assert(
      dupRes.subscriber.categories.includes('Jobs') && dupRes.subscriber.categories.includes('Fellowships'),
      'Explicit preferences updated cleanly on duplicate submit'
    );
    assert(dupRes.subscriber.frequency === 'weekly', 'Updated frequency saved');
    assert(dupRes.message === SUBSCRIPTION_MESSAGES.updated, 'Exact confirmation message returned on duplicate update');
    assert(
      store.getAllCached().filter((s) => s.email === 'akua.mensah@ug.edu.gh').length === 1,
      'No duplicate records created for mixed-case/whitespace email'
    );

    // 3. Reload from disk preserves active subscriber for Admin Dashboard
    console.log('\n[3] Reload preserves subscriber for Admin Dashboard & filtering');
    const reloadedStore = new AlertsStore(tempFile);
    const adminList = reloadedStore.getAllCached();
    assert(adminList.length === 1, `Admin listing shows 1 persisted subscriber (got ${adminList.length})`);
    assert(adminList[0].status === 'active', 'Reloaded subscriber remains active');
    assert(categoryMatchesFilter(adminList[0].categories, 'Jobs'), 'Category filter matches updated category Jobs');

    // 4. Legacy pending_verification record (without unsubscribedAt) sanitizes to active
    console.log('\n[4] Legacy pending_verification record sanitizes cleanly to active');
    const legacyPending = sanitizeSubscriberForPersistence({
      id: 'sub_legacy_pending_1',
      email: 'legacy.pending@example.com',
      categories: ['Scholarships'],
      status: 'pending_verification',
      active: false,
      emailVerified: false,
      verificationTokenHash: 'old_hash_should_be_stripped',
      consentGiven: true,
      unsubscribedAt: null,
      createdAt: '2026-04-01T10:00:00Z'
    });
    assert(
      legacyPending.status === 'active' && legacyPending.active === true,
      'Legacy pending_verification record without unsubscribedAt becomes active'
    );
    assert(
      !('emailVerified' in legacyPending) && !('verificationTokenHash' in legacyPending),
      'Legacy verification metadata stripped from sanitized record'
    );

    // 5. Validation checks (invalid email, missing consent, empty categories)
    console.log('\n[5] Input validation rejects invalid email, missing consent, and empty categories');
    let caughtInvalidEmail = false;
    try {
      await store.subscribeOrUpdate({ email: 'not-an-email', categories: ['Scholarships'], consentGiven: true });
    } catch (err: any) {
      caughtInvalidEmail = err instanceof AlertHttpError && err.status === 400;
    }
    assert(caughtInvalidEmail, 'Invalid email rejected with HTTP 400');

    let caughtNoConsent = false;
    try {
      await store.subscribeOrUpdate({ email: 'consent@ug.edu.gh', categories: ['Scholarships'], consentGiven: false });
    } catch (err: any) {
      caughtNoConsent = err instanceof AlertHttpError && err.status === 400 && err.code === 'consent_required';
    }
    assert(caughtNoConsent, 'Missing consent rejected with HTTP 400');

    let caughtEmptyCats = false;
    try {
      await store.subscribeOrUpdate({ email: 'nocats@ug.edu.gh', categories: [], consentGiven: true });
    } catch (err: any) {
      caughtEmptyCats = err instanceof AlertHttpError && err.status === 400 && err.code === 'categories_required';
    }
    assert(caughtEmptyCats, 'Empty categories rejected with HTTP 400');

    // 6. Unsubscribe & reactivation & preferences_only safety
    console.log('\n[6] Unsubscribe, preferences_only safety, and reactivation with consent');
    const unsubByEmail = await store.unsubscribe({ email: 'AKUA.MENSAH@UG.EDU.GH' });
    assert(unsubByEmail.alreadyUnsubscribed === false, 'Unsubscribe marks alreadyUnsubscribed = false');
    assert(
      unsubByEmail.subscriber.status === 'unsubscribed' && unsubByEmail.subscriber.active === false,
      'Status set to unsubscribed and active = false'
    );
    assert(!isSubscriberActive(unsubByEmail.subscriber), 'Unsubscribed subscriber excluded by isSubscriberActive()');

    const secondUnsub = await store.unsubscribe({ token: unsubByEmail.subscriber.unsubscribeToken });
    assert(secondUnsub.alreadyUnsubscribed === true, 'Second unsubscribe call is idempotent');

    const prefOnly = await store.subscribeOrUpdate({
      email: 'akua.mensah@ug.edu.gh',
      categories: ['Scholarships'],
      mode: 'preferences_only',
      consentGiven: false
    });
    assert(
      prefOnly.preferencesOnly === true && prefOnly.subscriber.status === 'unsubscribed' && prefOnly.subscriber.active === false,
      'mode=preferences_only updates categories without silently reactivating unsubscribed user'
    );

    const reactivated = await store.subscribeOrUpdate({
      email: 'akua.mensah@ug.edu.gh',
      categories: ['Scholarships', 'Jobs'],
      consentGiven: true
    });
    assert(
      reactivated.reactivated === true &&
        reactivated.subscriber.status === 'active' &&
        reactivated.subscriber.active === true &&
        reactivated.subscriber.unsubscribedAt === null,
      'Unsubscribed user re-subscribing with explicit consent reactivates directly as active'
    );

    let rejectedForgedToken = false;
    try {
      await store.unsubscribe({ token: '00000000000000000000000000000000deadbeef' });
    } catch (err: any) {
      rejectedForgedToken = err instanceof AlertHttpError && err.status === 404;
    }
    assert(rejectedForgedToken, 'Invalid/forged unsubscribe token rejected with HTTP 404');

    // 7. Daily dispatch includes active & legacy active subscribers, suppresses duplicates
    console.log('\n[7] Daily alert dispatch includes active subscribers and suppresses duplicates');
    const legacyActive = sanitizeSubscriberForPersistence({
      id: 'sub_legacy_seed_1',
      email: 'kofi.annan@example.com',
      categories: ['Scholarships', 'Fellowships'],
      status: 'active',
      active: true,
      consentGiven: true,
      createdAt: '2026-04-01T10:00:00Z'
    });
    store.getMap().set(legacyActive.email, legacyActive);

    const unsubOther = sanitizeSubscriberForPersistence({
      id: 'sub_unsub_other',
      email: 'opted.out@example.com',
      categories: ['Scholarships'],
      status: 'unsubscribed',
      active: false,
      unsubscribedAt: '2026-05-01T00:00:00Z',
      consentGiven: true
    });
    store.getMap().set(unsubOther.email, unsubOther);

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
        id: 'opp_job_ashanti_1',
        title: 'Graduate Analyst — Kumasi',
        slug: 'grad-analyst-kumasi',
        category: 'Jobs',
        region: 'Ashanti',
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
    assert(recipientEmails.includes('akua.mensah@ug.edu.gh'), 'Active subscriber received alert');
    assert(recipientEmails.includes('kofi.annan@example.com'), 'Legacy active subscriber received alert');
    assert(!recipientEmails.includes('opted.out@example.com'), 'Unsubscribed user never received alert');
    assert(dispatch1.sentCount === 2, `Expected 2 emails sent, got ${dispatch1.sentCount}`);
    assert(dispatch1.excludedUnsubscribedCount === 1, 'Unsubscribed user counted as excluded');

    const dispatch2 = await store.dispatchDailyAlerts(sampleOpps, {
      baseUrl: 'https://www.opportunityghana.site',
      transport: async () => {
        throw new Error('Should not resend already sent opportunity');
      }
    });
    assert(dispatch2.sentCount === 0 && dispatch2.skippedNoMatchCount === 2, 'Duplicate opportunity delivery suppressed');

    // 8. Public vs Admin view & masking & proxy base URL
    console.log('\n[8] Public/Admin views, email masking, and proxy header sanitization');
    const pubView = toPublicSubscriberView(reactivated.subscriber) as Record<string, any>;
    const adminView = toAdminSubscriberView(reactivated.subscriber) as Record<string, any>;
    assert(!('unsubscribeToken' in pubView) && !('unsubscribeUrl' in pubView), 'Public view strips unsubscribeToken & unsubscribeUrl');
    assert(Boolean(adminView.unsubscribeToken && adminView.email === 'akua.mensah@ug.edu.gh'), 'Admin view retains full subscriber record');
    assert(maskEmailAddress('yaw.appiah@knust.edu.gh') === 'ya********@knust.edu.gh', 'Email masking hides full PII');
    const savedAppUrl = process.env.APP_URL;
    const savedPublicAppUrl = process.env.PUBLIC_APP_URL;
    delete process.env.APP_URL;
    delete process.env.PUBLIC_APP_URL;
    try {
      assert(
        resolveAppBaseUrl('www.opportunityghana.site, internal.proxy', 'https, http') === 'https://www.opportunityghana.site',
        'resolveAppBaseUrl strips comma-separated proxy headers'
      );
    } finally {
      if (savedAppUrl !== undefined) process.env.APP_URL = savedAppUrl;
      if (savedPublicAppUrl !== undefined) process.env.PUBLIC_APP_URL = savedPublicAppUrl;
    }

    // 9. Unwritable store returns HTTP 503 and client throws without faking success
    console.log('\n[9] Persistence outage returns HTTP 503 and client never fakes success');
    const failingStore = new UnwritableTestStore(path.join(tempDir, 'nonexistent.json'));
    const testApp = express();
    testApp.use(express.json());
    testApp.post('/api/alerts/subscribe', async (req, res) => {
      try {
        const result = await failingStore.subscribeOrUpdate(req.body);
        if (!result.persistence.durable) {
          return res.status(503).json({
            success: false,
            code: 'persistence_unavailable',
            error: SUBSCRIPTION_MESSAGES.persistenceFailed
          });
        }
        return res.json({ success: true, subscriber: toPublicSubscriberView(result.subscriber) });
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

      const origFetch = globalThis.fetch;
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ success: false, error: SUBSCRIPTION_MESSAGES.persistenceFailed }), {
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
      assert(serviceThrewOn503, 'AlertSubscriptionsService.subscribe throws on HTTP 503 without faking success');
    } finally {
      server.close();
    }

    console.log('\nALL DIRECT-ACTIVE EMAIL SUBSCRIPTION & PERSISTENCE TESTS PASSED!');
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error('Fatal test failure:', err);
  process.exit(1);
});
