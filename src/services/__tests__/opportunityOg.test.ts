import assert from 'node:assert/strict';
import {
  buildOpportunityMetaTagsData,
  escapeHtmlAttr,
  findPublicOpportunityBySlug,
  injectOpportunityMetaTags,
  normalizeOpportunitySlugParam,
  resolveCanonicalOrigin,
  resolveOpportunityOgImage,
  truncateDescription
} from '../../../server/opportunityOg.ts';

const BASE_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Opportunity Ghana - Find opportunities, build skills, and advance your career in Ghana</title>
    <meta name="description" content="Default homepage description." />
    <!-- Open Graph & Social Cards -->
    <meta property="og:title" content="Opportunity Ghana - Find opportunities, build skills, and advance your career in Ghana" />
    <meta property="og:description" content="Default homepage OG description." />
    <meta property="og:type" content="website" />
    <meta property="og:image" content="/icon-512.png" />
    <meta name="twitter:card" content="summary" />
    <meta name="twitter:title" content="Opportunity Ghana" />
    <meta name="twitter:description" content="Default homepage Twitter description." />
    <meta name="twitter:image" content="/icon-512.png" />
  </head>
  <body><div id="root"></div></body>
</html>`;

async function runTests() {
  console.log('Running Opportunity OG metadata tests...');

  // 1. Canonical origin resolution
  assert.equal(
    resolveCanonicalOrigin({ host: 'www.opportunityghana.site' }),
    'https://www.opportunityghana.site'
  );
  assert.equal(
    resolveCanonicalOrigin({ 'x-forwarded-host': 'opportunityghana.site', host: 'internal' }),
    'https://opportunityghana.site'
  );
  assert.equal(
    resolveCanonicalOrigin({ host: 'localhost:3000' }),
    'http://localhost:3000'
  );
  const prevAppUrl = process.env.APP_URL;
  const prevPublicAppUrl = process.env.PUBLIC_APP_URL;
  delete process.env.APP_URL;
  delete process.env.PUBLIC_APP_URL;
  assert.equal(resolveCanonicalOrigin({}), 'https://www.opportunityghana.site');
  if (prevAppUrl !== undefined) process.env.APP_URL = prevAppUrl;
  if (prevPublicAppUrl !== undefined) process.env.PUBLIC_APP_URL = prevPublicAppUrl;

  // 2. Slug validation blocks submit route, traversal, and static assets
  assert.equal(normalizeOpportunitySlugParam('submit'), null);
  assert.equal(normalizeOpportunitySlugParam('SUBMIT'), null);
  assert.equal(normalizeOpportunitySlugParam('../secrets'), null);
  assert.equal(normalizeOpportunitySlugParam('a/b'), null);
  assert.equal(normalizeOpportunitySlugParam('banner.png'), null);
  assert.equal(
    normalizeOpportunitySlugParam('chevening-scholarships-uk-ghana-2027'),
    'chevening-scholarships-uk-ghana-2027'
  );

  // 3. Cover image URL resolution & security
  const r2Cover = 'https://media.opportunityghana.site/opportunities/clarendon-2027.jpg';
  const r2Resolved = resolveOpportunityOgImage(
    { imageUrl: r2Cover },
    'https://www.opportunityghana.site'
  );
  assert.equal(r2Resolved.isFallback, false);
  assert.equal(r2Resolved.imageUrl, r2Cover);
  assert.equal(r2Resolved.imageType, 'image/jpeg');

  // approvedImageUrl takes precedence over imageUrl
  const approvedResolved = resolveOpportunityOgImage(
    {
      approvedImageUrl: 'https://media.opportunityghana.site/approved/cover.webp',
      imageUrl: 'https://media.opportunityghana.site/old/cover.jpg'
    },
    'https://www.opportunityghana.site'
  );
  assert.equal(approvedResolved.isFallback, false);
  assert.equal(approvedResolved.imageUrl, 'https://media.opportunityghana.site/approved/cover.webp');
  assert.equal(approvedResolved.imageType, 'image/webp');

  // Relative raster path resolved to absolute URL
  const relResolved = resolveOpportunityOgImage(
    { imageUrl: '/images/institutions/ghana_tech_students.jpg' },
    'https://www.opportunityghana.site'
  );
  assert.equal(relResolved.isFallback, false);
  assert.equal(
    relResolved.imageUrl,
    'https://www.opportunityghana.site/images/institutions/ghana_tech_students.jpg'
  );

  // Object-shaped imageUrl handled safely
  const objResolved = resolveOpportunityOgImage(
    { imageUrl: { url: 'https://images.unsplash.com/photo-1541339907198-e08756dedf3f?w=800' } },
    'https://www.opportunityghana.site'
  );
  assert.equal(objResolved.isFallback, false);
  assert.equal(
    objResolved.imageUrl,
    'https://images.unsplash.com/photo-1541339907198-e08756dedf3f?w=800'
  );

  // Missing, unsafe, HTTP-only, and SVG URLs fall back cleanly to Opportunity Ghana logo
  for (const badImage of [
    undefined,
    '',
    'javascript:alert(1)',
    'data:image/png;base64,abc',
    'http://insecure.example.com/pic.jpg',
    '/images/scholarships/commonwealth_csc.svg',
    'https://cdn.example.com/logo.svg?v=2',
    '/../etc/passwd.png'
  ]) {
    const res = resolveOpportunityOgImage(
      { imageUrl: badImage },
      'https://www.opportunityghana.site'
    );
    assert.equal(res.isFallback, true, `Expected fallback for ${String(badImage)}`);
    assert.equal(res.imageUrl, 'https://www.opportunityghana.site/icon-512.png');
  }

  // 4. Two distinct opportunities produce distinct OG & Twitter tags with zero duplicates
  const oppA = {
    id: 'opp-a',
    slug: 'alpha-scholarship-2027',
    status: 'published',
    title: 'Alpha "Global" Fellowship & Award <2027>',
    summary: 'A **fully funded** graduate fellowship for emerging leaders across Ghana and Africa.',
    imageUrl: 'https://media.opportunityghana.site/opportunities/alpha.jpg'
  };
  const oppB = {
    id: 'opp-b',
    slug: 'beta-internship-2027',
    status: 'published',
    title: 'Beta Software Engineering Internship',
    summary: 'Paid 6-month engineering internship in Accra working on modern web infrastructure.',
    imageUrl: 'https://media.opportunityghana.site/opportunities/beta.png'
  };

  const metaA = buildOpportunityMetaTagsData(oppA, oppA.slug, 'https://www.opportunityghana.site');
  const metaB = buildOpportunityMetaTagsData(oppB, oppB.slug, 'https://www.opportunityghana.site');

  const htmlA = injectOpportunityMetaTags(BASE_HTML, metaA);
  const htmlB = injectOpportunityMetaTags(BASE_HTML, metaB);

  // Verify HTML-like tags are stripped and special characters are strictly escaped
  assert.ok(htmlA.includes('Alpha &quot;Global&quot; Fellowship &amp; Award'));
  assert.ok(!htmlA.includes('<2027>'));
  assert.ok(!htmlA.includes('content="Alpha "Global"'));

  // Verify distinct tags across both pages
  assert.ok(htmlA.includes(`property="og:image" content="${oppA.imageUrl}"`));
  assert.ok(htmlA.includes(`property="og:url" content="https://www.opportunityghana.site/opportunities/${oppA.slug}"`));
  assert.ok(htmlA.includes('property="og:type" content="article"'));
  assert.ok(htmlA.includes('name="twitter:card" content="summary_large_image"'));
  assert.ok(htmlA.includes(`name="twitter:image" content="${oppA.imageUrl}"`));
  assert.ok(htmlA.includes('fully funded graduate fellowship'));
  assert.ok(!htmlA.includes('/icon-512.png'));

  assert.ok(htmlB.includes(`property="og:image" content="${oppB.imageUrl}"`));
  assert.ok(htmlB.includes(`property="og:url" content="https://www.opportunityghana.site/opportunities/${oppB.slug}"`));
  assert.ok(htmlB.includes(`name="twitter:title" content="${oppB.title}"`));
  assert.ok(!htmlB.includes(oppA.imageUrl));

  // Verify no duplicate OG or title tags remain
  assert.equal((htmlA.match(/<title\b/gi) || []).length, 1);
  assert.equal((htmlA.match(/property="og:image"/gi) || []).length, 1);
  assert.equal((htmlA.match(/property="og:title"/gi) || []).length, 1);
  assert.equal((htmlA.match(/name="twitter:card"/gi) || []).length, 1);
  assert.equal((htmlA.match(/rel="canonical"/gi) || []).length, 1);

  // 5. Description truncation & HTML stripping
  const longDesc = truncateDescription('<p>' + 'word '.repeat(60) + '</p>', 160);
  assert.ok(longDesc.length <= 163);
  assert.ok(!longDesc.includes('<p>'));
  assert.ok(longDesc.endsWith('...'));

  // 6. Unpublished / pending / rejected opportunities never leak metadata
  const hiddenOpp = {
    id: 'opp-hidden',
    slug: 'secret-draft-opp',
    status: 'pending',
    title: 'Internal Draft Opportunity',
    imageUrl: 'https://media.opportunityghana.site/secret.jpg'
  };
  const rejectedOpp = {
    id: 'opp-rejected',
    slug: 'rejected-opp',
    status: 'published',
    submissionStatus: 'rejected',
    title: 'Rejected Opportunity',
    imageUrl: 'https://media.opportunityghana.site/rejected.jpg'
  };
  const foundHidden = await findPublicOpportunityBySlug('secret-draft-opp', {
    skipFirestore: true,
    initialVerifiedOpps: [hiddenOpp, rejectedOpp, oppA]
  });
  const foundRejected = await findPublicOpportunityBySlug('rejected-opp', {
    skipFirestore: true,
    initialVerifiedOpps: [hiddenOpp, rejectedOpp, oppA]
  });
  const foundPublic = await findPublicOpportunityBySlug('alpha-scholarship-2027', {
    skipFirestore: true,
    initialVerifiedOpps: [hiddenOpp, rejectedOpp, { ...oppA, contributorEmail: 'private@example.com' }]
  });
  assert.equal(foundHidden, null);
  assert.equal(foundRejected, null);
  assert.ok(foundPublic);
  assert.equal((foundPublic as any).contributorEmail, undefined);

  // 7. Base HTML (homepage) retains default logo untouched
  assert.ok(BASE_HTML.includes('property="og:image" content="/icon-512.png"'));
  assert.ok(BASE_HTML.includes('property="og:type" content="website"'));

  console.log('ALL OPPORTUNITY OG TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
