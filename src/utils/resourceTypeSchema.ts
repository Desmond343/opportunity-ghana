import type { ContentSubmission, CourseCostType, Resource, ResourceType } from '../types/database';

export const RESOURCE_ADDITIONAL_INFO_MAX_LEN = 3000;
const DETAILS_HEADER = '--- Resource Details ---';
const NOTES_HEADER = '--- Additional Notes ---';

export const SUBMISSION_RESOURCE_TYPES = [
  'course',
  'ebook_pdf',
  'tutorial_video',
  'research_report',
  'study_guide',
  'other_material'
] as const;

export type SubmissionResourceType = (typeof SUBMISSION_RESOURCE_TYPES)[number];

export type ResourceGroup = 'courses' | 'materials';

export type ResourceFieldInputType = 'text' | 'textarea' | 'select' | 'date' | 'url';

export type ResourceFieldSectionId = 'basic' | 'details' | 'access' | 'supporting';

export type BaseResourceSubmissionFieldKey =
  | 'title'
  | 'category'
  | 'description'
  | 'intendedAudience'
  | 'subjectOrTopic'
  | 'accessUrl'
  | 'originalSource'
  | 'additionalInfo';

export type ExtraResourceFieldKey =
  | 'learningLevel'
  | 'learningFormat'
  | 'duration'
  | 'costType'
  | 'courseFee'
  | 'certificateAvailability'
  | 'fileFormat'
  | 'resourceFormat'
  | 'publicationDate'
  | 'sourceUrl'
  | 'attributionNote';

export interface ResourceFieldOption {
  value: string;
  label: string;
}

export interface ResourceFieldSpec {
  key: BaseResourceSubmissionFieldKey | ExtraResourceFieldKey;
  storage: 'base' | 'extra';
  section: ResourceFieldSectionId;
  label: string;
  type: ResourceFieldInputType;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  placeholder?: string;
  hint?: string;
  options?: ResourceFieldOption[];
  rows?: number;
  colSpan?: 1 | 2;
  /** Shows the "How to Get a URL for My Resource" helper beside the URL input */
  showUrlGuide?: boolean;
}

export interface ResourceSectionMeta {
  id: ResourceFieldSectionId;
  title: string;
  description: string;
}

export interface ResourceTypeSchema {
  type: SubmissionResourceType;
  label: string;
  shortLabel: string;
  group: ResourceGroup;
  tagline: string;
  sections: ResourceSectionMeta[];
  fields: ResourceFieldSpec[];
}

export const EXTRA_RESOURCE_FIELD_LABELS: Record<ExtraResourceFieldKey, string> = {
  learningLevel: 'Learning Level',
  learningFormat: 'Learning Format',
  duration: 'Duration',
  costType: 'Cost / Access Model',
  courseFee: 'Course Fee / Price',
  certificateAvailability: 'Certificate Availability',
  fileFormat: 'File Format',
  resourceFormat: 'Resource Format',
  publicationDate: 'Publication Date',
  sourceUrl: 'Original Source URL',
  attributionNote: 'Original Source / Attribution Note'
};

const LABEL_TO_EXTRA_KEY = new Map<string, ExtraResourceFieldKey>();
(Object.entries(EXTRA_RESOURCE_FIELD_LABELS) as Array<[ExtraResourceFieldKey, string]>).forEach(
  ([key, label]) => {
    LABEL_TO_EXTRA_KEY.set(label.toLowerCase(), key);
    LABEL_TO_EXTRA_KEY.set(key.toLowerCase(), key);
  }
);
LABEL_TO_EXTRA_KEY.set('resource type', 'resourceFormat'); // Guard ignored below

const LEARNING_LEVEL_OPTIONS: ResourceFieldOption[] = [
  { value: 'Beginner', label: 'Beginner' },
  { value: 'Intermediate', label: 'Intermediate' },
  { value: 'Advanced', label: 'Advanced' },
  { value: 'All Levels', label: 'All Levels' }
];

const LEARNING_FORMAT_OPTIONS: ResourceFieldOption[] = [
  { value: 'Self-paced Online', label: 'Online (Self-paced)' },
  { value: 'Live Online', label: 'Online (Live / Cohort)' },
  { value: 'In-person', label: 'Physical / In-person' },
  { value: 'Hybrid', label: 'Hybrid (Online & In-person)' }
];

const COURSE_COST_OPTIONS: ResourceFieldOption[] = [
  { value: 'free', label: 'Free (100% Free)' },
  { value: 'free_to_audit', label: 'Free to Audit' },
  { value: 'free_with_paid_certificate', label: 'Free Course + Paid Certificate' },
  { value: 'paid', label: 'Paid' }
];

const CERTIFICATE_OPTIONS: ResourceFieldOption[] = [
  { value: 'Included Free', label: 'Certificate Included (Free)' },
  { value: 'Optional Paid Certificate', label: 'Optional Paid Certificate' },
  { value: 'Professional Certification', label: 'Professional Certification / Exam' },
  { value: 'Digital Skill Badge', label: 'Digital Skill Badge' },
  { value: 'None', label: 'No Certificate' },
  { value: 'Not Specified', label: 'Not Specified' }
];

const EBOOK_FORMAT_OPTIONS: ResourceFieldOption[] = [
  { value: 'PDF', label: 'PDF' },
  { value: 'EPUB', label: 'EPUB / E-book' },
  { value: 'DOCX', label: 'Word Document (DOCX)' },
  { value: 'PPTX', label: 'Presentation / Slides (PPTX)' },
  { value: 'Web Document', label: 'Online Reader / Web Page' },
  { value: 'Other', label: 'Other Format' }
];

const VIDEO_FORMAT_OPTIONS: ResourceFieldOption[] = [
  { value: 'Video Tutorial', label: 'Video Tutorial' },
  { value: 'Recorded Lecture', label: 'Recorded Lecture' },
  { value: 'Video Series / Playlist', label: 'Video Series / Playlist' },
  { value: 'Written Tutorial', label: 'Step-by-Step Written Tutorial' },
  { value: 'Webinar Recording', label: 'Webinar Recording' },
  { value: 'Interactive Guide', label: 'Interactive Walkthrough' }
];

