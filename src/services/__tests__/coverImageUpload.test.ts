import assert from 'node:assert/strict';
import {
  COVER_IMAGE_MAX_BYTES,
  buildContentCoverStoragePath,
  detectImageMimeFromBytes,
  getCoverFolderForType,
  isContentCoverStoragePath,
  isOwnedContentCoverPath,
  isPendingR2Path,
  isOwnedPendingR2Path,
  extractPendingR2Parts,
  isSafeCoverImageUrl,
  sanitizeImageFileName,
  validateCoverImageFile
} from '../../utils/coverImageValidation.ts';
import { computeSubmissionFieldChanges } from '../../utils/submissionDiff.ts';
import { buildCanonicalPublishedEntity } from '../../../server/contentSubmissionsRouter.ts';
import type { ContentSubmissionRecord } from '../../../server/contentSubmissionsStore.ts';

function makeFile(bytes: Uint8Array, name: string, type = ''): File {
  const safeCopy = new Uint8Array(bytes.byteLength);
  safeCopy.set(bytes);
  return new File([safeCopy], name, { type });
}

// Valid minimal magic-byte headers (>= 12 bytes)
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00]);
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48]);
const WEBP_BYTES = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50]);
const EXE_BYTES = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00, 0x04, 0x00, 0x00, 0x00]);
const HTML_BYTES = new TextEncoder().encode('<!DOCTYPE html><html><script>alert(1)</script></html>');
const SVG_BYTES = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

