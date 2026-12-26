import type { Skill } from '../../types/database.ts';

export const techSkills: Skill[] = [
  {
    id: 'skill-tech-web-dev',
    name: 'Full-Stack Web Development',
    slug: 'full-stack-web-development',
    category: 'Technology & Digital',
    description: 'Building responsive web applications with HTML, CSS, TypeScript, React, Node.js, and relational databases.',
    detailedDescription: 'Full-stack web development covers frontend user interfaces, REST API design, authentication, database modeling, automated testing, and cloud deployment.',
    level: 'Beginner',
    demandLevel: 'Very High',
    whatItIsUsedFor: [
      'Building fintech, e-commerce, and enterprise web platforms for Ghanaian organizations',
      'Developing mobile-first Progressive Web Apps (PWAs) optimized for local bandwidth',
      'Contributing to remote software engineering teams globally'
    ],
    whyUsefulInGhana: 'Ghana’s growing fintech, agritech, edtech, and public digital-services sectors actively hire full-stack developers both locally and for remote roles.',
    topCareers: ['Software Engineer', 'Frontend Developer', 'Backend Developer', 'Full-Stack Engineer'],
    relatedJobs: ['Web Developer', 'UI Engineer', 'Technical Lead'],
    industries: ['Technology', 'Fintech', 'Telecommunications', 'Banking', 'Consulting'],
    prerequisites: ['Basic computer literacy and logical problem solving'],
    toolsAndSoftware: ['VS Code', 'Git & GitHub', 'React', 'Node.js', 'PostgreSQL', 'Tailwind CSS'],
    relatedSkills: ['Data Analytics', 'Cloud Computing', 'Cybersecurity', 'UI/UX Design'],
    certifications: ['Meta Front-End Developer Certificate', 'freeCodeCamp Responsive Web Design', 'Harvard CS50W'],
    practicalProjects: [
      'Build a mobile-money invoice generator web app for SMEs',
      'Create a responsive university events and admissions tracker'
    ],
    learningResources: [
      { title: 'CS50 Web Programming with Python and JavaScript', provider: 'HarvardX (edX)', url: 'https://cs50.harvard.edu/web/', isFree: true },
      { title: 'Full Stack Open', provider: 'University of Helsinki', url: 'https://fullstackopen.com/en/', isFree: true }
    ],
    source: 'HarvardX / freeCodeCamp',
    sourceUrl: 'https://cs50.harvard.edu/web/',
    verificationStatus: 'verified',
    lastVerifiedAt: '2026-03-20T00:00:00Z',
    imageUrl: '/images/institutions/african_students_computing.jpg',
    imageAlt: 'University computing students building web applications on laptops',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-03-20T00:00:00Z'
  },
  {
    id: 'skill-tech-data-analytics',
    name: 'Data Analytics & Business Intelligence',
    slug: 'data-analytics-business-intelligence',
    category: 'Technology & Digital',
    description: 'Collecting, cleaning, analyzing, and visualizing data using Excel, SQL, Python, and Power BI.',
    level: 'Beginner',
    demandLevel: 'Very High',
    whatItIsUsedFor: [
      'Producing executive KPI dashboards for telecoms, banks, and NGOs',
      'Analyzing customer behavior, sales funnels, and public health metrics',
      'Automating monthly operational reporting with SQL and Power BI'
    ],
    whyUsefulInGhana: 'Data-driven decision-making is expanding across Ghanaian banking, FMCG, telecom, and development agencies.',
    topCareers: ['Data Analyst', 'Business Intelligence Analyst', 'Monitoring & Evaluation Officer'],
    industries: ['Banking', 'Telecommunications', 'NGOs', 'Healthcare', 'Retail'],
    toolsAndSoftware: ['Microsoft Excel', 'SQL', 'Power BI', 'Tableau', 'Python (pandas)'],
    relatedSkills: ['Python Programming', 'Financial Modeling', 'Market Research'],
    certifications: ['Google Data Analytics Professional Certificate', 'Microsoft Power BI Data Analyst (PL-300)'],
    learningResources: [
      { title: 'Google Data Analytics Professional Certificate', provider: 'Google / Coursera', url: 'https://www.coursera.org/professional-certificates/google-data-analytics', isFree: false }
    ],
    source: 'Google Career Certificates',
    sourceUrl: 'https://grow.google/certificates/data-analytics/',
    verificationStatus: 'verified',
    lastVerifiedAt: '2026-03-20T00:00:00Z',
    imageUrl: '/images/institutions/ghana_tech_students.jpg',
    imageAlt: 'Data analysts collaborating on business intelligence dashboards',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-03-20T00:00:00Z'
  },
  {
    id: 'skill-tech-cybersecurity',
    name: 'Cybersecurity & Network Defense',
    slug: 'cybersecurity-network-defense',
    category: 'Technology & Digital',
    description: 'Protecting networks, cloud systems, and financial infrastructure against cyber threats and data breaches.',
    level: 'Intermediate',
    demandLevel: 'Very High',
    whatItIsUsedFor: [
      'Monitoring security alerts and responding to incidents in banks and telcos',
      'Conducting vulnerability assessments and ensuring ISO 27001 / Data Protection Act compliance',
      'Securing enterprise networks, endpoints, and mobile banking apps'
    ],
    whyUsefulInGhana: 'With Ghana’s Cybersecurity Act (Act 1038) and growing digital payments ecosystem, certified security analysts are in strong demand.',
    topCareers: ['SOC Analyst', 'Cybersecurity Specialist', 'Network Security Engineer', 'Information Security Auditor'],
    industries: ['Banking & Fintech', 'Government', 'Telecommunications', 'Energy'],
    toolsAndSoftware: ['Wireshark', 'Splunk', 'Nmap', 'Linux', 'SIEM Platforms'],
    relatedSkills: ['Cloud Computing', 'Networking (CCNA)', 'Python Programming'],
    certifications: ['Google Cybersecurity Certificate', 'CompTIA Security+', 'Cisco CyberOps Associate'],
    learningResources: [
      { title: 'Introduction to Cybersecurity', provider: 'Cisco Networking Academy', url: 'https://www.netacad.com/', isFree: true }
    ],
    source: 'Cisco Networking Academy',
    sourceUrl: 'https://www.netacad.com/',
    verificationStatus: 'verified',
    lastVerifiedAt: '2026-03-20T00:00:00Z',
    imageUrl: '/images/institutions/african_students_laptop_group.jpg',
    imageAlt: 'Cybersecurity learners inspecting network defense labs',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-03-20T00:00:00Z'
  },
  {
    id: 'skill-tech-cloud',
    name: 'Cloud Computing (AWS & Azure)',
    slug: 'cloud-computing-aws-azure',
    category: 'Technology & Digital',
    description: 'Designing, deploying, and managing scalable cloud infrastructure, serverless APIs, and containers.',
    level: 'Intermediate',
    demandLevel: 'High',
    whatItIsUsedFor: [
      'Hosting scalable web and mobile platforms with high availability',
      'Migrating legacy on-premise enterprise systems to AWS or Microsoft Azure',
      'Implementing CI/CD automation and cost-optimized cloud architectures'
    ],
    whyUsefulInGhana: 'Startups, banks, and multinational hubs in Accra rely heavily on cloud-native architecture for reliability and security.',
    topCareers: ['Cloud Engineer', 'Solutions Architect', 'DevOps Engineer', 'Site Reliability Engineer'],
    industries: ['Technology', 'Banking', 'Telecommunications', 'E-commerce'],
    toolsAndSoftware: ['AWS', 'Microsoft Azure', 'Docker', 'Terraform', 'Linux'],
    relatedSkills: ['Full-Stack Web Development', 'Cybersecurity', 'Data Engineering'],
    certifications: ['AWS Certified Cloud Practitioner', 'AWS Solutions Architect Associate', 'Microsoft AZ-900'],
    learningResources: [
      { title: 'AWS Skill Builder Cloud Essentials', provider: 'Amazon Web Services', url: 'https://skillbuilder.aws/', isFree: true }
    ],
    source: 'Amazon Web Services',
    sourceUrl: 'https://aws.amazon.com/certification/',
    verificationStatus: 'verified',
    lastVerifiedAt: '2026-03-20T00:00:00Z',
    imageUrl: '/images/institutions/ug_students_laptops.jpg',
    imageAlt: 'Students configuring cloud services on laptops',
    status: 'published',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-03-20T00:00:00Z'
  }
];
