import type { Opportunity } from '../types/database.ts';
import { GLOBAL_SCHOLARSHIPS_AND_FELLOWSHIPS } from './globalScholarshipsAndFellowships.ts';
import { GLOBAL_GRANTS_ENTREP_COMPETITIONS } from './globalGrantsEntrepCompetitions.ts';
import { GLOBAL_JOBS_INTERNSHIPS_ADMISSIONS } from './globalJobsInternshipsAdmissions.ts';

/**
 * Curated global opportunities verified for Ghanaian eligibility across:
 * - Scholarships & Fellowships
 * - Grants, Entrepreneurship & Competitions
 * - Jobs, Graduate Programmes, Internships, International Admissions & Volunteering
 *
 * Excludes opportunities where Ghanaian citizens are not eligible (e.g., Swedish Institute SI Scholarship).
 */
export const GLOBAL_OPPORTUNITIES: Opportunity[] = [
  ...GLOBAL_SCHOLARSHIPS_AND_FELLOWSHIPS,
  ...GLOBAL_GRANTS_ENTREP_COMPETITIONS,
  ...GLOBAL_JOBS_INTERNSHIPS_ADMISSIONS
];

export {
  GLOBAL_SCHOLARSHIPS_AND_FELLOWSHIPS,
  GLOBAL_GRANTS_ENTREP_COMPETITIONS,
  GLOBAL_JOBS_INTERNSHIPS_ADMISSIONS
};
