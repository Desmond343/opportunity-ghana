import express from 'express';
import type { RequestHandler } from 'express';
import { requireAdminOrEditor } from './authMiddleware.ts';
import {
  GoogleSheetsHttpError,
  createSignedOAuthState,
  createStructuredSpreadsheet,
  ensureWorksheetTab,
  extractBearerTokenFromReq,
  extractGoogleAccessTokenHeader,
  extractSpreadsheetId,
  fetchGoogleApiWithAuth,
  getCachedGoogleSheetsConfig,
  getEffectiveGoogleRedirectUri,
  getGoogleOAuthCredentials,
  getGoogleTokenHealth,
  getRequestBaseUrlFromReq,
  getSpreadsheetMetadata,
  listUserSpreadsheets,
  loadGoogleSheetsConfig,
  refreshGoogleAccessToken,
  saveGoogleSheetsConfig,
  syncSubscribersToSheet,
  verifySignedOAuthState
} from './googleSheetsService.ts';

export interface GoogleSheetsRouterOptions {
  verifyAdminMiddleware?: RequestHandler;
}

function handleRouterError(res: express.Response, err: any, fallbackMessage: string) {
  if (err instanceof GoogleSheetsHttpError) {
    return res.status(err.status).json({
      success: false,
      code: err.code,
      error: err.message,
      ...(err.details ? { details: err.details } : {})
    });
  }
  const status = typeof err?.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 500;
  return res.status(status).json({
    success: false,
    code: err?.code || 'google_sheets_error',
    error: err?.message || fallbackMessage
  });
}

