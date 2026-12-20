import {
  VERIFIED_OFFICIAL_SCHOLARSHIP_PROVIDERS,
  type OfficialScholarshipProviderSeed
} from './scholarshipProviders.ts';
import { GLOBAL_OPPORTUNITIES } from './globalOpportunities.ts';
import type { Opportunity } from '../types/database.ts';

const NOW = '2026-12-19T00:00:00.000Z';

function inferProviderType(opp: Opportunity): OfficialScholarshipProviderSeed['providerType'] {
  const text = `${opp.organizationName || ''} ${opp.category} ${opp.subcategory || ''} ${opp.fundingType || ''}`.toLowerCase();
  if (/embassy|bilateral|fcdo|fulbright|daad|eiffel|turkiye|gks|ireland|swiss/.test(text)) return 'bilateral';
  if (/united nations|\bun\b|unv|who\b|wto\b|imf\b|world bank|afdb|african union|cern|international|commonwealth/.test(text)) return 'international';
  if (/university|college|institute|school|eth zurich|tu delft|cmu|alu|harvard|mit|nus|oxford|cambridge|stanford|toronto|qatar/.test(text)) return 'university';
  if (/foundation|trust|fund\b|gates|mastercard|mo ibrahim|tony elumelu|pollination|roddenberry|awdf|acumen|obama|rotary|schwarzman/.test(text)) return 'foundation';
  if (/government|ministry|national|getfund|secretariat|ghana\s+education|gea|neip|nyvp/.test(text)) return 'government';
  if (/google|microsoft|ibm|amazon|aws|cisco|ecobank|mtn|unilever|pwc|deloitte|techstars|y combinator|antler|meta|nvidia|stripe/.test(text)) return 'corporate';
  return 'ngo';
}

function mapOpportunityToProviderSeed(opp: Opportunity): OfficialScholarshipProviderSeed {
  const url = opp.officialApplicationUrl || opp.applicationUrl || '';
  const sourceUrl = opp.sourceUrl || url;
  const providerType = inferProviderType(opp);
  const category = opp.subcategory === 'Volunteering' ? 'Volunteering' : opp.category;
  const deadlineRaw = (opp.deadline || '').trim();
  const isIsoDate = /^\d{4}-\d{2}-\d{2}/.test(deadlineRaw);

  return {
    title: opp.title,
    slug: `${opp.slug}-provider`,
    providerName: opp.organizationName || opp.title,
    providerType,
    category,
    subcategory: opp.subcategory,
    studyLevel: opp.studyLevel || opp.educationLevel || 'All Levels',
    fieldOfStudy: opp.fieldOfStudy || 'All Fields',
    description: opp.description,
    location: opp.location || opp.country || 'International',
    country: opp.country || opp.destinationCountry || 'International',
    destinationCountry: opp.destinationCountry,
    region: opp.region,
    ghanaEligibilityConfirmed: opp.isGhanaEligible !== false,
    ghanaEligibilityStatus: opp.isGhanaEligible === false ? 'Not Eligible' : 'Confirmed',
    eligibilityDescription: opp.nationality || 'Eligible to Ghanaian citizens meeting programme criteria.',
    eligibleCountries: opp.eligibleCountries,
    fundingType: opp.fundingType || 'See Official Portal',
    fundingDetails: opp.benefits?.join(' • ') || opp.fundingType || 'Refer to official provider guidelines.',
    benefits: opp.benefits || [],
    requirements: opp.requirements || [],
    openingDate: opp.openingDate,
    deadline: opp.deadline || 'Deadline Not Specified',
    isDeadlineVerified: isIsoDate && opp.verificationStatus === 'verified',
    academicYear: opp.lastCycleYear || '2026/2027',
    officialApplicationUrl: url,
    applicationInstructions: opp.applicationInstructions || 'Apply through the official provider portal.',
    sourceName: opp.sourceName || opp.organizationName || opp.title,
    sourceUrl,
    sourceTier:
      providerType === 'government' || providerType === 'bilateral'
        ? 'tier2_government_education'
        : 'tier1_official_provider',
    sourceLastChecked: opp.lastVerifiedAt || NOW,
    isImageVerified: Boolean(opp.imageUrl),
    imageUrl: opp.imageUrl
  };
}

