import type { ContentSubmission, Opportunity } from '../types/database';

export const OPPORTUNITY_ADDITIONAL_INFO_MAX_LEN = 3000;
const DETAILS_HEADER = '--- Category Details ---';
const NOTES_HEADER = '--- Additional Notes ---';

export type OpportunityCategoryName =
  | 'Scholarships'
  | 'Jobs'
  | 'Internships'
  | 'Grants'
  | 'Fellowships'
  | 'Admissions'
  | 'Training'
  | 'Competitions'
  | 'Government Programmes'
  | 'Graduate Programmes'
  | 'Study Abroad'
  | 'Entrepreneurship';

export type OpportunityFieldInputType =
  | 'text'
  | 'textarea'
  | 'select'
  | 'date'
  | 'url'
  | 'number'
  | 'checkbox';

export type OpportunityFieldSectionId =
  | 'basic'
  | 'details'
  | 'eligibility'
  | 'benefits'
  | 'application'
  | 'supporting';

export type BaseSubmissionFieldKey =
  | 'title'
  | 'category'
  | 'organizationName'
  | 'location'
  | 'description'
  | 'eligibilityRequirements'
  | 'deadline'
  | 'fundingType'
  | 'fundingAmount'
  | 'applicationUrl'
  | 'sourceUrl'
  | 'contactInfo'
  | 'additionalInfo';

export type ExtraOpportunityFieldKey =
  | 'subcategory'
  | 'studyLevel'
  | 'educationLevel'
  | 'fieldOfStudy'
  | 'academicYear'
  | 'destinationCountry'
  | 'country'
  | 'nationality'
  | 'ageRequirement'
  | 'experienceLevel'
  | 'employmentType'
  | 'workArrangement'
  | 'internshipType'
  | 'duration'
  | 'openingDate'
  | 'startDate'
  | 'endDate'
  | 'salary'
  | 'salaryCurrency'
  | 'salaryFrequency'
  | 'tuition'
  | 'accommodation'
  | 'stipend'
  | 'travel'
  | 'otherBenefits'
  | 'benefits'
  | 'responsibilities'
  | 'skills'
  | 'supportedActivities'
  | 'documentsRequired'
  | 'visaSupport'
  | 'relocationSupport'
  | 'employerWebsite'
  | 'applicationMethod'
  | 'applicationInstructions'
  | 'sourceName'
  | 'isDeadlineSpecified';

export interface OpportunityFieldOption {
  value: string;
  label: string;
}

export interface OpportunityFieldSpec {
  key: BaseSubmissionFieldKey | ExtraOpportunityFieldKey;
  storage: 'base' | 'extra';
  section: OpportunityFieldSectionId;
  label: string;
  type: OpportunityFieldInputType;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  placeholder?: string;
  hint?: string;
  options?: OpportunityFieldOption[];
  rows?: number;
  colSpan?: 1 | 2;
  /** Used for optional deadline field to allow marking as rolling/unspecified */
  allowRollingToggle?: boolean;
  /** Checkbox text when type === 'checkbox' */
  checkboxLabel?: string;
}

export interface OpportunitySectionMeta {
  id: OpportunityFieldSectionId;
  title: string;
  description: string;
}

export interface OpportunityCategorySchema {
  category: OpportunityCategoryName;
  tagline: string;
  sections: OpportunitySectionMeta[];
  fields: OpportunityFieldSpec[];
}

export const EXTRA_FIELD_LABELS: Record<ExtraOpportunityFieldKey, string> = {
  subcategory: 'Subcategory / Focus Area',
  studyLevel: 'Study / Degree Level',
  educationLevel: 'Academic / Education Level',
  fieldOfStudy: 'Eligible Courses / Programmes',
  academicYear: 'Academic Year / Intake',
  destinationCountry: 'Host / Destination Country',
  country: 'Country',
  nationality: 'Eligible Nationalities',
  ageRequirement: 'Age Requirement',
  experienceLevel: 'Experience Required',
  employmentType: 'Employment Type',
  workArrangement: 'Work / Delivery Arrangement',
  internshipType: 'Internship Compensation Type',
  duration: 'Duration',
  openingDate: 'Opening Date',
  startDate: 'Start Date',
  endDate: 'End Date',
  salary: 'Salary / Compensation Amount',
  salaryCurrency: 'Salary Currency',
  salaryFrequency: 'Pay Frequency',
  tuition: 'Tuition Coverage',
  accommodation: 'Accommodation Support',
  stipend: 'Living Stipend / Allowance',
  travel: 'Travel / Airfare Allowance',
  otherBenefits: 'Other Benefits / Allowances',
  benefits: 'Key Benefits / Coverage',
  responsibilities: 'Responsibilities / Key Duties',
  skills: 'Required Skills',
  supportedActivities: 'Supported Activities / Focus',
  documentsRequired: 'Required Documents',
  visaSupport: 'Visa Support',
  relocationSupport: 'Relocation Support',
  employerWebsite: 'Employer Website',
  applicationMethod: 'Application Method',
  applicationInstructions: 'Application Instructions',
  sourceName: 'Source Name / Publisher',
  isDeadlineSpecified: 'Deadline Not Specified / Rolling'
};

const LABEL_TO_EXTRA_KEY = new Map<string, ExtraOpportunityFieldKey>();
(Object.entries(EXTRA_FIELD_LABELS) as Array<[ExtraOpportunityFieldKey, string]>).forEach(
  ([key, label]) => {
    LABEL_TO_EXTRA_KEY.set(label.toLowerCase(), key);
    LABEL_TO_EXTRA_KEY.set(key.toLowerCase(), key);
  }
);

const APPLICATION_METHOD_OPTIONS: OpportunityFieldOption[] = [
  { value: 'external_portal', label: 'External Online Portal' },
  { value: 'online_form', label: 'Online Application Form' },
  { value: 'email', label: 'Email Submission' },
  { value: 'in_person', label: 'In-Person / Physical Submission' }
];

const STUDY_LEVEL_OPTIONS: OpportunityFieldOption[] = [
  { value: 'High School / SHS', label: 'High School / SHS' },
  { value: 'Diploma / HND', label: 'Diploma / HND' },
  { value: 'Undergraduate', label: 'Undergraduate / Bachelor’s' },
  { value: "Master's", label: "Master's / Postgraduate" },
  { value: 'PhD / Doctoral', label: 'PhD / Doctoral' },
  { value: 'Postdoctoral', label: 'Postdoctoral' },
  { value: 'Research', label: 'Research' },
  { value: 'Multiple Levels', label: 'Multiple Study Levels' }
];

const WORK_ARRANGEMENT_OPTIONS: OpportunityFieldOption[] = [
  { value: 'On-site', label: 'On-site' },
  { value: 'Hybrid', label: 'Hybrid' },
  { value: 'Remote', label: 'Remote / Online' }
];

const EMPLOYMENT_TYPE_OPTIONS: OpportunityFieldOption[] = [
  { value: 'Full-time', label: 'Full-time' },
  { value: 'Part-time', label: 'Part-time' },
  { value: 'Contract', label: 'Contract' },
  { value: 'Temporary', label: 'Temporary' },
  { value: 'Freelance', label: 'Freelance' },
  { value: 'Graduate Programme', label: 'Graduate Programme' },
  { value: 'Internship', label: 'Internship' }
];

const SALARY_CURRENCY_OPTIONS: OpportunityFieldOption[] = [
  { value: 'GHS', label: 'GHS (Ghana Cedi)' },
  { value: 'USD', label: 'USD (US Dollar)' },
  { value: 'GBP', label: 'GBP (British Pound)' },
  { value: 'EUR', label: 'EUR (Euro)' },
  { value: 'CAD', label: 'CAD (Canadian Dollar)' },
  { value: 'Other', label: 'Other Currency' }
];

const SALARY_FREQUENCY_OPTIONS: OpportunityFieldOption[] = [
  { value: 'month', label: 'Per month' },
  { value: 'year', label: 'Per year' },
  { value: 'week', label: 'Per week' },
  { value: 'hour', label: 'Per hour' },
  { value: 'project', label: 'Per project / contract' }
];

const INTERNSHIP_TYPE_OPTIONS: OpportunityFieldOption[] = [
  { value: 'Paid', label: 'Paid' },
  { value: 'Unpaid', label: 'Unpaid' },
  { value: 'Not Specified', label: 'Not Specified by Provider' }
];

const FUNDING_TYPE_SCHOLARSHIP_OPTIONS: OpportunityFieldOption[] = [
  { value: 'Fully Funded', label: 'Fully Funded' },
  { value: 'Partially Funded', label: 'Partially Funded' },
  { value: 'Tuition Only', label: 'Tuition Only' },
  { value: 'Stipend', label: 'Stipend / Allowance' },
  { value: 'Free', label: 'Free' },
  { value: 'Self-funded', label: 'Self-funded' }
];

const FUNDING_TYPE_GENERAL_OPTIONS: OpportunityFieldOption[] = [
  { value: 'Fully Funded', label: 'Fully Funded' },
  { value: 'Partially Funded', label: 'Partially Funded' },
  { value: 'Paid', label: 'Paid' },
  { value: 'Stipend', label: 'Stipend' },
  { value: 'Free', label: 'Free' },
  { value: 'Fee Required', label: 'Fee Required' },
  { value: 'Self-funded', label: 'Self-funded' },
  { value: 'Unpaid', label: 'Unpaid' }
];

const EXPERIENCE_LEVEL_OPTIONS: OpportunityFieldOption[] = [
  { value: 'No experience required', label: 'No experience required' },
  { value: 'Student / Undergraduate', label: 'Student / Undergraduate' },
  { value: 'Entry-level / Fresh Graduate', label: 'Entry-level / Fresh Graduate' },
  { value: '1–2 years', label: '1–2 years' },
  { value: '3–5 years', label: '3–5 years' },
  { value: '5+ years / Senior', label: '5+ years / Senior' },
  { value: 'Executive / Leadership', label: 'Executive / Leadership' }
];

