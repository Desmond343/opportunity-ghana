/**
 * Reference Cloudflare Worker implementation for `opportunity-ghana-uploads`.
 * NOT YET DEPLOYED — review bindings, set secrets/vars, and deploy via Wrangler when ready.
 *
 * Connected R2 Bindings:
 * - PUBLIC_MEDIA  -> og-public-media     (profile pictures & approved/admin opportunity images)
 * - PENDING_MEDIA -> og-pending-uploads  (private user-submitted opportunity images awaiting review)
 *
 * Required Environment Vars (wrangler.toml [vars] or dashboard):
 * - FIREBASE_PROJECT_ID   = "opportunity-ghana"
 * - PUBLIC_MEDIA_BASE_URL = "https://<your-r2-custom-domain-or-pub-url>"
 * - ALLOWED_ORIGINS       = "https://www.opportunityghana.site,https://opportunityghana.site,http://localhost:3000"
 */

export interface Env {
  PUBLIC_MEDIA: R2Bucket;
  PENDING_MEDIA: R2Bucket;
  FIREBASE_PROJECT_ID: string;
  PUBLIC_MEDIA_BASE_URL: string;
  ALLOWED_ORIGINS?: string;
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  role: 'admin' | 'editor' | 'user';
}

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const SAFE_SEGMENT_RE = /^[a-zA-Z0-9_-]{1,120}$/;
const ALLOWED_ADMIN_ENTITIES = new Set(['opportunities', 'resources', 'skills', 'public', 'stories']);

let jwksCache: { keys: JsonWebKey[]; expiresAt: number } | null = null;

function buildCorsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('Origin') || '';
  const allowlist = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const allowOrigin = allowlist.length === 0 ? origin : (allowlist.includes(origin) ? origin : allowlist[0]);
  return {
    'Access-Control-Allow-Origin': allowOrigin || '',
    'Access-Control-Allow-Methods': 'POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  };
}

function jsonResponse(body: unknown, status: number, corsHeaders: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}