const REPORT_FORMAT_OPTIONS: ResourceFieldOption[] = [
  { value: 'PDF Report', label: 'PDF Research Paper / Report' },
  { value: 'Policy Brief', label: 'Policy Brief' },
  { value: 'Working Paper', label: 'Working Paper / Preprint' },
  { value: 'Web Report', label: 'Web Report / Executive Summary' },
  { value: 'Dataset & Report', label: 'Dataset & Accompanying Report' },
  { value: 'Other', label: 'Other Format' }
];

const STUDY_GUIDE_FORMAT_OPTIONS: ResourceFieldOption[] = [
  { value: 'PDF', label: 'PDF Study Guide / Handbook' },
  { value: 'Past Questions Pack', label: 'Past Questions & Solutions Pack' },
  { value: 'Printable Notes', label: 'Revision / Lecture Notes' },
  { value: 'DOCX', label: 'Word Document (DOCX)' },
  { value: 'Web Handbook', label: 'Online Handbook' },
  { value: 'Other', label: 'Other Format' }
];

const OTHER_MATERIAL_FORMAT_OPTIONS: ResourceFieldOption[] = [
  { value: 'Template', label: 'Template / CV / Document Kit' },
  { value: 'Toolkit', label: 'Toolkit / Workbook' },
  { value: 'Cheat Sheet', label: 'Cheat Sheet / Quick Reference' },
  { value: 'Spreadsheet / Calculator', label: 'Spreadsheet / Tool' },
  { value: 'Audio / Podcast', label: 'Podcast / Audio Material' },
  { value: 'Web App / Interactive', label: 'Interactive Web Tool' },
  { value: 'Other', label: 'Other Educational Material' }
];

const COURSE_LIKE_TYPES: ReadonlySet<string> = new Set([
  'course',
  'certification',
  'training',
  'bootcamp',
  'workshop'
]);

const MATERIAL_LIKE_TYPES: ReadonlySet<string> = new Set([
  'ebook_pdf',
  'tutorial_video',
  'research_report',
  'study_guide',
  'other_material',
  'learning_resource',
  'event'
]);