function applicationAndSupportingFields(overrides?: {
  appUrlLabel?: string;
  appUrlPlaceholder?: string;
  appUrlHint?: string;
  sourceUrlLabel?: string;
  sourceUrlHint?: string;
  contactPlaceholder?: string;
  deadlineLabel?: string;
  documentsLabel?: string;
  documentsPlaceholder?: string;
}): OpportunityFieldSpec[] {
  return [
    {
      key: 'deadline',
      storage: 'base',
      section: 'application',
      label: overrides?.deadlineLabel || 'Application Deadline',
      type: 'date',
      required: false,
      allowRollingToggle: true,
      hint: 'Leave blank or check Rolling / Not specified if no fixed closing date is announced.'
    },
    {
      key: 'openingDate',
      storage: 'extra',
      section: 'application',
      label: 'Opening Date',
      type: 'date',
      required: false,
      hint: 'Optional — if applications open on a future date.'
    },
    {
      key: 'applicationMethod',
      storage: 'extra',
      section: 'application',
      label: 'Application Method',
      type: 'select',
      required: false,
      options: APPLICATION_METHOD_OPTIONS
    },
    {
      key: 'applicationUrl',
      storage: 'base',
      section: 'application',
      label: overrides?.appUrlLabel || 'Official Application URL',
      type: 'url',
      required: true,
      placeholder: overrides?.appUrlPlaceholder || 'https://official-organisation.org/apply',
      hint: overrides?.appUrlHint || 'Direct link to the official application portal or submission page.'
    },
    {
      key: 'sourceUrl',
      storage: 'base',
      section: 'application',
      label: overrides?.sourceUrlLabel || 'Source or Verification URL',
      type: 'url',
      required: true,
      placeholder: 'https://official-organisation.org/announcement',
      hint: overrides?.sourceUrlHint || 'Official announcement, brochure, or page confirming this listing is genuine.'
    },
    {
      key: 'sourceName',
      storage: 'extra',
      section: 'application',
      label: 'Source Name / Publisher',
      type: 'text',
      required: false,
      maxLength: 160,
      placeholder: 'e.g. Official University Portal, Embassy Website'
    },
    {
      key: 'documentsRequired',
      storage: 'extra',
      section: 'application',
      label: overrides?.documentsLabel || 'Required Documents',
      type: 'textarea',
      rows: 3,
      required: false,
      maxLength: 600,
      colSpan: 2,
      placeholder:
        overrides?.documentsPlaceholder || 'One item per line, e.g.\nAcademic transcripts\nUpdated CV / Resume\nPersonal statement / Motivation letter\n2 Recommendation letters'
    },
    {
      key: 'applicationInstructions',
      storage: 'extra',
      section: 'application',
      label: 'Application Instructions',
      type: 'textarea',
      rows: 2,
      required: false,
      maxLength: 500,
      colSpan: 2,
      placeholder: 'Brief steps, portal instructions, or email subject line guidance for applicants.'
    },
    {
      key: 'contactInfo',
      storage: 'base',
      section: 'supporting',
      label: 'Contact Information',
      type: 'text',
      required: false,
      maxLength: 300,
      colSpan: 2,
      placeholder: overrides?.contactPlaceholder || 'e.g. enquiries@organisation.org or official enquiry desk'
    }
  ];
}

