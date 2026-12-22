import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'node:http';
import express from 'express';
import { createGoogleSheetsRouter } from '../../../server/googleSheetsRouter';
import {
  GOOGLE_SHEETS_HEADERS,
  extractSpreadsheetId,
  formatSubscriberSheetRow,
  getCachedGoogleSheetsConfig,
  getEffectiveGoogleRedirectUri,
  loadGoogleSheetsConfig,
  refreshGoogleAccessToken,
  saveGoogleSheetsConfig
} from '../../../server/googleSheetsService';
import { alertsStore } from '../../../server/alertsStore';
import { normalizeVercelRequestUrl } from '../../../server/vercelApiHandler';
import vercelIndexHandler from '../../../api/index';
import { AlertSubscriptionsService } from '../alertSubscriptionsService';

function assert(condition: boolean, message: string) {
  if (!condition) {
    console.error(`FAIL: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  } else {
    console.log(`PASS: ${message}`);
  }
}

async function callVercelHandler(reqOptions: {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  query?: Record<string, any>;
}): Promise<{ statusCode: number; headers: Record<string, any>; body: string }> {
  return new Promise((resolve) => {
    let statusCode = 200;
    const outHeaders: Record<string, any> = {};
    const chunks: Buffer[] = [];

    const req: any = new http.IncomingMessage(null as any);
    req.url = reqOptions.url;
    req.method = reqOptions.method || 'GET';
    req.headers = { host: 'www.opportunityghana.site', ...(reqOptions.headers || {}) };
    req.query = reqOptions.query || {};

    const res: any = {
      statusCode: 200,
      headersSent: false,
      setHeader(name: string, val: any) {
        outHeaders[name.toLowerCase()] = val;
      },
      getHeader(name: string) {
        return outHeaders[name.toLowerCase()];
      },
      removeHeader(name: string) {
        delete outHeaders[name.toLowerCase()];
      },
      writeHead(code: number, hdrs?: Record<string, any>) {
        statusCode = code;
        this.statusCode = code;
        if (hdrs) {
          for (const [k, v] of Object.entries(hdrs)) outHeaders[k.toLowerCase()] = v;
        }
        return this;
      },
      status(code: number) {
        statusCode = code;
        this.statusCode = code;
        return this;
      },
      write(chunk: any) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        return true;
      },
      end(chunk?: any) {
        if (chunk !== undefined) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        }
        this.headersSent = true;
        resolve({
          statusCode: this.statusCode || statusCode,
          headers: outHeaders,
          body: Buffer.concat(chunks).toString('utf8')
        });
      },
      json(payload: any) {
        this.setHeader('content-type', 'application/json; charset=utf-8');
        this.end(JSON.stringify(payload));
      },
      send(payload: any) {
        this.end(typeof payload === 'string' ? payload : JSON.stringify(payload));
      },
      redirect(statusOrUrl: number | string, maybeUrl?: string) {
        if (typeof statusOrUrl === 'number' && maybeUrl) {
          statusCode = statusOrUrl;
          this.statusCode = statusOrUrl;
          this.setHeader('location', maybeUrl);
        } else {
          statusCode = 302;
          this.statusCode = 302;
          this.setHeader('location', String(statusOrUrl));
        }
        this.end('');
      }
    };

    vercelIndexHandler(req, res).catch((err: any) => {
      resolve({
        statusCode: 500,
        headers: outHeaders,
        body: JSON.stringify({ success: false, error: err?.message || 'unhandled' })
      });
    });
  });
}

async function runTests() {
  console.log('--- RUNNING GOOGLE SHEETS INTEGRATION & VERCEL API TESTS ---');

  const tempConfigDir = fs.mkdtempSync(path.join(os.tmpdir(), 'og-sheets-test-'));
  const tempConfigPath = path.join(tempConfigDir, 'google_sheets_config.json');
  const origConfigPathEnv = process.env.GOOGLE_SHEETS_CONFIG_PATH;
  process.env.GOOGLE_SHEETS_CONFIG_PATH = tempConfigPath;
  const origFetch = globalThis.fetch;
  const origClientId = process.env.GOOGLE_CLIENT_ID;
  const origClientSecret = process.env.GOOGLE_CLIENT_SECRET;

  try {
    // 1. URL / Rewrite normalization tests
    assert(
      normalizeVercelRequestUrl({
        url: '/api',
        headers: { 'x-now-route-matches': '1=admin%2Fgoogle-sheets%2Fstatus' }
      }) === '/api/admin/google-sheets/status',
      'Normalizes x-now-route-matches rewrite URL to /api/admin/google-sheets/status'
    );
    assert(
      normalizeVercelRequestUrl({
        url: '/api?foo=1',
        headers: { 'x-forwarded-uri': '/api/admin/google-sheets/auth-url' }
      }) === '/api/admin/google-sheets/auth-url?foo=1',
      'Normalizes x-forwarded-uri while preserving query string'
    );
    assert(
      extractSpreadsheetId('https://docs.google.com/spreadsheets/d/1AbCDefGhI_987-xyz/edit#gid=0') === '1AbCDefGhI_987-xyz',
      'Extracts spreadsheet ID from full Google Sheets URL'
    );

    // Comma-separated proxy headers test
    const fakeReq: any = {
      headers: {
        'x-forwarded-host': 'www.opportunityghana.site, internal-proxy.local',
        'x-forwarded-proto': 'https, http'
      },
      get: () => 'www.opportunityghana.site',
      secure: true
    };
    assert(
      getEffectiveGoogleRedirectUri(fakeReq) === 'https://www.opportunityghana.site/api/admin/google-sheets/callback',
      'Computes single canonical redirect URI cleanly from multi-hop proxy headers'
    );

    // 2. Direct Vercel Entry Point tests (must return valid JSON even when unauthenticated)
    const unauthVercelRes = await callVercelHandler({
      url: '/api',
      method: 'GET',
      headers: { 'x-now-route-matches': '1=admin%2Fgoogle-sheets%2Fstatus' }
    });
    assert(unauthVercelRes.statusCode === 401, `Vercel unauthenticated Sheets request returns 401 (got ${unauthVercelRes.statusCode})`);
    const parsedUnauth = JSON.parse(unauthVercelRes.body);
    assert(parsedUnauth.authorized === false && Boolean(parsedUnauth.error), 'Vercel 401 response is valid JSON');

    const callbackJsonRes = await callVercelHandler({
      url: '/api/admin/google-sheets/callback',
      method: 'GET',
      headers: { accept: 'application/json' }
    });
    assert(callbackJsonRes.statusCode === 400, `Callback without code + Accept: application/json returns JSON 400`);
    assert(JSON.parse(callbackJsonRes.body).success === false, 'Callback JSON 400 parses cleanly');

    // 3. Full Google Sheets Router integration tests with mocked Google APIs
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    await saveGoogleSheetsConfig({ isConnected: false, sheetName: 'Email Subscribers' });

    const testApp = express();
    testApp.use(express.json());
    testApp.use(
      '/api/admin/google-sheets',
      createGoogleSheetsRouter({
        verifyAdminMiddleware: (req: any, _res, next) => {
          req.user = { uid: 'admin_test_uid', email: 'kojoasare293@gmail.com', role: 'admin' };
          next();
        }
      })
    );

    const server = testApp.listen(0);
    const addr = server.address() as any;
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    // Track Google API calls made by router
    let batchUpdatePayload: any = null;
    let appendPayload: any = null;
    let addedTabName: string | null = null;
    let createHeaderUrlRange: string | null = null;
    let createHeaderBodyRange: string | null = null;
    let simulateSheetsApiFailure = false;
    let oauthTokenPostCount = 0;
    let oauthRefreshPostCount = 0;
    let lastAuthHeaderSeen = '';
    let rejectOldTokenWith401 = false;
    let simulateInvalidGrant = false;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url.startsWith(baseUrl)) {
        return origFetch(input, init);
      }

      if (url === 'https://oauth2.googleapis.com/token' && init?.method === 'POST') {
        const params = new URLSearchParams(String(init.body || ''));
        const grantType = params.get('grant_type');
        oauthTokenPostCount++;
        if (grantType === 'authorization_code') {
          return new Response(
            JSON.stringify({
              access_token: 'ya29.offline_initial_access_token',
              refresh_token: '1//0g_test_refresh_token_secret',
              expires_in: 3600,
              token_type: 'Bearer',
              scope: 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file'
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (grantType === 'refresh_token') {
          oauthRefreshPostCount++;
          // Simulate brief async delay so concurrent callers hit the mutex
          await new Promise((resolve) => setTimeout(resolve, 40));
          if (simulateInvalidGrant) {
            return new Response(
              JSON.stringify({
                error: 'invalid_grant',
                error_description: 'Token has been expired or revoked.'
              }),
              { status: 400, headers: { 'Content-Type': 'application/json' } }
            );
          }
          // Intentionally omit refresh_token to verify existing refresh_token is preserved
          return new Response(
            JSON.stringify({
              access_token: `ya29.refreshed_access_token_${oauthRefreshPostCount}`,
              expires_in: 3600,
              token_type: 'Bearer'
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
      }

      if (url.includes('oauth2/v2/userinfo')) {
        const auth = new Headers(init?.headers || {}).get('authorization') || '';
        if (auth.includes('bad-token')) {
          return new Response(JSON.stringify({ error: { message: 'Invalid Credentials' } }), { status: 401 });
        }
        return new Response(JSON.stringify({ email: 'kojoasare293@gmail.com' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      if (url.includes('googleapis.com/drive/v3/files')) {
        return new Response(
          JSON.stringify({
            files: [
              { id: 'sheet_id_1', name: 'Opportunity Ghana Subscribers', webViewLink: 'https://docs.google.com/spreadsheets/d/sheet_id_1' }
            ]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url === 'https://sheets.googleapis.com/v4/spreadsheets' && init?.method === 'POST') {
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        return new Response(
          JSON.stringify({
            spreadsheetId: 'created_sheet_1',
            spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/created_sheet_1',
            properties: { title: body?.properties?.title || 'Test Sheet' },
            sheets: [{ properties: { sheetId: 0, title: body?.sheets?.[0]?.properties?.title || 'Email Subscribers' } }]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('sheets.googleapis.com/v4/spreadsheets/created_sheet_1/values/')) {
        if (init?.method === 'PUT') {
          const match = url.match(/\/values\/([^?]+)/);
          createHeaderUrlRange = match ? decodeURIComponent(match[1]) : null;
          const body = init?.body ? JSON.parse(String(init.body)) : {};
          createHeaderBodyRange = body?.range ?? null;
          if (createHeaderUrlRange !== createHeaderBodyRange) {
            return new Response(
              JSON.stringify({
                error: {
                  message: `Request range[${createHeaderUrlRange}] does not match value's range[${createHeaderBodyRange}]`
                }
              }),
              { status: 400 }
            );
          }
          return new Response(JSON.stringify({ updatedRows: 1 }), { status: 200 });
        }
      }

      if (url.includes('sheets.googleapis.com/v4/spreadsheets/created_sheet_1:batchUpdate')) {
        return new Response(JSON.stringify({ spreadsheetId: 'created_sheet_1', replies: [{}] }), { status: 200 });
      }

      if (url.includes('sheets.googleapis.com/v4/spreadsheets/sheet_id_1:batchUpdate')) {
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        if (body?.requests?.[0]?.addSheet?.properties?.title) {
          addedTabName = body.requests[0].addSheet.properties.title;
        }
        return new Response(JSON.stringify({ spreadsheetId: 'sheet_id_1', replies: [{}] }), { status: 200 });
      }

      if (url.includes('sheets.googleapis.com/v4/spreadsheets/sheet_id_1/values:batchUpdate')) {
        if (simulateSheetsApiFailure) {
          return new Response(JSON.stringify({ error: { message: 'Quota exceeded for quota metric' } }), { status: 429 });
        }
        batchUpdatePayload = init?.body ? JSON.parse(String(init.body)) : null;
        return new Response(JSON.stringify({ totalUpdatedRows: 1 }), { status: 200 });
      }

      if (url.includes('/values/') && url.includes(':append')) {
        if (simulateSheetsApiFailure) {
          return new Response(JSON.stringify({ error: { message: 'Permission denied' } }), { status: 403 });
        }
        appendPayload = init?.body ? JSON.parse(String(init.body)) : null;
        return new Response(JSON.stringify({ updates: { updatedRows: 1 } }), { status: 200 });
      }

      if (url.includes('sheets.googleapis.com/v4/spreadsheets/sheet_id_1/values/')) {
        const auth = new Headers(init?.headers || {}).get('authorization') || '';
        lastAuthHeaderSeen = auth;
        if (rejectOldTokenWith401 && auth.includes('ya29.offline_initial_access_token')) {
          return new Response(JSON.stringify({ error: { message: 'Invalid Credentials' } }), { status: 401 });
        }
        if (init?.method === 'PUT') {
          return new Response(JSON.stringify({ updatedRows: 1 }), { status: 200 });
        }
        return new Response(
          JSON.stringify({
            values: [
              GOOGLE_SHEETS_HEADERS,
              ['sub_existing_1', 'existing@ug.edu.gh', 'Active']
            ]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.includes('sheets.googleapis.com/v4/spreadsheets/sheet_id_1')) {
        return new Response(
          JSON.stringify({
            spreadsheetId: 'sheet_id_1',
            properties: { title: 'Opportunity Ghana Subscribers' },
            spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/sheet_id_1',
            sheets: [
              { properties: { sheetId: 0, title: 'Email Subscribers', index: 0 } },
              { properties: { sheetId: 123, title: 'Daily Digest Mirror', index: 1 } }
            ]
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return origFetch(input, init);
    }) as any;

    try {
      // 3a. Status & missing OAuth secret check
      const statusRes = await origFetch(`${baseUrl}/api/admin/google-sheets/status`);
      const statusJson = (await statusRes.json()) as any;
      assert(statusRes.status === 200 && statusJson.success === true, 'GET /status returns valid JSON 200');
      assert(statusJson.hasPopupOAuthClientId === true, 'Popup OAuth Client ID loaded from firebase-applet-config.json');
      assert(statusJson.hasServerOAuthCredentials === false, 'Reports server OAuth secret not configured when env unset');

      const authUrlRes = await origFetch(`${baseUrl}/api/admin/google-sheets/auth-url`);
      const authUrlJson = (await authUrlRes.json()) as any;
      assert(
        authUrlRes.status === 400 && authUrlJson.code === 'missing_oauth_credentials',
        'GET /auth-url returns clean JSON 400 when client secret is missing'
      );

      // 3b. Reject invalid Google token, accept valid Google token
      const badTokenRes = await origFetch(`${baseUrl}/api/admin/google-sheets/connect-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessToken: 'bad-token' })
      });
      assert(badTokenRes.status === 401, 'POST /connect-token rejects invalid Google access token with 401');

      const okTokenRes = await origFetch(`${baseUrl}/api/admin/google-sheets/connect-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessToken: 'valid-ya29-token' })
      });
      const okTokenJson = (await okTokenRes.json()) as any;
      assert(
        okTokenRes.status === 200 && okTokenJson.success === true && okTokenJson.connectedEmail === 'kojoasare293@gmail.com',
        'POST /connect-token saves verified Google account email'
      );

      // 3c. List Drive spreadsheets & inspect tabs
      const listRes = await origFetch(`${baseUrl}/api/admin/google-sheets/spreadsheets`);
      const listJson = (await listRes.json()) as any;
      assert(
        listJson.success === true && listJson.spreadsheets.length === 1 && listJson.spreadsheets[0].id === 'sheet_id_1',
        'GET /spreadsheets lists Google Drive spreadsheets cleanly'
      );

      const tabsRes = await origFetch(
        `${baseUrl}/api/admin/google-sheets/worksheets?spreadsheetId=${encodeURIComponent('https://docs.google.com/spreadsheets/d/sheet_id_1/edit')}`
      );
      const tabsJson = (await tabsRes.json()) as any;
      assert(tabsJson.success === true && tabsJson.sheets.length === 2, 'GET /worksheets returns existing worksheet tabs');

      // 3c-2. Create spreadsheet verifies header PUT URL range matches body range
      const createRes = await origFetch(`${baseUrl}/api/admin/google-sheets/create-spreadsheet`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Opportunity Ghana - Test', sheetName: 'Email Subscribers' })
      });
      const createJson = (await createRes.json()) as any;
      assert(
        createRes.status === 200 &&
          createJson.success === true &&
          createHeaderUrlRange === "'Email Subscribers'!A1:X1" &&
          createHeaderBodyRange === createHeaderUrlRange,
        `POST /create-spreadsheet sends matching header ranges (url=${createHeaderUrlRange}, body=${createHeaderBodyRange})`
      );

      // 3d. Select spreadsheet & auto-create new custom worksheet tab
      const selectRes = await origFetch(`${baseUrl}/api/admin/google-sheets/select-spreadsheet`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ spreadsheetId: 'https://docs.google.com/spreadsheets/d/sheet_id_1/edit', sheetName: 'Activepieces Mirror' })
      });
      const selectJson = (await selectRes.json()) as any;
      assert(
        selectJson.success === true && selectJson.createdTab === true && addedTabName === 'Activepieces Mirror',
        'POST /select-spreadsheet creates missing custom worksheet tab automatically'
      );

      // 3e. Test connection permissions
      const testConnRes = await origFetch(`${baseUrl}/api/admin/google-sheets/test-connection`, { method: 'POST' });
      const testConnJson = (await testConnRes.json()) as any;
      assert(
        testConnJson.success === true && testConnJson.permissionsVerified === true && testConnJson.rowCount === 2,
        'POST /test-connection verifies read access and returns rowCount'
      );

      // 3f. Sync deduplication: seed store with one existing email + one new subscriber
      const alertsMap = alertsStore.getMap();
      const prevMapEntries = Array.from(alertsMap.entries());
      alertsMap.clear();
      alertsMap.set('existing@ug.edu.gh', {
        id: 'sub_existing_1',
        email: 'existing@ug.edu.gh',
        categories: ['Scholarships'],
        regions: ['Greater Accra'],
        frequency: 'daily',
        status: 'active',
        active: true,
        source: 'Homepage',
        consentGiven: true,
        consentTimestamp: '2026-06-01T10:00:00Z',
        unsubscribeToken: 'tok_existing_1234567890abcdef',
        sentOpportunityIds: [],
        alertsCount: 0,
        lastAlertSentAt: null,
        lastAlertTitle: null,
        unsubscribedAt: null,
        createdAt: '2026-06-01T10:00:00Z',
        updatedAt: '2026-06-02T10:00:00Z'
      });
      alertsMap.set('new.student@knust.edu.gh', {
        id: 'sub_new_2',
        email: 'new.student@knust.edu.gh',
        categories: ['Jobs', 'Internships'],
        regions: ['Ashanti'],
        frequency: 'weekly',
        status: 'active',
        active: true,
        source: 'Email Alerts Page',
        consentGiven: true,
        consentTimestamp: '2026-06-03T10:00:00Z',
        unsubscribeToken: 'tok_new_2_1234567890abcdef',
        sentOpportunityIds: [],
        alertsCount: 0,
        lastAlertSentAt: null,
        lastAlertTitle: null,
        unsubscribedAt: null,
        createdAt: '2026-06-03T10:00:00Z',
        updatedAt: '2026-06-03T10:00:00Z'
      });

      try {
        const syncRes = await origFetch(`${baseUrl}/api/admin/google-sheets/sync`, { method: 'POST' });
        const syncJson = (await syncRes.json()) as any;
        assert(
          syncJson.success === true && syncJson.updatedCount === 1 && syncJson.addedCount === 1,
          `POST /sync updated 1 existing row in-place and appended 1 new row (got added=${syncJson.addedCount}, updated=${syncJson.updatedCount})`
        );
        assert(
          Boolean(batchUpdatePayload?.data?.[0]?.range?.includes('!A2:X2')),
          'In-place update targeted row 2 (!A2:X2) instead of duplicating'
        );
        assert(
          appendPayload?.values?.length === 1 && appendPayload.values[0][1] === 'new.student@knust.edu.gh',
          'Append payload contains only the new subscriber'
        );

        // Ensure Google API error during sync surfaces real error (no fake success!)
        simulateSheetsApiFailure = true;
        const failSyncRes = await origFetch(`${baseUrl}/api/admin/google-sheets/sync`, { method: 'POST' });
        const failSyncJson = (await failSyncRes.json()) as any;
        assert(
          failSyncRes.status === 400 && failSyncJson.success === false && Boolean(failSyncJson.error),
          'Google Sheets write error returns structured error JSON instead of fake 200 success'
        );
        simulateSheetsApiFailure = false;
      } finally {
        alertsMap.clear();
        for (const [k, v] of prevMapEntries) alertsMap.set(k, v);
      }

      // 3f-2. Server-side offline OAuth flow, CSRF state verification, concurrent refresh mutex & auto-refresh
      process.env.GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
      process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret-value';

      const offlineAuthRes = await origFetch(`${baseUrl}/api/admin/google-sheets/auth-url`);
      const offlineAuthJson = (await offlineAuthRes.json()) as any;
      const parsedAuthUrl = new URL(offlineAuthJson.authUrl);
      assert(
        offlineAuthRes.status === 200 &&
          parsedAuthUrl.searchParams.get('access_type') === 'offline' &&
          parsedAuthUrl.searchParams.get('prompt') === 'consent' &&
          Boolean(parsedAuthUrl.searchParams.get('state')),
        'GET /auth-url requests access_type=offline, prompt=consent (when no refresh token), and signed state'
      );

      // Tampered/missing state must be rejected before token exchange
      const badStateRes = await origFetch(
        `${baseUrl}/api/admin/google-sheets/callback?code=fake_code&state=tampered.signature&format=json`,
        { headers: { Accept: 'application/json' } }
      );
      assert(
        badStateRes.status === 400 && oauthTokenPostCount === 0,
        'GET /callback rejects tampered OAuth state without exchanging code'
      );

      // Valid signed state exchanges auth code, saves refresh_token, preserves spreadsheet selection
      const validState = parsedAuthUrl.searchParams.get('state') || '';
      const okCallbackRes = await origFetch(
        `${baseUrl}/api/admin/google-sheets/callback?code=valid_auth_code&state=${encodeURIComponent(validState)}&format=json`,
        { headers: { Accept: 'application/json' } }
      );
      const okCallbackJson = (await okCallbackRes.json()) as any;
      assert(
        okCallbackRes.status === 200 && okCallbackJson.success === true && okCallbackJson.hasRefreshToken === true,
        'GET /callback exchanges code server-side and stores offline refresh_token'
      );

      const postCallbackStatus = (await (await origFetch(`${baseUrl}/api/admin/google-sheets/status`)).json()) as any;
      assert(
        postCallbackStatus.autoRefreshReady === true &&
          postCallbackStatus.hasRefreshToken === true &&
          postCallbackStatus.authMode === 'offline_auto_refresh' &&
          postCallbackStatus.spreadsheetId === 'sheet_id_1' &&
          postCallbackStatus.sheetName === 'Activepieces Mirror' &&
          !('tokens' in postCallbackStatus) &&
          !('refresh_token' in postCallbackStatus) &&
          !JSON.stringify(postCallbackStatus).includes('1//0g_test_refresh_token_secret'),
        'GET /status reports autoRefreshReady, preserves spreadsheet/tab, and never leaks tokens'
      );

      // Subsequent auth-url omits forced prompt=consent once refresh_token is already stored
      const secondAuthRes = await origFetch(`${baseUrl}/api/admin/google-sheets/auth-url`);
      const secondAuthJson = (await secondAuthRes.json()) as any;
      const secondAuthUrl = new URL(secondAuthJson.authUrl);
      assert(
        secondAuthUrl.searchParams.get('prompt') === 'select_account' &&
          secondAuthJson.requestedOfflineConsent === false,
        'GET /auth-url does not force prompt=consent once offline refresh_token is already saved'
      );

      // Saving unrelated config fields must not wipe the saved refresh_token
      const beforeMetaSave = await loadGoogleSheetsConfig();
      await saveGoogleSheetsConfig({
        ...beforeMetaSave,
        tokens: { access_token: beforeMetaSave.tokens?.access_token, expiry_date: beforeMetaSave.tokens?.expiry_date },
        lastSyncCount: 42
      });
      const afterMetaSave = getCachedGoogleSheetsConfig();
      assert(
        afterMetaSave.tokens?.refresh_token === '1//0g_test_refresh_token_secret',
        'saveGoogleSheetsConfig preserves stored refresh_token during unrelated updates'
      );

      // Concurrent refresh calls must deduplicate into 1 OAuth token request & preserve refresh_token
      const expiredState = {
        ...afterMetaSave,
        tokens: { ...afterMetaSave.tokens, access_token: 'ya29.expired_1', expiry_date: Date.now() - 5000 }
      };
      await saveGoogleSheetsConfig(expiredState);
      const expiredCfg1 = { ...expiredState, tokens: { ...expiredState.tokens } };
      const expiredCfg2 = { ...expiredState, tokens: { ...expiredState.tokens } };
      const refreshesBefore = oauthRefreshPostCount;
      const [tokA, tokB] = await Promise.all([
        refreshGoogleAccessToken(expiredCfg1),
        refreshGoogleAccessToken(expiredCfg2)
      ]);
      const refreshesMade = oauthRefreshPostCount - refreshesBefore;
      assert(
        refreshesMade === 1 &&
          tokA === tokB &&
          tokA === `ya29.refreshed_access_token_${oauthRefreshPostCount}` &&
          expiredCfg1.tokens?.refresh_token === '1//0g_test_refresh_token_secret' &&
          getCachedGoogleSheetsConfig().tokens?.refresh_token === '1//0g_test_refresh_token_secret',
        `Concurrent refresh deduplicated into 1 request (made=${refreshesMade}) and preserved refresh_token`
      );

      // Simulate old access token rejected with 401 during POST /test-connection -> auto refresh & retry succeeds
      const currentAfterMutex = getCachedGoogleSheetsConfig();
      await saveGoogleSheetsConfig({
        ...currentAfterMutex,
        tokens: {
          ...currentAfterMutex.tokens,
          access_token: 'ya29.offline_initial_access_token',
          expiry_date: Date.now() + 60 * 60 * 1000
        }
      });
      rejectOldTokenWith401 = true;
      const retryTestRes = await origFetch(`${baseUrl}/api/admin/google-sheets/test-connection`, { method: 'POST' });
      const retryTestJson = (await retryTestRes.json()) as any;
      rejectOldTokenWith401 = false;
      assert(
        retryTestRes.status === 200 &&
          retryTestJson.success === true &&
          lastAuthHeaderSeen.includes(`ya29.refreshed_access_token_${oauthRefreshPostCount}`),
        'POST /test-connection automatically refreshes token on 401 and retries successfully'
      );

      // 3f-3. Proactive auto-refresh on GET /status when access token is expired with valid refresh_token
      const preProactive = getCachedGoogleSheetsConfig();
      await saveGoogleSheetsConfig({
        ...preProactive,
        tokens: {
          ...preProactive.tokens,
          access_token: 'ya29.expired_for_status',
          expiry_date: Date.now() - 60_000
        }
      });
      const refreshesBeforeStatus = oauthRefreshPostCount;
      const proactiveStatusRes = await origFetch(`${baseUrl}/api/admin/google-sheets/status`);
      const proactiveStatusJson = (await proactiveStatusRes.json()) as any;
      assert(
        proactiveStatusRes.status === 200 &&
          proactiveStatusJson.connectionState === 'connected' &&
          proactiveStatusJson.isAuthorized === true &&
          proactiveStatusJson.needsReconnect === false &&
          proactiveStatusJson.authError === null &&
          oauthRefreshPostCount === refreshesBeforeStatus + 1,
        'GET /status proactively refreshes expired access token and returns connectionState=connected'
      );

      // 3f-4. invalid_grant marks refreshFailedInvalidGrant without wiping refresh_token or spreadsheetId
      const preInvalidGrant = getCachedGoogleSheetsConfig();
      await saveGoogleSheetsConfig({
        ...preInvalidGrant,
        tokens: {
          ...preInvalidGrant.tokens,
          access_token: 'ya29.expired_invalid_grant',
          expiry_date: Date.now() - 60_000
        }
      });
      simulateInvalidGrant = true;
      const igStatusRes = await origFetch(`${baseUrl}/api/admin/google-sheets/status`);
      const igStatusJson = (await igStatusRes.json()) as any;
      simulateInvalidGrant = false;
      const afterIgCfg = getCachedGoogleSheetsConfig();
      assert(
        igStatusRes.status === 200 &&
          igStatusJson.connectionState === 'reauth_required' &&
          igStatusJson.isAuthorized === false &&
          igStatusJson.needsReconnect === true &&
          Boolean(igStatusJson.authError) &&
          afterIgCfg.refreshFailedInvalidGrant === true &&
          afterIgCfg.tokens?.refresh_token === '1//0g_test_refresh_token_secret' &&
          afterIgCfg.spreadsheetId === 'sheet_id_1',
        'invalid_grant flags reauth_required without wiping refresh_token or spreadsheetId'
      );

      // 3f-5. GET /auth-url forces prompt=consent when refreshFailedInvalidGrant is true
      const reauthUrlRes = await origFetch(`${baseUrl}/api/admin/google-sheets/auth-url`);
      const reauthUrlJson = (await reauthUrlRes.json()) as any;
      const parsedReauthUrl = new URL(reauthUrlJson.authUrl);
      assert(
        reauthUrlRes.status === 200 &&
          parsedReauthUrl.searchParams.get('prompt') === 'consent' &&
          reauthUrlJson.requestedOfflineConsent === true,
        'GET /auth-url forces prompt=consent when refreshFailedInvalidGrant is true'
      );

      // 3f-6. GET /callback clears refreshFailedInvalidGrant & lastAuthError after verified persistence
      const reauthState = parsedReauthUrl.searchParams.get('state') || '';
      const reauthCbRes = await origFetch(
        `${baseUrl}/api/admin/google-sheets/callback?code=renewed_code&state=${encodeURIComponent(reauthState)}&format=json`,
        { headers: { Accept: 'application/json' } }
      );
      const reauthCbJson = (await reauthCbRes.json()) as any;
      const afterReauthCbCfg = getCachedGoogleSheetsConfig();
      assert(
        reauthCbRes.status === 200 &&
          reauthCbJson.success === true &&
          !afterReauthCbCfg.refreshFailedInvalidGrant &&
          !afterReauthCbCfg.lastAuthError,
        'GET /callback clears refreshFailedInvalidGrant and lastAuthError on success'
      );

      // 3f-7. POST /connect-token clears error flags while preserving refresh_token and spreadsheetId
      await saveGoogleSheetsConfig({
        ...afterReauthCbCfg,
        lastAuthError: 'Stale error before connect-token',
        lastAuthErrorAt: new Date().toISOString(),
        refreshFailedInvalidGrant: true
      });
      const ctRes = await origFetch(`${baseUrl}/api/admin/google-sheets/connect-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessToken: 'ya29.fresh_popup_token', expiresIn: 3600 })
      });
      const ctJson = (await ctRes.json()) as any;
      const afterCtCfg = getCachedGoogleSheetsConfig();
      assert(
        ctRes.status === 200 &&
          ctJson.success === true &&
          !afterCtCfg.refreshFailedInvalidGrant &&
          !afterCtCfg.lastAuthError &&
          afterCtCfg.tokens?.refresh_token === '1//0g_test_refresh_token_secret' &&
          afterCtCfg.spreadsheetId === 'sheet_id_1',
        'POST /connect-token clears auth errors and preserves existing refresh_token and spreadsheetId'
      );

      // 3f-8. Expired access token with NO refresh_token reports reauth_required
      delete process.env.GOOGLE_CLIENT_ID;
      delete process.env.GOOGLE_CLIENT_SECRET;
      await saveGoogleSheetsConfig({
        ...afterCtCfg,
        tokens: {
          access_token: 'ya29.expired_popup_only',
          refresh_token: undefined,
          expiry_date: Date.now() - 120_000
        }
      });
      // Simulate a fresh popup-only record on disk without a refresh token
      const rawDiskCfg = JSON.parse(fs.readFileSync(tempConfigPath, 'utf8'));
      delete rawDiskCfg.tokens.refresh_token;
      fs.writeFileSync(tempConfigPath, JSON.stringify(rawDiskCfg, null, 2), 'utf8');
      const noRefreshStatusRes = await origFetch(`${baseUrl}/api/admin/google-sheets/status`);
      const noRefreshStatusJson = (await noRefreshStatusRes.json()) as any;
      assert(
        noRefreshStatusRes.status === 200 &&
          noRefreshStatusJson.connectionState === 'reauth_required' &&
          noRefreshStatusJson.isAuthorized === false &&
          noRefreshStatusJson.needsReconnect === true &&
          noRefreshStatusJson.isConnected === false,
        `GET /status reports reauth_required when popup-only token is expired (got ${noRefreshStatusJson.connectionState})`
      );

      // 3g. Disconnect clears token & state
      const discRes = await origFetch(`${baseUrl}/api/admin/google-sheets/disconnect`, { method: 'POST' });
      const discJson = (await discRes.json()) as any;
      assert(discJson.success === true, 'POST /disconnect returns success');
      const postDiscStatus = (await (await origFetch(`${baseUrl}/api/admin/google-sheets/status`)).json()) as any;
      assert(postDiscStatus.isConnected === false, 'Status reports isConnected=false after disconnect');
    } finally {
      server.close();
    }

    // 4. Client AlertSubscriptionsService handles Vercel plain-text 500 without throwing SyntaxError
    globalThis.fetch = (async () =>
      new Response('A server error has occurred\nFUNCTION_INVOCATION_FAILED', {
        status: 500,
        headers: { 'Content-Type': 'text/plain' }
      })) as any;

    const nonJsonStatus = await AlertSubscriptionsService.getGoogleSheetsStatus(async () => 'fake-id-token');
    assert(
      nonJsonStatus.success === false &&
        nonJsonStatus.isNonJsonResponse === true &&
        nonJsonStatus.error.includes('A server error has occurred'),
      'Client AlertSubscriptionsService parses plain-text 500 cleanly without crashing on Unexpected token A'
    );

    // 5. Verify 24-column row formatter
    const sampleRow = formatSubscriberSheetRow({
      id: 'sub_abc',
      email: 'Test@UG.edu.gh',
      categories: ['Scholarships', 'Jobs'],
      regions: ['Greater Accra'],
      frequency: 'daily',
      status: 'active',
      active: true,
      consentGiven: true,
      unsubscribeToken: '1234567890abcdef1234567890abcdef',
      createdAt: '2026-06-01T00:00:00Z'
    });
    assert(sampleRow.length === 24 && GOOGLE_SHEETS_HEADERS.length === 24, 'Sheet row matches 24-column Activepieces schema');
    assert(sampleRow[1] === 'test@ug.edu.gh' && sampleRow[2] === 'Active' && sampleRow[3] === 'Yes', 'Row columns match expected values');

    console.log('\nALL GOOGLE SHEETS INTEGRATION & VERCEL API TESTS PASSED!');
  } finally {
    globalThis.fetch = origFetch;
    if (origClientId !== undefined) process.env.GOOGLE_CLIENT_ID = origClientId;
    else delete process.env.GOOGLE_CLIENT_ID;
    if (origClientSecret !== undefined) process.env.GOOGLE_CLIENT_SECRET = origClientSecret;
    else delete process.env.GOOGLE_CLIENT_SECRET;

    // Clean up isolated temp config directory without ever touching data/google_sheets_config.json
    if (origConfigPathEnv !== undefined) process.env.GOOGLE_SHEETS_CONFIG_PATH = origConfigPathEnv;
    else delete process.env.GOOGLE_SHEETS_CONFIG_PATH;
    try {
      fs.rmSync(tempConfigDir, { recursive: true, force: true });
    } catch {}
  }
}

runTests().catch((err) => {
  console.error('Fatal Google Sheets integration test failure:', err);
  process.exit(1);
});
