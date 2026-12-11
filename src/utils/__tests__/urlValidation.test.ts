import assert from 'node:assert';
import { ALL_INSTITUTIONS } from '../../data/institutions';
import { InstitutionsService } from '../../services/institutionsService';
import {
  auditInstitutionUrls,
  formatUrlDisplayLabel,
  getSafeExternalUrl,
  validateInstitutionUrl
} from '../urlValidation';

console.log('--- RUNNING INSTITUTION URL VALIDATION & AUDIT TEST SUITE ---');

// 1. Safe URL sanitization rejects dangerous schemes and private/loopback targets
assert.strictEqual(getSafeExternalUrl('javascript:alert(1)'), null);
assert.strictEqual(getSafeExternalUrl('data:text/html,<script>alert(1)</script>'), null);
assert.strictEqual(getSafeExternalUrl('http://127.0.0.1:3000/admin'), null);
assert.strictEqual(getSafeExternalUrl('http://localhost/test'), null);
assert.strictEqual(getSafeExternalUrl('http://169.254.169.254/latest/meta-data'), null);
assert.strictEqual(getSafeExternalUrl('https://192.168.1.10'), null);
assert.strictEqual(getSafeExternalUrl('https://htu.edu.gh'), 'https://htu.edu.gh/');
assert.strictEqual(
  getSafeExternalUrl('https://app.htu.edu.gh/admissions'),
  'https://app.htu.edu.gh/admissions'
);
console.log('PASS: getSafeExternalUrl blocks unsafe schemes/private hosts and allows valid institutional URLs');

// 2. Reject combined www.app. prefixes & warn on portal paths used as official website
const badHtu = validateInstitutionUrl('https://www.app.htu.edu.gh/portal', 'official', { required: true });
assert.strictEqual(badHtu.valid, false, 'Combined www.app. subdomain must be rejected');
assert.ok(badHtu.warnings.length > 0, 'Portal path on official website must produce warning');

const goodHtuOfficial = validateInstitutionUrl('https://htu.edu.gh', 'official', { required: true });
assert.strictEqual(goodHtuOfficial.valid, true);
assert.strictEqual(goodHtuOfficial.warnings.length, 0);
assert.strictEqual(goodHtuOfficial.normalizedUrl, 'https://htu.edu.gh');

const goodHtuPortal = validateInstitutionUrl('https://app.htu.edu.gh/admissions', 'application', {
  required: true
});
assert.strictEqual(goodHtuPortal.valid, true);
assert.strictEqual(goodHtuPortal.warnings.length, 0);

assert.strictEqual(formatUrlDisplayLabel('https://www.ug.edu.gh/programme-catalogue'), 'ug.edu.gh/programme-catalogue');
console.log('PASS: validateInstitutionUrl enforces clean separation between official websites and portals');

// 3. Full directory integrity: all 21 institutions preserved and 0 audit errors/warnings
assert.strictEqual(ALL_INSTITUTIONS.length, 21, `Expected 21 institutions, got ${ALL_INSTITUTIONS.length}`);
assert.strictEqual(InstitutionsService.getAll().length, 21, 'InstitutionsService.getAll() must return 21 institutions');

for (const inst of ALL_INSTITUTIONS) {
  const report = auditInstitutionUrls(inst, ALL_INSTITUTIONS);
  assert.strictEqual(
    report.issues.length,
    0,
    `Audit issues found for ${inst.shortName}: ${JSON.stringify(report.issues)}`
  );
  assert.ok(getSafeExternalUrl(inst.officialWebsiteUrl), `${inst.shortName} officialWebsiteUrl invalid`);
  assert.ok(getSafeExternalUrl(inst.admissionsPageUrl), `${inst.shortName} admissionsPageUrl invalid`);
  assert.ok(getSafeExternalUrl(inst.applicationPortalUrl), `${inst.shortName} applicationPortalUrl invalid`);
}
console.log('PASS: All 21 institutions pass URL audit with zero errors or warnings');

// 4. Specific verified fixes invariants
const htu = ALL_INSTITUTIONS.find((i) => i.shortName === 'HTU');
assert.ok(htu);
assert.strictEqual(htu.officialWebsiteUrl, 'https://htu.edu.gh');
assert.strictEqual(htu.applicationPortalUrl, 'https://app.htu.edu.gh/admissions');
assert.strictEqual(htu.studentPortalUrl, 'https://app.htu.edu.gh/portal');

const cctu = ALL_INSTITUTIONS.find((i) => i.shortName === 'CCTU');
assert.ok(cctu);
assert.strictEqual(cctu.officialWebsiteUrl, 'https://cctu.edu.gh');
assert.strictEqual(cctu.applicationPortalUrl, 'https://cctu.online/admissions');
assert.ok(!cctu.applicationPortalUrl.includes('admissions.cctu.edu.gh'));

const uew = ALL_INSTITUTIONS.find((i) => i.shortName === 'UEW');
assert.ok(uew);
assert.strictEqual(uew.applicationPortalUrl, 'https://admissions.uew.edu.gh');

const ashesi = ALL_INSTITUTIONS.find((i) => i.shortName === 'Ashesi');
assert.ok(ashesi);
assert.strictEqual(ashesi.officialWebsiteUrl, 'https://ashesi.edu.gh');
assert.strictEqual(ashesi.applicationPortalUrl, 'https://admissions.ashesi.edu.gh');

const princof = ALL_INSTITUTIONS.find((i) => i.id === 'inst-princof-coe-ghana');
assert.ok(princof);
assert.strictEqual(princof.officialWebsiteUrl, 'https://princof.edu.gh');
assert.strictEqual(princof.applicationPortalUrl, 'https://admission.coeportal.edu.gh');

const moh = ALL_INSTITUTIONS.find((i) => i.id === 'inst-moh-nursing-ghana');
assert.ok(moh);
assert.strictEqual(moh.officialWebsiteUrl, 'https://www.moh.gov.gh');
assert.strictEqual(moh.applicationPortalUrl, 'https://register.healthtraining.gov.gh');

console.log('PASS: Specific verified institutional link corrections (HTU, CCTU, UEW, Ashesi, PRINCOF, MOH) verified');
console.log('ALL INSTITUTION URL VALIDATION & AUDIT TESTS PASSED!');