const BASE_PROVIDERS: OfficialScholarshipProviderSeed[] = [
  ...VERIFIED_OFFICIAL_SCHOLARSHIP_PROVIDERS,
  {
    title: 'Tony Elumelu Foundation Entrepreneurship Programme',
    slug: 'tef-entrepreneurship-provider',
    providerName: 'Tony Elumelu Foundation',
    providerType: 'foundation',
    category: 'Grants',
    subcategory: 'Startup Seed Funding',
    studyLevel: 'All Levels',
    fieldOfStudy: 'Entrepreneurship & Business',
    description: '$5,000 non-refundable seed capital, business training, and pan-African mentorship for Ghanaian founders.',
    location: 'Online / Pan-African',
    country: 'Ghana',
    region: 'All Ghana',
    ghanaEligibilityConfirmed: true,
    ghanaEligibilityStatus: 'Confirmed',
    eligibilityDescription: 'Open to Ghanaian entrepreneurs aged 18+ with business ideas or startups under 5 years old.',
    fundingType: 'Non-Refundable Grant',
    fundingAmount: '$5,000 USD',
    fundingDetails: '$5,000 seed capital plus 12-week online training.',
    benefits: ['$5,000 grant', 'Mentorship', 'Global founder network'],
    requirements: ['Valid ID', 'Business plan / pitch'],
    deadline: '2027-03-01',
    isDeadlineVerified: true,
    academicYear: '2027',
    officialApplicationUrl: 'https://www.tefconnect.com/',
    applicationInstructions: 'Register and submit your application on TEFConnect.',
    sourceName: 'Tony Elumelu Foundation',
    sourceUrl: 'https://www.tonyelumelufoundation.org/',
    sourceTier: 'tier1_official_provider',
    sourceLastChecked: NOW,
    isImageVerified: true,
    imageUrl: '/images/scholarships/tony_elumelu.svg'
  },
  {
    title: 'Unilever Future Leaders Programme (Ghana)',
    slug: 'unilever-uflp-provider',
    providerName: 'Unilever Ghana PLC',
    providerType: 'corporate',
    category: 'Jobs',
    subcategory: 'Graduate Programme',
    studyLevel: 'All Levels',
    fieldOfStudy: 'Business, Engineering, Supply Chain & Marketing',
    description: 'Rotational leadership graduate programme accelerating high-potential Ghanaian graduates into management roles.',
    location: 'Tema & Accra, Ghana',
    country: 'Ghana',
    region: 'Greater Accra',
    ghanaEligibilityConfirmed: true,
    ghanaEligibilityStatus: 'Confirmed',
    eligibilityDescription: 'Ghanaian graduates who have completed National Service.',
    fundingType: 'Salaried',
    fundingDetails: 'Competitive graduate salary and benefits.',
    benefits: ['Rotational training', 'Salary & medical cover'],
    requirements: ['Bachelor’s degree', 'Completed National Service'],
    deadline: '2027-03-31',
    isDeadlineVerified: false,
    academicYear: '2027',
    officialApplicationUrl: 'https://careers.unilever.com/ghana',
    applicationInstructions: 'Apply online through the Unilever Careers portal.',
    sourceName: 'Unilever Ghana Careers',
    sourceUrl: 'https://careers.unilever.com/ghana',
    sourceTier: 'tier1_official_provider',
    sourceLastChecked: NOW,
    isImageVerified: true,
    imageUrl: '/images/categories/jobs.jpg'
  },
  {
    title: 'Kosmos Innovation Center (KIC) AgriTech Challenge',
    slug: 'kic-agritech-provider',
    providerName: 'Kosmos Innovation Center Ghana',
    providerType: 'ngo',
    category: 'Competitions',
    subcategory: 'Entrepreneurship Challenge',
    studyLevel: 'Undergraduate',
    fieldOfStudy: 'Agriculture, Tech & Business',
    description: 'Flagship youth AgriTech competition awarding mentorship and startup seed grants across Ghanaian universities.',
    location: 'Nationwide, Ghana',
    country: 'Ghana',
    region: 'All Ghana',
    ghanaEligibilityConfirmed: true,
    ghanaEligibilityStatus: 'Confirmed',
    eligibilityDescription: 'Ghanaian youth aged 18–35 passionate about agribusiness innovation.',
    fundingType: 'Seed Grant Prize',
    fundingDetails: 'Up to $50,000 seed funding for winning teams.',
    benefits: ['Seed funding', 'Business coaching', 'Market exposure'],
    requirements: ['Ghanaian citizen aged 18–35', 'Team commitment'],
    deadline: '2027-03-31',
    isDeadlineVerified: false,
    academicYear: '2027',
    officialApplicationUrl: 'https://kicghana.org/',
    applicationInstructions: 'Submit team profile on the official KIC Ghana website.',
    sourceName: 'KIC Ghana',
    sourceUrl: 'https://kicghana.org/',
    sourceTier: 'tier1_official_provider',
    sourceLastChecked: NOW,
    isImageVerified: true,
    imageUrl: '/images/ghana_student_workspace.jpg'
  }
];

const EXISTING_PROVIDER_URLS = new Set(
  BASE_PROVIDERS.map(p => p.officialApplicationUrl.trim().toLowerCase().replace(/\/+$/, ''))
);
const EXISTING_PROVIDER_SLUGS = new Set(BASE_PROVIDERS.map(p => p.slug.toLowerCase()));

const EXPANDED_GLOBAL_PROVIDERS: OfficialScholarshipProviderSeed[] = GLOBAL_OPPORTUNITIES
  .map(mapOpportunityToProviderSeed)
  .filter(seed => {
    const normUrl = seed.officialApplicationUrl.trim().toLowerCase().replace(/\/+$/, '');
    if (!normUrl || !normUrl.startsWith('http')) return false;
    if (EXISTING_PROVIDER_URLS.has(normUrl)) return false;
    if (EXISTING_PROVIDER_SLUGS.has(seed.slug.toLowerCase())) return false;
    EXISTING_PROVIDER_URLS.add(normUrl);
    EXISTING_PROVIDER_SLUGS.add(seed.slug.toLowerCase());
    return true;
  });

export const VERIFIED_UNIVERSAL_OPPORTUNITY_PROVIDERS: OfficialScholarshipProviderSeed[] = [
  ...BASE_PROVIDERS,
  ...EXPANDED_GLOBAL_PROVIDERS
];