export const RESOURCE_TYPE_SCHEMAS: Record<SubmissionResourceType, ResourceTypeSchema> = {
  course: {
    type: 'course',
    label: 'Courses',
    shortLabel: 'Course',
    group: 'courses',
    tagline: 'Share an online, physical, or hybrid course, bootcamp, workshop, or certification programme.',
    sections: [
      {
        id: 'basic',
        title: 'Course Information',
        description: 'Provide the course title, provider, subject category, and a clear curriculum summary.'
      },
      {
        id: 'details',
        title: 'Course Structure & Cost',
        description: 'Help learners know the level, format, duration, fee status, and certificate details.'
      },
      {
        id: 'access',
        title: 'Enrolment & Verification Links',
        description: 'Share the direct enrolment/access URL and optional official source page.'
      },
      {
        id: 'supporting',
        title: 'Additional Notes',
        description: 'Share any helpful prerequisites, deadlines, or tips for Ghanaian learners.'
      }
    ],
    fields: [
      {
        key: 'title',
        storage: 'base',
        section: 'basic',
        label: 'Course Title',
        type: 'text',
        required: true,
        minLength: 3,
        maxLength: 200,
        colSpan: 2,
        placeholder: 'e.g. Introduction to Data Analysis with Python'
      },
      {
        key: 'originalSource',
        storage: 'base',
        section: 'basic',
        label: 'Course Provider',
        type: 'text',
        required: true,
        minLength: 2,
        maxLength: 300,
        placeholder: 'e.g. Coursera, Harvard Online, Google, KNUST'
      },
      {
        key: 'category',
        storage: 'base',
        section: 'basic',
        label: 'Subject or Category',
        type: 'select',
        required: true
      },
      {
        key: 'description',
        storage: 'base',
        section: 'basic',
        label: 'Course Description',
        type: 'textarea',
        rows: 5,
        required: true,
        minLength: 20,
        maxLength: 5000,
        colSpan: 2,
        placeholder: 'Summarise what the course covers, key modules, and practical skills learners will gain.'
      },
      {
        key: 'learningLevel',
        storage: 'extra',
        section: 'details',
        label: 'Learning Level',
        type: 'select',
        required: false,
        options: LEARNING_LEVEL_OPTIONS
      },
      {
        key: 'learningFormat',
        storage: 'extra',
        section: 'details',
        label: 'Learning Format',
        type: 'select',
        required: false,
        options: LEARNING_FORMAT_OPTIONS
      },
      {
        key: 'duration',
        storage: 'extra',
        section: 'details',
        label: 'Course Duration',
        type: 'text',
        required: false,
        maxLength: 100,
        placeholder: 'e.g. 6 weeks, 20 hours self-paced'
      },
      {
        key: 'costType',
        storage: 'extra',
        section: 'details',
        label: 'Cost',
        type: 'select',
        required: false,
        options: COURSE_COST_OPTIONS
      },
      {
        key: 'courseFee',
        storage: 'extra',
        section: 'details',
        label: 'Fee Amount (if paid)',
        type: 'text',
        required: false,
        maxLength: 80,
        placeholder: 'e.g. Free, GHS 350, or USD 49/month'
      },
      {
        key: 'certificateAvailability',
        storage: 'extra',
        section: 'details',
        label: 'Certificate Availability',
        type: 'select',
        required: false,
        options: CERTIFICATE_OPTIONS
      },
      {
        key: 'intendedAudience',
        storage: 'base',
        section: 'details',
        label: 'Intended Audience',
        type: 'text',
        required: false,
        maxLength: 500,
        placeholder: 'e.g. Students, graduates, career switchers'
      },
      {
        key: 'subjectOrTopic',
        storage: 'base',
        section: 'details',
        label: 'Specific Topic or Skills',
        type: 'text',
        required: false,
        maxLength: 200,
        placeholder: 'e.g. Python, SQL, Project Management'
      },
      {
        key: 'accessUrl',
        storage: 'base',
        section: 'access',
        label: 'Enrolment or Access URL',
        type: 'url',
        required: true,
        showUrlGuide: true,
        placeholder: 'https://provider.org/courses/intro-python',
        hint: 'Direct link where learners can enrol or start taking the course.'
      },
      {
        key: 'sourceUrl',
        storage: 'extra',
        section: 'access',
        label: 'Original Source URL',
        type: 'url',
        required: false,
        maxLength: 500,
        placeholder: 'https://provider.org/about-programme',
        hint: 'Optional official syllabus, announcement, or provider page verifying the course.'
      }
    ]
  },

  ebook_pdf: {
    type: 'ebook_pdf',
    label: 'E-books and PDFs',
    shortLabel: 'E-book / PDF',
    group: 'materials',
    tagline: 'Share downloadable books, lecture PDFs, policy documents, or digital publications.',
    sections: [
      {
        id: 'basic',
        title: 'Document Information',
        description: 'Share the title, author, subject category, and a brief overview of what readers will learn.'
      },
      {
        id: 'details',
        title: 'Format & Audience',
        description: 'Specify the file format, optional publication date, and who will benefit most.'
      },
      {
        id: 'access',
        title: 'Access Link & Attribution',
        description: 'Provide a shareable download/read link and optional original source URL.'
      },
      {
        id: 'supporting',
        title: 'Additional Notes',
        description: 'Optional notes about licensing, language, or offline reading tips.'
      }
    ],
    fields: [
      {
        key: 'title',
        storage: 'base',
        section: 'basic',
        label: 'Title',
        type: 'text',
        required: true,
        minLength: 3,
        maxLength: 200,
        colSpan: 2,
        placeholder: 'e.g. Principles of Economics — Free Open Textbook'
      },
      {
        key: 'originalSource',
        storage: 'base',
        section: 'basic',
        label: 'Author / Publisher',
        type: 'text',
        required: true,
        minLength: 2,
        maxLength: 300,
        placeholder: 'e.g. OpenStax, Dr. Kwame Mensah, World Bank'
      },
      {
        key: 'category',
        storage: 'base',
        section: 'basic',
        label: 'Subject or Category',
        type: 'select',
        required: true
      },
      {
        key: 'description',
        storage: 'base',
        section: 'basic',
        label: 'Description',
        type: 'textarea',
        rows: 5,
        required: true,
        minLength: 20,
        maxLength: 5000,
        colSpan: 2,
        placeholder: 'Describe the chapters, core topics, and how this e-book or PDF supports learners.'
      },
      {
        key: 'fileFormat',
        storage: 'extra',
        section: 'details',
        label: 'File Format',
        type: 'select',
        required: false,
        options: EBOOK_FORMAT_OPTIONS
      },
      {
        key: 'publicationDate',
        storage: 'extra',
        section: 'details',
        label: 'Publication Date',
        type: 'date',
        required: false
      },
      {
        key: 'intendedAudience',
        storage: 'base',
        section: 'details',
        label: 'Intended Audience',
        type: 'text',
        required: false,
        maxLength: 500,
        placeholder: 'e.g. SHS students, undergraduates, researchers'
      },
      {
        key: 'subjectOrTopic',
        storage: 'base',
        section: 'details',
        label: 'Subject or Topic',
        type: 'text',
        required: false,
        maxLength: 200,
        placeholder: 'e.g. Macroeconomics, Organic Chemistry'
      },
      {
        key: 'accessUrl',
        storage: 'base',
        section: 'access',
        label: 'Access URL',
        type: 'url',
        required: true,
        showUrlGuide: true,
        placeholder: 'https://drive.google.com/file/d/.../view',
        hint: 'Direct link where readers can view or download the e-book or PDF.'
      },
      {
        key: 'sourceUrl',
        storage: 'extra',
        section: 'access',
        label: 'Original Source or Attribution URL',
        type: 'url',
        required: false,
        maxLength: 500,
        placeholder: 'https://publisher.org/book-page',
        hint: 'Optional link to the original author or publisher page.'
      }
    ]
  },

  tutorial_video: {
    type: 'tutorial_video',
    label: 'Tutorials and Educational Videos',
    shortLabel: 'Tutorial / Video',
    group: 'materials',
    tagline: 'Share instructional videos, recorded lectures, playlists, or step-by-step tutorials.',
    sections: [
      {
        id: 'basic',
        title: 'Tutorial / Video Information',
        description: 'Enter the title, creator or provider, category, and what the tutorial teaches.'
      },
      {
        id: 'details',
        title: 'Format, Level & Length',
        description: 'Help learners know the difficulty level, format, and approximate runtime.'
      },
      {
        id: 'access',
        title: 'Video Link & Source',
        description: 'Provide the direct tutorial/video link and optional original source URL.'
      },
      {
        id: 'supporting',
        title: 'Additional Notes',
        description: 'Optional prerequisites, software needed, or accompanying materials.'
      }
    ],
    fields: [
      {
        key: 'title',
        storage: 'base',
        section: 'basic',
        label: 'Title',
        type: 'text',
        required: true,
        minLength: 3,
        maxLength: 200,
        colSpan: 2,
        placeholder: 'e.g. Microsoft Excel for Beginners — Full Practical Tutorial'
      },
      {
        key: 'originalSource',
        storage: 'base',
        section: 'basic',
        label: 'Creator or Provider',
        type: 'text',
        required: true,
        minLength: 2,
        maxLength: 300,
        placeholder: 'e.g. freeCodeCamp, Khan Academy, MIT OpenCourseWare'
      },
      {
        key: 'category',
        storage: 'base',
        section: 'basic',
        label: 'Subject or Category',
        type: 'select',
        required: true
      },
      {
        key: 'description',
        storage: 'base',
        section: 'basic',
        label: 'Description',
        type: 'textarea',
        rows: 5,
        required: true,
        minLength: 20,
        maxLength: 5000,
        colSpan: 2,
        placeholder: 'Explain what the video or tutorial demonstrates and what learners will be able to do afterward.'
      },
      {
        key: 'learningLevel',
        storage: 'extra',
        section: 'details',
        label: 'Learning Level',
        type: 'select',
        required: false,
        options: LEARNING_LEVEL_OPTIONS
      },
      {
        key: 'resourceFormat',
        storage: 'extra',
        section: 'details',
        label: 'Tutorial Format',
        type: 'select',
        required: false,
        options: VIDEO_FORMAT_OPTIONS
      },
      {
        key: 'duration',
        storage: 'extra',
        section: 'details',
        label: 'Duration / Length',
        type: 'text',
        required: false,
        maxLength: 100,
        placeholder: 'e.g. 45 mins, 3-hour playlist'
      },
      {
        key: 'intendedAudience',
        storage: 'base',
        section: 'details',
        label: 'Intended Audience',
        type: 'text',
        required: false,
        maxLength: 500,
        placeholder: 'e.g. Beginners, aspiring analysts, SHS students'
      },
      {
        key: 'subjectOrTopic',
        storage: 'base',
        section: 'details',
        label: 'Subject or Topic',
        type: 'text',
        required: false,
        maxLength: 200,
        placeholder: 'e.g. Excel Formulas, Web Development, Calculus'
      },
      {
        key: 'accessUrl',
        storage: 'base',
        section: 'access',
        label: 'Video or Tutorial URL',
        type: 'url',
        required: true,
        showUrlGuide: true,
        placeholder: 'https://www.youtube.com/watch?v=...',
        hint: 'Direct link to watch the video or follow the tutorial.'
      },
      {
        key: 'sourceUrl',
        storage: 'extra',
        section: 'access',
        label: 'Original Source URL',
        type: 'url',
        required: false,
        maxLength: 500,
        placeholder: 'https://creator-site.org/tutorial',
        hint: 'Optional link to the creator’s official page or companion files.'
      }
    ]
  },

  research_report: {
    type: 'research_report',
    label: 'Research Papers and Reports',
    shortLabel: 'Research / Report',
    group: 'materials',
    tagline: 'Share peer-reviewed papers, policy briefs, industry reports, and institutional studies.',
    sections: [
      {
        id: 'basic',
        title: 'Publication Details',
        description: 'Provide the title, author or organisation, subject, and an abstract or summary.'
      },
      {
        id: 'details',
        title: 'Publication Metadata',
        description: 'Optionally include the publication date, format, and target readership.'
      },
      {
        id: 'access',
        title: 'Source & Access Link',
        description: 'Provide the direct URL to read or download the paper or report.'
      },
      {
        id: 'supporting',
        title: 'Additional Notes',
        description: 'Optional citation notes, DOI, or key findings relevant to Ghana.'
      }
    ],
    fields: [
      {
        key: 'title',
        storage: 'base',
        section: 'basic',
        label: 'Title',
        type: 'text',
        required: true,
        minLength: 3,
        maxLength: 200,
        colSpan: 2,
        placeholder: 'e.g. Ghana Youth Employment Outlook Report 2026'
      },
      {
        key: 'originalSource',
        storage: 'base',
        section: 'basic',
        label: 'Author or Organisation',
        type: 'text',
        required: true,
        minLength: 2,
        maxLength: 300,
        placeholder: 'e.g. World Bank, ISSER, Ghana Statistical Service'
      },
      {
        key: 'category',
        storage: 'base',
        section: 'basic',
        label: 'Subject',
        type: 'select',
        required: true
      },
      {
        key: 'description',
        storage: 'base',
        section: 'basic',
        label: 'Description or Abstract',
        type: 'textarea',
        rows: 5,
        required: true,
        minLength: 20,
        maxLength: 5000,
        colSpan: 2,
        placeholder: 'Provide the abstract, research question, methodology, or key takeaways.'
      },
      {
        key: 'publicationDate',
        storage: 'extra',
        section: 'details',
        label: 'Publication Date',
        type: 'date',
        required: false
      },
      {
        key: 'fileFormat',
        storage: 'extra',
        section: 'details',
        label: 'Document Format',
        type: 'select',
        required: false,
        options: REPORT_FORMAT_OPTIONS
      },
      {
        key: 'subjectOrTopic',
        storage: 'base',
        section: 'details',
        label: 'Research Topic / Keywords',
        type: 'text',
        required: false,
        maxLength: 200,
        placeholder: 'e.g. Youth Employment, Fintech, Public Health'
      },
      {
        key: 'intendedAudience',
        storage: 'base',
        section: 'details',
        label: 'Intended Audience',
        type: 'text',
        required: false,
        maxLength: 500,
        placeholder: 'e.g. Researchers, policymakers, postgraduate students'
      },
      {
        key: 'accessUrl',
        storage: 'base',
        section: 'access',
        label: 'Source or Access URL',
        type: 'url',
        required: true,
        showUrlGuide: true,
        placeholder: 'https://organisation.org/reports/ghana-2026.pdf',
        hint: 'Direct link to read, view, or download the research paper or report.'
      },
      {
        key: 'sourceUrl',
        storage: 'extra',
        section: 'access',
        label: 'Original Publisher / Repository URL',
        type: 'url',
        required: false,
        maxLength: 500,
        placeholder: 'https://doi.org/...',
        hint: 'Optional link to the journal, DOI, or official repository record.'
      }
    ]
  },

  study_guide: {
    type: 'study_guide',
    label: 'Study Guides and Handbooks',
    shortLabel: 'Study Guide',
    group: 'materials',
    tagline: 'Share exam revision guides, past questions, practical handbooks, and structured lecture notes.',
    sections: [
      {
        id: 'basic',
        title: 'Study Guide Details',
        description: 'Provide the title, author or provider, subject category, and overview.'
      },
      {
        id: 'details',
        title: 'Audience, Level & Format',
        description: 'Clarify who the guide is made for, the format, and exam or course context.'
      },
      {
        id: 'access',
        title: 'Access Link & Attribution',
        description: 'Share the direct link to view or download the guide plus optional original source URL.'
      },
      {
        id: 'supporting',
        title: 'Additional Notes',
        description: 'Optional syllabus year, exam board (e.g. WAEC/WASSCE), or study tips.'
      }
    ],
    fields: [
      {
        key: 'title',
        storage: 'base',
        section: 'basic',
        label: 'Title',
        type: 'text',
        required: true,
        minLength: 3,
        maxLength: 200,
        colSpan: 2,
        placeholder: 'e.g. Complete WASSCE Core Mathematics Revision Handbook'
      },
      {
        key: 'originalSource',
        storage: 'base',
        section: 'basic',
        label: 'Author or Provider',
        type: 'text',
        required: true,
        minLength: 2,
        maxLength: 300,
        placeholder: 'e.g. Ghana Education Service, University of Ghana'
      },
      {
        key: 'category',
        storage: 'base',
        section: 'basic',
        label: 'Subject or Category',
        type: 'select',
        required: true
      },
      {
        key: 'description',
        storage: 'base',
        section: 'basic',
        label: 'Description',
        type: 'textarea',
        rows: 5,
        required: true,
        minLength: 20,
        maxLength: 5000,
        colSpan: 2,
        placeholder: 'Describe the syllabus topics, practice questions, worked examples, or guidance included.'
      },
      {
        key: 'fileFormat',
        storage: 'extra',
        section: 'details',
        label: 'Format',
        type: 'select',
        required: false,
        options: STUDY_GUIDE_FORMAT_OPTIONS
      },
      {
        key: 'learningLevel',
        storage: 'extra',
        section: 'details',
        label: 'Learning Level',
        type: 'select',
        required: false,
        options: LEARNING_LEVEL_OPTIONS
      },
      {
        key: 'intendedAudience',
        storage: 'base',
        section: 'details',
        label: 'Intended Audience',
        type: 'text',
        required: false,
        maxLength: 500,
        placeholder: 'e.g. WASSCE candidates, Level 100 students, NSS personnel'
      },
      {
        key: 'subjectOrTopic',
        storage: 'base',
        section: 'details',
        label: 'Subject or Topic',
        type: 'text',
        required: false,
        maxLength: 200,
        placeholder: 'e.g. Core Maths, Academic Writing, Interview Prep'
      },
      {
        key: 'accessUrl',
        storage: 'base',
        section: 'access',
        label: 'Access URL',
        type: 'url',
        required: true,
        showUrlGuide: true,
        placeholder: 'https://drive.google.com/file/d/.../view',
        hint: 'Direct link where learners can view or download this study guide or handbook.'
      },
      {
        key: 'sourceUrl',
        storage: 'extra',
        section: 'access',
        label: 'Original Source or Attribution URL',
        type: 'url',
        required: false,
        maxLength: 500,
        placeholder: 'https://institution.edu.gh/guides',
        hint: 'Optional link to the original author or institutional page.'
      }
    ]
  },

  other_material: {
    type: 'other_material',
    label: 'Other Educational Materials',
    shortLabel: 'Material',
    group: 'materials',
    tagline: 'Share useful templates, toolkits, cheat sheets, podcasts, spreadsheets, or learning apps.',
    sections: [
      {
        id: 'basic',
        title: 'Material Details',
        description: 'Provide the title, creator or provider, category, and clear description.'
      },
      {
        id: 'details',
        title: 'Format & Intended Use',
        description: 'Specify the resource format and who will find it most useful.'
      },
      {
        id: 'access',
        title: 'Access Link & Attribution',
        description: 'Share the direct URL where visitors can open or download the resource.'
      },
      {
        id: 'supporting',
        title: 'Additional Notes',
        description: 'Optional usage instructions, licensing, or compatibility notes.'
      }
    ],
    fields: [
      {
        key: 'title',
        storage: 'base',
        section: 'basic',
        label: 'Title',
        type: 'text',
        required: true,
        minLength: 3,
        maxLength: 200,
        colSpan: 2,
        placeholder: 'e.g. Graduate CV & Cover Letter Starter Toolkit'
      },
      {
        key: 'originalSource',
        storage: 'base',
        section: 'basic',
        label: 'Creator or Provider',
        type: 'text',
        required: true,
        minLength: 2,
        maxLength: 300,
        placeholder: 'e.g. Career Services, Author Name, Organisation'
      },
      {
        key: 'category',
        storage: 'base',
        section: 'basic',
        label: 'Subject or Category',
        type: 'select',
        required: true
      },
      {
        key: 'description',
        storage: 'base',
        section: 'basic',
        label: 'Description',
        type: 'textarea',
        rows: 5,
        required: true,
        minLength: 20,
        maxLength: 5000,
        colSpan: 2,
        placeholder: 'Clearly explain the purpose of this material and how learners can apply it.'
      },
      {
        key: 'resourceFormat',
        storage: 'extra',
        section: 'details',
        label: 'Resource Format',
        type: 'select',
        required: false,
        options: OTHER_MATERIAL_FORMAT_OPTIONS
      },
      {
        key: 'intendedAudience',
        storage: 'base',
        section: 'details',
        label: 'Intended Audience',
        type: 'text',
        required: false,
        maxLength: 500,
        placeholder: 'e.g. Job seekers, entrepreneurs, university students'
      },
      {
        key: 'subjectOrTopic',
        storage: 'base',
        section: 'details',
        label: 'Subject or Topic',
        type: 'text',
        required: false,
        maxLength: 200,
        placeholder: 'e.g. Career Prep, Financial Planning, Research Skills'
      },
      {
        key: 'accessUrl',
        storage: 'base',
        section: 'access',
        label: 'Access URL',
        type: 'url',
        required: true,
        showUrlGuide: true,
        placeholder: 'https://example.org/toolkit',
        hint: 'Direct link where visitors can access or download the resource.'
      },
      {
        key: 'sourceUrl',
        storage: 'extra',
        section: 'access',
        label: 'Original Source or Attribution URL',
        type: 'url',
        required: false,
        maxLength: 500,
        placeholder: 'https://example.org/about',
        hint: 'Optional link to the original creator or source page.'
      }
    ]
  }
};