const SCHEMAS: Record<OpportunityCategoryName, OpportunityCategorySchema> = {
  Scholarships: {
    category: 'Scholarships',
    tagline: 'Share full or partial scholarships, awards, and funded academic programmes.',
    sections: [
      { id: 'basic', title: 'Basic Information', description: 'Scholarship name, awarding institution, location, and overview.' },
      { id: 'details', title: 'Academic Details', description: 'Study level, eligible courses, academic intake, and host country.' },
      { id: 'eligibility', title: 'Eligibility & Requirements', description: 'Who can apply and academic criteria required.' },
      { id: 'benefits', title: 'Funding Coverage & Benefits', description: 'Funding status, tuition, stipend, accommodation, and travel support.' },
      { id: 'application', title: 'Application Information', description: 'Deadlines, required documents, official application link, and verification source.' },
      { id: 'supporting', title: 'Supporting Information', description: 'Contact information and any additional notes for applicants.' }
    ],
    fields: [
      { key: 'title', storage: 'base', section: 'basic', label: 'Scholarship Name', type: 'text', required: true, minLength: 3, maxLength: 200, colSpan: 2, placeholder: 'e.g. Chevening Scholarships for Ghanaian Applicants 2027' },
      { key: 'organizationName', storage: 'base', section: 'basic', label: 'Institution / Awarding Body', type: 'text', required: true, minLength: 2, maxLength: 200, placeholder: 'e.g. University of Ghana, Mastercard Foundation' },
      { key: 'location', storage: 'base', section: 'basic', label: 'Location / Study Location', type: 'text', required: true, minLength: 2, maxLength: 200, placeholder: 'e.g. United Kingdom, Accra (Ghana), Various Countries' },
      { key: 'description', storage: 'base', section: 'basic', label: 'Scholarship Description', type: 'textarea', rows: 4, required: true, minLength: 20, maxLength: 5000, colSpan: 2, placeholder: 'Summarise what the scholarship offers, host institutions, and programme purpose.' },

      { key: 'studyLevel', storage: 'extra', section: 'details', label: 'Study / Degree Level', type: 'select', required: false, options: STUDY_LEVEL_OPTIONS },
      { key: 'academicYear', storage: 'extra', section: 'details', label: 'Academic Year / Intake', type: 'text', required: false, maxLength: 60, placeholder: 'e.g. 2027/2028' },
      { key: 'destinationCountry', storage: 'extra', section: 'details', label: 'Destination / Host Country', type: 'text', required: false, maxLength: 120, placeholder: 'e.g. Ghana, United Kingdom, Canada' },
      { key: 'fieldOfStudy', storage: 'extra', section: 'details', label: 'Eligible Courses / Programmes', type: 'text', required: false, maxLength: 300, placeholder: 'e.g. All disciplines, STEM, Public Health, Engineering' },

      { key: 'eligibilityRequirements', storage: 'base', section: 'eligibility', label: 'Academic & Eligibility Requirements', type: 'textarea', rows: 4, required: true, minLength: 10, maxLength: 3000, colSpan: 2, placeholder: 'List minimum GPA/class of degree, admission status, leadership requirements, or restrictions.' },
      { key: 'nationality', storage: 'extra', section: 'eligibility', label: 'Eligible Nationalities / Applicants', type: 'text', required: false, maxLength: 200, placeholder: 'e.g. Ghanaian citizens, Sub-Saharan African nationals' },
      { key: 'ageRequirement', storage: 'extra', section: 'eligibility', label: 'Age Requirement', type: 'text', required: false, maxLength: 100, placeholder: 'e.g. 18–35 years (leave blank if none)' },

      { key: 'fundingType', storage: 'base', section: 'benefits', label: 'Funding Type', type: 'select', required: false, options: FUNDING_TYPE_SCHOLARSHIP_OPTIONS },
      { key: 'fundingAmount', storage: 'base', section: 'benefits', label: 'Funding Amount / Value', type: 'text', required: false, maxLength: 160, placeholder: 'e.g. $25,000/year or Full funding (optional if undisclosed)' },
      { key: 'tuition', storage: 'extra', section: 'benefits', label: 'Tuition Coverage', type: 'text', required: false, maxLength: 160, placeholder: 'e.g. 100% tuition fees covered' },
      { key: 'stipend', storage: 'extra', section: 'benefits', label: 'Living Stipend / Allowance', type: 'text', required: false, maxLength: 160, placeholder: 'e.g. Monthly living allowance' },
      { key: 'accommodation', storage: 'extra', section: 'benefits', label: 'Accommodation Support', type: 'text', required: false, maxLength: 160, placeholder: 'e.g. University hostel or housing allowance' },
      { key: 'travel', storage: 'extra', section: 'benefits', label: 'Travel / Airfare Allowance', type: 'text', required: false, maxLength: 160, placeholder: 'e.g. Return economy airfare' },
      { key: 'visaSupport', storage: 'extra', section: 'benefits', label: 'Visa Support', type: 'text', required: false, maxLength: 160, placeholder: 'e.g. Student visa fee covered or sponsorship letter' },
      { key: 'otherBenefits', storage: 'extra', section: 'benefits', label: 'Other Benefits', type: 'text', required: false, maxLength: 240, placeholder: 'e.g. Health insurance, books, research grant' },

      ...applicationAndSupportingFields({
        contactPlaceholder: 'e.g. scholarships@university.edu.gh'
      })
    ]
  },

  Jobs: {
    category: 'Jobs',
    tagline: 'Share verified full-time, part-time, contract, or remote career roles.',
    sections: [
      { id: 'basic', title: 'Basic Information', description: 'Job title, employer, work location, and role summary.' },
      { id: 'details', title: 'Role Details & Responsibilities', description: 'Employment type, work arrangement, duties, and required skills.' },
      { id: 'eligibility', title: 'Qualifications & Experience', description: 'Required qualifications, experience level, and applicant eligibility.' },
      { id: 'benefits', title: 'Compensation & Benefits', description: 'Salary (optional if undisclosed), visa/relocation support, and perks.' },
      { id: 'application', title: 'Application Information', description: 'Closing date, application method, official link, and verification source.' },
      { id: 'supporting', title: 'Supporting Information', description: 'Employer website, HR contact, and extra notes.' }
    ],
    fields: [
      { key: 'title', storage: 'base', section: 'basic', label: 'Job Title', type: 'text', required: true, minLength: 3, maxLength: 200, colSpan: 2, placeholder: 'e.g. Software Engineer — Backend Systems' },
      { key: 'organizationName', storage: 'base', section: 'basic', label: 'Employer / Organisation', type: 'text', required: true, minLength: 2, maxLength: 200, placeholder: 'e.g. MTN Ghana, Hubtel, Bank of Ghana' },
      { key: 'location', storage: 'base', section: 'basic', label: 'Job Location', type: 'text', required: true, minLength: 2, maxLength: 200, placeholder: 'e.g. Accra, Kumasi, Remote (Global / Ghana)' },
      { key: 'description', storage: 'base', section: 'basic', label: 'Role Overview / Description', type: 'textarea', rows: 4, required: true, minLength: 20, maxLength: 5000, colSpan: 2, placeholder: 'Describe the role, team, and impact this position has within the organisation.' },

      { key: 'employmentType', storage: 'extra', section: 'details', label: 'Employment Type', type: 'select', required: false, options: EMPLOYMENT_TYPE_OPTIONS },
      { key: 'workArrangement', storage: 'extra', section: 'details', label: 'Work Arrangement', type: 'select', required: false, options: WORK_ARRANGEMENT_OPTIONS },
      { key: 'responsibilities', storage: 'extra', section: 'details', label: 'Key Responsibilities', type: 'textarea', rows: 3, required: false, maxLength: 700, colSpan: 2, placeholder: 'List main duties and responsibilities (one per line).' },
      { key: 'skills', storage: 'extra', section: 'details', label: 'Required Skills & Tools', type: 'text', required: false, maxLength: 300, colSpan: 2, placeholder: 'Comma-separated, e.g. Python, SQL, Project Management, Excel' },

      { key: 'eligibilityRequirements', storage: 'base', section: 'eligibility', label: 'Qualifications & Requirements', type: 'textarea', rows: 4, required: true, minLength: 10, maxLength: 3000, colSpan: 2, placeholder: 'State required degree/certifications, work authorization, and core qualifications.' },
      { key: 'experienceLevel', storage: 'extra', section: 'eligibility', label: 'Experience Required', type: 'select', required: false, options: EXPERIENCE_LEVEL_OPTIONS },
      { key: 'educationLevel', storage: 'extra', section: 'eligibility', label: 'Minimum Education Level', type: 'text', required: false, maxLength: 120, placeholder: 'e.g. Bachelor’s degree, HND, WASSCE' },

      { key: 'salary', storage: 'extra', section: 'benefits', label: 'Salary / Compensation', type: 'text', required: false, maxLength: 120, placeholder: 'e.g. 6,000 – 9,000 (leave blank if undisclosed)' },
      { key: 'salaryCurrency', storage: 'extra', section: 'benefits', label: 'Salary Currency', type: 'select', required: false, options: SALARY_CURRENCY_OPTIONS },
      { key: 'salaryFrequency', storage: 'extra', section: 'benefits', label: 'Pay Frequency', type: 'select', required: false, options: SALARY_FREQUENCY_OPTIONS },
      { key: 'visaSupport', storage: 'extra', section: 'benefits', label: 'Visa Sponsorship', type: 'text', required: false, maxLength: 160, placeholder: 'e.g. Available for international roles, or Not provided' },
      { key: 'relocationSupport', storage: 'extra', section: 'benefits', label: 'Relocation Support', type: 'text', required: false, maxLength: 160, placeholder: 'e.g. Relocation allowance provided' },
      { key: 'benefits', storage: 'extra', section: 'benefits', label: 'Additional Benefits & Perks', type: 'text', required: false, maxLength: 300, placeholder: 'Comma-separated, e.g. Health insurance, Pension, Learning budget' },

      ...applicationAndSupportingFields({
        contactPlaceholder: 'e.g. careers@company.com.gh',
        documentsPlaceholder: 'One item per line, e.g.\nUpdated CV / Resume\nCover letter\nPortfolio link'
      }),
      { key: 'employerWebsite', storage: 'extra', section: 'supporting', label: 'Employer Website', type: 'url', required: false, maxLength: 300, colSpan: 2, placeholder: 'https://company.com.gh' }
    ]
  },

  Internships: {
    category: 'Internships',
    tagline: 'Share paid or unpaid internships, industrial attachments, and student placements.',
    sections: [
      { id: 'basic', title: 'Basic Information', description: 'Internship title, host organisation, location, and overview.' },
      { id: 'details', title: 'Internship Details', description: 'Duration, timeline, work arrangement, duties, and skills.' },
      { id: 'eligibility', title: 'Eligibility & Skills', description: 'Who can apply, academic level, and required background.' },
      { id: 'benefits', title: 'Stipend & Benefits', description: 'Paid/unpaid status, monthly stipend (optional), and learning benefits.' },
      { id: 'application', title: 'Application Information', description: 'Deadline, required documents, official application link, and source.' },
      { id: 'supporting', title: 'Supporting Information', description: 'Contact details and additional notes.' }
    ],
    fields: [
      { key: 'title', storage: 'base', section: 'basic', label: 'Internship Title', type: 'text', required: true, minLength: 3, maxLength: 200, colSpan: 2, placeholder: 'e.g. Software Engineering Intern — Summer 2027' },
      { key: 'organizationName', storage: 'base', section: 'basic', label: 'Organisation / Host Company', type: 'text', required: true, minLength: 2, maxLength: 200, placeholder: 'e.g. Ecobank Ghana, Google, United Nations' },
      { key: 'location', storage: 'base', section: 'basic', label: 'Location', type: 'text', required: true, minLength: 2, maxLength: 200, placeholder: 'e.g. Accra, Remote, Geneva (Switzerland)' },
      { key: 'description', storage: 'base', section: 'basic', label: 'Internship Description', type: 'textarea', rows: 4, required: true, minLength: 20, maxLength: 5000, colSpan: 2, placeholder: 'Describe the internship team, learning experience, and what interns will work on.' },

      { key: 'internshipType', storage: 'extra', section: 'details', label: 'Paid / Unpaid Status', type: 'select', required: false, options: INTERNSHIP_TYPE_OPTIONS },
      { key: 'workArrangement', storage: 'extra', section: 'details', label: 'Work Arrangement', type: 'select', required: false, options: WORK_ARRANGEMENT_OPTIONS },
      { key: 'duration', storage: 'extra', section: 'details', label: 'Duration', type: 'text', required: false, maxLength: 100, placeholder: 'e.g. 3 months, 6 months, Summer 2027' },
      { key: 'startDate', storage: 'extra', section: 'details', label: 'Expected Start Date', type: 'date', required: false },
      { key: 'endDate', storage: 'extra', section: 'details', label: 'Expected End Date', type: 'date', required: false },
      { key: 'fieldOfStudy', storage: 'extra', section: 'details', label: 'Target Disciplines / Majors', type: 'text', required: false, maxLength: 200, placeholder: 'e.g. Computer Science, Finance, Communications' },
      { key: 'responsibilities', storage: 'extra', section: 'details', label: 'Tasks / Learning Activities', type: 'textarea', rows: 3, required: false, maxLength: 600, colSpan: 2, placeholder: 'Describe key tasks or projects interns will support (one per line).' },

      { key: 'eligibilityRequirements', storage: 'base', section: 'eligibility', label: 'Eligibility Requirements', type: 'textarea', rows: 4, required: true, minLength: 10, maxLength: 3000, colSpan: 2, placeholder: 'Who can apply (year of study, recent graduates, nationality, GPA, etc.)?' },
      { key: 'educationLevel', storage: 'extra', section: 'eligibility', label: 'Eligible Academic Level', type: 'text', required: false, maxLength: 120, placeholder: 'e.g. Level 300/400 students, Recent Graduates' },
      { key: 'skills', storage: 'extra', section: 'eligibility', label: 'Required Skills', type: 'text', required: false, maxLength: 240, placeholder: 'Comma-separated, e.g. Excel, Canva, Research, Git' },

      { key: 'stipend', storage: 'extra', section: 'benefits', label: 'Stipend / Allowance', type: 'text', required: false, maxLength: 140, placeholder: 'e.g. GHS 1,500/month (optional if undisclosed)' },
      { key: 'fundingType', storage: 'base', section: 'benefits', label: 'Funding / Compensation Label', type: 'select', required: false, options: FUNDING_TYPE_GENERAL_OPTIONS },
      { key: 'benefits', storage: 'extra', section: 'benefits', label: 'Benefits / Perks', type: 'text', required: false, maxLength: 260, placeholder: 'e.g. Mentorship, Certificate, Lunch, Return ticket' },
      { key: 'visaSupport', storage: 'extra', section: 'benefits', label: 'Visa / Travel Support', type: 'text', required: false, maxLength: 160, placeholder: 'For international internships, if applicable' },

      ...applicationAndSupportingFields({
        contactPlaceholder: 'e.g. internships@organisation.org',
        documentsPlaceholder: 'One item per line, e.g.\nCV / Resume\nAcademic transcript\nIntroductory letter from institution'
      })
    ]
  },

  Grants: {
    category: 'Grants',
    tagline: 'Share research, student, NGO, startup, innovation, and community grants.',
    sections: [
      { id: 'basic', title: 'Basic Information', description: 'Funding programme name, grantmaker, geographic focus, and summary.' },
      { id: 'details', title: 'Grant Focus & Scope', description: 'Grant category, duration, and supported activities.' },
      { id: 'eligibility', title: 'Eligible Applicants & Requirements', description: 'Who qualifies and criteria for applying.' },
      { id: 'benefits', title: 'Funding Amount & Support', description: 'Grant amount or range (optional if undisclosed) and non-financial support.' },
      { id: 'application', title: 'Application Information', description: 'Deadline, proposal requirements, application URL, and verification source.' },
      { id: 'supporting', title: 'Supporting Information', description: 'Contact information and extra details.' }
    ],
    fields: [
      { key: 'title', storage: 'base', section: 'basic', label: 'Grant / Funding Programme Name', type: 'text', required: true, minLength: 3, maxLength: 200, colSpan: 2, placeholder: 'e.g. Africa Youth Climate Innovation Grant 2027' },
      { key: 'organizationName', storage: 'base', section: 'basic', label: 'Funding Organisation', type: 'text', required: true, minLength: 2, maxLength: 200, placeholder: 'e.g. Tony Elumelu Foundation, African Development Fund' },
      { key: 'location', storage: 'base', section: 'basic', label: 'Geographic Eligibility / Location', type: 'text', required: true, minLength: 2, maxLength: 200, placeholder: 'e.g. Ghana, West Africa, Pan-African' },
      { key: 'description', storage: 'base', section: 'basic', label: 'Programme Description', type: 'textarea', rows: 4, required: true, minLength: 20, maxLength: 5000, colSpan: 2, placeholder: 'Explain the purpose of the grant, target impact, and funding priorities.' },

      { key: 'subcategory', storage: 'extra', section: 'details', label: 'Grant Focus Area', type: 'text', required: false, maxLength: 120, placeholder: 'e.g. Startup, Research, NGO, Agriculture, Women in Business' },
      { key: 'duration', storage: 'extra', section: 'details', label: 'Grant / Project Duration', type: 'text', required: false, maxLength: 100, placeholder: 'e.g. 6–12 months' },
      { key: 'supportedActivities', storage: 'extra', section: 'details', label: 'Supported Activities / Use of Funds', type: 'textarea', rows: 3, required: false, maxLength: 600, colSpan: 2, placeholder: 'Specify what the grant can fund (e.g. equipment, field research, prototype development, community outreach).' },

      { key: 'eligibilityRequirements', storage: 'base', section: 'eligibility', label: 'Eligibility & Application Requirements', type: 'textarea', rows: 4, required: true, minLength: 10, maxLength: 3000, colSpan: 2, placeholder: 'List applicant types (individuals, NGOs, SMEs, researchers), registration status, and key criteria.' },
      { key: 'nationality', storage: 'extra', section: 'eligibility', label: 'Eligible Nationalities / Countries', type: 'text', required: false, maxLength: 200, placeholder: 'e.g. Ghanaian citizens & registered Ghanaian organisations' },
      { key: 'ageRequirement', storage: 'extra', section: 'eligibility', label: 'Age Requirement', type: 'text', required: false, maxLength: 100, placeholder: 'e.g. 18–35 years (optional)' },

      { key: 'fundingType', storage: 'base', section: 'benefits', label: 'Funding Type', type: 'select', required: false, options: [
        { value: 'Fully Funded', label: 'Non-dilutive Grant / Fully Funded' },
        { value: 'Partially Funded', label: 'Co-funding / Matching Grant' },
        { value: 'Stipend', label: 'Seed Grant / Stipend' },
        { value: 'Free', label: 'In-Kind Support' }
      ]},
      { key: 'fundingAmount', storage: 'base', section: 'benefits', label: 'Funding Amount or Range', type: 'text', required: false, maxLength: 160, placeholder: 'e.g. $5,000 – $50,000 (leave blank if undisclosed)' },
      { key: 'benefits', storage: 'extra', section: 'benefits', label: 'Non-Financial Support / Benefits', type: 'text', required: false, maxLength: 260, colSpan: 2, placeholder: 'e.g. Technical mentorship, networking, training workshops' },

      ...applicationAndSupportingFields({
        contactPlaceholder: 'e.g. grants@foundation.org',
        documentsPlaceholder: 'One item per line, e.g.\nProject proposal / Concept note\nItemised budget\nOrganisation registration certificate'
      })
    ]
  },

  Fellowships: {
    category: 'Fellowships',
    tagline: 'Share leadership, policy, research, media, and social impact fellowships.',
    sections: [
      { id: 'basic', title: 'Basic Information', description: 'Fellowship name, hosting organisation, location, and overview.' },
      { id: 'details', title: 'Fellowship Structure', description: 'Duration, host country, intake year, and focus area.' },
      { id: 'eligibility', title: 'Eligibility & Selection Criteria', description: 'Who can apply, academic/experience profile, and nationality rules.' },
      { id: 'benefits', title: 'Benefits & Funding', description: 'Funding status, stipend, travel, accommodation, and perks.' },
      { id: 'application', title: 'Application Information', description: 'Deadlines, documents, official application link, and verification source.' },
      { id: 'supporting', title: 'Supporting Information', description: 'Contact information and extra notes.' }
    ],
    fields: [
      { key: 'title', storage: 'base', section: 'basic', label: 'Fellowship Name', type: 'text', required: true, minLength: 3, maxLength: 200, colSpan: 2, placeholder: 'e.g. Mandela Washington Fellowship for Young African Leaders' },
      { key: 'organizationName', storage: 'base', section: 'basic', label: 'Hosting Organisation', type: 'text', required: true, minLength: 2, maxLength: 200, placeholder: 'e.g. U.S. Department of State, Ashoka Africa' },
      { key: 'location', storage: 'base', section: 'basic', label: 'Location / Delivery Format', type: 'text', required: true, minLength: 2, maxLength: 200, placeholder: 'e.g. United States, Nairobi & Hybrid, Remote' },
      { key: 'description', storage: 'base', section: 'basic', label: 'Fellowship Description', type: 'textarea', rows: 4, required: true, minLength: 20, maxLength: 5000, colSpan: 2, placeholder: 'Describe the fellowship mission, activities, cohort experience, and leadership goals.' },

      { key: 'duration', storage: 'extra', section: 'details', label: 'Programme Duration', type: 'text', required: false, maxLength: 100, placeholder: 'e.g. 6 weeks, 12 months' },
      { key: 'academicYear', storage: 'extra', section: 'details', label: 'Cohort / Year', type: 'text', required: false, maxLength: 60, placeholder: 'e.g. 2027 Cohort' },
      { key: 'destinationCountry', storage: 'extra', section: 'details', label: 'Host Country', type: 'text', required: false, maxLength: 120, placeholder: 'e.g. United States, South Africa, Global' },
      { key: 'fieldOfStudy', storage: 'extra', section: 'details', label: 'Focus Tracks / Sectors', type: 'text', required: false, maxLength: 240, placeholder: 'e.g. Civic Leadership, Public Policy, Climate, Tech' },
      { key: 'startDate', storage: 'extra', section: 'details', label: 'Start Date', type: 'date', required: false },
      { key: 'endDate', storage: 'extra', section: 'details', label: 'End Date', type: 'date', required: false },

      { key: 'eligibilityRequirements', storage: 'base', section: 'eligibility', label: 'Eligibility & Selection Criteria', type: 'textarea', rows: 4, required: true, minLength: 10, maxLength: 3000, colSpan: 2, placeholder: 'Outline leadership track record, work experience, language, or residency criteria.' },
      { key: 'nationality', storage: 'extra', section: 'eligibility', label: 'Eligible Nationalities', type: 'text', required: false, maxLength: 200, placeholder: 'e.g. Citizens of Ghana & Sub-Saharan Africa' },
      { key: 'ageRequirement', storage: 'extra', section: 'eligibility', label: 'Age Requirement', type: 'text', required: false, maxLength: 100, placeholder: 'e.g. 25–35 years (optional)' },

      { key: 'fundingType', storage: 'base', section: 'benefits', label: 'Funding Coverage', type: 'select', required: false, options: FUNDING_TYPE_SCHOLARSHIP_OPTIONS },
      { key: 'fundingAmount', storage: 'base', section: 'benefits', label: 'Fellowship Award / Stipend Amount', type: 'text', required: false, maxLength: 160, placeholder: 'e.g. $12,000 stipend (optional if undisclosed)' },
      { key: 'stipend', storage: 'extra', section: 'benefits', label: 'Living Stipend', type: 'text', required: false, maxLength: 160, placeholder: 'e.g. Monthly living allowance' },
      { key: 'travel', storage: 'extra', section: 'benefits', label: 'Travel & Airfare', type: 'text', required: false, maxLength: 160, placeholder: 'e.g. Round-trip international flights' },
      { key: 'accommodation', storage: 'extra', section: 'benefits', label: 'Accommodation', type: 'text', required: false, maxLength: 160, placeholder: 'e.g. Provided housing during residency' },
      { key: 'visaSupport', storage: 'extra', section: 'benefits', label: 'Visa Support', type: 'text', required: false, maxLength: 160, placeholder: 'e.g. Visa sponsorship provided' },
      { key: 'benefits', storage: 'extra', section: 'benefits', label: 'Other Fellowship Benefits', type: 'text', required: false, maxLength: 240, colSpan: 2, placeholder: 'e.g. Mentorship, alumni network, seed funding access' },

      ...applicationAndSupportingFields({
        contactPlaceholder: 'e.g. fellowship@organisation.org'
      })
    ]
  },

  Admissions: {
    category: 'Admissions',
    tagline: 'Share university, college, nursing, technical, and postgraduate admissions.',
    sections: [
      { id: 'basic', title: 'Basic Information', description: 'Admission call title, institution, campus location, and overview.' },
      { id: 'details', title: 'Programme & Intake Details', description: 'Degree level, available programmes, intake year, and campus country.' },
      { id: 'eligibility', title: 'Entry Requirements', description: 'Academic qualifications, grades, and eligible applicants.' },
      { id: 'benefits', title: 'Fees & Financial Aid', description: 'Tuition/application fee notes and available funding options.' },
      { id: 'application', title: 'Application Information', description: 'Opening/closing dates, required documents, admissions portal, and source.' },
      { id: 'supporting', title: 'Supporting Information', description: 'Admissions office contact and extra notes.' }
    ],
    fields: [
      { key: 'title', storage: 'base', section: 'basic', label: 'Admission Title', type: 'text', required: true, minLength: 3, maxLength: 200, colSpan: 2, placeholder: 'e.g. University of Ghana 2027/2028 Undergraduate Admissions' },
      { key: 'organizationName', storage: 'base', section: 'basic', label: 'University / Institution', type: 'text', required: true, minLength: 2, maxLength: 200, placeholder: 'e.g. KNUST, UCC, University of Ghana, Ashesi University' },
      { key: 'location', storage: 'base', section: 'basic', label: 'Campus Location', type: 'text', required: true, minLength: 2, maxLength: 200, placeholder: 'e.g. Legon, Accra, Kumasi, Online' },
      { key: 'description', storage: 'base', section: 'basic', label: 'Admission Overview', type: 'textarea', rows: 4, required: true, minLength: 20, maxLength: 5000, colSpan: 2, placeholder: 'Summarise available admission pathways (regular, mature, fee-paying, distance, international).' },

      { key: 'studyLevel', storage: 'extra', section: 'details', label: 'Degree / Study Level', type: 'select', required: false, options: STUDY_LEVEL_OPTIONS },
      { key: 'academicYear', storage: 'extra', section: 'details', label: 'Academic Year / Intake', type: 'text', required: false, maxLength: 60, placeholder: 'e.g. 2027/2028 Academic Year' },
      { key: 'destinationCountry', storage: 'extra', section: 'details', label: 'Country of Institution', type: 'text', required: false, maxLength: 120, placeholder: 'e.g. Ghana, United Kingdom, Canada' },
      { key: 'fieldOfStudy', storage: 'extra', section: 'details', label: 'Available Programmes / Faculties', type: 'text', required: false, maxLength: 300, placeholder: 'e.g. Engineering, Medicine, Business, Humanities' },

      { key: 'eligibilityRequirements', storage: 'base', section: 'eligibility', label: 'Minimum Entry Requirements', type: 'textarea', rows: 4, required: true, minLength: 10, maxLength: 3000, colSpan: 2, placeholder: 'List WASSCE/SSSCE aggregate requirements, degree class, mature student age, or language tests.' },
      { key: 'nationality', storage: 'extra', section: 'eligibility', label: 'Eligible Applicants', type: 'text', required: false, maxLength: 200, placeholder: 'e.g. Ghanaian & International applicants' },
      { key: 'educationLevel', storage: 'extra', section: 'eligibility', label: 'Required Prior Qualification', type: 'text', required: false, maxLength: 120, placeholder: 'e.g. WASSCE, HND, Bachelor’s degree' },

      { key: 'fundingType', storage: 'base', section: 'benefits', label: 'Fee / Funding Status', type: 'select', required: false, options: [
        { value: 'Self-funded', label: 'Regular / Fee-paying' },
        { value: 'Partially Funded', label: 'Financial Aid / Scholarships Available' },
        { value: 'Fully Funded', label: 'Fully Funded' },
        { value: 'Free', label: 'Free Application / No Tuition' }
      ]},
      { key: 'tuition', storage: 'extra', section: 'benefits', label: 'Application Fee / Tuition Info', type: 'text', required: false, maxLength: 160, placeholder: 'e.g. Form fee GHS 220 (optional if undisclosed)' },
      { key: 'visaSupport', storage: 'extra', section: 'benefits', label: 'International Visa Support', type: 'text', required: false, maxLength: 160, colSpan: 2, placeholder: 'If applicable for foreign universities' },

      ...applicationAndSupportingFields({
        contactPlaceholder: 'e.g. admissions@university.edu.gh',
        documentsPlaceholder: 'One item per line, e.g.\nWASSCE / Degree certificate\nAcademic transcripts\nNational ID / Passport\nPassport photo'
      })
    ]
  },

  Training: {
    category: 'Training',
    tagline: 'Share bootcamps, workshops, certification courses, and capacity-building programmes.',
    sections: [
      { id: 'basic', title: 'Basic Information', description: 'Programme name, training provider, location, and overview.' },
      { id: 'details', title: 'Programme Details', description: 'Format, duration, schedule, and skills taught.' },
      { id: 'eligibility', title: 'Eligibility & Prerequisites', description: 'Who can participate and recommended background.' },
      { id: 'benefits', title: 'Cost, Funding & Certification', description: 'Whether the training is free or paid, plus certificate/perks.' },
      { id: 'application', title: 'Registration Information', description: 'Deadline, registration link, and official verification source.' },
      { id: 'supporting', title: 'Supporting Information', description: 'Contact information and additional notes.' }
    ],
    fields: [
      { key: 'title', storage: 'base', section: 'basic', label: 'Training / Programme Name', type: 'text', required: true, minLength: 3, maxLength: 200, colSpan: 2, placeholder: 'e.g. Digital Marketing & AI Skills Bootcamp' },
      { key: 'organizationName', storage: 'base', section: 'basic', label: 'Provider / Training Organisation', type: 'text', required: true, minLength: 2, maxLength: 200, placeholder: 'e.g. Ghana-India Kofi Annan Centre, Google, Coursera' },
      { key: 'location', storage: 'base', section: 'basic', label: 'Location / Delivery Region', type: 'text', required: true, minLength: 2, maxLength: 200, placeholder: 'e.g. Online / Self-paced, Accra, Kumasi' },
      { key: 'description', storage: 'base', section: 'basic', label: 'Programme Description', type: 'textarea', rows: 4, required: true, minLength: 20, maxLength: 5000, colSpan: 2, placeholder: 'Outline the curriculum, learning objectives, and practical outcomes.' },

      { key: 'subcategory', storage: 'extra', section: 'details', label: 'Programme Format / Type', type: 'text', required: false, maxLength: 100, placeholder: 'e.g. Bootcamp, Workshop, Certification Course, Webinar' },
      { key: 'workArrangement', storage: 'extra', section: 'details', label: 'Delivery Mode', type: 'select', required: false, options: WORK_ARRANGEMENT_OPTIONS },
      { key: 'duration', storage: 'extra', section: 'details', label: 'Duration / Schedule', type: 'text', required: false, maxLength: 100, placeholder: 'e.g. 8 weeks (Saturdays), 40 hours self-paced' },
      { key: 'startDate', storage: 'extra', section: 'details', label: 'Start Date', type: 'date', required: false },
      { key: 'endDate', storage: 'extra', section: 'details', label: 'End Date', type: 'date', required: false },
      { key: 'skills', storage: 'extra', section: 'details', label: 'Skills Covered', type: 'text', required: false, maxLength: 240, placeholder: 'Comma-separated, e.g. Data Analysis, Python, Excel' },

      { key: 'eligibilityRequirements', storage: 'base', section: 'eligibility', label: 'Eligibility & Prerequisites', type: 'textarea', rows: 3, required: true, minLength: 10, maxLength: 3000, colSpan: 2, placeholder: 'Specify target audience, age/location limits, or required tools (e.g. laptop, internet).' },
      { key: 'experienceLevel', storage: 'extra', section: 'eligibility', label: 'Recommended Level', type: 'select', required: false, options: EXPERIENCE_LEVEL_OPTIONS },
      { key: 'educationLevel', storage: 'extra', section: 'eligibility', label: 'Minimum Education', type: 'text', required: false, maxLength: 120, placeholder: 'e.g. Open to all, SHS+, Undergraduate' },

      { key: 'fundingType', storage: 'base', section: 'benefits', label: 'Cost / Fee Status', type: 'select', required: false, options: [
        { value: 'Free', label: '100% Free' },
        { value: 'Partially Funded', label: 'Subsidised / Scholarships Available' },
        { value: 'Fully Funded', label: 'Fully Funded' },
        { value: 'Fee Required', label: 'Paid / Fee Required' }
      ]},
      { key: 'fundingAmount', storage: 'base', section: 'benefits', label: 'Programme Fee (if any)', type: 'text', required: false, maxLength: 160, placeholder: 'e.g. Free, or GHS 500 (optional)' },
      { key: 'benefits', storage: 'extra', section: 'benefits', label: 'Certificate & Outcomes', type: 'text', required: false, maxLength: 240, colSpan: 2, placeholder: 'e.g. Verified certificate, mentorship, job placement support' },

      ...applicationAndSupportingFields({
        appUrlLabel: 'Official Registration URL',
        contactPlaceholder: 'e.g. training@provider.org'
      })
    ]
  },

  Competitions: {
    category: 'Competitions',
    tagline: 'Share essay contests, hackathons, pitch competitions, innovation challenges, and awards.',
    sections: [
      { id: 'basic', title: 'Basic Information', description: 'Competition name, organising body, location, and overview.' },
      { id: 'details', title: 'Competition Details', description: 'Competition type, timeline, and submission theme.' },
      { id: 'eligibility', title: 'Eligibility & Rules', description: 'Who can enter, team rules, and age/nationality limits.' },
      { id: 'benefits', title: 'Prizes & Awards', description: 'Prize pool, recognition, and winner benefits.' },
      { id: 'application', title: 'Entry & Submission Details', description: 'Submission deadline, entry requirements, entry link, and source.' },
      { id: 'supporting', title: 'Supporting Information', description: 'Contact information and extra rules.' }
    ],
    fields: [
      { key: 'title', storage: 'base', section: 'basic', label: 'Competition / Award Name', type: 'text', required: true, minLength: 3, maxLength: 200, colSpan: 2, placeholder: 'e.g. Ghana Fintech Innovation Hackathon 2027' },
      { key: 'organizationName', storage: 'base', section: 'basic', label: 'Organising Body', type: 'text', required: true, minLength: 2, maxLength: 200, placeholder: 'e.g. Bank of Ghana, Commonwealth Foundation' },
      { key: 'location', storage: 'base', section: 'basic', label: 'Location / Format', type: 'text', required: true, minLength: 2, maxLength: 200, placeholder: 'e.g. Online / Global, Accra (In-person)' },
      { key: 'description', storage: 'base', section: 'basic', label: 'Competition Description & Theme', type: 'textarea', rows: 4, required: true, minLength: 20, maxLength: 5000, colSpan: 2, placeholder: 'Explain the challenge prompt, judging criteria, stages, and key dates.' },

      { key: 'subcategory', storage: 'extra', section: 'details', label: 'Competition Type', type: 'text', required: false, maxLength: 100, placeholder: 'e.g. Hackathon, Essay Contest, Business Pitch, Award' },
      { key: 'academicYear', storage: 'extra', section: 'details', label: 'Edition / Year', type: 'text', required: false, maxLength: 60, placeholder: 'e.g. 2027 Edition' },
      { key: 'startDate', storage: 'extra', section: 'details', label: 'Event / Kickoff Date', type: 'date', required: false },

      { key: 'eligibilityRequirements', storage: 'base', section: 'eligibility', label: 'Eligibility & Competition Rules', type: 'textarea', rows: 4, required: true, minLength: 10, maxLength: 3000, colSpan: 2, placeholder: 'Specify who can enter (individuals/teams, students/founders, nationality, word/prototype rules).' },
      { key: 'nationality', storage: 'extra', section: 'eligibility', label: 'Eligible Nationalities / Countries', type: 'text', required: false, maxLength: 200, placeholder: 'e.g. Open to Ghanaians & International entrants' },
      { key: 'ageRequirement', storage: 'extra', section: 'eligibility', label: 'Age Requirement', type: 'text', required: false, maxLength: 100, placeholder: 'e.g. 16–30 years (optional)' },

      { key: 'fundingType', storage: 'base', section: 'benefits', label: 'Entry Fee Status', type: 'select', required: false, options: [
        { value: 'Free', label: 'Free to Enter' },
        { value: 'Fee Required', label: 'Entry Fee Required' },
        { value: 'Fully Funded', label: 'Funded Travel for Finalists' }
      ]},
      { key: 'fundingAmount', storage: 'base', section: 'benefits', label: 'Total Prize Pool / Top Prize', type: 'text', required: false, maxLength: 160, placeholder: 'e.g. $10,000 first prize (optional if undisclosed)' },
      { key: 'benefits', storage: 'extra', section: 'benefits', label: 'Prizes, Awards & Perks', type: 'text', required: false, maxLength: 300, colSpan: 2, placeholder: 'e.g. Cash prizes, trophy, incubation, sponsored trip to finals' },

      ...applicationAndSupportingFields({
        appUrlLabel: 'Official Entry / Submission URL',
        deadlineLabel: 'Submission Deadline',
        documentsLabel: 'Submission Materials Required',
        documentsPlaceholder: 'One item per line, e.g.\nPitch deck / Essay PDF\nDemo video link\nTeam bio',
        contactPlaceholder: 'e.g. contest@organisation.org'
      })
    ]
  },

  'Government Programmes': {
    category: 'Government Programmes',
    tagline: 'Share public-sector initiatives, national service schemes, youth employment, and civic programmes.',
    sections: [
      { id: 'basic', title: 'Basic Information', description: 'Programme name, government agency, coverage area, and overview.' },
      { id: 'details', title: 'Programme Details', description: 'Programme type, duration, and timeline.' },
      { id: 'eligibility', title: 'Eligibility & Requirements', description: 'Citizen/residency criteria, education, and age limits.' },
      { id: 'benefits', title: 'Support & Allowances', description: 'Funding status, stipend, and participant benefits.' },
      { id: 'application', title: 'Application Information', description: 'Deadline, required documents, official portal, and verification source.' },
      { id: 'supporting', title: 'Supporting Information', description: 'Agency contact details and extra information.' }
    ],
    fields: [
      { key: 'title', storage: 'base', section: 'basic', label: 'Programme Name', type: 'text', required: true, minLength: 3, maxLength: 200, colSpan: 2, placeholder: 'e.g. National Youth Entrepreneurship & Skills Programme' },
      { key: 'organizationName', storage: 'base', section: 'basic', label: 'Ministry / Government Agency', type: 'text', required: true, minLength: 2, maxLength: 200, placeholder: 'e.g. Ministry of Youth & Sports, NSS, GEA' },
      { key: 'location', storage: 'base', section: 'basic', label: 'Coverage / Location', type: 'text', required: true, minLength: 2, maxLength: 200, placeholder: 'e.g. Nationwide (Ghana), Greater Accra Region' },
      { key: 'description', storage: 'base', section: 'basic', label: 'Programme Description', type: 'textarea', rows: 4, required: true, minLength: 20, maxLength: 5000, colSpan: 2, placeholder: 'Describe the mandate, services, or placements offered under this programme.' },

      { key: 'subcategory', storage: 'extra', section: 'details', label: 'Programme Type', type: 'text', required: false, maxLength: 100, placeholder: 'e.g. Youth Employment, Volunteering, Policy, National Service' },
      { key: 'duration', storage: 'extra', section: 'details', label: 'Programme Duration', type: 'text', required: false, maxLength: 100, placeholder: 'e.g. 12 months' },
      { key: 'startDate', storage: 'extra', section: 'details', label: 'Start Date', type: 'date', required: false },
      { key: 'endDate', storage: 'extra', section: 'details', label: 'End Date', type: 'date', required: false },

      { key: 'eligibilityRequirements', storage: 'base', section: 'eligibility', label: 'Eligibility Criteria', type: 'textarea', rows: 4, required: true, minLength: 10, maxLength: 3000, colSpan: 2, placeholder: 'Specify Ghanaian citizenship, Ghana Card, education level, region, or service status.' },
      { key: 'nationality', storage: 'extra', section: 'eligibility', label: 'Citizenship / Residency', type: 'text', required: false, maxLength: 160, placeholder: 'e.g. Ghanaian citizens' },
      { key: 'ageRequirement', storage: 'extra', section: 'eligibility', label: 'Age Requirement', type: 'text', required: false, maxLength: 100, placeholder: 'e.g. 18–35 years (optional)' },

      { key: 'fundingType', storage: 'base', section: 'benefits', label: 'Funding / Cost Status', type: 'select', required: false, options: FUNDING_TYPE_GENERAL_OPTIONS },
      { key: 'stipend', storage: 'extra', section: 'benefits', label: 'Stipend / Allowance', type: 'text', required: false, maxLength: 140, placeholder: 'e.g. Monthly allowance (optional if undisclosed)' },
      { key: 'benefits', storage: 'extra', section: 'benefits', label: 'Key Benefits', type: 'text', required: false, maxLength: 260, colSpan: 2, placeholder: 'e.g. Training, equipment grant, placement, certificate' },

      ...applicationAndSupportingFields({
        contactPlaceholder: 'e.g. info@agency.gov.gh or hotline'
      })
    ]
  },

  'Graduate Programmes': {
    category: 'Graduate Programmes',
    tagline: 'Share graduate trainee schemes, management trainee programmes, and rotational roles.',
    sections: [
      { id: 'basic', title: 'Basic Information', description: 'Programme title, employer, location, and overview.' },
      { id: 'details', title: 'Programme Structure', description: 'Duration, work arrangement, rotations/duties, and target disciplines.' },
      { id: 'eligibility', title: 'Graduate Requirements', description: 'Degree class, graduation window, and required skills.' },
      { id: 'benefits', title: 'Compensation & Benefits', description: 'Salary (optional if undisclosed), relocation, and development perks.' },
      { id: 'application', title: 'Application Information', description: 'Closing date, documents, application link, and verification source.' },
      { id: 'supporting', title: 'Supporting Information', description: 'Recruitment contact and extra notes.' }
    ],
    fields: [
      { key: 'title', storage: 'base', section: 'basic', label: 'Graduate Programme Title', type: 'text', required: true, minLength: 3, maxLength: 200, colSpan: 2, placeholder: 'e.g. 2027 Graduate Management Trainee Programme' },
      { key: 'organizationName', storage: 'base', section: 'basic', label: 'Employer / Organisation', type: 'text', required: true, minLength: 2, maxLength: 200, placeholder: 'e.g. Standard Chartered, Unilever, Deloitte Ghana' },
      { key: 'location', storage: 'base', section: 'basic', label: 'Location', type: 'text', required: true, minLength: 2, maxLength: 200, placeholder: 'e.g. Accra, Tema, Multiple Locations' },
      { key: 'description', storage: 'base', section: 'basic', label: 'Programme Overview', type: 'textarea', rows: 4, required: true, minLength: 20, maxLength: 5000, colSpan: 2, placeholder: 'Explain rotations, mentorship, career path, and business units involved.' },

      { key: 'employmentType', storage: 'extra', section: 'details', label: 'Employment Type', type: 'select', required: false, options: EMPLOYMENT_TYPE_OPTIONS },
      { key: 'workArrangement', storage: 'extra', section: 'details', label: 'Work Arrangement', type: 'select', required: false, options: WORK_ARRANGEMENT_OPTIONS },
      { key: 'duration', storage: 'extra', section: 'details', label: 'Programme Duration', type: 'text', required: false, maxLength: 100, placeholder: 'e.g. 18–24 months rotational' },
      { key: 'startDate', storage: 'extra', section: 'details', label: 'Intake Start Date', type: 'date', required: false },
      { key: 'fieldOfStudy', storage: 'extra', section: 'details', label: 'Target Degree Disciplines', type: 'text', required: false, maxLength: 240, placeholder: 'e.g. All disciplines, Finance, Engineering, Data' },
      { key: 'responsibilities', storage: 'extra', section: 'details', label: 'Rotations / Key Responsibilities', type: 'textarea', rows: 3, required: false, maxLength: 600, colSpan: 2, placeholder: 'Outline departments or projects trainees rotate through.' },

      { key: 'eligibilityRequirements', storage: 'base', section: 'eligibility', label: 'Eligibility & Degree Requirements', type: 'textarea', rows: 4, required: true, minLength: 10, maxLength: 3000, colSpan: 2, placeholder: 'Specify minimum degree class, National Service completion, and graduation year.' },
      { key: 'educationLevel', storage: 'extra', section: 'eligibility', label: 'Minimum Education', type: 'text', required: false, maxLength: 120, placeholder: 'e.g. Bachelor’s degree (Second Class Upper+)' },
      { key: 'skills', storage: 'extra', section: 'eligibility', label: 'Desired Skills', type: 'text', required: false, maxLength: 240, placeholder: 'Comma-separated, e.g. Analytical thinking, Communication, SQL' },

      { key: 'salary', storage: 'extra', section: 'benefits', label: 'Salary / Allowance', type: 'text', required: false, maxLength: 120, placeholder: 'e.g. Competitive (leave blank if undisclosed)' },
      { key: 'salaryCurrency', storage: 'extra', section: 'benefits', label: 'Currency', type: 'select', required: false, options: SALARY_CURRENCY_OPTIONS },
      { key: 'salaryFrequency', storage: 'extra', section: 'benefits', label: 'Pay Frequency', type: 'select', required: false, options: SALARY_FREQUENCY_OPTIONS },
      { key: 'relocationSupport', storage: 'extra', section: 'benefits', label: 'Relocation Support', type: 'text', required: false, maxLength: 160, placeholder: 'Optional' },
      { key: 'benefits', storage: 'extra', section: 'benefits', label: 'Benefits & Development Perks', type: 'text', required: false, maxLength: 260, colSpan: 2, placeholder: 'e.g. Fast-track leadership, professional certifications, healthcare' },

      ...applicationAndSupportingFields({
        contactPlaceholder: 'e.g. graduate.careers@company.com'
      })
    ]
  },

  'Study Abroad': {
    category: 'Study Abroad',
    tagline: 'Share international exchange programmes, overseas degree calls, and mobility grants.',
    sections: [
      { id: 'basic', title: 'Basic Information', description: 'Programme name, host institution, destination, and overview.' },
      { id: 'details', title: 'Exchange / Study Details', description: 'Level, host country, duration, intake, and eligible fields.' },
      { id: 'eligibility', title: 'Eligibility & Criteria', description: 'Academic standing, language requirements, and citizenship rules.' },
      { id: 'benefits', title: 'Costs, Funding & Visa Support', description: 'Tuition, travel, accommodation, stipend, and visa details.' },
      { id: 'application', title: 'Application Information', description: 'Deadlines, documents, application link, and verification source.' },
      { id: 'supporting', title: 'Supporting Information', description: 'International office contact and extra notes.' }
    ],
    fields: [
      { key: 'title', storage: 'base', section: 'basic', label: 'Study Abroad Programme Name', type: 'text', required: true, minLength: 3, maxLength: 200, colSpan: 2, placeholder: 'e.g. Erasmus+ Student Exchange Programme 2027' },
      { key: 'organizationName', storage: 'base', section: 'basic', label: 'Host Institution / Programme Body', type: 'text', required: true, minLength: 2, maxLength: 200, placeholder: 'e.g. European Commission, Partner University' },
      { key: 'location', storage: 'base', section: 'basic', label: 'Host City / Country', type: 'text', required: true, minLength: 2, maxLength: 200, placeholder: 'e.g. Germany, Canada, Multiple EU Countries' },
      { key: 'description', storage: 'base', section: 'basic', label: 'Programme Description', type: 'textarea', rows: 4, required: true, minLength: 20, maxLength: 5000, colSpan: 2, placeholder: 'Describe the academic exchange, credit transfer, cultural experience, and host partners.' },

      { key: 'destinationCountry', storage: 'extra', section: 'details', label: 'Destination Country', type: 'text', required: false, maxLength: 120, placeholder: 'e.g. Germany, United Kingdom, Japan' },
      { key: 'studyLevel', storage: 'extra', section: 'details', label: 'Study Level', type: 'select', required: false, options: STUDY_LEVEL_OPTIONS },
      { key: 'duration', storage: 'extra', section: 'details', label: 'Duration / Semester Length', type: 'text', required: false, maxLength: 100, placeholder: 'e.g. 1 Semester, 1 Academic Year' },
      { key: 'academicYear', storage: 'extra', section: 'details', label: 'Intake / Academic Year', type: 'text', required: false, maxLength: 60, placeholder: 'e.g. Fall 2027' },
      { key: 'fieldOfStudy', storage: 'extra', section: 'details', label: 'Eligible Fields of Study', type: 'text', required: false, maxLength: 240, colSpan: 2, placeholder: 'e.g. Engineering, Social Sciences, Business' },

      { key: 'eligibilityRequirements', storage: 'base', section: 'eligibility', label: 'Eligibility & Language Requirements', type: 'textarea', rows: 4, required: true, minLength: 10, maxLength: 3000, colSpan: 2, placeholder: 'Include GPA, home-university nomination, IELTS/TOEFL requirements, or passport rules.' },
      { key: 'nationality', storage: 'extra', section: 'eligibility', label: 'Eligible Nationalities', type: 'text', required: false, maxLength: 200, placeholder: 'e.g. Ghanaian citizens & residents' },
      { key: 'educationLevel', storage: 'extra', section: 'eligibility', label: 'Current Academic Status', type: 'text', required: false, maxLength: 120, placeholder: 'e.g. Enrolled Level 200/300 student' },

      { key: 'fundingType', storage: 'base', section: 'benefits', label: 'Funding Coverage', type: 'select', required: false, options: FUNDING_TYPE_SCHOLARSHIP_OPTIONS },
      { key: 'tuition', storage: 'extra', section: 'benefits', label: 'Tuition Coverage', type: 'text', required: false, maxLength: 160, placeholder: 'e.g. Tuition waived or self-funded' },
      { key: 'stipend', storage: 'extra', section: 'benefits', label: 'Living Stipend', type: 'text', required: false, maxLength: 160, placeholder: 'e.g. €850/month' },
      { key: 'travel', storage: 'extra', section: 'benefits', label: 'Travel Grant / Airfare', type: 'text', required: false, maxLength: 160, placeholder: 'e.g. Travel allowance included' },
      { key: 'accommodation', storage: 'extra', section: 'benefits', label: 'Housing / Accommodation', type: 'text', required: false, maxLength: 160, placeholder: 'e.g. Dormitory placement included' },
      { key: 'visaSupport', storage: 'extra', section: 'benefits', label: 'Visa & Insurance Support', type: 'text', required: false, maxLength: 160, placeholder: 'e.g. Visa letter & travel insurance' },

      ...applicationAndSupportingFields({
        contactPlaceholder: 'e.g. international@university.edu.gh'
      })
    ]
  },

  Entrepreneurship: {
    category: 'Entrepreneurship',
    tagline: 'Share startup accelerators, incubators, founder programmes, and venture-building calls.',
    sections: [
      { id: 'basic', title: 'Basic Information', description: 'Programme name, accelerator/hub, location, and overview.' },
      { id: 'details', title: 'Programme Structure', description: 'Stage/focus, duration, kickoff date, and what is supported.' },
      { id: 'eligibility', title: 'Founder & Venture Eligibility', description: 'Who can apply, business stage, and sector focus.' },
      { id: 'benefits', title: 'Funding, Equity & Perks', description: 'Seed funding (optional), equity terms, mentorship, and workspace.' },
      { id: 'application', title: 'Application Information', description: 'Deadline, pitch requirements, official link, and source.' },
      { id: 'supporting', title: 'Supporting Information', description: 'Contact information and extra details.' }
    ],
    fields: [
      { key: 'title', storage: 'base', section: 'basic', label: 'Programme / Accelerator Name', type: 'text', required: true, minLength: 3, maxLength: 200, colSpan: 2, placeholder: 'e.g. MEST Africa Startup Accelerator Cohort 2027' },
      { key: 'organizationName', storage: 'base', section: 'basic', label: 'Organiser / Incubator / Hub', type: 'text', required: true, minLength: 2, maxLength: 200, placeholder: 'e.g. MEST Africa, Ghana Innovation Hub, Y Combinator' },
      { key: 'location', storage: 'base', section: 'basic', label: 'Location / Cohort Format', type: 'text', required: true, minLength: 2, maxLength: 200, placeholder: 'e.g. Accra, Hybrid (West Africa), Remote' },
      { key: 'description', storage: 'base', section: 'basic', label: 'Programme Description', type: 'textarea', rows: 4, required: true, minLength: 20, maxLength: 5000, colSpan: 2, placeholder: 'Describe the incubation/acceleration curriculum, investor demo day, and venture support.' },

      { key: 'subcategory', storage: 'extra', section: 'details', label: 'Programme Type / Stage', type: 'text', required: false, maxLength: 100, placeholder: 'e.g. Incubator, Pre-seed Accelerator, Idea Stage, SME' },
      { key: 'duration', storage: 'extra', section: 'details', label: 'Cohort Duration', type: 'text', required: false, maxLength: 100, placeholder: 'e.g. 12 weeks, 6 months' },
      { key: 'startDate', storage: 'extra', section: 'details', label: 'Cohort Start Date', type: 'date', required: false },
      { key: 'supportedActivities', storage: 'extra', section: 'details', label: 'Focus Sectors / Supported Ventures', type: 'textarea', rows: 2, required: false, maxLength: 500, colSpan: 2, placeholder: 'e.g. Agritech, Fintech, Healthtech, Climate, Creative Economy' },

      { key: 'eligibilityRequirements', storage: 'base', section: 'eligibility', label: 'Founder & Startup Eligibility', type: 'textarea', rows: 4, required: true, minLength: 10, maxLength: 3000, colSpan: 2, placeholder: 'Specify traction requirements, team size, registration status, or sector eligibility.' },
      { key: 'nationality', storage: 'extra', section: 'eligibility', label: 'Eligible Countries / Founders', type: 'text', required: false, maxLength: 200, placeholder: 'e.g. Ghana-based or Pan-African founders' },
      { key: 'ageRequirement', storage: 'extra', section: 'eligibility', label: 'Age Requirement', type: 'text', required: false, maxLength: 100, placeholder: 'Optional' },

      { key: 'fundingType', storage: 'base', section: 'benefits', label: 'Funding / Equity Terms', type: 'select', required: false, options: [
        { value: 'Free', label: 'Equity-Free Support' },
        { value: 'Fully Funded', label: 'Seed Funding / Grant Included' },
        { value: 'Partially Funded', label: 'Equity Investment' },
        { value: 'Stipend', label: 'Stipend / Credits Only' }
      ]},
      { key: 'fundingAmount', storage: 'base', section: 'benefits', label: 'Seed Funding / Credit Value', type: 'text', required: false, maxLength: 160, placeholder: 'e.g. $50,000 seed or $25k cloud credits (optional)' },
      { key: 'benefits', storage: 'extra', section: 'benefits', label: 'Mentorship, Perks & Support', type: 'text', required: false, maxLength: 300, colSpan: 2, placeholder: 'e.g. Co-working space, investor intros, legal/accounting credits' },

      ...applicationAndSupportingFields({
        documentsLabel: 'Pitch / Application Materials',
        documentsPlaceholder: 'One item per line, e.g.\nPitch deck\nFounder CVs\nProduct demo or website link',
        contactPlaceholder: 'e.g. ventures@hub.org'
      })
    ]
  }
};

