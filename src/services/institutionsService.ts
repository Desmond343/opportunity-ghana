import { Institution, AdmissionCycle, AdmissionStatus } from '../types/institution';
import { ALL_INSTITUTIONS } from '../data/institutions';
import { calculateDeadlineInfo as getDeadlineInfo, DeadlineInfo } from './deadlineService';
import {
  auditInstitutionUrls,
  getSafeExternalUrl,
  InstitutionUrlAuditReport,
  validateInstitutionUrl
} from '../utils/urlValidation';

const STORAGE_KEY = 'opportunity_ghana_institutions_override';
const SAVED_INSTITUTIONS_KEY = 'opportunity_ghana_saved_institutions';

export interface InstitutionUrlUpdatePayload {
  officialWebsiteUrl: string;
  admissionsPageUrl: string;
  applicationPortalUrl: string;
  studentPortalUrl?: string;
  programmesCatalogueUrl?: string;
  urlVerification?: Institution['urlVerification'];
}

export class InstitutionsService {
  private static readRawOverrides(): Institution[] {
    try {
      if (typeof localStorage === 'undefined') return [];
      const stored = localStorage.getItem(STORAGE_KEY);
      if (!stored) return [];
      const parsed = JSON.parse(stored);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  /**
   * Retrieves all institutions with real-time calculated admission deadlines
   */
  static getAll(): Institution[] {
    const map = new Map<string, Institution>();
    ALL_INSTITUTIONS.forEach((i) => map.set(i.id, i));

    const overrides = this.readRawOverrides();
    for (const override of overrides) {
      if (!override || !override.id) continue;
      const base = map.get(override.id);
      if (!base) {
        map.set(override.id, override);
        continue;
      }

      // Guard against legacy pre-audit cached overrides overwriting verified URLs
      const overrideChecked = override.urlVerification?.lastCheckedAt || '';
      const baseChecked = base.urlVerification?.lastCheckedAt || '';
      const hasAuditedOverride = Boolean(overrideChecked && overrideChecked >= baseChecked);

      const safeOfficial = getSafeExternalUrl(override.officialWebsiteUrl);
      const safeAdmissions = getSafeExternalUrl(override.admissionsPageUrl);
      const safePortal = getSafeExternalUrl(override.applicationPortalUrl);
      const safeStudent = override.studentPortalUrl
        ? getSafeExternalUrl(override.studentPortalUrl)
        : undefined;
      const safeCatalogue = override.programmesCatalogueUrl
        ? getSafeExternalUrl(override.programmesCatalogueUrl)
        : undefined;

      map.set(override.id, {
        ...base,
        ...override,
        officialWebsiteUrl:
          hasAuditedOverride && safeOfficial ? safeOfficial : base.officialWebsiteUrl,
        admissionsPageUrl:
          hasAuditedOverride && safeAdmissions ? safeAdmissions : base.admissionsPageUrl,
        applicationPortalUrl:
          hasAuditedOverride && safePortal ? safePortal : base.applicationPortalUrl,
        studentPortalUrl: hasAuditedOverride
          ? safeStudent || undefined
          : base.studentPortalUrl,
        programmesCatalogueUrl: hasAuditedOverride
          ? safeCatalogue || base.programmesCatalogueUrl
          : base.programmesCatalogueUrl,
        urlVerification: hasAuditedOverride
          ? override.urlVerification || base.urlVerification
          : base.urlVerification,
        admissionCycles: hasAuditedOverride
          ? override.admissionCycles || base.admissionCycles
          : base.admissionCycles,
      });
    }

    return Array.from(map.values()).map((inst) => this.computeRealTimeStatus(inst));
  }

  /**
   * Look up a single institution by slug or id
   */
  static getBySlug(slug: string): Institution | null {
    const all = this.getAll();
    const normalized = slug.trim().toLowerCase();
    const found = all.find(
      (inst) => inst.slug.toLowerCase() === normalized || inst.id.toLowerCase() === normalized
    );
    return found || null;
  }

  /**
   * Look up a single institution by id or slug
   */
  static getById(id: string): Institution | null {
    if (!id) return null;
    return this.getBySlug(id);
  }

  /**
   * Audits all institutions in the active registry for URL quality, separation, and safety
   */
  static auditAll(): InstitutionUrlAuditReport[] {
    const all = this.getAll();
    return all.map((inst) => auditInstitutionUrls(inst, all));
  }

  /**
   * Checks whether an institution currently has a local admin override
   */
  static hasOverride(id: string): boolean {
    return this.readRawOverrides().some((item) => item?.id === id);
  }

  /**
   * Validates and persists updated official & portal URLs for an institution
   */
  static updateInstitutionUrls(
    id: string,
    updates: InstitutionUrlUpdatePayload
  ): { success: boolean; institution?: Institution; errors?: string[]; warnings?: string[] } {
    const all = this.getAll();
    const existing = all.find((inst) => inst.id === id);
    if (!existing) {
      return { success: false, errors: ['Institution record not found.'] };
    }

    const officialRes = validateInstitutionUrl(updates.officialWebsiteUrl, 'official', { required: true });
    const admissionsRes = validateInstitutionUrl(updates.admissionsPageUrl, 'admissions', { required: true });
    const portalRes = validateInstitutionUrl(updates.applicationPortalUrl, 'application', { required: true });
    const studentRes = validateInstitutionUrl(updates.studentPortalUrl, 'student', { required: false });
    const catalogueRes = validateInstitutionUrl(updates.programmesCatalogueUrl, 'catalogue', { required: false });

    const errors = [
      ...officialRes.errors.map((e) => `Official Website: ${e}`),
      ...admissionsRes.errors.map((e) => `Admissions Info: ${e}`),
      ...portalRes.errors.map((e) => `Application Portal: ${e}`),
      ...studentRes.errors.map((e) => `Student Portal: ${e}`),
      ...catalogueRes.errors.map((e) => `Programmes Catalogue: ${e}`),
    ];

    if (errors.length > 0) {
      return { success: false, errors };
    }

    const today = new Date().toISOString().slice(0, 10);
    const prevPortalNorm = getSafeExternalUrl(existing.applicationPortalUrl)?.replace(/\/+$/, '');
    const nextPortal = portalRes.normalizedUrl;

    const updatedRecord: Institution = {
      ...existing,
      officialWebsiteUrl: officialRes.normalizedUrl,
      admissionsPageUrl: admissionsRes.normalizedUrl,
      applicationPortalUrl: nextPortal,
      studentPortalUrl: studentRes.normalizedUrl || undefined,
      programmesCatalogueUrl: catalogueRes.normalizedUrl || existing.programmesCatalogueUrl,
      admissionCycles: existing.admissionCycles.map((cycle) => {
        const cycleNorm = getSafeExternalUrl(cycle.applicationPortalUrl)?.replace(/\/+$/, '');
        if (!cycleNorm || cycleNorm === prevPortalNorm) {
          return { ...cycle, applicationPortalUrl: nextPortal };
        }
        return cycle;
      }),
      urlVerification: {
        status: updates.urlVerification?.status || 'verified',
        lastCheckedAt: updates.urlVerification?.lastCheckedAt || new Date().toISOString(),
        notes: updates.urlVerification?.notes ?? existing.urlVerification?.notes,
      },
      lastUpdated: today,
    };

    const audit = auditInstitutionUrls(updatedRecord, all);
    if (audit.hasErrors) {
      return {
        success: false,
        errors: audit.issues.filter((i) => i.severity === 'error').map((i) => i.message),
      };
    }

    const overrides = this.readRawOverrides().filter((item) => item?.id !== id);
    overrides.push(updatedRecord);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(overrides));
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('institutions-updated', { detail: { id } }));
      }
    } catch {
      return { success: false, errors: ['Unable to save institution updates to browser storage.'] };
    }

    return {
      success: true,
      institution: this.computeRealTimeStatus(updatedRecord),
      warnings: audit.issues.filter((i) => i.severity === 'warning').map((i) => i.message),
    };
  }

  /**
   * Reverts any admin URL override for an institution back to the verified directory default
   */
  static resetInstitutionOverride(id: string): Institution | null {
    try {
      const overrides = this.readRawOverrides().filter((item) => item?.id !== id);
      if (typeof localStorage !== 'undefined') {
        if (overrides.length > 0) {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(overrides));
        } else {
          localStorage.removeItem(STORAGE_KEY);
        }
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('institutions-updated', { detail: { id } }));
      }
    } catch {
      // Ignore storage errors
    }
    return this.getById(id);
  }

  /**
   * Computes dynamic deadline statuses for each admission cycle
   */
  static computeRealTimeStatus(institution: Institution): Institution {
    const updatedCycles = institution.admissionCycles.map((cycle) => {
      const deadline = cycle.extendedDeadline || cycle.applicationCloseDate;
      if (!deadline) return cycle;

      const deadlineInfo = getDeadlineInfo(deadline);
      let calculatedStatus: AdmissionStatus = cycle.status;

      if (deadlineInfo.isClosed) {
        calculatedStatus = 'CLOSED';
      } else if (deadlineInfo.isClosingSoon) {
        calculatedStatus = 'CLOSING_SOON';
      } else if (deadlineInfo.status === 'open' || deadlineInfo.status === 'approaching') {
        calculatedStatus = 'OPEN';
      }

      return {
        ...cycle,
        status: calculatedStatus,
      };
    });

    // Compute overall institution status
    let overall: AdmissionStatus = institution.overallAdmissionStatus;
    const hasClosingSoon = updatedCycles.some((c) => c.status === 'CLOSING_SOON');
    const hasOpen = updatedCycles.some((c) => c.status === 'OPEN');
    const allClosed = updatedCycles.length > 0 && updatedCycles.every((c) => c.status === 'CLOSED');

    if (hasClosingSoon) {
      overall = 'CLOSING_SOON';
    } else if (hasOpen) {
      overall = 'OPEN';
    } else if (allClosed) {
      overall = 'CLOSED';
    }

    return {
      ...institution,
      overallAdmissionStatus: overall,
      admissionCycles: updatedCycles,
    };
  }

  /**
   * Calculates detailed deadline status info for a cycle's deadline
   */
  static getCycleDeadlineInfo(cycle: AdmissionCycle): DeadlineInfo | null {
    const deadline = cycle.extendedDeadline || cycle.applicationCloseDate;
    if (!deadline) return null;
    return getDeadlineInfo(deadline);
  }

  /**
   * Get nearest active deadline for an institution
   */
  static getNearestActiveDeadline(institution: Institution): {
    cycle: AdmissionCycle;
    deadlineInfo: DeadlineInfo;
  } | null {
    let nearest: { cycle: AdmissionCycle; deadlineInfo: DeadlineInfo } | null = null;
    for (const cycle of institution.admissionCycles) {
      const deadline = cycle.extendedDeadline || cycle.applicationCloseDate;
      if (!deadline) continue;
      const info = getDeadlineInfo(deadline);
      if (!info.isClosed) {
        if (!nearest || info.diffMs < nearest.deadlineInfo.diffMs) {
          nearest = { cycle, deadlineInfo: info };
        }
      }
    }
    return nearest;
  }

  /**
   * Saved / Bookmarked institutions
   */
  static getSavedIds(): string[] {
    try {
      const raw = localStorage.getItem(SAVED_INSTITUTIONS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  static toggleSave(id: string): boolean {
    try {
      const saved = this.getSavedIds();
      const idx = saved.indexOf(id);
      let isSaved = false;
      if (idx >= 0) {
        saved.splice(idx, 1);
        isSaved = false;
      } else {
        saved.push(id);
        isSaved = true;
      }
      localStorage.setItem(SAVED_INSTITUTIONS_KEY, JSON.stringify(saved));
      return isSaved;
    } catch {
      return false;
    }
  }

  static isSaved(id: string): boolean {
    return this.getSavedIds().includes(id);
  }
}
