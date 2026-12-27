export interface OpportunityCategoryMeta {
  id: string;
  name: string;
  description: string;
  iconName: string;
}

export const OPPORTUNITY_CATEGORIES: OpportunityCategoryMeta[] = [
  {
    id: 'Scholarships',
    name: 'Scholarships',
    description: 'Fully and partially funded undergraduate, master’s, PhD, and vocational scholarships for Ghanaians.',
    iconName: 'GraduationCap'
  },
  {
    id: 'Jobs',
    name: 'Jobs',
    description: 'Entry-level, graduate, and experienced career roles across Ghana and remote international teams.',
    iconName: 'Briefcase'
  },
  {
    id: 'Internships',
    name: 'Internships',
    description: 'Paid and structured industrial attachments, vacation internships, and National Service placements.',
    iconName: 'Compass'
  },
  {
    id: 'Grants',
    name: 'Grants',
    description: 'Non-repayable business, research, community impact, and startup seed funding opportunities.',
    iconName: 'Coins'
  },
  {
    id: 'Fellowships',
    name: 'Fellowships',
    description: 'Leadership, policy, research, and professional development fellowships in Africa and globally.',
    iconName: 'Award'
  },
  {
    id: 'Admissions',
    name: 'Admissions',
    description: 'Accredited Ghanaian public, technical, private, education, and nursing training admissions.',
    iconName: 'BookOpen'
  },
  {
    id: 'Training',
    name: 'Training',
    description: 'Bootcamps, TVET apprenticeships, digital skills cohorts, and capacity-building programmes.',
    iconName: 'Layers'
  },
  {
    id: 'Competitions',
    name: 'Competitions',
    description: 'Academic quizzes, hackathons, pitch challenges, creative arts, and national talent showcases.',
    iconName: 'Trophy'
  },
  {
    id: 'Government Programmes',
    name: 'Government Programmes',
    description: 'Verified Ghanaian government youth, employment, enterprise, and education initiatives.',
    iconName: 'Landmark'
  },
  {
    id: 'Graduate Programmes',
    name: 'Graduate Programmes',
    description: 'Rotational management trainee and graduate development tracks from top employers.',
    iconName: 'TrendingUp'
  },
  {
    id: 'Study Abroad',
    name: 'Study Abroad',
    description: 'International degree programmes, bilateral government awards, and exchange opportunities.',
    iconName: 'Globe'
  },
  {
    id: 'Entrepreneurship',
    name: 'Entrepreneurship',
    description: 'Accelerators, incubators, venture studios, and SME growth support for founders in Ghana.',
    iconName: 'Rocket'
  }
];

export const RESOURCE_CATEGORIES: string[] = [
  'Technology',
  'Business',
  'Finance',
  'Healthcare',
  'Engineering',
  'Agriculture',
  'Marketing',
  'Design',
  'Data',
  'Cybersecurity',
  'AI',
  'Education',
  'Entrepreneurship',
  'Professional Development'
];

export const RESOURCE_TYPES: Array<{ id: string; label: string; group?: 'courses' | 'materials' }> = [
  { id: 'course', label: 'Course', group: 'courses' },
  { id: 'ebook_pdf', label: 'E-book / PDF', group: 'materials' },
  { id: 'tutorial_video', label: 'Tutorial / Video', group: 'materials' },
  { id: 'research_report', label: 'Research Paper / Report', group: 'materials' },
  { id: 'study_guide', label: 'Study Guide / Handbook', group: 'materials' },
  { id: 'other_material', label: 'Other Educational Material', group: 'materials' },
  { id: 'certification', label: 'Professional Certification', group: 'courses' },
  { id: 'training', label: 'Skills Training', group: 'courses' },
  { id: 'bootcamp', label: 'Intensive Bootcamp', group: 'courses' },
  { id: 'workshop', label: 'Workshop', group: 'courses' },
  { id: 'event', label: 'Event', group: 'materials' },
  { id: 'learning_resource', label: 'Learning Resource', group: 'materials' }
];

export const SKILL_CATEGORIES: string[] = [
  'All Categories',
  'Technology & Digital',
  'Business & Entrepreneurship',
  'Career & Professional',
  'Creative Arts & Media',
  'Vocational & Technical Trades',
  'Agriculture & Agribusiness',
  'Hospitality, Food & Tourism',
  'Beauty & Personal Care',
  'Healthcare & Community',
  'Education & Teaching'
];

export const GHANA_REGIONS: string[] = [
  'All Ghana',
  'Greater Accra',
  'Ashanti',
  'Western',
  'Central',
  'Eastern',
  'Volta',
  'Northern',
  'Upper East',
  'Upper West',
  'Bono',
  'Bono East',
  'Ahafo',
  'Savannah',
  'North East',
  'Oti',
  'Western North',
  'Remote / Online'
];

export const EDUCATION_LEVELS: string[] = [
  'All Education Levels',
  'SHS / WASSCE Graduate',
  'TVET / Vocational',
  'Diploma / HND',
  'Undergraduate (Bachelor)',
  'National Service Personnel',
  'Postgraduate / Masters',
  'PhD / Doctoral',
  'Mid-Career Professional',
  'Any Education Level'
];

export const STANDARD_CAREER_TRACKS: Array<{
  id: string;
  name: string;
  description: string;
  recommendedSkills: string[];
}> = [
  {
    id: 'track-software-tech',
    name: 'Software, Data & Digital Technology',
    description: 'High-growth careers in software engineering, analytics, cloud computing, and cybersecurity.',
    recommendedSkills: ['Python', 'Data Analytics', 'Cloud Computing', 'Cybersecurity']
  },
  {
    id: 'track-business-finance',
    name: 'Business, Finance & Accounting',
    description: 'Corporate finance, banking, auditing, procurement, and SME advisory pathways.',
    recommendedSkills: ['Financial Modeling', 'Accounting', 'Business Planning', 'Project Management']
  },
  {
    id: 'track-agri-climate',
    name: 'Agriculture, Food & Climate Resilience',
    description: 'Agribusiness value chains, food processing, smart farming, and renewable energy.',
    recommendedSkills: ['Agribusiness Management', 'Food Safety', 'Solar Installation']
  },
  {
    id: 'track-creative-media',
    name: 'Creative Arts, Design & Digital Media',
    description: 'Brand storytelling, UI/UX design, video production, and digital marketing.',
    recommendedSkills: ['Graphic Design', 'Digital Marketing', 'Video Production']
  },
  {
    id: 'track-health-education',
    name: 'Healthcare, Teaching & Social Impact',
    description: 'Nursing, public health, educational leadership, and community development roles.',
    recommendedSkills: ['Community Health', 'Instructional Design', 'Grant Writing']
  },
  {
    id: 'track-tvet-trades',
    name: 'Vocational Trades & Engineering Services',
    description: 'Accredited technical crafts across electrical, automotive, hospitality, and beauty sectors.',
    recommendedSkills: ['Electrical Wiring', 'Plumbing', 'Catering & Hospitality', 'Cosmetology']
  }
];