export function getOpportunityCategorySchema(category?: string | null): OpportunityCategorySchema | null {
  if (!category) return null;
  const trimmed = category.trim();
  if (trimmed in SCHEMAS) {
    return SCHEMAS[trimmed as OpportunityCategoryName];
  }
  const lower = trimmed.toLowerCase();
  const match = (Object.keys(SCHEMAS) as OpportunityCategoryName[]).find(
    (name) => name.toLowerCase() === lower
  );
  return match ? SCHEMAS[match] : null;
}

export function getAllOpportunityCategorySchemas(): OpportunityCategorySchema[] {
  return Object.values(SCHEMAS);
}

export function getOpportunityBaseFieldLabel(category: string | undefined, key: BaseSubmissionFieldKey): string {
  const schema = getOpportunityCategorySchema(category);
  const found = schema?.fields.find((f) => f.storage === 'base' && f.key === key);
  if (found) return found.label;
  const fallback: Record<BaseSubmissionFieldKey, string> = {
    title: 'Title',
    category: 'Opportunity Category',
    organizationName: 'Organisation or Provider',
    location: 'Location or Availability',
    description: 'Description',
    eligibilityRequirements: 'Eligibility Requirements',
    deadline: 'Deadline',
    fundingType: 'Funding Type',
    fundingAmount: 'Funding Amount',
    applicationUrl: 'Official Application URL',
    sourceUrl: 'Source or Verification URL',
    contactInfo: 'Contact Information',
    additionalInfo: 'Additional Information'
  };
  return fallback[key];
}

