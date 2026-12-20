import { Institution, InstitutionType } from '../../types/institution';

export const INSTITUTION_TYPES: InstitutionType[] = [
  'Public Traditional University',
  'Public Technical University',
  'Chartered Private University',
  'Private University College',
  'Public College of Education',
  'Private College of Education',
  'Public Nursing & Health Training College',
  'Private Nursing & Health Training College',
  'Public Professional & Specialised Institution'
];

export const GHANA_REGIONS: string[] = [
  'All Regions',
  'Greater Accra',
  'Ashanti',
  'Central',
  'Eastern',
  'Western',
  'Volta',
  'Northern',
  'Bono',
  'Upper East',
  'Upper West',
  'Bono East',
  'Ahafo',
  'Savannah',
  'North East',
  'Oti',
  'Western North',
  'Nationwide'
];

interface InstitutionSeed {
  id: string;
  slug: string;
  name: string;
  shortName: string;
  institutionType: InstitutionType;
  region: string;
  city: string;
  campus: string;
  address: string;
  gps?: string;
  phone: string;
  email: string;
  admissionsEmail: string;
  officialWebsiteUrl: string;
  admissionsPageUrl: string;
  applicationPortalUrl: string;
  studentPortalUrl?: string;
  programmesCatalogueUrl?: string;
  accreditingBody?: string;
  isChartered?: boolean;
  presidentialCharterYear?: number;
  feeGHS: number;
  voucherVendor: string;
  ussdCode?: string;
  faculties: string[];
  featuredProgrammes: Array<{
    name: string;
    level: 'Undergraduate' | 'Postgraduate' | 'Diploma' | 'HND' | 'Certificate';
    faculty: string;
    durationYears: number;
  }>;
  openDate: string;
  closeDate: string;
  pgCloseDate?: string;
  isFeatured?: boolean;
  badgeColor?: string;
}