export function createGoogleSheetsRouter(options: GoogleSheetsRouterOptions = {}): express.Router {
  const router = express.Router();
  const verifyAdmin: RequestHandler = options.verifyAdminMiddleware || requireAdminOrEditor;

  // Ensure JSON Content-Type header for non-redirect routes
  router.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  // 1. GET /api/admin/google-sheets/status
  router.get('/status', verifyAdmin, async (req, res) => {
    try {
      const authToken = extractBearerTokenFromReq(req);
      const overrideToken = extractGoogleAccessTokenHeader(req);
      let cfg = await loadGoogleSheetsConfig(authToken);
      const creds = getGoogleOAuthCredentials(cfg);
      const redirectUri = getEffectiveGoogleRedirectUri(req);
      const hasServerOAuthCredentials = Boolean(creds.clientId && creds.clientSecret);

      // If connected with an expired/expiring access token and a valid refresh token, proactively renew it now
      const initialHealth = getGoogleTokenHealth(cfg);
      if (
        cfg.isConnected &&
        hasServerOAuthCredentials &&
        initialHealth.hasRefreshToken &&
        !cfg.refreshFailedInvalidGrant &&
        (initialHealth.tokenStatus === 'expired' || initialHealth.tokenStatus === 'expiring_soon')
      ) {
        await refreshGoogleAccessToken(cfg, authToken).catch(() => null);
        cfg = getCachedGoogleSheetsConfig();
      }

      const hasTokenConfig = Boolean(
        cfg.isConnected &&
          (cfg.tokens?.access_token || cfg.tokens?.refresh_token || overrideToken)
      );
      const tokenHealth = getGoogleTokenHealth(cfg);
      const autoRefreshReady = Boolean(
        hasTokenConfig &&
          tokenHealth.hasRefreshToken &&
          hasServerOAuthCredentials &&
          !cfg.refreshFailedInvalidGrant
      );

      let connectionState = tokenHealth.connectionState;
      let isAuthorized = tokenHealth.isAuthorized;
      let needsReconnect = tokenHealth.needsReconnect;
      let authError: string | null = cfg.lastAuthError || null;

      // Treat an override header token as temporarily authorized if server tokens expired
      if (overrideToken && connectionState === 'reauth_required') {
        connectionState = 'connected';
        isAuthorized = true;
        needsReconnect = false;
      }

      // If a refresh token exists but server OAuth credentials are missing, it cannot auto-refresh
      if (
        hasTokenConfig &&
        !hasServerOAuthCredentials &&
        tokenHealth.tokenStatus === 'expired'
      ) {
        connectionState = 'reauth_required';
        isAuthorized = false;
        needsReconnect = true;
        authError =
          authError ||
          'Google authorization expired. Please click "Connect Google Sheets" to reconnect.';
      } else if (connectionState === 'reauth_required' && !authError) {
        authError =
          'Google authorization expired. Please click "Connect Google Sheets" to reconnect.';
      } else if (connectionState === 'connected') {
        authError = null;
      }

      const isConnected = Boolean(hasTokenConfig && isAuthorized);

      const authMode: 'offline_auto_refresh' | 'popup_short_lived' | 'disconnected' = !hasTokenConfig
        ? 'disconnected'
        : autoRefreshReady
          ? 'offline_auto_refresh'
          : 'popup_short_lived';

      return res.json({
        success: true,
        isConnected,
        connectionState,
        isAuthorized,
        needsReconnect,
        authError,
        lastAuthErrorAt: cfg.lastAuthErrorAt || null,
        hasActiveConfiguration: Boolean(cfg.spreadsheetId || cfg.connectedEmail),
        connectedEmail: cfg.connectedEmail || '',
        connectedAt: cfg.connectedAt || null,
        spreadsheetId: cfg.spreadsheetId || '',
        spreadsheetName: cfg.spreadsheetName || '',
        sheetName: cfg.sheetName || 'Email Subscribers',
        spreadsheetUrl:
          cfg.spreadsheetUrl ||
          (cfg.spreadsheetId ? `https://docs.google.com/spreadsheets/d/${cfg.spreadsheetId}` : ''),
        lastSyncAt: cfg.lastSyncAt || null,
        lastSyncCount: cfg.lastSyncCount || 0,
        lastSyncStatus: cfg.lastSyncStatus || 'idle',
        lastSyncError: cfg.lastSyncError || null,
        hasCredentials: hasServerOAuthCredentials,
        hasServerOAuthCredentials,
        hasPopupOAuthClientId: Boolean(creds.clientId),
        hasRefreshToken: tokenHealth.hasRefreshToken,
        autoRefreshReady,
        tokenExpiresAt: tokenHealth.tokenExpiresAt,
        tokenStatus: tokenHealth.tokenStatus,
        authMode,
        clientIdConfigured: Boolean(creds.clientId),
        clientSecretConfigured: Boolean(creds.clientSecret),
        clientIdMasked: creds.clientId ? `${creds.clientId.slice(0, 8)}...${creds.clientId.slice(-8)}` : '',
        redirectUri
      });
    } catch (err: any) {
      console.error('[GoogleSheets Router] /status error:', err);
      return handleRouterError(res, err, 'Failed to retrieve Google Sheets status.');
    }
  });

  // 2. GET /api/admin/google-sheets/auth-url
  router.get('/auth-url', verifyAdmin, async (req, res) => {
    try {
      const authToken = extractBearerTokenFromReq(req);
      const cfg = await loadGoogleSheetsConfig(authToken);
      const creds = getGoogleOAuthCredentials(cfg);
      const redirectUri = getEffectiveGoogleRedirectUri(req);

      if (!creds.clientId || !creds.clientSecret) {
        return res.status(400).json({
          success: false,
          code: 'missing_oauth_credentials',
          error: 'Google OAuth server credentials (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET) are not configured.',
          details:
            'Configure GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in your deployment environment variables (with Authorized Redirect URI set to ' +
            redirectUri +
            '), or sign in via the Google Sheets popup prompt.',
          redirectUri
        });
      }

      const state = createSignedOAuthState((req as any).user?.uid || 'admin', cfg);
      const needsRefreshToken =
        !cfg.tokens?.refresh_token ||
        Boolean(cfg.refreshFailedInvalidGrant) ||
        req.query.forceConsent === 'true';

      const scopes = [
        'https://www.googleapis.com/auth/spreadsheets',
        'https://www.googleapis.com/auth/drive.file',
        'https://www.googleapis.com/auth/userinfo.email'
      ].join(' ');

      const promptParam = needsRefreshToken ? '&prompt=consent' : '&prompt=select_account';
      const authUrl =
        `https://accounts.google.com/o/oauth2/v2/auth?` +
        `client_id=${encodeURIComponent(creds.clientId)}&` +
        `redirect_uri=${encodeURIComponent(redirectUri)}&` +
        `response_type=code&` +
        `scope=${encodeURIComponent(scopes)}&` +
        `access_type=offline&` +
        `include_granted_scopes=true` +
        `${promptParam}&` +
        `state=${encodeURIComponent(state)}`;

      if (req.query.direct === 'true') {
        return res.redirect(authUrl);
      }

      return res.json({
        success: true,
        authUrl,
        redirectUri,
        requestedOfflineConsent: needsRefreshToken
      });
    } catch (err: any) {
      console.error('[GoogleSheets Router] /auth-url error:', err);
      return handleRouterError(res, err, 'Failed to generate Google OAuth authorization URL.');
    }
  });

  // 3. GET /api/admin/google-sheets/callback
  router.get('/callback', async (req, res) => {
    const { code, error } = req.query;
    const wantsJson =
      req.query.format === 'json' ||
      Boolean(
        req.headers.accept &&
          req.headers.accept.includes('application/json') &&
          !req.headers.accept.includes('text/html')
      );

    if (error) {
      console.warn('[GoogleSheets OAuth Callback] Google returned error:', error);
      if (wantsJson) {
        return res.status(400).json({ success: false, error: String(error) });
      }
      return res.redirect(`/admin/subscribers?sheets_error=${encodeURIComponent(String(error))}`);
    }

    if (!code || typeof code !== 'string') {
      if (wantsJson) {
        return res.status(400).json({ success: false, error: 'Missing authorization code.' });
      }
      return res.redirect('/admin/subscribers?sheets_error=missing_authorization_code');
    }

    try {
      const cfg = await loadGoogleSheetsConfig();
      const stateCheck = verifySignedOAuthState(
        typeof req.query.state === 'string' ? req.query.state : undefined,
        cfg
      );
      if (!stateCheck.valid) {
        const msg = 'Invalid or expired OAuth state. Please start the Google Sheets connection again.';
        console.warn('[GoogleSheets Callback] State check failed:', stateCheck.reason);
        if (wantsJson) {
          return res.status(400).json({ success: false, code: stateCheck.reason || 'invalid_state', error: msg });
        }
        return res.redirect(`/admin/subscribers?sheets_error=${encodeURIComponent(msg)}`);
      }

      const creds = getGoogleOAuthCredentials(cfg);
      const redirectUri = getEffectiveGoogleRedirectUri(req);

      if (!creds.clientId || !creds.clientSecret) {
        if (wantsJson) {
          return res.status(400).json({
            success: false,
            error: 'Missing server OAuth credentials (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).'
          });
        }
        return res.redirect('/admin/subscribers?sheets_error=missing_server_credentials');
      }

      const tokenParams = new URLSearchParams({
        code,
        client_id: creds.clientId,
        client_secret: creds.clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code'
      });

      const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: tokenParams.toString(),
        signal: AbortSignal.timeout(10000)
      });

      if (!tokenResp.ok) {
        const errBody = await tokenResp.text().catch(() => '');
        let cleanErr = errBody.replace(/[\r\n]+/g, ' ').trim().slice(0, 160);
        try {
          const parsed = JSON.parse(errBody);
          if (parsed?.error_description || parsed?.error) {
            cleanErr = parsed.error_description || parsed.error;
          }
        } catch {}
        console.error('[GoogleSheets Callback] Token exchange failed:', cleanErr);
        const msg = `Token exchange failed: ${cleanErr}`;
        if (wantsJson) {
          return res.status(400).json({ success: false, error: msg });
        }
        return res.redirect(`/admin/subscribers?sheets_error=${encodeURIComponent(msg)}`);
      }

      const tokenData = (await tokenResp.json()) as any;
      const expiryDate = Date.now() + (Number(tokenData.expires_in) || 3600) * 1000;

      let connectedEmail = '';
      try {
        const userResp = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
          headers: { Authorization: `Bearer ${tokenData.access_token}` },
          signal: AbortSignal.timeout(5000)
        });
        if (userResp.ok) {
          const userData = (await userResp.json()) as any;
          connectedEmail = userData.email || '';
        }
      } catch (uErr: any) {
        console.warn('[GoogleSheets Callback] Could not fetch user email:', uErr?.message || uErr);
      }

      const savedRefreshToken = tokenData.refresh_token || cfg.tokens?.refresh_token || '';
      const persistence = await saveGoogleSheetsConfig({
        ...cfg,
        isConnected: true,
        connectedEmail: connectedEmail || cfg.connectedEmail || 'Google Administrator',
        connectedAt: cfg.connectedAt || new Date().toISOString(),
        tokens: {
          access_token: tokenData.access_token,
          refresh_token: savedRefreshToken,
          expiry_date: expiryDate,
          token_type: tokenData.token_type || 'Bearer',
          scope: tokenData.scope || cfg.tokens?.scope || ''
        },
        lastSyncError: null,
        lastAuthError: null,
        lastAuthErrorAt: null,
        refreshFailedInvalidGrant: false
      });

      if (!persistence.firestoreSynced && !persistence.diskSynced) {
        const msg =
          persistence.error ||
          'Google authorized successfully, but credentials could not be saved to server storage. Check Firebase Admin credentials.';
        console.error('[GoogleSheets Callback] Persistence failed:', msg);
        if (wantsJson) {
          return res.status(500).json({ success: false, code: 'persistence_failed', error: msg, persistence });
        }
        return res.redirect(`/admin/subscribers?sheets_error=${encodeURIComponent(msg)}`);
      }

      console.info(`[GoogleSheets] Successfully connected Google account: ${connectedEmail} (offlineRefresh=${Boolean(savedRefreshToken)})`);
      if (wantsJson) {
        return res.json({
          success: true,
          connectedEmail: connectedEmail || 'Google Administrator',
          hasRefreshToken: Boolean(savedRefreshToken),
          persistence
        });
      }
      return res.redirect('/admin/subscribers?sheets_connected=true');
    } catch (err: any) {
      console.error('[GoogleSheets Callback] Error handling callback:', err);
      if (wantsJson) {
        return res.status(500).json({ success: false, error: err?.message || 'Authorization error' });
      }
      return res.redirect(
        `/admin/subscribers?sheets_error=${encodeURIComponent(err?.message || 'Authorization error')}`
      );
    }
  });

  // 4. POST /api/admin/google-sheets/connect-token
  router.post('/connect-token', verifyAdmin, async (req, res) => {
    try {
      const authToken = extractBearerTokenFromReq(req);
      const { accessToken, refreshToken, email } = req.body || {};
      if (!accessToken || typeof accessToken !== 'string' || !accessToken.trim()) {
        return res.status(400).json({ success: false, error: 'A valid Google OAuth access token is required.' });
      }

      const cleanToken = accessToken.trim();
      let verifiedEmail = typeof email === 'string' ? email.trim() : '';

      try {
        const userResp = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
          headers: { Authorization: `Bearer ${cleanToken}` },
          signal: AbortSignal.timeout(6000)
        });
        if (userResp.status === 401) {
          return res.status(401).json({
            success: false,
            code: 'invalid_google_token',
            error: 'The provided Google OAuth token is invalid or expired. Please authorize again.'
          });
        }
        if (userResp.ok) {
          const uData = (await userResp.json()) as any;
          verifiedEmail = uData.email || verifiedEmail;
        }
      } catch (verifyErr: any) {
        console.warn('[GoogleSheets] Google userinfo check notice:', verifyErr?.message || verifyErr);
      }

      const cfg = await loadGoogleSheetsConfig(authToken);
      const connectedAt = new Date().toISOString();
      const updatedConfig = {
        ...cfg,
        isConnected: true,
        connectedEmail: verifiedEmail || cfg.connectedEmail || 'Google Administrator',
        connectedAt,
        tokens: {
          access_token: cleanToken,
          refresh_token:
            (typeof refreshToken === 'string' && refreshToken.trim()) || cfg.tokens?.refresh_token || '',
          expiry_date: Date.now() + 3500 * 1000,
          token_type: 'Bearer'
        },
        lastSyncStatus: 'idle' as const,
        lastSyncError: null,
        lastAuthError: null,
        lastAuthErrorAt: null,
        refreshFailedInvalidGrant: false
      };

      const persistence = await saveGoogleSheetsConfig(updatedConfig, authToken);

      return res.json({
        success: true,
        message: 'Google Sheets successfully connected!',
        connectedEmail: updatedConfig.connectedEmail,
        connectedAt,
        persistence
      });
    } catch (err: any) {
      console.error('[GoogleSheets Router] /connect-token error:', err);
      return handleRouterError(res, err, 'Failed to connect Google Sheets token.');
    }
  });

  // 5. POST /api/admin/google-sheets/config
  router.post('/config', verifyAdmin, async (req, res) => {
    try {
      const authToken = extractBearerTokenFromReq(req);
      const { clientId, clientSecret } = req.body || {};
      const cfg = await loadGoogleSheetsConfig(authToken);
      const cleanId = typeof clientId === 'string' ? clientId.trim() : '';
      const cleanSecret = typeof clientSecret === 'string' ? clientSecret.trim() : '';

      const updatedConfig = {
        ...cfg,
        customCredentials: {
          clientId: cleanId,
          clientSecret: cleanSecret
        }
      };

      const persistence = await saveGoogleSheetsConfig(updatedConfig, authToken);
      return res.json({
        success: true,
        message: 'Google OAuth credentials saved successfully.',
        hasCredentials: Boolean(cleanId && cleanSecret),
        persistence
      });
    } catch (err: any) {
      return handleRouterError(res, err, 'Failed to save Google OAuth configuration.');
    }
  });

  // 6. GET /api/admin/google-sheets/spreadsheets
  router.get('/spreadsheets', verifyAdmin, async (req, res) => {
    try {
      const authToken = extractBearerTokenFromReq(req);
      const overrideAccessToken = extractGoogleAccessTokenHeader(req);
      const cfg = await loadGoogleSheetsConfig(authToken);
      const result = await listUserSpreadsheets(cfg, { overrideAccessToken, authToken });
      return res.json({
        success: true,
        ...result
      });
    } catch (err: any) {
      console.error('[GoogleSheets Router] /spreadsheets error:', err);
      return handleRouterError(res, err, 'Failed to list Google Spreadsheets.');
    }
  });

  // 7. GET /api/admin/google-sheets/worksheets
  router.get('/worksheets', verifyAdmin, async (req, res) => {
    try {
      const authToken = extractBearerTokenFromReq(req);
      const overrideAccessToken = extractGoogleAccessTokenHeader(req);
      const cfg = await loadGoogleSheetsConfig(authToken);
      const rawId = typeof req.query.spreadsheetId === 'string' ? req.query.spreadsheetId.trim() : '';
      const targetId = extractSpreadsheetId(rawId || cfg.spreadsheetId || '');

      if (!targetId) {
        return res.status(400).json({
          success: false,
          error: 'Spreadsheet ID or URL is required to inspect worksheet tabs.'
        });
      }

      const meta = await getSpreadsheetMetadata(targetId, cfg, { overrideAccessToken, authToken });
      return res.json({
        success: true,
        ...meta
      });
    } catch (err: any) {
      console.error('[GoogleSheets Router] /worksheets error:', err);
      return handleRouterError(res, err, 'Failed to load worksheet tabs.');
    }
  });

  // 8. POST /api/admin/google-sheets/create-spreadsheet
  router.post('/create-spreadsheet', verifyAdmin, async (req, res) => {
    try {
      const authToken = extractBearerTokenFromReq(req);
      const overrideAccessToken = extractGoogleAccessTokenHeader(req);
      const cfg = await loadGoogleSheetsConfig(authToken);
      const customTitle = (req.body?.title || 'Opportunity Ghana - Email Subscribers').trim();
      const customTab = (req.body?.sheetName || 'Email Subscribers').trim();

      const created = await createStructuredSpreadsheet(customTitle, customTab, cfg, {
        overrideAccessToken,
        authToken
      });

      const persistence = await saveGoogleSheetsConfig(
        {
          ...cfg,
          isConnected: true,
          spreadsheetId: created.spreadsheetId,
          spreadsheetName: created.spreadsheetName,
          sheetName: created.sheetName,
          spreadsheetUrl: created.spreadsheetUrl
        },
        authToken
      );

      return res.json({
        success: true,
        message: `Spreadsheet "${created.spreadsheetName}" created successfully!`,
        ...created,
        persistence
      });
    } catch (err: any) {
      console.error('[GoogleSheets Router] /create-spreadsheet error:', err);
      return handleRouterError(res, err, 'Could not create spreadsheet.');
    }
  });

  // 9. POST /api/admin/google-sheets/select-spreadsheet
  router.post('/select-spreadsheet', verifyAdmin, async (req, res) => {
    try {
      const authToken = extractBearerTokenFromReq(req);
      const overrideAccessToken = extractGoogleAccessTokenHeader(req);
      const cfg = await loadGoogleSheetsConfig(authToken);

      const rawIdOrUrl = (req.body?.spreadsheetId || '').trim();
      const customSheetName = (req.body?.sheetName || '').trim();

      if (!rawIdOrUrl) {
        return res.status(400).json({ success: false, error: 'Spreadsheet ID or URL is required.' });
      }

      const spreadsheetId = extractSpreadsheetId(rawIdOrUrl);
      const tabResult = await ensureWorksheetTab(spreadsheetId, customSheetName || undefined, cfg, {
        overrideAccessToken,
        authToken
      });

      const persistence = await saveGoogleSheetsConfig(
        {
          ...cfg,
          isConnected: true,
          spreadsheetId,
          spreadsheetName: tabResult.spreadsheetName,
          sheetName: tabResult.sheetName,
          spreadsheetUrl: tabResult.spreadsheetUrl
        },
        authToken
      );

      return res.json({
        success: true,
        message: tabResult.createdTab
          ? `Connected to "${tabResult.spreadsheetName}" and created worksheet tab "${tabResult.sheetName}".`
          : `Connected to "${tabResult.spreadsheetName}" (tab: "${tabResult.sheetName}").`,
        spreadsheetId,
        spreadsheetName: tabResult.spreadsheetName,
        sheetName: tabResult.sheetName,
        spreadsheetUrl: tabResult.spreadsheetUrl,
        availableSheets: tabResult.availableSheets,
        createdTab: tabResult.createdTab,
        persistence
      });
    } catch (err: any) {
      console.error('[GoogleSheets Router] /select-spreadsheet error:', err);
      return handleRouterError(res, err, 'Could not link spreadsheet.');
    }
  });

  // 10. POST /api/admin/google-sheets/test-connection
  router.post('/test-connection', verifyAdmin, async (req, res) => {
    try {
      const authToken = extractBearerTokenFromReq(req);
      const overrideAccessToken = extractGoogleAccessTokenHeader(req);
      const cfg = await loadGoogleSheetsConfig(authToken);

      if (!cfg.spreadsheetId) {
        return res.status(400).json({
          success: false,
          error: 'No spreadsheet selected. Please select or create a destination spreadsheet first.'
        });
      }

      const meta = await getSpreadsheetMetadata(cfg.spreadsheetId, cfg, { overrideAccessToken, authToken });
      const sheetName = cfg.sheetName || meta.sheets[0]?.title || 'Email Subscribers';
      const escapedTab = `'${sheetName.replace(/'/g, "''")}'`;

      const valResp = await fetchGoogleApiWithAuth(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cfg.spreadsheetId)}/values/${encodeURIComponent(`${escapedTab}!A:B`)}`,
        { method: 'GET', signal: AbortSignal.timeout(8000) },
        cfg,
        { overrideAccessToken, authToken }
      );

      if (!valResp.ok) {
        const errText = await valResp.text().catch(() => '');
        return res.status(400).json({
          success: false,
          error: `Connected to "${meta.spreadsheetName}", but could not read worksheet tab "${sheetName}": ${errText.slice(0, 120)}`
        });
      }

      const valData = (await valResp.json()) as any;
      const rowCount = Array.isArray(valData.values) ? valData.values.length : 0;

      return res.json({
        success: true,
        message: `Connection verified! Successfully connected to "${meta.spreadsheetName}" (tab: "${sheetName}").`,
        spreadsheetTitle: meta.spreadsheetName,
        sheetName,
        availableSheets: meta.sheets.map((s) => s.title),
        rowCount,
        connectedEmail: cfg.connectedEmail || 'Google Administrator',
        permissionsVerified: true
      });
    } catch (err: any) {
      console.error('[GoogleSheets Router] /test-connection error:', err);
      return handleRouterError(res, err, 'Connection test failed.');
    }
  });

  // 11. POST /api/admin/google-sheets/sync
  router.post('/sync', verifyAdmin, async (req, res) => {
    const authToken = extractBearerTokenFromReq(req);
    const overrideAccessToken = extractGoogleAccessTokenHeader(req);
    const baseUrl = getRequestBaseUrlFromReq(req);
    const cfg = await loadGoogleSheetsConfig(authToken);

    if (!cfg.spreadsheetId) {
      return res.status(400).json({
        success: false,
        code: 'missing_spreadsheet',
        error: 'No spreadsheet selected. Please create or select a destination spreadsheet first.'
      });
    }

    try {
      const result = await syncSubscribersToSheet(cfg, { overrideAccessToken, authToken, baseUrl });
      return res.json({
        success: true,
        message: `Synchronized ${result.totalSubscribers} subscriber records to Google Sheet (${result.addedCount} added, ${result.updatedCount} updated in-place).`,
        ...result
      });
    } catch (err: any) {
      console.error('[GoogleSheets Router] /sync error:', err);
      const latestCfg = getCachedGoogleSheetsConfig();
      await saveGoogleSheetsConfig(
        {
          ...cfg,
          tokens: latestCfg.tokens || cfg.tokens,
          lastSyncStatus: 'failed',
          lastSyncError: err?.message || 'Synchronization failed',
          lastSyncAt: new Date().toISOString()
        },
        authToken
      ).catch(() => {});
      return handleRouterError(res, err, 'Synchronization failed.');
    }
  });

  // 12. POST /api/admin/google-sheets/disconnect
  router.post('/disconnect', verifyAdmin, async (req, res) => {
    try {
      const authToken = extractBearerTokenFromReq(req);
      const cfg = await loadGoogleSheetsConfig(authToken);
      const persistence = await saveGoogleSheetsConfig(
        {
          ...cfg,
          isConnected: false,
          connectedEmail: '',
          connectedAt: null,
          tokens: null,
          lastSyncStatus: 'idle',
          lastSyncError: null,
          lastAuthError: null,
          lastAuthErrorAt: null,
          refreshFailedInvalidGrant: false
        },
        authToken
      );
      return res.json({
        success: true,
        message: 'Google Sheets disconnected safely.',
        persistence
      });
    } catch (err: any) {
      return handleRouterError(res, err, 'Failed to disconnect Google Sheets.');
    }
  });

  // Fallback JSON 404 for unknown /api/admin/google-sheets/* paths
  router.use((req, res) => {
    return res.status(404).json({
      success: false,
      code: 'not_found',
      error: `Unknown Google Sheets endpoint: ${req.method} ${req.originalUrl || req.url}`
    });
  });

  // Router-level JSON error guard
  router.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) return next(err);
    return handleRouterError(res, err, 'Unexpected Google Sheets server error.');
  });

  return router;
}

export const googleSheetsRouter = createGoogleSheetsRouter();