export interface ParsedOpportunityAdditionalInfo {
  /** Extra category-specific values parsed from structured additionalInfo */
  extras: Partial<Record<ExtraOpportunityFieldKey, string>>;
  /** Free-form additional notes (or legacy unstructured additionalInfo) */
  notes: string;
  /** True when structured category details header was detected */
  isStructured: boolean;
}

/**
 * Safely parses `additionalInfo` into structured category-specific extras and plain notes.
 * Fully backward-compatible with older submissions whose `additionalInfo` is unstructured text.
 */
export function parseOpportunityAdditionalInfo(additionalInfo?: string | null): ParsedOpportunityAdditionalInfo {
  const raw = String(additionalInfo || '').replace(/\r\n/g, '\n').trim();
  if (!raw) {
    return { extras: {}, notes: '', isStructured: false };
  }

  if (!raw.startsWith(DETAILS_HEADER)) {
    return { extras: {}, notes: raw, isStructured: false };
  }

  const lines = raw.split('\n');
  const extras: Partial<Record<ExtraOpportunityFieldKey, string>> = {};
  const noteLines: string[] = [];
  let mode: 'details' | 'notes' = 'details';
  let currentKey: ExtraOpportunityFieldKey | null = null;

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === NOTES_HEADER) {
      mode = 'notes';
      currentKey = null;
      continue;
    }

    if (mode === 'notes') {
      noteLines.push(line);
      continue;
    }

    if (line.startsWith('  ') && currentKey) {
      const existing = extras[currentKey] || '';
      extras[currentKey] = existing ? `${existing}\n${line.slice(2)}` : line.slice(2);
      continue;
    }

    const colonIdx = line.indexOf(':');
    if (colonIdx > 0) {
      const label = line.slice(0, colonIdx).trim();
      const val = line.slice(colonIdx + 1).trim();
      const matchedKey = LABEL_TO_EXTRA_KEY.get(label.toLowerCase());
      if (matchedKey) {
        currentKey = matchedKey;
        if (val) {
          extras[matchedKey] = val;
        }
        continue;
      }
    }

    if (line.trim()) {
      noteLines.push(line);
    }
  }

  return {
    extras,
    notes: noteLines.join('\n').trim(),
    isStructured: true
  };
}