export const SUBMISSION_RESOURCE_TYPE_OPTIONS: Array<{
  value: SubmissionResourceType;
  label: string;
  shortLabel: string;
  group: ResourceGroup;
  description: string;
}> = SUBMISSION_RESOURCE_TYPES.map((t) => ({
  value: t,
  label: RESOURCE_TYPE_SCHEMAS[t].label,
  shortLabel: RESOURCE_TYPE_SCHEMAS[t].shortLabel,
  group: RESOURCE_TYPE_SCHEMAS[t].group,
  description: RESOURCE_TYPE_SCHEMAS[t].tagline
}));

export function isSubmissionResourceType(val?: string | null): val is SubmissionResourceType {
  if (!val) return false;
  return (SUBMISSION_RESOURCE_TYPES as readonly string[]).includes(val.trim().toLowerCase());
}

/**
 * Normalizes any stored/legacy ResourceType string into one of the 6 submission types.
 */
export function normalizeToSubmissionResourceType(raw?: string | null): SubmissionResourceType {
  const clean = String(raw || '').trim().toLowerCase();
  if (isSubmissionResourceType(clean)) return clean;
  if (COURSE_LIKE_TYPES.has(clean)) return 'course';
  if (clean === 'learning_resource' || clean === 'event') return 'other_material';
  return 'other_material';
}

