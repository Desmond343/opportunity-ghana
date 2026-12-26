import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  isBotUserAgent,
  parseUserAgent,
  sanitizeAnalyticsPath,
  isExcludedAdminPath,
  sanitizeReferrerHost,
  classifyTrafficSource,
  classifyPageCategory,
  extractGeoFromHeaders,
  hashPseudonymousId,
  applyEventToAggregates,
  aggregateDailyDocs,
  resolveDateRange,
  type AnalyticsEventRecord,
  type DailyAnalyticsDoc
} from '../../../server/analyticsStore.ts';

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

function makeEmptyDaily(dateKey: string): DailyAnalyticsDoc {
  return {
    dateKey,
    totalVisitors: 0,
    uniqueVisitors: 0,
    returningVisitors: 0,
    totalPageViews: 0,
    sessions: 0,
    totalDurationSec: 0,
    durationSessions: 0,
    visitorHashes: [],
    returningVisitorHashes: [],
    hourly: {},
    pages: {},
    sources: {
      direct: 0,
      organic_search: 0,
      social_media: 0,
      referral: 0,
      campaign: 0,
      other: 0
    },
    referrerHosts: {},
    utmCampaigns: {},
    countries: {},
    regions: {},
    devices: { desktop: 0, mobile: 0, tablet: 0 },
    browsers: {},
    operatingSystems: {},
    updatedAt: new Date().toISOString()
  };
}

function makeEvent(overrides: Partial<AnalyticsEventRecord>): AnalyticsEventRecord {
  return {
    eventId: 'ev_1',
    eventType: 'page_view',
    visitorId: 'v_1234567890abcdef',
    sessionId: 's_1234567890abcdef',
    isReturning: false,
    path: '/',
    pageName: 'Homepage',
    pageTitle: 'Opportunity Ghana',
    category: 'Homepage',
    trafficSource: 'direct',
    referrerHost: '',
    utmSource: '',
    utmMedium: '',
    utmCampaign: '',
    deviceType: 'desktop',
    browser: 'Chrome',
    os: 'Windows',
    country: 'Ghana',
    region: 'AA',
    dateKey: '2026-12-26',
    timestamp: '2026-12-26T10:00:00.000Z',
    ...overrides
  };
}