/**
 * Serializes category-specific extra fields and free-form notes into a human-readable
 * string suitable for storing inside `additionalInfo` (strictly compatible with existing
 * firestore.rules `hasOnly` whitelist and 3,000-character limit).
 */
export function serializeOpportunityAdditionalInfo(
  category: string | undefined,
  extras: Partial<Record<ExtraOpportunityFieldKey, string>>,
  notes?: string
): string {
  const schema = getOpportunityCategorySchema(category);
  const allowedExtraKeys = schema
    ? schema.fields.filter((f) => f.storage === 'extra').map((f) => f.key as ExtraOpportunityFieldKey)
    : (Object.keys(extras) as ExtraOpportunityFieldKey[]);

  const detailLines: string[] = [];
  for (const key of allowedExtraKeys) {
    const rawVal = String(extras[key] ?? '').replace(/\r\n/g, '\n').trim();
    if (!rawVal || rawVal === 'false') continue;
    const label = EXTRA_FIELD_LABELS[key] || key;
    const parts = rawVal.split('\n');
    if (parts.length === 1) {
      detailLines.push(`${label}: ${parts[0]}`);
    } else {
      detailLines.push(`${label}: ${parts[0]}`);
      for (let i = 1; i < parts.length; i++) {
        detailLines.push(`  ${parts[i]}`);
      }
    }
  }

  const cleanNotes = String(notes || '').replace(/\r\n/g, '\n').trim();

  if (detailLines.length === 0) {
    return cleanNotes;
  }

  const sections = [DETAILS_HEADER, ...detailLines];
  if (cleanNotes) {
    sections.push('', NOTES_HEADER, cleanNotes);
  }
  return sections.join('\n');
}