function base64UrlToUint8Array(input: string): Uint8Array {
  const pad = '='.repeat((4 - (input.length % 4)) % 4);
  const b64 = (input + pad).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function getFirebaseJwks(): Promise<JsonWebKey[]> {
  if (jwksCache && Date.now() < jwksCache.expiresAt) return jwksCache.keys;
  const resp = await fetch(JWKS_URL);
  if (!resp.ok) throw new Error('Failed to fetch Firebase public keys.');
  const data = (await resp.json()) as { keys: JsonWebKey[] };
  const cacheControl = resp.headers.get('Cache-Control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const ttlMs = (maxAgeMatch ? Number(maxAgeMatch[1]) : 3600) * 1000;
  jwksCache = { keys: data.keys || [], expiresAt: Date.now() + ttlMs };
  return jwksCache.keys;
}

async function verifyFirebaseIdToken(token: string, projectId: string): Promise<VerifiedFirebaseUser | null> {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    const header = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(parts[0]))) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(new TextDecoder().decode(base64UrlToUint8Array(parts[1]))) as Record<string, any>;

    if (header.alg !== 'RS256' || !header.kid) return null;

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) return null;
    if (payload.aud !== projectId) return null;
    if (!payload.sub || typeof payload.sub !== 'string') return null;
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 60) return null;

    const keys = await getFirebaseJwks();
    const jwk = keys.find((k) => (k as any).kid === header.kid);
    if (!jwk) return null;

    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const signedData = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const signature = base64UrlToUint8Array(parts[2]);
    const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', cryptoKey, signature, signedData);
    if (!valid) return null;

    // Primary check: Firebase custom claims
    let role: VerifiedFirebaseUser['role'] = 'user';
    if (payload.admin === true || payload.role === 'admin') {
      role = 'admin';
    } else if (payload.editor === true || payload.role === 'editor') {
      role = 'editor';
    } else {
      // Optional parity fallback matching Opportunity Ghana's Express authMiddleware:
      // check Firestore /users/{uid}.role using the caller's verified ID token
      try {
        const fsResp = await fetch(
          `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/users/${encodeURIComponent(payload.sub)}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (fsResp.ok) {
          const fsDoc = (await fsResp.json()) as any;
          const docRole = fsDoc?.fields?.role?.stringValue;
          if (docRole === 'admin' || docRole === 'editor') {
            role = docRole;
          }
        }
      } catch {
        // Fail closed as standard 'user'
      }
    }

    return {
      uid: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : '',
      role
    };
  } catch {
    return null;
  }
}

function detectImageFormat(bytes: Uint8Array): { ext: 'jpg' | 'png' | 'webp'; mime: string } | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  if (
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }
  const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const webp = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  if (riff === 'RIFF' && webp === 'WEBP') {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

function isSafeKey(key: string): boolean {
  if (!key || key.length > 512) return false;
  if (key.startsWith('/') || key.includes('..') || key.includes('\\') || key.includes('//')) return false;
  return /^[a-zA-Z0-9._/-]+$/.test(key);
}

function publicUrlFor(env: Env, key: string): string {
  const base = (env.PUBLIC_MEDIA_BASE_URL || '').replace(/\/+$/, '');
  return `${base}/${key}`;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const cors = buildCorsHeaders(request, env);
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    const url = new URL(request.url);
    const pathname = url.pathname;

    // Require valid Firebase Bearer ID token on all upload/approve/delete endpoints
    const authHeader = request.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) {
      return jsonResponse({ success: false, error: 'Authorization Bearer token required.' }, 401, cors);
    }
    const token = authHeader.slice(7).trim();
    const user = await verifyFirebaseIdToken(token, env.FIREBASE_PROJECT_ID || 'opportunity-ghana');
    if (!user) {
      return jsonResponse({ success: false, error: 'Invalid or expired Firebase authentication token.' }, 401, cors);
    }

    const isAdminOrEditor = user.role === 'admin' || user.role === 'editor';

    // 1. POST /upload/profile  (PUBLIC_MEDIA -> profiles/{uid}/{ts}_{uuid}.{ext})
    if (request.method === 'POST' && pathname === '/upload/profile') {
      const formData = await request.formData();
      const file = formData.get('file');
      if (!(file instanceof File)) {
        return jsonResponse({ success: false, error: 'Image file is required.' }, 400, cors);
      }
      if (file.size <= 0 || file.size > MAX_FILE_SIZE_BYTES) {
        return jsonResponse({ success: false, error: 'Image must be between 1 byte and 5 MB.' }, 413, cors);
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      const format = detectImageFormat(bytes);
      if (!format) {
        return jsonResponse({ success: false, error: 'Only valid JPG, PNG, and WebP images are allowed.' }, 415, cors);
      }

      const key = `profiles/${user.uid}/${Date.now()}_${crypto.randomUUID()}.${format.ext}`;
      await env.PUBLIC_MEDIA.put(key, bytes, {
        httpMetadata: {
          contentType: format.mime,
          cacheControl: 'public, max-age=31536000, immutable'
        },
        customMetadata: {
          uid: user.uid,
          kind: 'profile',
          uploadedAt: new Date().toISOString()
        }
      });

      const imageUrl = publicUrlFor(env, key);
      return jsonResponse(
        {
          success: true,
          imageUrl,
          publicUrl: imageUrl,
          storageKey: key,
          bucket: 'public',
          contentType: format.mime,
          size: bytes.byteLength,
          uid: user.uid,
          uploadedAt: new Date().toISOString()
        },
        201,
        cors
      );
    }

    // 2. POST /upload/submission  (PENDING_MEDIA -> pending/{uid}/{submissionId}/{ts}_{uuid}.{ext})
    if (request.method === 'POST' && pathname === '/upload/submission') {
      const formData = await request.formData();
      const submissionId = String(formData.get('submissionId') || '').trim();
      if (!SAFE_SEGMENT_RE.test(submissionId)) {
        return jsonResponse({ success: false, error: 'Invalid submissionId.' }, 400, cors);
      }
      const file = formData.get('file');
      if (!(file instanceof File)) {
        return jsonResponse({ success: false, error: 'Image file is required.' }, 400, cors);
      }
      if (file.size <= 0 || file.size > MAX_FILE_SIZE_BYTES) {
        return jsonResponse({ success: false, error: 'Image must be between 1 byte and 5 MB.' }, 413, cors);
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      const format = detectImageFormat(bytes);
      if (!format) {
        return jsonResponse({ success: false, error: 'Only valid JPG, PNG, and WebP images are allowed.' }, 415, cors);
      }

      const key = `pending/${user.uid}/${submissionId}/${Date.now()}_${crypto.randomUUID()}.${format.ext}`;
      const uploadedAt = new Date().toISOString();
      await env.PENDING_MEDIA.put(key, bytes, {
        httpMetadata: { contentType: format.mime },
        customMetadata: {
          uid: user.uid,
          submissionId,
          status: 'pending',
          uploadedAt
        }
      });

      // Do NOT expose a public URL for pending uploads
      return jsonResponse(
        {
          success: true,
          storageKey: key,
          bucket: 'pending',
          contentType: format.mime,
          size: bytes.byteLength,
          uid: user.uid,
          uploadedAt
        },
        201,
        cors
      );
    }

    // 3. POST /upload/admin  (PUBLIC_MEDIA -> {entityType}/{entityId}/{ts}_{uuid}.{ext})
    if (request.method === 'POST' && pathname === '/upload/admin') {
      if (!isAdminOrEditor) {
        return jsonResponse({ success: false, error: 'Administrator or editor role required.' }, 403, cors);
      }
      const formData = await request.formData();
      const entityType = String(formData.get('entityType') || 'opportunities').trim();
      const entityId = String(formData.get('entityId') || '').trim();
      if (!ALLOWED_ADMIN_ENTITIES.has(entityType) || !SAFE_SEGMENT_RE.test(entityId)) {
        return jsonResponse({ success: false, error: 'Invalid entityType or entityId.' }, 400, cors);
      }
      const file = formData.get('file');
      if (!(file instanceof File)) {
        return jsonResponse({ success: false, error: 'Image file is required.' }, 400, cors);
      }
      if (file.size <= 0 || file.size > MAX_FILE_SIZE_BYTES) {
        return jsonResponse({ success: false, error: 'Image must be between 1 byte and 5 MB.' }, 413, cors);
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      const format = detectImageFormat(bytes);
      if (!format) {
        return jsonResponse({ success: false, error: 'Only valid JPG, PNG, and WebP images are allowed.' }, 415, cors);
      }

      const key = `${entityType}/${entityId}/${Date.now()}_${crypto.randomUUID()}.${format.ext}`;
      const uploadedAt = new Date().toISOString();
      await env.PUBLIC_MEDIA.put(key, bytes, {
        httpMetadata: {
          contentType: format.mime,
          cacheControl: 'public, max-age=31536000, immutable'
        },
        customMetadata: {
          uid: user.uid,
          entityType,
          entityId,
          uploadedAt
        }
      });

      const imageUrl = publicUrlFor(env, key);
      return jsonResponse(
        {
          success: true,
          imageUrl,
          publicUrl: imageUrl,
          storageKey: key,
          bucket: 'public',
          contentType: format.mime,
          size: bytes.byteLength,
          uid: user.uid,
          uploadedAt
        },
        201,
        cors
      );
    }

    // 4. POST /approve/:id  (Promote PENDING_MEDIA -> PUBLIC_MEDIA, Admin/Editor only)
    if (request.method === 'POST' && pathname.startsWith('/approve/')) {
      if (!isAdminOrEditor) {
        return jsonResponse({ success: false, error: 'Administrator or editor role required.' }, 403, cors);
      }
      const id = decodeURIComponent(pathname.slice('/approve/'.length));
      if (!SAFE_SEGMENT_RE.test(id)) {
        return jsonResponse({ success: false, error: 'Invalid submission ID.' }, 400, cors);
      }
      const body = (await request.json().catch(() => ({}))) as { pendingKey?: string; entityType?: string };
      const pendingKey = String(body.pendingKey || '').trim();
      const rawEntityType = String(body.entityType || '').trim();
      if (rawEntityType !== 'opportunities' && rawEntityType !== 'resources' && rawEntityType !== 'skills') {
        return jsonResponse(
          { success: false, error: 'Invalid entityType. Expected opportunities, resources, or skills.' },
          400,
          cors
        );
      }
      const entityType = rawEntityType;

      if (!isSafeKey(pendingKey) || !pendingKey.startsWith('pending/')) {
        return jsonResponse({ success: false, error: 'Invalid pending storage key.' }, 400, cors);
      }

      const keyParts = pendingKey.split('/');
      if (keyParts.length !== 4 || keyParts[0] !== 'pending' || !keyParts[1] || keyParts[2] !== id) {
        return jsonResponse({ success: false, error: 'Pending image does not belong to this submission.' }, 403, cors);
      }
      const keyUid = keyParts[1];

      const pendingObj = await env.PENDING_MEDIA.get(pendingKey);
      if (!pendingObj) {
        return jsonResponse({ success: false, error: 'Pending image not found.' }, 404, cors);
      }

      const meta = pendingObj.customMetadata || {};
      if (
        meta.uid !== keyUid ||
        meta.submissionId !== id ||
        meta.status !== 'pending'
      ) {
        return jsonResponse({ success: false, error: 'Pending image does not belong to this submission.' }, 403, cors);
      }

      const bytes = new Uint8Array(await pendingObj.arrayBuffer());
      const format = detectImageFormat(bytes);
      if (!format) {
        return jsonResponse({ success: false, error: 'Pending file is not a valid image.' }, 415, cors);
      }

      const approvedKey = `${entityType}/${id}/${Date.now()}_${crypto.randomUUID()}.${format.ext}`;
      const approvedAt = new Date().toISOString();
      await env.PUBLIC_MEDIA.put(approvedKey, bytes, {
        httpMetadata: {
          contentType: format.mime,
          cacheControl: 'public, max-age=31536000, immutable'
        },
        customMetadata: {
          ownerUid: meta.uid,
          submissionId: id,
          entityType,
          approvedBy: user.uid,
          sourcePendingKey: pendingKey,
          approvedAt
        }
      });

      // Clean up pending copy only after public write succeeds
      await env.PENDING_MEDIA.delete(pendingKey);

      const approvedImageUrl = publicUrlFor(env, approvedKey);
      return jsonResponse(
        {
          success: true,
          id,
          approvedImageUrl,
          imageUrl: approvedImageUrl,
          storageKey: approvedKey,
          previousPendingKey: pendingKey,
          approvedAt
        },
        200,
        cors
      );
    }

    // 5. DELETE /upload/:key
    if (request.method === 'DELETE' && pathname.startsWith('/upload/')) {
      const key = decodeURIComponent(pathname.slice('/upload/'.length));
      if (!isSafeKey(key)) {
        return jsonResponse({ success: false, error: 'Invalid storage key.' }, 400, cors);
      }

      const isOwnProfile = key.startsWith(`profiles/${user.uid}/`);
      const isOwnPending = key.startsWith(`pending/${user.uid}/`);

      if (!isAdminOrEditor && !isOwnProfile && !isOwnPending) {
        return jsonResponse({ success: false, error: 'You are not authorized to delete this image.' }, 403, cors);
      }

      if (key.startsWith('pending/')) {
        await env.PENDING_MEDIA.delete(key);
      } else {
        await env.PUBLIC_MEDIA.delete(key);
      }

      return jsonResponse({ success: true, deletedKey: key }, 200, cors);
    }

    return jsonResponse({ success: false, error: 'Endpoint not found.' }, 404, cors);
  }
};