const VERIFIED_SEEDS: InstitutionSeed[] = [
  {
    id: 'inst-ug-legon',
    slug: 'university-of-ghana',
    name: 'University of Ghana',
    shortName: 'UG',
    institutionType: 'Public Traditional University',
    region: 'Greater Accra',
    city: 'Accra',
    campus: 'Legon Main Campus',
    address: 'P.O. Box LG 25, Legon, Accra',
    gps: 'GA-489-0236',
    phone: '+233 30 221 3850',
    email: 'info@ug.edu.gh',
    admissionsEmail: 'admissions@ug.edu.gh',
    officialWebsiteUrl: 'https://www.ug.edu.gh',
    admissionsPageUrl: 'https://admissions.ug.edu.gh',
    applicationPortalUrl: 'https://apply.ug.edu.gh',
    studentPortalUrl: 'https://sts.ug.edu.gh',
    programmesCatalogueUrl: 'https://www.ug.edu.gh/programme-catalogue',
    feeGHS: 220,
    voucherVendor: 'Ecobank, GCB Bank, Fidelity Bank, Zenith Bank & USSD',
    ussdCode: '*887*9#',
    faculties: ['College of Basic & Applied Sciences', 'College of Health Sciences', 'College of Humanities', 'College of Education'],
    featuredProgrammes: [
      { name: 'BSc Computer Science', level: 'Undergraduate', faculty: 'Basic & Applied Sciences', durationYears: 4 },
      { name: 'Bachelor of Laws (LLB)', level: 'Undergraduate', faculty: 'School of Law', durationYears: 4 },
      { name: 'MBChB Medicine & Surgery', level: 'Undergraduate', faculty: 'Health Sciences', durationYears: 6 },
      { name: 'MSc Data Science & Analytics', level: 'Postgraduate', faculty: 'Basic & Applied Sciences', durationYears: 2 }
    ],
    openDate: '2026-10-01',
    closeDate: '2027-02-28',
    pgCloseDate: '2027-03-31',
    isFeatured: true,
    badgeColor: '#0B2E59'
  },
  {
    id: 'inst-knust-kumasi',
    slug: 'knust-kumasi',
    name: 'Kwame Nkrumah University of Science and Technology',
    shortName: 'KNUST',
    institutionType: 'Public Traditional University',
    region: 'Ashanti',
    city: 'Kumasi',
    campus: 'Main Campus, Ayigya',
    address: 'Private Mail Bag, University Post Office, Kumasi',
    gps: 'AK-385-1973',
    phone: '+233 32 206 0444',
    email: 'info@knust.edu.gh',
    admissionsEmail: 'admissions@knust.edu.gh',
    officialWebsiteUrl: 'https://www.knust.edu.gh',
    admissionsPageUrl: 'https://admissions.knust.edu.gh',
    applicationPortalUrl: 'https://apps.knust.edu.gh/admissions',
    studentPortalUrl: 'https://apps.knust.edu.gh/students',
    feeGHS: 220,
    voucherVendor: 'GCB Bank, Ecobank, Ghana Post & USSD',
    ussdCode: '*447*160#',
    faculties: ['College of Engineering', 'College of Science', 'College of Health Sciences', 'College of Art & Built Environment'],
    featuredProgrammes: [
      { name: 'BSc Civil Engineering', level: 'Undergraduate', faculty: 'Engineering', durationYears: 4 },
      { name: 'BSc Computer Engineering', level: 'Undergraduate', faculty: 'Engineering', durationYears: 4 },
      { name: 'Doctor of Pharmacy (PharmD)', level: 'Undergraduate', faculty: 'Health Sciences', durationYears: 6 },
      { name: 'MSc Artificial Intelligence', level: 'Postgraduate', faculty: 'Science', durationYears: 2 }
    ],
    openDate: '2026-10-01',
    closeDate: '2027-02-20',
    pgCloseDate: '2027-04-15',
    isFeatured: true,
    badgeColor: '#6D1B2A'
  },
  {
    id: 'inst-ucc-capecoast',
    slug: 'university-of-cape-coast',
    name: 'University of Cape Coast',
    shortName: 'UCC',
    institutionType: 'Public Traditional University',
    region: 'Central',
    city: 'Cape Coast',
    campus: 'Cape Coast Main Campus',
    address: 'Private Mail Bag, University Post Office, Cape Coast',
    gps: 'CC-145-8754',
    phone: '+233 33 213 2440',
    email: 'registrar@ucc.edu.gh',
    admissionsEmail: 'admissions@ucc.edu.gh',
    officialWebsiteUrl: 'https://ucc.edu.gh',
    admissionsPageUrl: 'https://ucc.edu.gh/admissions',
    applicationPortalUrl: 'https://apply.ucc.edu.gh',
    studentPortalUrl: 'https://portal.ucc.edu.gh',
    feeGHS: 220,
    voucherVendor: 'GCB Bank, Zenith Bank, Consolidated Bank Ghana & Ghana Post',
    faculties: ['College of Humanities & Legal Studies', 'College of Education Studies', 'College of Agriculture & Natural Sciences', 'College of Health & Allied Sciences'],
    featuredProgrammes: [
      { name: 'BCom Accounting', level: 'Undergraduate', faculty: 'School of Business', durationYears: 4 },
      { name: 'BSc Biomedical Sciences', level: 'Undergraduate', faculty: 'Health & Allied Sciences', durationYears: 4 },
      { name: 'BEd Mathematics', level: 'Undergraduate', faculty: 'Education Studies', durationYears: 4 }
    ],
    openDate: '2026-10-15',
    closeDate: '2027-03-15',
    pgCloseDate: '2027-04-30',
    isFeatured: true,
    badgeColor: '#0C4A6E'
  },
  {
    id: 'inst-uew-winneba',
    slug: 'university-of-education-winneba',
    name: 'University of Education, Winneba',
    shortName: 'UEW',
    institutionType: 'Public Traditional University',
    region: 'Central',
    city: 'Winneba',
    campus: 'Winneba North/South/Central',
    address: 'P.O. Box 25, Winneba',
    gps: 'CE-002-1129',
    phone: '+233 33 232 2139',
    email: 'info@uew.edu.gh',
    admissionsEmail: 'admissions@uew.edu.gh',
    officialWebsiteUrl: 'https://www.uew.edu.gh',
    admissionsPageUrl: 'https://www.uew.edu.gh/admissions',
    applicationPortalUrl: 'https://admissions.uew.edu.gh',
    studentPortalUrl: 'https://portal.uew.edu.gh',
    feeGHS: 255,
    voucherVendor: 'GCB Bank, Ghana Post & E-voucher Shortcode',
    faculties: ['Faculty of Educational Studies', 'Faculty of Science Education', 'Faculty of Languages Education', 'School of Creative Arts'],
    featuredProgrammes: [
      { name: 'BEd Early Grade Education', level: 'Undergraduate', faculty: 'Educational Studies', durationYears: 4 },
      { name: 'BEd Information & Communication Technology', level: 'Undergraduate', faculty: 'Science Education', durationYears: 4 },
      { name: 'MPhil Educational Leadership', level: 'Postgraduate', faculty: 'Educational Studies', durationYears: 2 }
    ],
    openDate: '2026-11-01',
    closeDate: '2027-03-31',
    isFeatured: true,
    badgeColor: '#1E3A8A'
  },
  {
    id: 'inst-uds-tamale',
    slug: 'university-for-development-studies',
    name: 'University for Development Studies',
    shortName: 'UDS',
    institutionType: 'Public Traditional University',
    region: 'Northern',
    city: 'Tamale',
    campus: 'Tamale & Nyankpala Campuses',
    address: 'P.O. Box TL 1350, Tamale',
    gps: 'NT-0155-7615',
    phone: '+233 37 209 3697',
    email: 'info@uds.edu.gh',
    admissionsEmail: 'admissions@uds.edu.gh',
    officialWebsiteUrl: 'https://www.uds.edu.gh',
    admissionsPageUrl: 'https://admissions.uds.edu.gh',
    applicationPortalUrl: 'https://admissions.uds.edu.gh/apply',
    studentPortalUrl: 'https://fms.uds.edu.gh',
    feeGHS: 200,
    voucherVendor: 'GCB Bank, Ecobank, ADB, Ghana Post & USSD',
    faculties: ['School of Medicine', 'Faculty of Agriculture, Food & Consumer Sciences', 'Faculty of Physical Sciences', 'School of Public Health'],
    featuredProgrammes: [
      { name: 'BSc Agriculture Technology', level: 'Undergraduate', faculty: 'Agriculture', durationYears: 4 },
      { name: 'BSc Nursing', level: 'Undergraduate', faculty: 'Nursing & Midwifery', durationYears: 4 },
      { name: 'MBChB Medicine & Surgery', level: 'Undergraduate', faculty: 'School of Medicine', durationYears: 6 }
    ],
    openDate: '2026-10-15',
    closeDate: '2027-03-10',
    badgeColor: '#14532D'
  },
  {
    id: 'inst-uhas-ho',
    slug: 'university-of-health-and-allied-sciences',
    name: 'University of Health and Allied Sciences',
    shortName: 'UHAS',
    institutionType: 'Public Traditional University',
    region: 'Volta',
    city: 'Ho',
    campus: 'Sokode-Lokoe Main Campus',
    address: 'PMB 31, Ho, Volta Region',
    gps: 'VH-0035-8443',
    phone: '+233 36 219 6122',
    email: 'info@uhas.edu.gh',
    admissionsEmail: 'admissions@uhas.edu.gh',
    officialWebsiteUrl: 'https://www.uhas.edu.gh',
    admissionsPageUrl: 'https://www.uhas.edu.gh/admissions',
    applicationPortalUrl: 'https://admissions.uhas.edu.gh',
    feeGHS: 220,
    voucherVendor: 'GCB Bank, ADB, Zenith Bank & Ghana Post',
    faculties: ['School of Medicine', 'School of Nursing & Midwifery', 'School of Public Health', 'School of Allied Health Sciences'],
    featuredProgrammes: [
      { name: 'BSc Public Health', level: 'Undergraduate', faculty: 'Public Health', durationYears: 4 },
      { name: 'BSc Medical Laboratory Science', level: 'Undergraduate', faculty: 'Allied Health Sciences', durationYears: 4 },
      { name: 'BSc Midwifery', level: 'Undergraduate', faculty: 'Nursing & Midwifery', durationYears: 4 }
    ],
    openDate: '2026-10-20',
    closeDate: '2027-02-28',
    badgeColor: '#0F766E'
  },
  {
    id: 'inst-umat-tarkwa',
    slug: 'university-of-mines-and-technology',
    name: 'University of Mines and Technology',
    shortName: 'UMaT',
    institutionType: 'Public Traditional University',
    region: 'Western',
    city: 'Tarkwa',
    campus: 'Tarkwa Main Campus',
    address: 'P.O. Box 237, Tarkwa',
    gps: 'WT-0005-9380',
    phone: '+233 31 232 0324',
    email: 'info@umat.edu.gh',
    admissionsEmail: 'admissions@umat.edu.gh',
    officialWebsiteUrl: 'https://www.umat.edu.gh',
    admissionsPageUrl: 'https://www.umat.edu.gh/admissions',
    applicationPortalUrl: 'https://portal.umat.edu.gh/admissions',
    studentPortalUrl: 'https://portal.umat.edu.gh',
    feeGHS: 220,
    voucherVendor: 'GCB Bank, Zenith Bank & Ecobank',
    faculties: ['Faculty of Mineral Resources Technology', 'Faculty of Engineering', 'Faculty of Computing & Mathematical Sciences'],
    featuredProgrammes: [
      { name: 'BSc Mining Engineering', level: 'Undergraduate', faculty: 'Mineral Resources Technology', durationYears: 4 },
      { name: 'BSc Petroleum Engineering', level: 'Undergraduate', faculty: 'Mineral Resources Technology', durationYears: 4 },
      { name: 'BSc Renewable Energy Engineering', level: 'Undergraduate', faculty: 'Engineering', durationYears: 4 }
    ],
    openDate: '2026-10-15',
    closeDate: '2027-03-15',
    badgeColor: '#15803D'
  },
  {
    id: 'inst-upsa-accra',
    slug: 'upsa-accra',
    name: 'University of Professional Studies, Accra',
    shortName: 'UPSA',
    institutionType: 'Public Traditional University',
    region: 'Greater Accra',
    city: 'Accra',
    campus: 'East Legon Campus',
    address: 'P.O. Box LG 149, Legon, Accra',
    gps: 'GM-003-8931',
    phone: '+233 30 393 7542',
    email: 'info@upsa.edu.gh',
    admissionsEmail: 'admissions@upsa.edu.gh',
    officialWebsiteUrl: 'https://upsa.edu.gh',
    admissionsPageUrl: 'https://upsa.edu.gh/admissions',
    applicationPortalUrl: 'https://admissions.upsa.edu.gh',
    studentPortalUrl: 'https://sip.upsa.edu.gh',
    feeGHS: 200,
    voucherVendor: 'Access Bank, Ecobank, GCB Bank & Ghana Post',
    faculties: ['Faculty of Accounting & Finance', 'Faculty of Management Studies', 'UPSA Law School', 'Faculty of Information Technology & Communication'],
    featuredProgrammes: [
      { name: 'BSc Accounting & Finance', level: 'Undergraduate', faculty: 'Accounting & Finance', durationYears: 4 },
      { name: 'Bachelor of Laws (LLB)', level: 'Undergraduate', faculty: 'Law School', durationYears: 4 },
      { name: 'MBA Corporate Governance', level: 'Postgraduate', faculty: 'School of Graduate Studies', durationYears: 2 }
    ],
    openDate: '2026-11-01',
    closeDate: '2027-03-31',
    isFeatured: true,
    badgeColor: '#1E293B'
  },
  {
    id: 'inst-uenr-sunyani',
    slug: 'university-of-energy-and-natural-resources',
    name: 'University of Energy and Natural Resources',
    shortName: 'UENR',
    institutionType: 'Public Traditional University',
    region: 'Bono',
    city: 'Sunyani',
    campus: 'Sunyani Main Campus',
    address: 'P.O. Box 214, Sunyani',
    gps: 'BS-0061-2164',
    phone: '+233 35 202 8000',
    email: 'info@uenr.edu.gh',
    admissionsEmail: 'admissions@uenr.edu.gh',
    officialWebsiteUrl: 'https://uenr.edu.gh',
    admissionsPageUrl: 'https://admissions.uenr.edu.gh',
    applicationPortalUrl: 'https://admissions.uenr.edu.gh/apply',
    feeGHS: 220,
    voucherVendor: 'GCB Bank, ADB, Fidelity Bank & Ghana Post',
    faculties: ['School of Energy', 'School of Natural Resources', 'School of Engineering', 'School of Sciences'],
    featuredProgrammes: [
      { name: 'BSc Electrical & Electronic Engineering', level: 'Undergraduate', faculty: 'Engineering', durationYears: 4 },
      { name: 'BSc Environmental Engineering', level: 'Undergraduate', faculty: 'Engineering', durationYears: 4 },
      { name: 'BSc Forestry & Wildlife', level: 'Undergraduate', faculty: 'Natural Resources', durationYears: 4 }
    ],
    openDate: '2026-10-15',
    closeDate: '2027-03-20',
    badgeColor: '#166534'
  },
  {
    id: 'inst-gctu-accra',
    slug: 'gctu-accra',
    name: 'Ghana Communication Technology University',
    shortName: 'GCTU',
    institutionType: 'Public Traditional University',
    region: 'Greater Accra',
    city: 'Accra',
    campus: 'Tesano Main Campus',
    address: 'PMB 100, Accra-North',
    gps: 'GA-166-2652',
    phone: '+233 30 222 1446',
    email: 'info@gctu.edu.gh',
    admissionsEmail: 'admissions@gctu.edu.gh',
    officialWebsiteUrl: 'https://site.gctu.edu.gh',
    admissionsPageUrl: 'https://site.gctu.edu.gh/admissions',
    applicationPortalUrl: 'https://apply.gctu.edu.gh',
    studentPortalUrl: 'https://portal.gctu.edu.gh',
    feeGHS: 200,
    voucherVendor: 'GCB Bank, Ecobank, CBG & Ghana Post',
    faculties: ['Faculty of Computing & Information Systems', 'Faculty of Engineering', 'GCTU Business School'],
    featuredProgrammes: [
      { name: 'BSc Software Engineering', level: 'Undergraduate', faculty: 'Computing & Information Systems', durationYears: 4 },
      { name: 'BSc Telecommunications Engineering', level: 'Undergraduate', faculty: 'Engineering', durationYears: 4 },
      { name: 'BSc Cybersecurity', level: 'Undergraduate', faculty: 'Computing & Information Systems', durationYears: 4 }
    ],
    openDate: '2026-10-15',
    closeDate: '2027-03-31',
    badgeColor: '#1D4ED8'
  },
  {
    id: 'inst-atu-accra',
    slug: 'accra-technical-university',
    name: 'Accra Technical University',
    shortName: 'ATU',
    institutionType: 'Public Technical University',
    region: 'Greater Accra',
    city: 'Accra',
    campus: 'Barnes Road Main Campus',
    address: 'P.O. Box GP 561, Accra',
    gps: 'GA-106-2535',
    phone: '+233 30 266 2948',
    email: 'info@atu.edu.gh',
    admissionsEmail: 'admissions@atu.edu.gh',
    officialWebsiteUrl: 'https://atu.edu.gh',
    admissionsPageUrl: 'https://atu.edu.gh/admissions',
    applicationPortalUrl: 'https://admissions.atu.edu.gh',
    studentPortalUrl: 'https://sip.atu.edu.gh',
    feeGHS: 180,
    voucherVendor: 'GCB Bank, CBG, Ecobank & USSD',
    faculties: ['Faculty of Engineering', 'Faculty of Applied Sciences', 'Faculty of Business', 'Faculty of Built Environment'],
    featuredProgrammes: [
      { name: 'BTech Mechanical Engineering', level: 'Undergraduate', faculty: 'Engineering', durationYears: 4 },
      { name: 'HND Computer Science', level: 'HND', faculty: 'Applied Sciences', durationYears: 3 },
      { name: 'BTech Hospitality Management', level: 'Undergraduate', faculty: 'Applied Arts', durationYears: 4 }
    ],
    openDate: '2026-11-01',
    closeDate: '2027-04-15',
    badgeColor: '#0369A1'
  },
  {
    id: 'inst-kstu-kumasi',
    slug: 'kumasi-technical-university',
    name: 'Kumasi Technical University',
    shortName: 'KsTU',
    institutionType: 'Public Technical University',
    region: 'Ashanti',
    city: 'Kumasi',
    campus: 'Amakom Main Campus',
    address: 'P.O. Box 854, Kumasi',
    gps: 'AK-065-6724',
    phone: '+233 32 202 2387',
    email: 'info@kstu.edu.gh',
    admissionsEmail: 'admissions@kstu.edu.gh',
    officialWebsiteUrl: 'https://kstu.edu.gh',
    admissionsPageUrl: 'https://kstu.edu.gh/admissions',
    applicationPortalUrl: 'https://admissions.kstu.edu.gh',
    feeGHS: 180,
    voucherVendor: 'GCB Bank, CBG, Ecobank & Ghana Post',
    faculties: ['Faculty of Engineering & Technology', 'Faculty of Applied Sciences & Technology', 'Business School', 'Faculty of Health Sciences'],
    featuredProgrammes: [
      { name: 'BTech Civil Engineering', level: 'Undergraduate', faculty: 'Engineering & Technology', durationYears: 4 },
      { name: 'BTech Automotive Engineering', level: 'Undergraduate', faculty: 'Engineering & Technology', durationYears: 4 },
      { name: 'HND Accountancy', level: 'HND', faculty: 'Business School', durationYears: 3 }
    ],
    openDate: '2026-11-01',
    closeDate: '2027-04-20',
    badgeColor: '#B45309'
  },
  {
    id: 'inst-ttu-takoradi',
    slug: 'takoradi-technical-university',
    name: 'Takoradi Technical University',
    shortName: 'TTU',
    institutionType: 'Public Technical University',
    region: 'Western',
    city: 'Takoradi',
    campus: 'Effia Main Campus',
    address: 'P.O. Box 256, Takoradi',
    gps: 'WS-120-2381',
    phone: '+233 31 202 2643',
    email: 'info@ttu.edu.gh',
    admissionsEmail: 'admissions@ttu.edu.gh',
    officialWebsiteUrl: 'https://ttu.edu.gh',
    admissionsPageUrl: 'https://ttu.edu.gh/admissions',
    applicationPortalUrl: 'https://admissions.ttu.edu.gh',
    feeGHS: 180,
    voucherVendor: 'GCB Bank, Zenith Bank & Ghana Post',
    faculties: ['Faculty of Engineering', 'Faculty of Applied Arts & Technology', 'Faculty of Business Studies', 'Faculty of Maritime & Nautical Studies'],
    featuredProgrammes: [
      { name: 'BTech Oil & Gas Engineering', level: 'Undergraduate', faculty: 'Engineering', durationYears: 4 },
      { name: 'HND Graphic Design Technology', level: 'HND', faculty: 'Applied Arts & Technology', durationYears: 3 },
      { name: 'BTech Logistics & Supply Chain', level: 'Undergraduate', faculty: 'Business Studies', durationYears: 4 }
    ],
    openDate: '2026-11-01',
    closeDate: '2027-04-30',
    badgeColor: '#4338CA'
  },
  {
    id: 'inst-cctu-capecoast',
    slug: 'cape-coast-technical-university',
    name: 'Cape Coast Technical University',
    shortName: 'CCTU',
    institutionType: 'Public Technical University',
    region: 'Central',
    city: 'Cape Coast',
    campus: 'Pedu Main Campus',
    address: 'P.O. Box DL 50, Cape Coast',
    gps: 'CC-096-2671',
    phone: '+233 33 213 3090',
    email: 'info@cctu.edu.gh',
    admissionsEmail: 'admissions@cctu.edu.gh',
    officialWebsiteUrl: 'https://cctu.edu.gh',
    admissionsPageUrl: 'https://cctu.edu.gh/admissions',
    applicationPortalUrl: 'https://cctu.online/admissions',
    feeGHS: 170,
    voucherVendor: 'GCB Bank, ADB & Ghana Post',
    faculties: ['School of Engineering', 'School of Applied Sciences & Arts', 'School of Business & Management Studies'],
    featuredProgrammes: [
      { name: 'BTech Building Technology', level: 'Undergraduate', faculty: 'School of Engineering', durationYears: 4 },
      { name: 'HND Tourism Management', level: 'HND', faculty: 'Applied Sciences & Arts', durationYears: 3 }
    ],
    openDate: '2026-11-01',
    closeDate: '2027-04-30',
    badgeColor: '#0E7490'
  },
  {
    id: 'inst-ktu-koforidua',
    slug: 'koforidua-technical-university',
    name: 'Koforidua Technical University',
    shortName: 'KTU',
    institutionType: 'Public Technical University',
    region: 'Eastern',
    city: 'Koforidua',
    campus: 'Koforidua Main Campus',
    address: 'P.O. Box KF 981, Koforidua',
    gps: 'EN-015-9940',
    phone: '+233 34 202 2890',
    email: 'info@ktu.edu.gh',
    admissionsEmail: 'admissions@ktu.edu.gh',
    officialWebsiteUrl: 'https://www.ktu.edu.gh',
    admissionsPageUrl: 'https://www.ktu.edu.gh/admissions',
    applicationPortalUrl: 'https://admissions.ktu.edu.gh',
    feeGHS: 180,
    voucherVendor: 'GCB Bank, CBG & Ghana Post',
    faculties: ['Faculty of Engineering', 'Faculty of Applied Science & Technology', 'Faculty of Business & Management Studies'],
    featuredProgrammes: [
      { name: 'BTech Renewable Energy Systems', level: 'Undergraduate', faculty: 'Engineering', durationYears: 4 },
      { name: 'BTech Computer Science', level: 'Undergraduate', faculty: 'Applied Science & Technology', durationYears: 4 }
    ],
    openDate: '2026-11-01',
    closeDate: '2027-04-30',
    badgeColor: '#0F766E'
  },
  {
    id: 'inst-htu-ho',
    slug: 'ho-technical-university',
    name: 'Ho Technical University',
    shortName: 'HTU',
    institutionType: 'Public Technical University',
    region: 'Volta',
    city: 'Ho',
    campus: 'Ho Main Campus',
    address: 'P.O. Box HP 217, Ho',
    gps: 'VH-0022-4501',
    phone: '+233 36 202 6456',
    email: 'info@htu.edu.gh',
    admissionsEmail: 'admissions@htu.edu.gh',
    officialWebsiteUrl: 'https://htu.edu.gh',
    admissionsPageUrl: 'https://htu.edu.gh/admissions',
    applicationPortalUrl: 'https://app.htu.edu.gh/admissions',
    studentPortalUrl: 'https://app.htu.edu.gh/portal',
    feeGHS: 170,
    voucherVendor: 'GCB Bank, ADB, Fidelity Bank & Ghana Post',
    faculties: ['Faculty of Engineering', 'Faculty of Applied Sciences & Technology', 'HTU Business School', 'Faculty of Art & Design'],
    featuredProgrammes: [
      { name: 'BTech Hospitality & Tourism Management', level: 'Undergraduate', faculty: 'Applied Sciences & Technology', durationYears: 4 },
      { name: 'BTech Agricultural Engineering', level: 'Undergraduate', faculty: 'Engineering', durationYears: 4 },
      { name: 'HND Fashion Design & Textiles', level: 'HND', faculty: 'Art & Design', durationYears: 3 }
    ],
    openDate: '2026-11-01',
    closeDate: '2027-04-30',
    badgeColor: '#7C2D12'
  },
  {
    id: 'inst-ashesi-berekuso',
    slug: 'ashesi-university',
    name: 'Ashesi University',
    shortName: 'Ashesi',
    institutionType: 'Chartered Private University',
    region: 'Eastern',
    city: 'Berekuso',
    campus: 'Berekuso Main Campus',
    address: '1 University Avenue, Berekuso, Eastern Region',
    gps: 'EO-0211-8432',
    phone: '+233 30 261 0330',
    email: 'info@ashesi.edu.gh',
    admissionsEmail: 'admissions@ashesi.edu.gh',
    officialWebsiteUrl: 'https://ashesi.edu.gh',
    admissionsPageUrl: 'https://ashesi.edu.gh/admissions',
    applicationPortalUrl: 'https://admissions.ashesi.edu.gh',
    isChartered: true,
    presidentialCharterYear: 2018,
    feeGHS: 150,
    voucherVendor: 'Ashesi Admissions Portal Online Payment / Mobile Money',
    faculties: ['Computer Science & Information Systems', 'Engineering', 'Business Administration'],
    featuredProgrammes: [
      { name: 'BSc Computer Science', level: 'Undergraduate', faculty: 'Computer Science', durationYears: 4 },
      { name: 'BSc Electrical & Electronic Engineering', level: 'Undergraduate', faculty: 'Engineering', durationYears: 4 },
      { name: 'BSc Business Administration', level: 'Undergraduate', faculty: 'Business Administration', durationYears: 4 }
    ],
    openDate: '2026-10-01',
    closeDate: '2027-03-31',
    isFeatured: true,
    badgeColor: '#881337'
  },
  {
    id: 'inst-central-accra',
    slug: 'central-university',
    name: 'Central University',
    shortName: 'CU',
    institutionType: 'Chartered Private University',
    region: 'Greater Accra',
    city: 'Miotso',
    campus: 'Miotso Main Campus',
    address: 'P.O. Box 2305, Tema',
    gps: 'GN-0428-9214',
    phone: '+233 30 331 8580',
    email: 'info@central.edu.gh',
    admissionsEmail: 'admissions@central.edu.gh',
    officialWebsiteUrl: 'https://www.central.edu.gh',
    admissionsPageUrl: 'https://www.central.edu.gh/admissions',
    applicationPortalUrl: 'https://admissions.central.edu.gh',
    isChartered: true,
    presidentialCharterYear: 2016,
    feeGHS: 180,
    voucherVendor: 'GCB Bank, Ecobank, Zenith Bank & Online Portal',
    faculties: ['Central Business School', 'Faculty of Law', 'School of Pharmacy', 'School of Architecture & Design'],
    featuredProgrammes: [
      { name: 'BSc Nursing', level: 'Undergraduate', faculty: 'School of Medicine & Health Sciences', durationYears: 4 },
      { name: 'Bachelor of Laws (LLB)', level: 'Undergraduate', faculty: 'Faculty of Law', durationYears: 4 },
      { name: 'BSc Architecture', level: 'Undergraduate', faculty: 'Architecture & Design', durationYears: 4 }
    ],
    openDate: '2026-11-01',
    closeDate: '2027-05-15',
    badgeColor: '#991B1B'
  },
  {
    id: 'inst-gimpa-accra',
    slug: 'gimpa-accra',
    name: 'Ghana Institute of Management and Public Administration',
    shortName: 'GIMPA',
    institutionType: 'Public Professional & Specialised Institution',
    region: 'Greater Accra',
    city: 'Accra',
    campus: 'Greenhill Main Campus',
    address: 'P.O. Box AH 50, Achimota, Accra',
    gps: 'GA-421-9810',
    phone: '+233 30 240 1681',
    email: 'info@gimpa.edu.gh',
    admissionsEmail: 'admissions@gimpa.edu.gh',
    officialWebsiteUrl: 'https://www.gimpa.edu.gh',
    admissionsPageUrl: 'https://www.gimpa.edu.gh/admissions',
    applicationPortalUrl: 'https://apply.gimpa.edu.gh',
    studentPortalUrl: 'https://sis.gimpa.edu.gh',
    feeGHS: 250,
    voucherVendor: 'GCB Bank, Zenith Bank, Ecobank & Fidelity Bank',
    faculties: ['GIMPA Business School', 'GIMPA Law School', 'School of Public Service & Governance', 'School of Technology'],
    featuredProgrammes: [
      { name: 'BSc Governance & Leadership', level: 'Undergraduate', faculty: 'Public Service & Governance', durationYears: 4 },
      { name: 'Bachelor of Laws (LLB)', level: 'Undergraduate', faculty: 'GIMPA Law School', durationYears: 4 },
      { name: 'MSc Public Sector Management', level: 'Postgraduate', faculty: 'Public Service & Governance', durationYears: 2 }
    ],
    openDate: '2026-11-01',
    closeDate: '2027-04-30',
    isFeatured: true,
    badgeColor: '#065F46'
  },
  {
    id: 'inst-princof-coe-ghana',
    slug: 'public-colleges-of-education-princof',
    name: 'Public Colleges of Education (PRINCOF)',
    shortName: 'PRINCOF',
    institutionType: 'Public College of Education',
    region: 'Nationwide',
    city: 'Accra',
    campus: '46 Accredited Public Colleges Nationwide',
    address: 'P.O. Box M 45, Ministries, Accra',
    phone: '+233 30 266 2274',
    email: 'info@princof.edu.gh',
    admissionsEmail: 'admissions@princof.edu.gh',
    officialWebsiteUrl: 'https://princof.edu.gh',
    admissionsPageUrl: 'https://princof.edu.gh/admissions',
    applicationPortalUrl: 'https://admission.coeportal.edu.gh',
    accreditingBody: 'Ghana Tertiary Education Commission (GTEC) & National Teaching Council (NTC)',
    feeGHS: 250,
    voucherVendor: 'CBG, GCB Bank, Ghana Post & Mobile Money USSD',
    ussdCode: '*924*8#',
    faculties: ['Early Grade Education', 'Upper Primary Education', 'Junior High School Education'],
    featuredProgrammes: [
      { name: 'BEd Early Grade Education', level: 'Undergraduate', faculty: 'Early Grade Education', durationYears: 4 },
      { name: 'BEd Primary Education', level: 'Undergraduate', faculty: 'Upper Primary Education', durationYears: 4 },
      { name: 'BEd JHS Science & Mathematics', level: 'Undergraduate', faculty: 'Junior High School Education', durationYears: 4 }
    ],
    openDate: '2026-12-01',
    closeDate: '2027-05-31',
    badgeColor: '#1E40AF'
  },
  {
    id: 'inst-moh-nursing-ghana',
    slug: 'moh-nursing-health-training-colleges',
    name: 'Public Nursing & Health Training Colleges (MOH)',
    shortName: 'MOH-HTC',
    institutionType: 'Public Nursing & Health Training College',
    region: 'Nationwide',
    city: 'Accra',
    campus: 'All Accredited Health Training Institutions',
    address: 'P.O. Box MB 44, Ministries, Accra',
    phone: '+233 30 268 4262',
    email: 'info@moh.gov.gh',
    admissionsEmail: 'admissions@healthtraining.gov.gh',
    officialWebsiteUrl: 'https://www.moh.gov.gh',
    admissionsPageUrl: 'https://healthtraining.gov.gh',
    applicationPortalUrl: 'https://register.healthtraining.gov.gh',
    accreditingBody: 'GTEC, Nursing & Midwifery Council (NMC) & Allied Health Professions Council',
    feeGHS: 200,
    voucherVendor: 'GCB Bank & ADB Bank',
    faculties: ['Nursing & Midwifery', 'Community Health Nursing', 'Allied Health Sciences', 'Pharmacy Technology'],
    featuredProgrammes: [
      { name: 'Diploma in Registered General Nursing', level: 'Diploma', faculty: 'Nursing & Midwifery', durationYears: 3 },
      { name: 'Diploma in Registered Midwifery', level: 'Diploma', faculty: 'Nursing & Midwifery', durationYears: 3 },
      { name: 'Certificate in Community Health Nursing', level: 'Certificate', faculty: 'Community Health Nursing', durationYears: 2 }
    ],
    openDate: '2026-12-01',
    closeDate: '2027-06-30',
    badgeColor: '#047857'
  }
];

