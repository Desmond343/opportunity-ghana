import type { DiscoveredOpportunityCandidate } from '../types/scholarshipResearch.ts';

const NOW = '2026-12-01T00:00:00.000Z';

export type OfficialScholarshipProviderSeed = Omit<
  DiscoveredOpportunityCandidate,
  | 'id'
  | 'qualityScore'
  | 'qualityFlags'
  | 'duplicateStatus'
  | 'matchedExistingId'
  | 'verificationStatus'
  | 'verificationNotes'
  | 'status'
  | 'publishedSlug'
  | 'publishedOpportunityId'
  | 'researchRunId'
  | 'createdAt'
>;

export const VERIFIED_OFFICIAL_SCHOLARSHIP_PROVIDERS: OfficialScholarshipProviderSeed[] = [
  {
    title: 'GETFund Local Undergraduate & Postgraduate Scholarship',
    slug: 'getfund-local-scholarship-provider',
    providerName: 'Ghana Education Trust Fund (GETFund)',
    providerType: 'government',
    category: 'Scholarships',
    subcategory: 'Local Tertiary',
    studyLevel: 'Undergraduate & Postgraduate',
    fieldOfStudy: 'All Accredited Fields',
    description: 'Official Ghanaian government trust fund offering local tuition and academic fee scholarships across accredited universities and colleges.',
    location: 'Ghana',
    country: 'Ghana',
    region: 'All Ghana',
    ghanaEligibilityConfirmed: true,
    ghanaEligibilityStatus: 'Confirmed',
    eligibilityDescription: 'Open to Ghanaian citizens admitted to GTEC-accredited tertiary institutions.',
    fundingType: 'Fully / Partially Funded',
    fundingDetails: 'Tuition, academic facility user fees, and approved stipends.',
    benefits: ['Tuition coverage', 'Academic fees', 'Stipend'],
    requirements: ['Ghanaian citizenship', 'Valid admission letter', 'Academic transcripts'],
    deadline: '2027-02-28',
    isDeadlineVerified: true,
    academicYear: '2026/2027',
    officialApplicationUrl: 'https://scholarships.getfund.gov.gh',
    applicationInstructions: 'Create an account on the GETFund portal, upload your admission letter and transcripts, and submit before closing.',
    sourceName: 'GETFund Scholarship Portal',
    sourceUrl: 'https://scholarships.getfund.gov.gh',
    sourceTier: 'tier2_government_education',
    sourceLastChecked: NOW,
    isImageVerified: true,
    imageUrl: '/images/scholarships/getfund_ghana.svg'
  },
  {
    title: 'Chevening UK Government Scholarships (Ghana)',
    slug: 'chevening-uk-scholarships-provider',
    providerName: 'UK Foreign, Commonwealth & Development Office',
    providerType: 'bilateral',
    category: 'Scholarships',
    subcategory: 'International Masters',
    studyLevel: "Master's",
    fieldOfStudy: 'All Fields',
    description: 'Fully funded one-year UK master’s scholarships for emerging Ghanaian leaders.',
    location: 'United Kingdom',
    country: 'United Kingdom',
    destinationCountry: 'United Kingdom',
    ghanaEligibilityConfirmed: true,
    ghanaEligibilityStatus: 'Confirmed',
    eligibilityDescription: 'Ghanaian citizens with an undergraduate degree and at least 2 years of work experience.',
    fundingType: 'Fully Funded',
    fundingDetails: 'Tuition, flights, monthly stipend, and visa fees.',
    benefits: ['Full tuition', 'Return flights', 'Monthly living stipend'],
    requirements: ['Bachelor’s degree', '2 years work experience', 'Leadership potential'],
    deadline: '2027-11-04',
    isDeadlineVerified: true,
    academicYear: '2027/2028',
    officialApplicationUrl: 'https://www.chevening.org/scholarship/ghana/',
    applicationInstructions: 'Apply directly through the official Chevening online application system.',
    sourceName: 'Chevening Official',
    sourceUrl: 'https://www.chevening.org/scholarship/ghana/',
    sourceTier: 'tier1_official_provider',
    sourceLastChecked: NOW,
    isImageVerified: true,
    imageUrl: '/images/scholarships/chevening_uk.svg'
  },
  {
    title: 'Mastercard Foundation Scholars Program at KNUST',
    slug: 'mcf-knust-provider',
    providerName: 'Mastercard Foundation & KNUST',
    providerType: 'foundation',
    category: 'Scholarships',
    subcategory: 'Undergraduate Full Scholarship',
    studyLevel: 'Undergraduate',
    fieldOfStudy: 'STEM, Agriculture, Business & Social Sciences',
    description: 'Full undergraduate scholarship including tuition, accommodation, laptop, stipend, and leadership mentorship at KNUST.',
    location: 'Kumasi, Ghana',
    country: 'Ghana',
    region: 'Ashanti',
    ghanaEligibilityConfirmed: true,
    ghanaEligibilityStatus: 'Confirmed',
    eligibilityDescription: 'Open to Ghanaian and African youth demonstrating academic talent and financial need.',
    fundingType: 'Fully Funded',
    fundingDetails: 'Full tuition, accommodation, laptop, books, and monthly stipend.',
    benefits: ['Full tuition', 'Hostel accommodation', 'Laptop', 'Monthly stipend'],
    requirements: ['WASSCE qualification', 'Financial need', 'Leadership commitment'],
    deadline: '2027-05-31',
    isDeadlineVerified: true,
    academicYear: '2027/2028',
    officialApplicationUrl: 'https://mcf.knust.edu.gh',
    applicationInstructions: 'Submit application via mcf.knust.edu.gh along with academic records and recommendation letters.',
    sourceName: 'KNUST Mastercard Foundation Scholars Program',
    sourceUrl: 'https://mcf.knust.edu.gh',
    sourceTier: 'tier1_official_provider',
    sourceLastChecked: NOW,
    isImageVerified: true,
    imageUrl: '/images/scholarships/knust_mcf.svg'
  }
];