export function getResourceTypeSchema(rawType?: string | null): ResourceTypeSchema | null {
  if (!rawType) return null;
  const clean = rawType.trim().toLowerCase();
  if (!isSubmissionResourceType(clean)) return null;
  return RESOURCE_TYPE_SCHEMAS[clean];
}

export function isCourseLikeResourceType(rawType?: string | null): boolean {
  const clean = String(rawType || '').trim().toLowerCase();
  return COURSE_LIKE_TYPES.has(clean);
}

export function getResourceGroup(rawType?: string | null): ResourceGroup {
  return isCourseLikeResourceType(rawType) ? 'courses' : 'materials';
}

export function matchesResourceGroupFilter(
  resourceType?: string | null,
  group?: string | null
): boolean {
  if (!group || group === 'all' || group === 'All') return true;
  const normGroup = group.trim().toLowerCase();
  if (normGroup === 'courses' || normGroup === 'course') {
    return isCourseLikeResourceType(resourceType);
  }
  if (normGroup === 'materials' || normGroup === 'general' || normGroup === 'resources') {
    return !isCourseLikeResourceType(resourceType);
  }
  return true;
}

export function matchesResourceTypeFilter(
  resourceType?: string | null,
  filterValue?: string | null
): boolean {
  if (!filterValue || filterValue === 'All' || filterValue === 'all') return true;
  const cleanItem = String(resourceType || 'other_material').trim().toLowerCase();
  const cleanFilter = filterValue.trim().toLowerCase();

  if (cleanFilter === cleanItem) return true;
  // Backward compatibility: "Other Educational Materials" also surfaces legacy 'learning_resource'
  if (cleanFilter === 'other_material' && cleanItem === 'learning_resource') return true;
  // "Courses" chip also includes legacy training/workshop records while keeping certification/bootcamp selectable individually
  if (cleanFilter === 'course' && (cleanItem === 'training' || cleanItem === 'workshop')) return true;
  return false;
}