function buildInstitution(seed: InstitutionSeed): Institution {
  const cycles = [
    {
      id: `${seed.id}-ug-2026-2027`,
      category:
        seed.institutionType === 'Public College of Education'
          ? ('Teacher Education (PRINCOF)' as const)
          : seed.institutionType === 'Public Nursing & Health Training College'
          ? ('Health Training / Nursing' as const)
          : ('Undergraduate Regular' as const),
      academicYear: '2026/2027',
      title: `${seed.shortName} 2026/2027 Admissions Cycle`,
      description: `Official admissions intake for ${seed.name}. Applicants must purchase an authorized e-voucher and submit applications strictly through the official portal.`,
      applicationOpenDate: seed.openDate,
      applicationCloseDate: seed.closeDate,
      status: 'OPEN' as const,
      feeInfo: {
        amountGHS: seed.feeGHS,
        voucherVendor: seed.voucherVendor,
        ussdCode: seed.ussdCode,
        isPublished: true
      },
      eligibility: [
        'WASSCE/SSSCE applicants with credits (A1–C6 / A–D) in three core subjects (English, Core Maths, Integrated Science/Social Studies)',
        'Three relevant elective subjects with aggregate cut-off varying by programme'
      ],
      targetAudience: 'SHS Graduates, Diploma/HND Holders & Mature Applicants',
      applicationPortalUrl: seed.applicationPortalUrl
    }
  ];

  if (seed.pgCloseDate) {
    cycles.push({
      id: `${seed.id}-pg-2026-2027`,
      category: 'Postgraduate' as any,
      academicYear: '2026/2027',
      title: `${seed.shortName} Postgraduate Admissions`,
      description: `Master’s, MPhil, and PhD admissions across ${seed.name} graduate schools.`,
      applicationOpenDate: seed.openDate,
      applicationCloseDate: seed.pgCloseDate,
      status: 'OPEN' as const,
      feeInfo: {
        amountGHS: seed.feeGHS + 30,
        voucherVendor: seed.voucherVendor,
        ussdCode: seed.ussdCode,
        isPublished: true
      },
      eligibility: ['A recognized bachelor’s degree (at least Second Class Lower Division) from an accredited university'],
      targetAudience: 'Graduates & Working Professionals',
      applicationPortalUrl: seed.applicationPortalUrl
    });
  }

  return {
    id: seed.id,
    slug: seed.slug,
    name: seed.name,
    shortName: seed.shortName,
    institutionType: seed.institutionType,
    badgeColor: seed.badgeColor || '#006B3F',
    accreditationStatus: 'FULLY_ACCREDITED',
    accreditingBody: seed.accreditingBody || 'Ghana Tertiary Education Commission (GTEC)',
    accreditationDetails: `${seed.name} is fully accredited by ${seed.accreditingBody || 'GTEC'} under the Education Regulatory Bodies Act, 2020 (Act 1023).`,
    isChartered: seed.isChartered ?? true,
    presidentialCharterYear: seed.presidentialCharterYear,
    location: {
      region: seed.region,
      city: seed.city,
      campus: seed.campus,
      address: seed.address,
      gpsDigitalAddress: seed.gps
    },
    contact: {
      mainPhone: [seed.phone],
      admissionsPhone: [seed.phone],
      mainEmail: [seed.email],
      admissionsEmail: [seed.admissionsEmail]
    },
    officialWebsiteUrl: seed.officialWebsiteUrl,
    admissionsPageUrl: seed.admissionsPageUrl,
    applicationPortalUrl: seed.applicationPortalUrl,
    studentPortalUrl: seed.studentPortalUrl,
    programmesCatalogueUrl: seed.programmesCatalogueUrl,
    urlVerification: {
      status: 'verified',
      lastCheckedAt: '2026-12-01'
    },
    overallAdmissionStatus: 'OPEN',
    primaryAcademicYear: '2026/2027',
    highlightNotice: 'Fraud Notice: Only purchase admission e-vouchers from authorized banks, Ghana Post, or official USSD codes. Do not pay individuals.',
    admissionCycles: cycles,
    programmesSummary: {
      faculties: seed.faculties,
      featuredProgrammes: seed.featuredProgrammes
    },
    entryRequirements: {
      generalWassce: [
        'Credits in English Language, Core Mathematics, and Integrated Science (or Social Studies)',
        'Three relevant elective subjects with grades A1–C6'
      ],
      matureApplicants: [
        'Must be at least 25 years old at the time of application',
        'Pass the institution’s Mature Students’ Entrance Examination and interview'
      ],
      diplomaHndHolders: [
        'Relevant Diploma or HND from a GTEC-accredited institution with good standing for Level 200/300 top-up'
      ],
      internationalApplicants: [
        'Equivalent secondary school qualifications evaluated by GTEC/WAEC',
        'English language proficiency proof where prior instruction was not in English'
      ],
      specialNotes: ['Cut-off points vary annually depending on applicant pool competitiveness.'],
      requirementsVaryByProgramme: true
    },
    publishedCutOffs: [],
    applicationSteps: [
      `Purchase an official ${seed.shortName} admission e-voucher (${seed.voucherVendor}).`,
      `Visit the official admissions portal (${seed.applicationPortalUrl}) and log in with your serial number and PIN.`,
      'Complete personal, academic, and programme preference sections accurately.',
      'Upload required certificates, passport photo, and transcripts.',
      'Submit before the deadline and print your confirmation summary.'
    ],
    requiredDocuments: [
      'WASSCE/SSSCE or equivalent results slip',
      'Passport-size photograph (white background)',
      'Valid national ID (Ghana Card or Passport)',
      'Academic transcripts (for postgraduate, HND, or transfer applicants)'
    ],
    verifiedBy: 'Opportunity Ghana Directory Team',
    verifiedDate: '2026-12-01',
    lastUpdated: '2026-12-01',
    isFeatured: seed.isFeatured
  };
}

export const ALL_INSTITUTIONS: Institution[] = VERIFIED_SEEDS.map(buildInstitution);