export interface OpportunityStructuredDisplayRow {
  key: string;
  label: string;
  value: string;
  section: OpportunityFieldSectionId;
  sectionTitle: string;
}

/**
 * Builds clean, ordered display rows for a community opportunity submission,
 * showing only fields relevant to its category (plus legacy notes if present).
 * Irrelevant or empty fields are omitted.
 */
export function getOpportunitySubmissionDisplayGroups(
  submission: Partial<ContentSubmission>
): Array<{ sectionId: OpportunityFieldSectionId; title: string; rows: Array<{ key: string; label: string; value: string }> }> {
  const schema = getOpportunityCategorySchema(submission.category);
  const parsed = parseOpportunityAdditionalInfo(submission.additionalInfo);

  if (!schema) {
    const rows: Array<{ key: string; label: string; value: string }> = [];
    if (submission.deadline) rows.push({ key: 'deadline', label: 'Deadline', value: submission.deadline });
    if (submission.fundingType) rows.push({ key: 'fundingType', label: 'Funding Type', value: submission.fundingType });
    if (submission.fundingAmount) rows.push({ key: 'fundingAmount', label: 'Funding Amount', value: submission.fundingAmount });
    if (submission.contactInfo) rows.push({ key: 'contactInfo', label: 'Contact Information', value: submission.contactInfo });
    if (submission.eligibilityRequirements) rows.push({ key: 'eligibilityRequirements', label: 'Eligibility Requirements', value: submission.eligibilityRequirements });
    for (const [k, v] of Object.entries(parsed.extras)) {
      if (v) rows.push({ key: k, label: EXTRA_FIELD_LABELS[k as ExtraOpportunityFieldKey] || k, value: v });
    }
    if (parsed.notes) rows.push({ key: 'notes', label: 'Additional Notes', value: parsed.notes });
    return rows.length ? [{ sectionId: 'details', title: 'Opportunity Details', rows }] : [];
  }

  const groups: Array<{ sectionId: OpportunityFieldSectionId; title: string; rows: Array<{ key: string; label: string; value: string }> }> = [];

  for (const section of schema.sections) {
    const rows: Array<{ key: string; label: string; value: string }> = [];
    const sectionFields = schema.fields.filter((f) => f.section === section.id);

    for (const field of sectionFields) {
      // Skip fields already shown in the top modal header/description/link cards
      if (field.key === 'title' || field.key === 'category' || field.key === 'organizationName' || field.key === 'location' || field.key === 'description' || field.key === 'applicationUrl' || field.key === 'sourceUrl') {
        continue;
      }
      const val =
        field.storage === 'base'
          ? String((submission as Record<string, unknown>)[field.key] ?? '').trim()
          : String(parsed.extras[field.key as ExtraOpportunityFieldKey] ?? '').trim();

      if (val) {
        rows.push({
          key: field.key,
          label: field.label,
          value: val
        });
      }
    }

    if (section.id === 'supporting' && parsed.notes) {
      rows.push({
        key: 'notes',
        label: 'Additional Notes',
        value: parsed.notes
      });
    }

    if (rows.length > 0) {
      groups.push({ sectionId: section.id, title: section.title, rows });
    }
  }

  return groups;
}

