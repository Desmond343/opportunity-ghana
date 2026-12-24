import { DETAILED_OVERVIEWS_PART_1 } from './part1CoreAndScholarships';
import { DETAILED_OVERVIEWS_PART_2 } from './part2GlobalScholarships';
import { DETAILED_OVERVIEWS_PART_3 } from './part3FellowshipsGrantsEntrep';
import { DETAILED_OVERVIEWS_PART_4 } from './part4CompetitionsJobsGrads';
import { DETAILED_OVERVIEWS_PART_5 } from './part5InternshipsAdmissionsVol';

/**
 * Curated, factually grounded "01 / OVERVIEW – About the Opportunity" narratives
 * keyed by opportunity ID. Stored separately from short `description` so cards,
 * hero leads, search snippets, and email alerts remain completely unaffected.
 */
export const DETAILED_OPPORTUNITY_OVERVIEWS: Record<string, string> = {
  ...DETAILED_OVERVIEWS_PART_1,
  ...DETAILED_OVERVIEWS_PART_2,
  ...DETAILED_OVERVIEWS_PART_3,
  ...DETAILED_OVERVIEWS_PART_4,
  ...DETAILED_OVERVIEWS_PART_5,
};

export function getDetailedOverview(id?: string | null): string | undefined {
  if (!id) return undefined;
  return DETAILED_OPPORTUNITY_OVERVIEWS[id];
}