export interface ResourceTypeMeta {
  type: string;
  label: string;
  shortLabel: string;
  group: ResourceGroup;
  isCourseLike: boolean;
}

export function getResourceTypeMeta(rawType?: string | null): ResourceTypeMeta {
  const clean = String(rawType || '').trim().toLowerCase();
  switch (clean) {
    case 'course':
      return { type: 'course', label: 'Course', shortLabel: 'Course', group: 'courses', isCourseLike: true };
    case 'certification':
      return { type: 'certification', label: 'Certification', shortLabel: 'Certification', group: 'courses', isCourseLike: true };
    case 'training':
      return { type: 'training', label: 'Training Programme', shortLabel: 'Training', group: 'courses', isCourseLike: true };
    case 'bootcamp':
      return { type: 'bootcamp', label: 'Bootcamp', shortLabel: 'Bootcamp', group: 'courses', isCourseLike: true };
    case 'workshop':
      return { type: 'workshop', label: 'Workshop', shortLabel: 'Workshop', group: 'courses', isCourseLike: true };
    case 'event':
      return { type: 'event', label: 'Conference / Event', shortLabel: 'Event', group: 'materials', isCourseLike: false };
    case 'ebook_pdf':
      return { type: 'ebook_pdf', label: 'E-book / PDF', shortLabel: 'E-book / PDF', group: 'materials', isCourseLike: false };
    case 'tutorial_video':
      return { type: 'tutorial_video', label: 'Tutorial / Video', shortLabel: 'Tutorial / Video', group: 'materials', isCourseLike: false };
    case 'research_report':
      return { type: 'research_report', label: 'Research Paper / Report', shortLabel: 'Research / Report', group: 'materials', isCourseLike: false };
    case 'study_guide':
      return { type: 'study_guide', label: 'Study Guide / Handbook', shortLabel: 'Study Guide', group: 'materials', isCourseLike: false };
    case 'learning_resource':
    case 'other_material':
    default:
      return {
        type: clean || 'other_material',
        label: 'Educational Material',
        shortLabel: 'Material',
        group: 'materials',
        isCourseLike: false
      };
  }
}

export function getResourceBaseFieldLabel(
  resourceType: string | undefined,
  key: BaseResourceSubmissionFieldKey
): string {
  const schema = getResourceTypeSchema(resourceType);
  const found = schema?.fields.find((f) => f.storage === 'base' && f.key === key);
  if (found) return found.label;
  const fallbacks: Record<BaseResourceSubmissionFieldKey, string> = {
    title: 'Title',
    category: 'Subject or Category',
    description: 'Description',
    intendedAudience: 'Intended Audience',
    subjectOrTopic: 'Subject or Topic',
    accessUrl: 'Access URL',
    originalSource: 'Original Source or Attribution',
    additionalInfo: 'Additional Information'
  };
  return fallbacks[key];
}

