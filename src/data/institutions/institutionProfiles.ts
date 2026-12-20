export interface InstitutionProfileSupplement {
  ownership?: string;
  establishedYear?: string;
  tagline?: string;
  history?: string;
  mission?: string;
  vision?: string;
  academicFocus?: string;
  educationalPhilosophy?: string;
  specialisations?: string[];
  strengths?: string[];
  postgraduateRequirements?: string[];
  feesGuidance: {
    undergraduate?: string;
    postgraduate?: string;
    international?: string;
    financialAid?: string;
  };
}

export const INSTITUTION_PROFILE_SUPPLEMENTS: Record<string, InstitutionProfileSupplement> = {
  'inst-ug-legon': {
    ownership: 'Public Research University',
    establishedYear: '1948',
    tagline: 'Ghana’s premier and oldest public research university.',
    history: 'Founded as the University College of the Gold Coast in 1948, UG Legon gained full university status in 1961.',
    mission: 'To create an enabling environment that makes UG increasingly relevant to national and global development through cutting-edge research and teaching.',
    vision: 'To become a world-class research-intensive university.',
    academicFocus: 'Humanities, Sciences, Medicine, Law, Agriculture, Business, and Education.',
    educationalPhilosophy: 'Inquiry-driven scholarship grounded in academic integrity and public service.',
    specialisations: ['Biomedical Research', 'Law & Governance', 'Economics & Development', 'Computer Science'],
    strengths: ['Flagship research institutes (WACCBIP, ISSER, NMIMR)', 'Extensive alumni network across Africa'],
    feesGuidance: {
      undergraduate: 'Subsidized academic facility user fees for Ghanaian regular students; fee-paying and residential options published annually.',
      postgraduate: 'Varies by taught master’s, MPhil, or PhD programme and school.',
      international: 'Separate USD-denominated tuition schedule published by the Office of International Programmes.',
      financialAid: 'Student Financial Aid Office (SFAO) offers need-based scholarships and work-study support.'
    }
  },
  'inst-knust-kumasi': {
    ownership: 'Public Science & Technology University',
    establishedYear: '1952',
    tagline: 'Leading hub for engineering, technology, pharmacy, and applied sciences in West Africa.',
    history: 'Established in 1952 as Kumasi College of Technology and attained full university status in 1961.',
    mission: 'To advance knowledge in science and technology for sustainable development in Africa.',
    vision: 'To be globally recognized as the premier centre of excellence in Africa for teaching in science and technology.',
    specialisations: ['Engineering', 'Architecture & Built Environment', 'Pharmacy', 'Computer Science'],
    strengths: ['Strong industry partnerships', 'Mastercard Foundation Scholars Program host'],
    feesGuidance: {
      undergraduate: 'Government-subsidized regular fees; fee-paying options available for competitive programmes.',
      postgraduate: 'Published annually by the School of Graduate Studies.',
      financialAid: 'Mastercard Foundation Scholars Program, KNUST Bursary, and GETFund.'
    }
  },
  'inst-ucc-capecoast': {
    ownership: 'Public University',
    establishedYear: '1962',
    tagline: 'Ghana’s foremost university for education, marine sciences, and business studies.',
    specialisations: ['Teacher Education', 'Marine & Fisheries Science', 'Business & Accounting', 'Biomedical Science'],
    strengths: ['Top-ranked research citation impact in West Africa', 'College of Distance Education nationwide'],
    feesGuidance: {
      undergraduate: 'Academic facility user fees published per academic year.',
      financialAid: 'Students Financial Support Office awards bursaries and merit grants.'
    }
  },
  'inst-uew-winneba': {
    ownership: 'Public University',
    establishedYear: '1992',
    tagline: 'National leader in teacher education and pedagogical innovation.',
    specialisations: ['Education Studies', 'Special Education', 'Creative Arts', 'ICT Education'],
    feesGuidance: {
      undergraduate: 'Regular subsidized fees published annually on the official admissions portal.'
    }
  },
  'inst-ashesi-berekuso': {
    ownership: 'Chartered Private Non-Profit University',
    establishedYear: '2002',
    tagline: 'Educating ethical, entrepreneurial leaders in Africa.',
    specialisations: ['Computer Science', 'Engineering', 'Management Information Systems', 'Business Administration'],
    strengths: ['Strong graduate employment outcomes', 'Honor Code & liberal arts core'],
    feesGuidance: {
      undergraduate: 'Comprehensive tuition published per semester on ashesi.edu.gh.',
      financialAid: 'Extensive need-based scholarships and Mastercard Foundation Scholars Program awards.'
    }
  },
  'inst-gimpa-accra': {
    ownership: 'Public Specialised University',
    establishedYear: '1961',
    tagline: 'Centre of excellence in governance, law, public administration, and executive business.',
    specialisations: ['Public Administration', 'Law', 'Business Management', 'Data Science & Technology'],
    feesGuidance: {
      undergraduate: 'Tuition schedules vary by school and session (regular, evening, weekend).',
      postgraduate: 'Executive and research graduate fee schedules published annually.'
    }
  },
  'inst-princof-coe-ghana': {
    ownership: 'Public Teacher Education Network',
    establishedYear: '1909',
    tagline: '46 accredited public Colleges of Education training Ghana’s next generation of teachers.',
    specialisations: ['Early Grade Education', 'Upper Primary Education', 'Junior High School Education'],
    feesGuidance: {
      undergraduate: 'Regulated public college fees with teacher trainee allowance eligibility per government policy.'
    }
  },
  'inst-moh-nursing-ghana': {
    ownership: 'Public Health Training Network',
    establishedYear: '1945',
    tagline: 'Ministry of Health accredited Nursing, Midwifery, and Allied Health Training Institutions.',
    specialisations: ['Registered General Nursing', 'Midwifery', 'Community Health Nursing', 'Allied Health'],
    feesGuidance: {
      undergraduate: 'Regulated diploma and certificate fees published via the MOH Health Training portal.'
    }
  }
};