function splitListValue(val?: string): string[] {
  if (!val) return [];
  return val
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function splitLineList(val?: string): string[] {
  if (!val) return [];
  return val
    .split(/\r?\n/)
    .map((s) => s.replace(/^[-*•]\s*/, '').trim())
    .filter(Boolean);
}

function inferLocationType(location?: string, destinationCountry?: string): 'ghana' | 'abroad' | 'online' {
  const loc = `${location || ''} ${destinationCountry || ''}`.toLowerCase();
  if (loc.includes('remote') || loc.includes('online') || loc.includes('virtual')) {
    return 'online';
  }
  if (loc.includes('ghana') || loc.includes('accra') || loc.includes('kumasi') || loc.includes('tamale') || loc.includes('takoradi') || loc.includes('cape coast') || loc.includes('tema') || loc.includes('nationwide')) {
    return 'ghana';
  }
  if (destinationCountry && destinationCountry.toLowerCase() !== 'ghana') {
    return 'abroad';
  }
  return 'ghana';
}

/**
 * Extracts canonical `Opportunity` schema fields from a community `ContentSubmission`
 * (including structured category-specific fields stored in `additionalInfo`).
 */
export function mapOpportunitySubmissionToCanonicalFields(
  submission: Partial<Pick<
    ContentSubmission,
    | 'additionalInfo'
    | 'location'
    | 'eligibilityRequirements'
    | 'contactInfo'
    | 'deadline'
    | 'applicationUrl'
    | 'primaryUrl'
    | 'sourceUrl'
    | 'organizationName'
    | 'fundingType'
    | 'fundingAmount'
  >>
): Partial<Opportunity> & Record<string, any> {
  const parsed = parseOpportunityAdditionalInfo(submission.additionalInfo);
  const ex = parsed.extras;
  const location = submission.location || 'Ghana';
  const destinationCountry = ex.destinationCountry || ex.country || undefined;
  const locationType = inferLocationType(location, destinationCountry);
  const eligibilityLines = splitLineList(submission.eligibilityRequirements);
  const responsibilitiesLines = splitLineList(ex.responsibilities);
  const supportedActivityLines = splitLineList(ex.supportedActivities);
  const documentsLines = splitLineList(ex.documentsRequired);
  const skillsList = splitListValue(ex.skills);
  const benefitsList = splitListValue(ex.benefits);

  // Extract contact email / phone opportunistically from contactInfo
  const contactRaw = (submission.contactInfo || '').trim();
  const emailMatch = contactRaw.match(/[^\s,;<>]+@[^\s,;<>]+\.[^\s,;<>]+/);
  const phoneMatch = contactRaw.match(/(?:\+?\d[\d\s\-()]{6,}\d)/);

  const isDeadlineSpecified = Boolean(
    submission.deadline &&
      submission.deadline.trim() &&
      submission.deadline.trim().toLowerCase() !== 'rolling' &&
      submission.deadline.trim().toLowerCase() !== 'not specified'
  );

  const out: Record<string, any> = {
    location,
    locationType,
    country: ex.country || (locationType === 'ghana' ? 'Ghana' : destinationCountry || 'Global'),
    region: locationType === 'ghana' ? location : 'International',
    regions: [location],
    isGhanaEligible: true,
    eligibleCountries: ['Ghana'],
    isDeadlineSpecified,
    requirements: eligibilityLines,
    eligibility: eligibilityLines,
    officialApplicationUrl: submission.applicationUrl || submission.primaryUrl || '',
    applicationUrl: submission.applicationUrl || submission.primaryUrl || '',
    officialUrl: submission.applicationUrl || submission.primaryUrl || '',
    sourceUrl: submission.sourceUrl || submission.applicationUrl || submission.primaryUrl || '',
    sourceName: ex.sourceName || submission.organizationName || 'Verified Community Submission',
    fundingType: submission.fundingType || 'Not specified',
    fundingAmount: submission.fundingAmount || '',
    fundingDetails: submission.fundingAmount || '',
    contactInfo: contactRaw
  };

  if (emailMatch) out.contactEmail = emailMatch[0];
  if (phoneMatch) out.contactPhone = phoneMatch[0].trim();

  if (ex.subcategory) out.subcategory = ex.subcategory;
  if (ex.studyLevel) out.studyLevel = ex.studyLevel;
  if (ex.educationLevel) out.educationLevel = ex.educationLevel;
  if (ex.fieldOfStudy) out.fieldOfStudy = ex.fieldOfStudy;
  if (ex.academicYear) out.academicYear = ex.academicYear;
  if (destinationCountry) out.destinationCountry = destinationCountry;
  if (ex.nationality) out.nationality = ex.nationality;
  if (ex.ageRequirement) out.ageRequirement = ex.ageRequirement;
  if (ex.experienceLevel) out.experienceLevel = ex.experienceLevel;
  if (ex.employmentType) out.employmentType = ex.employmentType;
  if (ex.workArrangement) out.workArrangement = ex.workArrangement;
  if (ex.internshipType) out.internshipType = ex.internshipType;
  if (ex.duration) out.duration = ex.duration;
  if (ex.openingDate) out.openingDate = ex.openingDate;
  if (ex.startDate) out.startDate = ex.startDate;
  if (ex.endDate) out.endDate = ex.endDate;
  if (ex.salary) out.salary = ex.salary;
  if (ex.salaryCurrency) out.salaryCurrency = ex.salaryCurrency;
  if (ex.salaryFrequency) out.salaryFrequency = ex.salaryFrequency;
  if (ex.tuition) out.tuition = ex.tuition;
  if (ex.accommodation) out.accommodation = ex.accommodation;
  if (ex.stipend) out.stipend = ex.stipend;
  if (ex.travel) out.travel = ex.travel;
  if (ex.otherBenefits) out.otherBenefits = ex.otherBenefits;
  if (ex.visaSupport) out.visaSupport = ex.visaSupport;
  if (ex.relocationSupport) out.relocationSupport = ex.relocationSupport;
  if (ex.employerWebsite) out.employerWebsite = ex.employerWebsite;
  if (ex.applicationMethod) out.applicationMethod = ex.applicationMethod;
  if (ex.applicationInstructions) out.applicationInstructions = ex.applicationInstructions;

  if (benefitsList.length > 0) {
    out.benefits = benefitsList;
  } else {
    const derivedBenefits = [
      ex.tuition && `Tuition: ${ex.tuition}`,
      ex.stipend && `Stipend: ${ex.stipend}`,
      ex.accommodation && `Accommodation: ${ex.accommodation}`,
      ex.travel && `Travel: ${ex.travel}`,
      ex.otherBenefits
    ].filter(Boolean) as string[];
    if (derivedBenefits.length > 0) out.benefits = derivedBenefits;
  }

  if (responsibilitiesLines.length > 0) {
    out.responsibilities = responsibilitiesLines;
  } else if (supportedActivityLines.length > 0) {
    out.responsibilities = supportedActivityLines;
  }

  if (skillsList.length > 0) out.skills = skillsList;
  if (documentsLines.length > 0) out.documentsRequired = documentsLines;
  if (parsed.notes) out.verificationNotes = parsed.notes;

  return out;
}

/**
 * Validates opportunity extra fields (URLs and serialized length budget).
 */
export function validateOpportunityExtraFields(
  category: string | undefined,
  extras: Partial<Record<ExtraOpportunityFieldKey, string>>,
  notes?: string
): { ok: true; serialized: string } | { ok: false; error: string } {
  const empWeb = (extras.employerWebsite || '').trim();
  if (empWeb) {
    try {
      const parsedUrl = new URL(empWeb);
      if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
        return { ok: false, error: 'Employer website URL must start with https:// or http://.' };
      }
    } catch {
      return { ok: false, error: 'Please enter a valid Employer Website URL starting with https:// or http://.' };
    }
  }

  const serialized = serializeOpportunityAdditionalInfo(category, extras, notes);
  if (serialized.length > OPPORTUNITY_ADDITIONAL_INFO_MAX_LEN) {
    return {
      ok: false,
      error: `Category details and additional notes exceed the ${OPPORTUNITY_ADDITIONAL_INFO_MAX_LEN.toLocaleString()}-character limit (${serialized.length.toLocaleString()} characters). Please shorten some entries.`
    };
  }

  return { ok: true, serialized };
}