async function run() {
  console.log('Running websiteAnalytics tests...');

  await test('filters obvious bots, crawlers, and empty UAs while allowing real browsers', () => {
    assert.equal(isBotUserAgent(''), true);
    assert.equal(isBotUserAgent('Googlebot/2.1 (+http://www.google.com/bot.html)'), true);
    assert.equal(isBotUserAgent('Mozilla/5.0 (compatible; bingbot/2.0)'), true);
    assert.equal(isBotUserAgent('HeadlessChrome/120.0.0.0'), true);
    assert.equal(isBotUserAgent('curl/8.4.0'), true);
    assert.equal(isBotUserAgent('WhatsApp/2.23.20 A'), true);
    assert.equal(
      isBotUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'),
      false
    );
    assert.equal(
      isBotUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'),
      false
    );
  });

  await test('parses device type, browser, and OS accurately', () => {
    const winChrome = parseUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'
    );
    assert.deepEqual(winChrome, { deviceType: 'desktop', browser: 'Chrome', os: 'Windows' });

    const edge = parseUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0.0.0 Safari/537.36 Edg/128.0.0.0'
    );
    assert.deepEqual(edge, { deviceType: 'desktop', browser: 'Edge', os: 'Windows' });

    const androidMobile = parseUserAgent(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36'
    );
    assert.deepEqual(androidMobile, { deviceType: 'mobile', browser: 'Chrome', os: 'Android' });

    const ipad = parseUserAgent(
      'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15'
    );
    assert.deepEqual(ipad, { deviceType: 'tablet', browser: 'Safari', os: 'iOS' });
  });

  await test('sanitizes paths by stripping query strings, hashes, and email-like segments', () => {
    assert.equal(sanitizeAnalyticsPath('/scholarships?token=secret123&search=ghana#top'), '/scholarships');
    assert.equal(sanitizeAnalyticsPath('/users/alice@example.com/profile/'), '/users/:redacted/profile');
    assert.equal(sanitizeAnalyticsPath('https://opportunityghana.site/jobs?ref=abc'), '/jobs');
    assert.equal(sanitizeAnalyticsPath('//opportunities//test-slug///'), '/opportunities/test-slug');
  });

  await test('excludes admin routes from tracking', () => {
    assert.equal(isExcludedAdminPath('/admin'), true);
    assert.equal(isExcludedAdminPath('/admin/analytics'), true);
    assert.equal(isExcludedAdminPath('/admin/users?tab=all'), true);
    assert.equal(isExcludedAdminPath('/scholarships'), false);
    assert.equal(isExcludedAdminPath('/admissions'), false);
  });

  await test('extracts only referring hostnames and never full sensitive URLs', () => {
    assert.equal(sanitizeReferrerHost('https://www.google.com/search?q=private+query&hl=en'), 'google.com');
    assert.equal(sanitizeReferrerHost('https://l.facebook.com/l.php?u=secret'), 'l.facebook.com');
    assert.equal(sanitizeReferrerHost(''), '');
    assert.equal(sanitizeReferrerHost('not-a-host'), '');
  });

  await test('classifies traffic sources into direct, organic_search, social_media, referral, campaign, other', () => {
    assert.equal(classifyTrafficSource('', {}), 'direct');
    assert.equal(classifyTrafficSource('opportunityghana.site', {}), 'direct');
    assert.equal(classifyTrafficSource('google.com.gh', {}), 'organic_search');
    assert.equal(classifyTrafficSource('bing.com', {}), 'organic_search');
    assert.equal(classifyTrafficSource('linkedin.com', {}), 'social_media');
    assert.equal(classifyTrafficSource('x.com', {}), 'social_media');
    assert.equal(classifyTrafficSource('ug.edu.gh', {}), 'referral');
    assert.equal(
      classifyTrafficSource('facebook.com', { source: 'newsletter', medium: 'email', campaign: 'march_digest' }),
      'campaign'
    );
    assert.equal(classifyTrafficSource('', { source: 'partner_qr' }), 'other');
  });

  await test('classifies major Opportunity Ghana page categories', () => {
    assert.equal(classifyPageCategory('/').category, 'Homepage');
    assert.equal(classifyPageCategory('/scholarships').category, 'Scholarships');
    assert.equal(classifyPageCategory('/opportunities/chevening-2027').category, 'Opportunities');
    assert.equal(classifyPageCategory('/jobs').category, 'Jobs');
    assert.equal(classifyPageCategory('/internships').category, 'Internships');
    assert.equal(classifyPageCategory('/courses').category, 'Courses & Training');
    assert.equal(classifyPageCategory('/skills').category, 'Skills');
    assert.equal(classifyPageCategory('/admissions').category, 'Admissions');
    assert.equal(classifyPageCategory('/submit-content/resource').category, 'Submissions');
    assert.equal(classifyPageCategory('/profile').category, 'User Account');
  });

  await test('extracts geo only from CDN headers and returns Unknown when unavailable (never fabricates Ghana)', () => {
    const empty = extractGeoFromHeaders({ 'accept-language': 'en-GH,en;q=0.9' });
    assert.equal(empty.country, 'Unknown');
    assert.equal(empty.countryCode, 'UN');

    const gh = extractGeoFromHeaders({ 'x-vercel-ip-country': 'GH', 'x-vercel-ip-country-region': 'AA' });
    assert.equal(gh.country, 'Ghana');
    assert.equal(gh.countryCode, 'GH');
    assert.equal(gh.region, 'AA');

    const cf = extractGeoFromHeaders({ 'cf-ipcountry': 'GB' });
    assert.equal(cf.country, 'United Kingdom');
    assert.equal(cf.countryCode, 'GB');

    const tor = extractGeoFromHeaders({ 'cf-ipcountry': 'XX' });
    assert.equal(tor.country, 'Unknown');
  });

  await test('hashes pseudonymous user IDs deterministically without exposing raw values', () => {
    const h1 = hashPseudonymousId('firebase-uid-secret-123');
    const h2 = hashPseudonymousId('firebase-uid-secret-123');
    const h3 = hashPseudonymousId('firebase-uid-other-456');
    assert.equal(h1, h2);
    assert.notEqual(h1, h3);
    assert.equal(h1.length, 24);
    assert.equal(h1.includes('secret'), false);
  });

  await test('SPA navigation increments page views and session duration without inflating unique visitors', () => {
    let daily = makeEmptyDaily('2026-12-26');
    const r1 = applyEventToAggregates(
      makeEvent({ eventId: 'e1', path: '/', timestamp: '2026-12-26T10:00:00.000Z' }),
      null,
      daily
    );
    daily = r1.daily;
    assert.equal(daily.sessions, 1);
    assert.equal(daily.uniqueVisitors, 1);
    assert.equal(daily.totalPageViews, 1);

    const r2 = applyEventToAggregates(
      makeEvent({ eventId: 'e2', path: '/scholarships', pageName: 'Scholarships', timestamp: '2026-12-26T10:02:30.000Z' }),
      r1.session,
      daily
    );
    daily = r2.daily;
    assert.equal(daily.sessions, 1);
    assert.equal(daily.uniqueVisitors, 1);
    assert.equal(daily.totalPageViews, 2);
    assert.equal(r2.session.durationSec, 150);
    assert.equal(daily.totalDurationSec, 150);
    assert.equal(daily.durationSessions, 1);
    assert.equal(daily.pages['/scholarships'].views, 1);
  });

  await test('returning visitor on a second day is deduplicated accurately across multi-day ranges', () => {
    const day1 = applyEventToAggregates(
      makeEvent({
        eventId: 'd1',
        visitorId: 'v_repeat_visitor_001',
        sessionId: 's_day1_001',
        isReturning: false,
        dateKey: '2026-12-25',
        timestamp: '2026-12-25T10:00:00.000Z'
      }),
      null,
      makeEmptyDaily('2026-12-25')
    ).daily;

    const day2 = applyEventToAggregates(
      makeEvent({
        eventId: 'd2',
        visitorId: 'v_repeat_visitor_001',
        sessionId: 's_day2_001',
        isReturning: true,
        dateKey: '2026-12-26',
        timestamp: '2026-12-26T14:00:00.000Z'
      }),
      null,
      makeEmptyDaily('2026-12-26')
    ).daily;

    const combined = aggregateDailyDocs([day1, day2]);
    assert.equal(combined.totalSessions, 2);
    assert.equal(combined.uniqueVisitors, 1);
    assert.equal(combined.returningVisitors, 1);
    assert.equal(combined.totalPageViews, 2);
  });

  await test('resolves date ranges and granularities properly', () => {
    const ref = new Date('2026-12-26T12:00:00.000Z');
    const today = resolveDateRange('today', undefined, undefined, ref);
    assert.equal(today.granularity, 'hour');
    assert.equal(today.startDate, '2026-12-26');
    assert.equal(today.previousEndDate, '2026-12-25');

    const d7 = resolveDateRange('7d', undefined, undefined, ref);
    assert.equal(d7.granularity, 'day');
    assert.equal(d7.startDate, '2026-12-20');

    const d90 = resolveDateRange('90d', undefined, undefined, ref);
    assert.equal(d90.granularity, 'week');

    const m12 = resolveDateRange('12m', undefined, undefined, ref);
    assert.equal(m12.granularity, 'month');
  });

  await test('firestore.rules enforces strict admin-only reads and denies all client writes on analytics collections', () => {
    const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    for (const col of [
      'website_analytics_events',
      'website_analytics_sessions',
      'website_analytics_daily'
    ]) {
      const idx = rules.indexOf(`match /${col}/`);
      assert.ok(idx >= 0, `Missing Firestore rule block for ${col}`);
      const snippet = rules.slice(idx, idx + 220);
      assert.ok(snippet.includes('allow read: if isAdmin();'), `${col} must restrict reads to isAdmin()`);
      assert.ok(snippet.includes('allow write: if false;'), `${col} must forbid direct client writes`);
    }
  });

  await test('live admin analytics endpoints require authentication (HTTP 401)', async () => {
    const base = 'http://127.0.0.1:3000';
    let serverReachable = true;
    try {
      const probe = await fetch(`${base}/api/admin/analytics/overview`, {
        signal: AbortSignal.timeout(2000)
      });
      assert.equal(probe.status, 401, 'overview must return 401 without Bearer token');
    } catch (err: any) {
      if (err?.name === 'AssertionError') throw err;
      serverReachable = false;
    }

    if (!serverReachable) {
      console.log('    (Skipped live HTTP check: local server not listening)');
      return;
    }

    const rtResp = await fetch(`${base}/api/admin/analytics/realtime`, {
      signal: AbortSignal.timeout(2000)
    });
    assert.equal(rtResp.status, 401, 'realtime must return 401 without Bearer token');

    const cleanupResp = await fetch(`${base}/api/admin/analytics/cleanup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ retentionDays: 90 }),
      signal: AbortSignal.timeout(2000)
    });
    assert.equal(cleanupResp.status, 401, 'cleanup must return 401 without Bearer token');

    // Bot UA should be ignored cleanly with 202
    const botResp = await fetch(`${base}/api/analytics/collect`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Googlebot/2.1 (+http://www.google.com/bot.html)'
      },
      body: JSON.stringify({
        events: [
          {
            eventId: 'bot_test_1',
            eventType: 'page_view',
            visitorId: 'v_bot_12345678',
            sessionId: 's_bot_12345678',
            path: '/'
          }
        ]
      }),
      signal: AbortSignal.timeout(2000)
    });
    assert.equal(botResp.status, 202);
    const botJson = (await botResp.json()) as { accepted: number; reason?: string };
    assert.equal(botJson.accepted, 0);
    assert.equal(botJson.reason, 'bot_filtered');
  });

  console.log(`\nAll ${passed} websiteAnalytics tests passed.`);
}

run().catch((err) => {
  console.error('websiteAnalytics tests failed:', err);
  process.exit(1);
});
