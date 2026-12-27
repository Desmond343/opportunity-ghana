import assert from 'node:assert';
import { ALL_INSTITUTIONS } from '../../../data/institutions/index';
import { getInstitutionMedia } from '../../../utils/institutionMedia';
import { InstitutionsService } from '../../../services/institutionsService';

console.log('--- RUNNING INSTITUTION CARD LAYOUT & RESPONSIVENESS TEST SUITE ---');

// Test 1: Verify all 21 tertiary institutions exist and have valid metadata
assert.strictEqual(ALL_INSTITUTIONS.length, 21, `Expected 21 institutions, got ${ALL_INSTITUTIONS.length}`);
console.log(`PASS: Found all ${ALL_INSTITUTIONS.length} tertiary institutions in directory`);

// Test 2: Verify each institution resolves to a valid media image with object-position
ALL_INSTITUTIONS.forEach((inst) => {
  const media = getInstitutionMedia(inst);
  assert.ok(media.url, `Institution ${inst.name} missing media URL`);
  assert.ok(media.alt, `Institution ${inst.name} missing media alt`);
  assert.ok(media.position, `Institution ${inst.name} missing media position`);
  assert.ok(inst.name, `Institution ${inst.id} missing name`);
  assert.ok(inst.shortName, `Institution ${inst.id} missing shortName`);
  assert.ok(inst.location.city, `Institution ${inst.id} missing city`);
  assert.ok(inst.location.region, `Institution ${inst.id} missing region`);
  assert.ok(inst.applicationPortalUrl, `Institution ${inst.id} missing application portal`);
  assert.ok(inst.admissionCycles.length > 0, `Institution ${inst.id} missing admission cycles`);
});
console.log('PASS: All 21 institutions have complete media, location, cycles, and portal URLs');

// Test 3: Verify nearest active deadline computation works for institutions
const ug = ALL_INSTITUTIONS.find((i) => i.shortName === 'UG');
assert.ok(ug, 'UG must exist');
const ugDeadline = InstitutionsService.getNearestActiveDeadline(ug);
assert.ok(ugDeadline, 'UG nearest deadline should be calculated');
assert.ok(ugDeadline.deadlineInfo.label, 'UG deadline label should exist');
console.log(`PASS: UG active deadline calculated: ${ugDeadline.cycle.category} -> ${ugDeadline.deadlineInfo.label}`);

// Test 4: Verify InstitutionCard.tsx structure adheres to dedicated 35-45% image top section and solid content
import fs from 'node:fs';
import path from 'node:path';

const cardCode = fs.readFileSync(
  path.resolve(process.cwd(), 'src/components/institutions/InstitutionCard.tsx'),
  'utf-8'
);

// Check that full-card background overlay was removed
assert.ok(
  !cardCode.includes('institution-card-overlay'),
  'FAIL: Obsolete institution-card-overlay should be removed'
);
assert.ok(
  !cardCode.includes('absolute inset-0 z-0 overflow-hidden pointer-events-none'),
  'FAIL: Image must not be a full-card absolute background'
);
console.log('PASS: Full-card background image and overlay have been completely removed');

// Check that dedicated top image section exists (35-45% height on desktop ~ md:h-48)
assert.ok(
  (cardCode.includes('h-44 sm:h-48') || cardCode.includes('md:h-48')) && cardCode.includes('object-cover'),
  'FAIL: Dedicated top image section with object-cover must exist'
);
console.log('PASS: Dedicated top image section occupies ~35-45% card height with object-cover');

// Check that content section has solid background
assert.ok(
  cardCode.includes('bg-white dark:bg-[#141B29]'),
  'FAIL: Content section must use solid readable background'
);
console.log('PASS: Content section uses solid white / dark slate neutral background');

// Check that Website, Portal, and Details buttons are in a separate footer with URL safety
assert.ok(
  cardCode.includes('Website') &&
    cardCode.includes('Portal') &&
    cardCode.includes('ExternalLink') &&
    cardCode.includes('Details') &&
    cardCode.includes('getSafeExternalUrl'),
  'FAIL: Website link, Portal link, Details button, and URL sanitization must be in the footer'
);
assert.ok(
  cardCode.includes('border-t border-slate-100'),
  'FAIL: Footer must have top border separation'
);
console.log('PASS: Footer contains separated Official Website, Admissions Portal, and green Details button');

// Test 5: Verify no live countdown remains in institution cards, directory, or detail template
const detailCode = fs.readFileSync(
  path.resolve(process.cwd(), 'src/pages/InstitutionDetailPage.tsx'),
  'utf-8'
);
const directoryCode = fs.readFileSync(
  path.resolve(process.cwd(), 'src/pages/InstitutionsPage.tsx'),
  'utf-8'
);
const oppDetailCode = fs.readFileSync(
  path.resolve(process.cwd(), 'src/pages/OpportunityDetailPage.tsx'),
  'utf-8'
);
const deadlineBadgeCode = fs.readFileSync(
  path.resolve(process.cwd(), 'src/components/common/DeadlineBadge.tsx'),
  'utf-8'
);