async function run() {
  // 1. Magic-byte detection
  assert.equal(detectImageMimeFromBytes(JPEG_BYTES), 'image/jpeg');
  assert.equal(detectImageMimeFromBytes(PNG_BYTES), 'image/png');
  assert.equal(detectImageMimeFromBytes(WEBP_BYTES), 'image/webp');
  assert.equal(detectImageMimeFromBytes(EXE_BYTES), null);
  assert.equal(detectImageMimeFromBytes(HTML_BYTES), null);
  assert.equal(detectImageMimeFromBytes(SVG_BYTES), null);
  assert.equal(detectImageMimeFromBytes(new Uint8Array([])), null);
  assert.equal(detectImageMimeFromBytes(new Uint8Array([0xff, 0xd8, 0xff])), null);

  // 2. Folder mapping
  assert.equal(getCoverFolderForType('opportunity'), 'opportunities');
  assert.equal(getCoverFolderForType('resource'), 'resources');
  assert.equal(getCoverFolderForType('skill'), 'skills');

  // 3. File validation (valid formats)
  assert.equal((await validateCoverImageFile(makeFile(JPEG_BYTES, 'banner.jpg', 'image/jpeg'))).valid, true);
  assert.equal((await validateCoverImageFile(makeFile(JPEG_BYTES, 'banner.jpeg', 'image/jpeg'))).valid, true);
  assert.equal((await validateCoverImageFile(makeFile(PNG_BYTES, 'cover.PNG', 'image/png'))).valid, true);
  assert.equal((await validateCoverImageFile(makeFile(WEBP_BYTES, 'thumb.webp', 'image/webp'))).valid, true);

  // 4. File validation (rejections: empty, oversize, bad ext, disguised, mismatched ext)
  const emptyRes = await validateCoverImageFile(makeFile(new Uint8Array([]), 'empty.jpg', 'image/jpeg'));
  assert.equal(emptyRes.valid, false);

  const oversizedBytes = new Uint8Array(COVER_IMAGE_MAX_BYTES + 1);
  oversizedBytes.set(PNG_BYTES, 0);
  const bigRes = await validateCoverImageFile(makeFile(oversizedBytes, 'huge.png', 'image/png'));
  assert.equal(bigRes.valid, false);

  assert.equal((await validateCoverImageFile(makeFile(SVG_BYTES, 'icon.svg', 'image/svg+xml'))).valid, false);
  assert.equal((await validateCoverImageFile(makeFile(EXE_BYTES, 'malware.exe', 'application/octet-stream'))).valid, false);
  assert.equal((await validateCoverImageFile(makeFile(EXE_BYTES, 'disguised.jpg', 'image/jpeg'))).valid, false);
  assert.equal((await validateCoverImageFile(makeFile(HTML_BYTES, 'xss.png', 'image/png'))).valid, false);
  assert.equal((await validateCoverImageFile(makeFile(PNG_BYTES, 'wrong-ext.jpg', 'image/jpeg'))).valid, false);
  assert.equal((await validateCoverImageFile(makeFile(JPEG_BYTES, 'wrong-ext.webp', 'image/webp'))).valid, false);
  assert.equal((await validateCoverImageFile(makeFile(WEBP_BYTES, 'wrong-ext.png', 'image/png'))).valid, false);
  assert.equal((await validateCoverImageFile(makeFile(PNG_BYTES, 'anim.gif', 'image/gif'))).valid, false);

  // 5. Storage path generation & ownership verification
  const uid = 'user_abc123';
  const oppPath = buildContentCoverStoragePath('opportunity', uid, 'image/webp');
  const oppPath2 = buildContentCoverStoragePath('opportunity', uid, 'image/webp');
  const resPath = buildContentCoverStoragePath('resource', uid, 'image/png');
  const sklPath = buildContentCoverStoragePath('skill', uid, 'image/jpeg');

  assert.notEqual(oppPath, oppPath2, 'Generated paths must be unique');
  assert.equal(isContentCoverStoragePath(oppPath), true);
  assert.equal(isOwnedContentCoverPath(oppPath, 'opportunity', uid), true);
  assert.equal(isOwnedContentCoverPath(resPath, 'resource', uid), true);
  assert.equal(isOwnedContentCoverPath(sklPath, 'skill', uid), true);

  // Cross-owner / cross-type / traversal rejections
  assert.equal(isOwnedContentCoverPath(oppPath, 'opportunity', 'other_user'), false);
  assert.equal(isOwnedContentCoverPath(oppPath, 'skill', uid), false);
  assert.equal(isOwnedContentCoverPath(`content-covers/opportunities/${uid}/../other/cover.jpg`, 'opportunity', uid), false);
  assert.equal(isOwnedContentCoverPath(`content-covers/opportunities/${uid}//cover.jpg`, 'opportunity', uid), false);
  assert.equal(isOwnedContentCoverPath(`content-covers/opportunities/${uid}\\cover.jpg`, 'opportunity', uid), false);
  assert.equal(isOwnedContentCoverPath(`content-covers/opportunities/${uid}/script.svg`, 'opportunity', uid), false);
  assert.equal(isOwnedContentCoverPath('other-folder/file.jpg', 'opportunity', uid), false);

  // 5b. Private Cloudflare R2 pending upload key & exact submissionId validation
  const oppSubId = 'sub_opp_1766778800_a1b2c3d4';
  const resSubId = 'sub_res_1766778800_b2c3d4e5';
  const sklSubId = 'sub_skl_1766778800_c3d4e5f6';
  const validPendingOpp = `pending/${uid}/${oppSubId}/1735200000_abcd.webp`;
  const validPendingRes = `pending/${uid}/${resSubId}/1735200000_efgh.png`;
  const validPendingSkl = `pending/${uid}/${sklSubId}/1735200000_ijkl.jpg`;
  const legacyDraftPending = `pending/${uid}/draft_opp_1766778800_ab12cd/1735200000_abcd.webp`;

  assert.equal(isPendingR2Path(validPendingOpp), true);
  assert.equal(isOwnedPendingR2Path(validPendingOpp, uid, oppSubId), true);
  assert.equal(isOwnedPendingR2Path(validPendingRes, uid, resSubId), true);
  assert.equal(isOwnedPendingR2Path(validPendingSkl, uid, sklSubId), true);

  // Reject cross-submission and legacy draft_ ID mismatches
  assert.equal(isOwnedPendingR2Path(validPendingOpp, uid, resSubId), false);
  assert.equal(isOwnedPendingR2Path(validPendingOpp, uid, sklSubId), false);
  assert.equal(isOwnedPendingR2Path(validPendingSkl, uid, oppSubId), false);
  assert.equal(isOwnedPendingR2Path(legacyDraftPending, uid, oppSubId), false);

  // Verify parser accurately identifies mismatched submissionId
  const parsedLegacy = extractPendingR2Parts(legacyDraftPending);
  assert.ok(parsedLegacy);
  assert.equal(parsedLegacy.uid, uid);
  assert.equal(parsedLegacy.submissionId, 'draft_opp_1766778800_ab12cd');
  assert.notEqual(parsedLegacy.submissionId, oppSubId);

  assert.equal(isOwnedPendingR2Path(validPendingOpp, 'other_user', oppSubId), false);
  assert.equal(isOwnedPendingR2Path(`pending/${uid}/../other/file.webp`, uid, oppSubId), false);
  assert.equal(isOwnedPendingR2Path(`pending/${uid}//draft/file.webp`, uid, oppSubId), false);
  assert.equal(isOwnedPendingR2Path(`pending/${uid}/${oppSubId}/script.svg`, uid, oppSubId), false);
  assert.equal(isOwnedPendingR2Path(`opportunities/${uid}/${oppSubId}/file.webp`, uid, oppSubId), false);

  // 6. Filename sanitization
  assert.equal(sanitizeImageFileName('../../evil/photo\u0000name.png'), '.._.._evil_photoname.png');
  assert.equal(sanitizeImageFileName(123), '');

  // 7. URL safety
  assert.equal(isSafeCoverImageUrl('').ok, true);
  assert.equal(isSafeCoverImageUrl(undefined).ok, true);
  assert.equal(
    isSafeCoverImageUrl('https://firebasestorage.googleapis.com/v0/b/opportunity-ghana.firebasestorage.app/o/cover.webp?alt=media').ok,
    true
  );
  assert.equal(isSafeCoverImageUrl('http://insecure.example.com/a.jpg').ok, false);
  assert.equal(isSafeCoverImageUrl('javascript:alert(1)').ok, false);
  assert.equal(isSafeCoverImageUrl('data:image/png;base64,AAAA').ok, false);
  assert.equal(isSafeCoverImageUrl('blob:https://example.com/123').ok, false);
  assert.equal(isSafeCoverImageUrl('file:///etc/passwd').ok, false);
  assert.equal(isSafeCoverImageUrl(`https://example.com/${'a'.repeat(1000)}.jpg`).ok, false);

  // 8. Submission diff tracking across all 3 content types
  for (const contentType of ['opportunity', 'resource', 'skill'] as const) {
    const base = { title: 'Test Item', category: 'Education', description: 'Valid description' };
    const added = computeSubmissionFieldChanges(base, { ...base, imageUrl: 'https://example.com/1.webp' }, contentType);
    assert.equal(added.some((d) => d.field === 'imageUrl' && d.before === '' && d.after === 'https://example.com/1.webp'), true);

    const replaced = computeSubmissionFieldChanges(
      { ...base, imageUrl: 'https://example.com/1.webp' },
      { ...base, imageUrl: 'https://example.com/2.webp' },
      contentType
    );
    assert.equal(replaced.some((d) => d.field === 'imageUrl'), true);

    const removed = computeSubmissionFieldChanges(
      { ...base, imageUrl: 'https://example.com/1.webp' },
      { ...base, imageUrl: '' },
      contentType
    );
    assert.equal(removed.some((d) => d.field === 'imageUrl' && d.after === ''), true);
  }

  // 9. Canonical publish propagation for all 3 types
  const validCoverUrl = 'https://firebasestorage.googleapis.com/v0/b/opportunity-ghana.firebasestorage.app/o/cover.webp?alt=media&token=abc';
  const uploadedAt = '2026-12-26T10:00:00.000Z';

  const baseSub: ContentSubmissionRecord = {
    id: 'sub_opp_12345678',
    contentType: 'opportunity',
    status: 'approved',
    title: 'Ghana STEM Scholarship 2026',
    category: 'Scholarships',
    description: 'Verified full scholarship for Ghanaian undergraduates.',
    contributorId: uid,
    contributorName: 'Ama Mensah',
    contributorEmail: 'ama@example.com',
    manualVersion: '1.0',
    manualAcknowledged: true,
    acknowledgedAt: uploadedAt,
    adminNotes: '',
    submittedAt: uploadedAt,
    createdAt: uploadedAt,
    updatedAt: uploadedAt
  };

  for (const contentType of ['opportunity', 'resource', 'skill'] as const) {
    const storagePath = buildContentCoverStoragePath(contentType, uid, 'image/webp');
    const withCover = buildCanonicalPublishedEntity(
      {
        ...baseSub,
        id: `sub_${contentType === 'opportunity' ? 'opp' : contentType === 'resource' ? 'res' : 'skl'}_12345678`,
        contentType,
        imageUrl: validCoverUrl,
        imageStorageKey: storagePath,
        imageFileName: 'my-cover.webp',
        imageUploadedAt: uploadedAt
      },
      'admin@opportunityghana.org'
    );
    assert.equal(withCover.data.imageUrl, validCoverUrl);
    assert.equal(withCover.data.imageAlt, baseSub.title);
    assert.equal(withCover.data.imagePath, storagePath);
    assert.equal(withCover.data.imageStorageKey, storagePath);
    assert.equal(withCover.data.imageFileName, 'my-cover.webp');
    assert.equal(withCover.data.imageUploadedAt, uploadedAt);

    const withoutCover = buildCanonicalPublishedEntity(
      {
        ...baseSub,
        id: `sub_${contentType === 'opportunity' ? 'opp' : contentType === 'resource' ? 'res' : 'skl'}_87654321`,
        contentType
      },
      'admin@opportunityghana.org'
    );
    assert.equal(withoutCover.data.imageUrl, undefined);
    assert.equal(withoutCover.data.imageStorageKey, undefined);

    const unsafeCover = buildCanonicalPublishedEntity(
      {
        ...baseSub,
        id: `sub_${contentType === 'opportunity' ? 'opp' : contentType === 'resource' ? 'res' : 'skl'}_99999999`,
        contentType,
        imageUrl: 'javascript:alert(1)'
      },
      'admin@opportunityghana.org'
    );
    assert.equal(unsafeCover.data.imageUrl, undefined);
  }

  console.log('coverImageUpload tests passed (magic bytes, validation, paths, URLs, diffs, publish propagation)');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