export interface ParsedResourceAdditionalInfo {
  resourceType: SubmissionResourceType;
  /** Raw resource type slug if present in the structured header */
  rawResourceType?: string;
  extras: Partial<Record<ExtraResourceFieldKey, string>>;
  notes: string;
  isStructured: boolean;
}

const REVERSE_RESOURCE_TYPE_LABEL = new Map<string, SubmissionResourceType>();
for (const key of SUBMISSION_RESOURCE_TYPES) {
  REVERSE_RESOURCE_TYPE_LABEL.set(key, key);
  REVERSE_RESOURCE_TYPE_LABEL.set(RESOURCE_TYPE_SCHEMAS[key].label.toLowerCase(), key);
  REVERSE_RESOURCE_TYPE_LABEL.set(RESOURCE_TYPE_SCHEMAS[key].shortLabel.toLowerCase(), key);
}

/**
 * Safely parses `additionalInfo` into resourceType, structured type-specific fields, and plain notes.
 * Fully backward-compatible with older unstructured resource submissions.
 */
export function parseResourceAdditionalInfo(
  additionalInfo?: string | null,
  fallbackResourceType?: string | null
): ParsedResourceAdditionalInfo {
  const fallback = normalizeToSubmissionResourceType(fallbackResourceType || 'other_material');
  const raw = String(additionalInfo || '').replace(/\r\n/g, '\n').trim();
  if (!raw) {
    return { resourceType: fallback, extras: {}, notes: '', isStructured: false };
  }

  if (!raw.startsWith(DETAILS_HEADER)) {
    return { resourceType: fallback, extras: {}, notes: raw, isStructured: false };
  }

  const lines = raw.split('\n');
  const extras: Partial<Record<ExtraResourceFieldKey, string>> = {};
  const noteLines: string[] = [];
  let mode: 'details' | 'notes' = 'details';
  let currentKey: ExtraResourceFieldKey | null = null;
  let parsedType: SubmissionResourceType | null = null;
  let rawResourceType: string | undefined;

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
      if (label.toLowerCase() === 'resource type') {
        rawResourceType = val;
        const matched = REVERSE_RESOURCE_TYPE_LABEL.get(val.toLowerCase());
        if (matched) parsedType = matched;
        currentKey = null;
        continue;
      }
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
    resourceType: parsedType || fallback,
    rawResourceType,
    extras,
    notes: noteLines.join('\n').trim(),
    isStructured: true
  };
}

/**
 * Serializes Resource Type, type-specific fields, and additional notes into `additionalInfo`.
 * Strictly compatible with existing `firestore.rules` `hasOnly` whitelist and 3,000-char limit.
 */
export function serializeResourceAdditionalInfo(
  resourceType: string | undefined,
  extras: Partial<Record<ExtraResourceFieldKey, string>>,
  notes?: string
): string {
  const normType = isSubmissionResourceType(resourceType) ? resourceType : 'other_material';
  const schema = RESOURCE_TYPE_SCHEMAS[normType];
  const allowedExtraKeys = schema.fields
    .filter((f) => f.storage === 'extra')
    .map((f) => f.key as ExtraResourceFieldKey);

  const detailLines: string[] = [`Resource Type: ${normType}`];
  for (const key of allowedExtraKeys) {
    const rawVal = String(extras[key] ?? '').replace(/\r\n/g, '\n').trim();
    if (!rawVal) continue;
    const label = EXTRA_RESOURCE_FIELD_LABELS[key] || key;
    const parts = rawVal.split('\n');
    detailLines.push(`${label}: ${parts[0]}`);
    for (let i = 1; i < parts.length; i++) {
      detailLines.push(`  ${parts[i]}`);
    }
  }

  const cleanNotes = String(notes || '').replace(/\r\n/g, '\n').trim();
  const sections = [DETAILS_HEADER, ...detailLines];
  if (cleanNotes) {
    sections.push('', NOTES_HEADER, cleanNotes);
  }
  return sections.join('\n');
}

export function validateResourceExtraFields(
  resourceType: string | undefined,
  extras: Partial<Record<ExtraResourceFieldKey, string>>,
  notes?: string
): { ok: true; serialized: string } | { ok: false; error: string } {
  const srcUrl = (extras.sourceUrl || '').trim();
  if (srcUrl) {
    try {
      const parsedUrl = new URL(srcUrl);
      if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
        return { ok: false, error: 'Original source URL must start with https:// or http://.' };
      }
    } catch {
      return { ok: false, error: 'Please enter a valid Original Source URL starting with https:// or http://.' };
    }
  }

  const pubDate = (extras.publicationDate || '').trim();
  if (pubDate && !/^\d{4}(-\d{2}(-\d{2})?)?$/.test(pubDate)) {
    return { ok: false, error: 'Publication date should use a valid date format (YYYY-MM-DD).' };
  }

  const serialized = serializeResourceAdditionalInfo(resourceType, extras, notes);
  if (serialized.length > RESOURCE_ADDITIONAL_INFO_MAX_LEN) {
    return {
      ok: false,
      error: `Resource details and additional notes exceed the ${RESOURCE_ADDITIONAL_INFO_MAX_LEN.toLocaleString()}-character limit (${serialized.length.toLocaleString()} characters). Please shorten some entries.`
    };
  }

  return { ok: true, serialized };
}