assert.ok(!detailCode.includes('Live Deadline Countdown'), 'FAIL: Live Deadline Countdown label must be removed from InstitutionDetailPage');
assert.ok(!detailCode.includes('getLiveCountdownParts'), 'FAIL: getLiveCountdownParts helper must be removed from InstitutionDetailPage');
assert.ok(!detailCode.includes('useCurrentTime'), 'FAIL: useCurrentTime timer hook must be removed from InstitutionDetailPage');
assert.ok(!detailCode.includes('ghanaLocalTimeStr'), 'FAIL: Live clock timer must be removed from InstitutionDetailPage');
assert.ok(!detailCode.includes('02 / Admissions & Live Deadlines'), 'FAIL: Live Deadlines header must be updated');
assert.ok(!cardCode.includes(' days left') && !cardCode.includes('d left') && !cardCode.includes('deadlineInfo.label'), 'FAIL: InstitutionCard must not render days-left countdown text');
assert.ok(cardCode.includes('deadlineInfo.formattedDate'), 'FAIL: InstitutionCard must display formatted closing date');
assert.ok(!directoryCode.toLowerCase().includes('countdown'), 'FAIL: InstitutionsPage must not reference countdowns');
assert.ok(oppDetailCode.includes("hideCountdown={opportunity.category === 'Admissions'}"), 'FAIL: OpportunityDetailPage must hide countdown on Admissions profiles');
assert.ok(deadlineBadgeCode.includes('hideCountdown'), 'FAIL: DeadlineBadge must support hideCountdown prop');

// Test 6: Confirm actual admission dates, mode, fee, and application links remain intact
assert.ok(detailCode.includes('Opening Date'), 'FAIL: Opening Date must remain visible');
assert.ok(detailCode.includes('Closing Date'), 'FAIL: Closing Date must remain visible');
assert.ok(detailCode.includes('Application Mode'), 'FAIL: Application Mode must remain visible');
assert.ok(detailCode.includes('Application Fee'), 'FAIL: Application Fee must remain visible');
assert.ok(detailCode.includes('Apply for {cycle.category}'), 'FAIL: Apply CTA must remain visible');
assert.ok(detailCode.includes('cycle.applicationPortalUrl'), 'FAIL: Application portal links must remain intact');

// Verify across all institution categories (public universities, technical universities, private/colleges)
const institutionTypes = new Set(ALL_INSTITUTIONS.map((i) => i.institutionType));
assert.ok(institutionTypes.size >= 3, 'FAIL: Expected multiple institution categories');
const cycleCategories = new Set(ALL_INSTITUTIONS.flatMap((i) => i.admissionCycles.map((c) => c.category)));
assert.ok(cycleCategories.size >= 2, 'FAIL: Expected multiple admission cycle categories');
for (const inst of ALL_INSTITUTIONS) {
  for (const cycle of inst.admissionCycles) {
    assert.ok(
      cycle.applicationOpenDate || cycle.applicationCloseDate || cycle.extendedDeadline,
      `FAIL: ${inst.shortName} cycle ${cycle.id} should retain official admission date data`
    );
  }
}
console.log(
  `PASS: Live Deadline Countdown removed across ${ALL_INSTITUTIONS.length} institutions (${institutionTypes.size} types, ${cycleCategories.size} admission categories) with all dates, modes, fees, and links preserved`
);

// Test 7: Verify Key Facts section is collapsible, collapsed by default, and accessible
assert.ok(detailCode.includes('const [isKeyFactsOpen, setIsKeyFactsOpen] = useState(false);'), 'FAIL: Key Facts must default to collapsed');
assert.ok(detailCode.includes('setIsKeyFactsOpen(false);'), 'FAIL: Key Facts must reset to collapsed when switching institutions');
assert.ok(detailCode.includes('id="institution-key-facts-trigger"'), 'FAIL: Key Facts trigger button ID missing');
assert.ok(detailCode.includes('aria-expanded={isKeyFactsOpen}'), 'FAIL: Key Facts trigger must expose aria-expanded');
assert.ok(detailCode.includes('aria-controls="institution-key-facts-panel"'), 'FAIL: Key Facts trigger must expose aria-controls');
assert.ok(detailCode.includes('id="institution-key-facts-panel"'), 'FAIL: Key Facts panel ID missing');
assert.ok(detailCode.includes('role="region"') && detailCode.includes('aria-labelledby="institution-key-facts-trigger"'), 'FAIL: Key Facts panel must expose accessible region labelling');
assert.ok(detailCode.includes('ChevronDown') && detailCode.includes('rotate-180'), 'FAIL: Key Facts must include rotating chevron indicator');
assert.ok(detailCode.includes('grid-rows-[1fr]') && detailCode.includes('grid-rows-[0fr]'), 'FAIL: Key Facts must animate smoothly via CSS grid-rows');
assert.ok(detailCode.includes('tabIndex={isKeyFactsOpen ? 0 : -1}'), 'FAIL: Links inside collapsed Key Facts panel must not trap keyboard focus');
assert.ok(detailCode.includes('infoGridItems.map'), 'FAIL: All existing Key Facts items must be preserved');
assert.ok(detailCode.includes('Verified against GTEC Master Register (Act 1023)'), 'FAIL: GTEC verification notice must be preserved inside expanded Key Facts');
console.log('PASS: Key Facts accordion defaults to collapsed, rotates chevron, animates smoothly, and preserves all content with accessibility support');

console.log('ALL INSTITUTION CARD LAYOUT TESTS PASSED SUCCESSFULLY!');

