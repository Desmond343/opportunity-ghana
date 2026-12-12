import fs from 'fs';
import path from 'path';
import http from 'node:http';
import express from 'express';
import { createGoogleSheetsRouter } from '../../../server/googleSheetsRouter';
import {
  GOOGLE_SHEETS_HEADERS,
  extractSpreadsheetId,
  formatSubscriberSheetRow,
  getEffectiveGoogleRedirectUri,
  saveGoogleSheetsConfig
} from '../../../server/googleSheetsService';
import { alertsStore } from '../../../server/alertsStore';
import { normalizeVercelRequestUrl } from '../../../server/vercelApiHandler';
import vercelIndexHandler from '../../../api/index';
import { AlertSubscriptionsService } from '../alertSubscriptionsService';

function assert(condition: boolean, message: string) {
  if (!condition) {
    console.error(`FAIL: ${message}`);
    process.exit(1);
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

  const configPath = path.resolve(process.cwd(), 'data', 'google_sheets_config.json');
  const hadConfigFile = fs.existsSync(configPath);
  const previousConfigRaw = hadConfigFile ? fs.readFileSync(configPath, 'utf8') : null;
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
    let simulateSheetsApiFailure = false;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url.startsWith(baseUrl)) {
        return origFetch(input, init);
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

    // Restore original local google_sheets_config.json state
    if (hadConfigFile && previousConfigRaw !== null) {
      fs.writeFileSync(configPath, previousConfigRaw, 'utf8');
    } else if (fs.existsSync(configPath)) {
      fs.unlinkSync(configPath);
    }
  }
}

runTests().catch((err) => {
  console.error('Fatal Google Sheets integration test failure:', err);
  process.exit(1);
});