export function getResourceSubmissionDisplayGroups(
  submission: Partial<ContentSubmission>
): Array<{ sectionId: ResourceFieldSectionId; title: string; rows: Array<{ key: string; label: string; value: string }> }> {
  const parsed = parseResourceAdditionalInfo(submission.additionalInfo);
  const schema = RESOURCE_TYPE_SCHEMAS[parsed.resourceType];
  const groups: Array<{ sectionId: ResourceFieldSectionId; title: string; rows: Array<{ key: string; label: string; value: string }> }> = [];

  for (const section of schema.sections) {
    const rows: Array<{ key: string; label: string; value: string }> = [];
    const fields = schema.fields.filter((f) => f.section === section.id);
    for (const f of fields) {
      if (f.key === 'title' || f.key === 'category' || f.key === 'description' || f.key === 'accessUrl') {
        continue;
      }
      const val =
        f.storage === 'base'
          ? String((submission as Record<string, unknown>)[f.key] ?? '').trim()
          : String(parsed.extras[f.key as ExtraResourceFieldKey] ?? '').trim();
      if (val) {
        rows.push({ key: f.key, label: f.label, value: val });
      }
    }
    if (section.id === 'supporting' && parsed.notes) {
      rows.push({ key: 'notes', label: 'Additional Notes', value: parsed.notes });
    }
    if (rows.length > 0) {
      groups.push({ sectionId: section.id, title: section.title, rows });
    }
  }

  return groups;
}

function parseFeeNumber(raw?: string): { amount: number; currency: string } {
  if (!raw) return { amount: 0, currency: 'GHS' };
  const upper = raw.toUpperCase();
  const currency = upper.includes('USD') || raw.includes('$')
    ? 'USD'
    : upper.includes('GBP') || raw.includes('£')
    ? 'GBP'
    : upper.includes('EUR') || raw.includes('€')
    ? 'EUR'
    : 'GHS';
  const numMatch = raw.replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
  return { amount: numMatch ? Number(numMatch[1]) : 0, currency };
}

function mapFormat(raw?: string): Resource['format'] {
  const clean = (raw || '').trim().toLowerCase();
  if (clean.includes('live')) return 'Live Online';
  if (clean.includes('in-person') || clean.includes('physical')) return 'In-person';
  if (clean.includes('hybrid')) return 'Hybrid';
  if (clean.includes('record')) return 'Recorded';
  if (clean.includes('cohort')) return 'Cohort-based';
  return 'Self-paced Online';
}

function mapLevel(raw?: string): Resource['level'] {
  const clean = (raw || '').trim().toLowerCase();
  if (clean === 'beginner') return 'Beginner';
  if (clean === 'intermediate') return 'Intermediate';
  if (clean === 'advanced') return 'Advanced';
  if (clean === 'all levels') return 'All Levels';
  return 'All Levels';
}

/**
 * Extracts canonical `Resource` schema fields from a community `ContentSubmission`
 * (including structured Resource Type metadata stored in `additionalInfo`).
 */
export function mapResourceSubmissionToCanonicalFields(
  submission: Partial<Pick<
    ContentSubmission,
    'additionalInfo' | 'originalSource' | 'intendedAudience' | 'subjectOrTopic' | 'accessUrl' | 'primaryUrl'
  >>
): Partial<Resource> & Record<string, any> {
  const parsed = parseResourceAdditionalInfo(submission.additionalInfo);
  const ex = parsed.extras;
  const resourceType: ResourceType = parsed.resourceType;
  const isCourse = isCourseLikeResourceType(resourceType);
  const accessUrl = submission.accessUrl || submission.primaryUrl || '';
  const sourceUrl = ex.sourceUrl || accessUrl;
  const provider = submission.originalSource || 'Community Resource';

  const costTypeRaw = (ex.costType || '').toLowerCase();
  let costType: CourseCostType = 'free';
  let isFree = true;
  if (costTypeRaw === 'paid') {
    costType = 'paid';
    isFree = false;
  } else if (costTypeRaw === 'free_to_audit') {
    costType = 'free_to_audit';
    isFree = true;
  } else if (costTypeRaw === 'free_with_paid_certificate') {
    costType = 'free_with_paid_certificate';
    isFree = true;
  } else if (ex.courseFee && /\d/.test(ex.courseFee) && !/free/i.test(ex.courseFee)) {
    costType = 'paid';
    isFree = false;
  }

  const fee = isFree ? { amount: 0, currency: 'GHS' } : parseFeeNumber(ex.courseFee);
  const certRaw = (ex.certificateAvailability || '').trim();
  const hasCertificate =
    Boolean(certRaw) &&
    certRaw.toLowerCase() !== 'none' &&
    certRaw.toLowerCase() !== 'no certificate' &&
    certRaw.toLowerCase() !== 'not specified';

  const out: Record<string, any> = {
    provider,
    providerName: provider,
    institution: provider,
    resourceType,
    subcategory: submission.subjectOrTopic || '',
    level: mapLevel(ex.learningLevel),
    format: mapFormat(ex.learningFormat || ex.resourceFormat || ex.fileFormat),
    duration: ex.duration || (isCourse ? 'Self-paced' : ''),
    cost: fee.amount,
    currency: fee.currency,
    isFree,
    costType,
    hasCertificate,
    skills: submission.subjectOrTopic ? submission.subjectOrTopic.split(/[,;]+/).map((s) => s.trim()).filter(Boolean) : [],
    targetAudience: submission.intendedAudience || '',
    enrollmentUrl: accessUrl,
    courseUrl: accessUrl,
    sourceUrl,
    originalSource: provider,
    verificationNotes: parsed.notes || ''
  };

  if (ex.courseFee) out.costDescription = ex.courseFee;
  if (certRaw && certRaw.toLowerCase() !== 'not specified') out.certificateType = certRaw;
  if (!isCourse) {
    out.author = provider;
  }
  if (ex.fileFormat) out.fileFormat = ex.fileFormat;
  if (ex.resourceFormat) out.resourceFormat = ex.resourceFormat;
  if (ex.publicationDate) out.publicationDate = ex.publicationDate;

  return out;
}

export const RESOURCE_SUBMISSION_LEGACY_ALLOWED_SET = new Set<string>([
  'title',
  'category',
  'description',
  'intendedAudience',
  'subjectOrTopic',
  'accessUrl',
  'originalSource',
  'additionalInfo'
]);

export { MATERIAL_LIKE_TYPES, COURSE_LIKE_TYPES };
