import { Skill, SkillStatus, Opportunity, Resource } from '../types/database';
import { VERIFIED_REAL_SKILLS } from '../data/verifiedSkills';
import { SKILL_CATEGORIES } from '../data/categories';
import { OpportunitiesService } from './opportunitiesService';
import { ResourcesService } from './resourcesService';
import { db, isFirebaseConfigured } from './firebase';
import { sanitizeForFirestore } from './firebase/firestoreService';
import { auth } from './firebase/authService';
import {
  collection,
  getDocs,
  doc,
  setDoc,
  deleteDoc,
  query,
  where,
  limit as firestoreLimit
} from 'firebase/firestore';

const SKILLS_STORAGE_KEY = 'opp_gh_skills_store';

function cleanSlug(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'skill';
}

function normalizeSkill(s: any): Skill {
  const name = String(s?.name || 'Untitled Skill').trim();
  const slug = String(s?.slug || cleanSlug(name)).trim().toLowerCase();
  const rawStatus = String(s?.status || 'published').trim().toLowerCase();
  const status: SkillStatus =
    rawStatus === 'published' ||
    rawStatus === 'pending' ||
    rawStatus === 'review' ||
    rawStatus === 'rejected' ||
    rawStatus === 'archived'
      ? (rawStatus as SkillStatus)
      : 'published';

  return {
    ...s,
    id: String(s?.id || slug).trim(),
    name,
    slug,
    category: String(s?.category || 'Technology & Digital').trim(),
    description: String(s?.description || 'Essential workforce skill in Ghana.'),
    level: s?.level || 'Beginner',
    demandLevel: s?.demandLevel || 'High',
    relatedSkills: Array.isArray(s?.relatedSkills) ? s.relatedSkills : [],
    topCareers: Array.isArray(s?.topCareers) ? s.topCareers : [],
    whatItIsUsedFor: Array.isArray(s?.whatItIsUsedFor) ? s.whatItIsUsedFor : [],
    toolsAndSoftware: Array.isArray(s?.toolsAndSoftware) ? s.toolsAndSoftware : [],
    certifications: Array.isArray(s?.certifications) ? s.certifications : [],
    practicalProjects: Array.isArray(s?.practicalProjects) ? s.practicalProjects : [],
    learningResources: Array.isArray(s?.learningResources) ? s.learningResources : [],
    status,
    createdAt: s?.createdAt || new Date().toISOString(),
    updatedAt: s?.updatedAt || new Date().toISOString()
  };
}

function readLocalPublishedCache(): Skill[] {
  try {
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(SKILLS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed
            .map(normalizeSkill)
            .filter(s => s.status === 'published');
        }
      }
    }
  } catch (e) {
    console.warn('[SkillsService] Error reading local skills cache:', e);
  }
  return [];
}

function writeLocalPublishedCache(items: Skill[]): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  try {
    const publishedOnly = items
      .map(normalizeSkill)
      .filter(s => s.status === 'published');
    localStorage.setItem(SKILLS_STORAGE_KEY, JSON.stringify(publishedOnly));
  } catch (e) {
    console.warn('[SkillsService] Error persisting skills cache:', e);
  }
}

function dispatchSkillsChanged(detail?: Record<string, any>): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('skills-changed', { detail }));
  }
}

/**
 * Merges VERIFIED_REAL_SKILLS defaults with authoritative remote Firestore skills.
 * Remote records always take precedence over built-in defaults for the same id or slug
 * so edits, unpublishes, and status updates are respected immediately.
 */
function mergeAuthoritativeSkills(remoteSkills: Skill[], includeDefaults = true): Skill[] {
  const byId = new Map<string, Skill>();
  const slugToId = new Map<string, string>();

  if (includeDefaults) {
    for (const def of VERIFIED_REAL_SKILLS) {
      const norm = normalizeSkill(def);
      byId.set(norm.id, norm);
      slugToId.set(norm.slug.toLowerCase(), norm.id);
    }
  }

  for (const remote of remoteSkills) {
    const norm = normalizeSkill(remote);
    const existingId = byId.has(norm.id)
      ? norm.id
      : slugToId.get(norm.slug.toLowerCase());
    if (existingId) {
      const base = byId.get(existingId)!;
      const merged = normalizeSkill({ ...base, ...norm, id: norm.id });
      if (existingId !== norm.id) {
        byId.delete(existingId);
      }
      byId.set(norm.id, merged);
      slugToId.set(merged.slug.toLowerCase(), norm.id);
    } else {
      byId.set(norm.id, norm);
      slugToId.set(norm.slug.toLowerCase(), norm.id);
    }
  }

  return Array.from(byId.values());
}

export interface SkillFilters {
  category?: string;
  demandLevel?: string;
  level?: string;
  status?: string;
  search?: string;
}

function applySkillFilters(skills: Skill[], filters?: SkillFilters): Skill[] {
  let result = [...skills];

  // Strictly default to published-only unless caller explicitly requests another status or 'all'
  const requestedStatus = filters?.status?.trim().toLowerCase();
  if (requestedStatus && requestedStatus !== 'all') {
    result = result.filter(s => (s.status || 'published').toLowerCase() === requestedStatus);
  } else if (!requestedStatus) {
    result = result.filter(s => (s.status || 'published').toLowerCase() === 'published');
  }

  if (filters?.category && filters.category !== 'All' && filters.category !== 'All Categories') {
    const targetCat = filters.category.trim().toLowerCase();
    result = result.filter(s => (s.category || '').trim().toLowerCase() === targetCat);
  }

  if (filters?.demandLevel && filters.demandLevel !== 'All') {
    const targetDemand = filters.demandLevel.trim().toLowerCase();
    result = result.filter(s => (s.demandLevel || '').trim().toLowerCase() === targetDemand);
  }

  if (filters?.level && filters.level !== 'All') {
    const targetLevel = filters.level.trim().toLowerCase();
    result = result.filter(s => (s.level || '').trim().toLowerCase() === targetLevel);
  }

  if (filters?.search && filters.search.trim()) {
    const q = filters.search.toLowerCase().trim();
    result = result.filter(s => {
      return (
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        (s.detailedDescription && s.detailedDescription.toLowerCase().includes(q)) ||
        (s.category && s.category.toLowerCase().includes(q)) ||
        (s.whyUsefulInGhana && s.whyUsefulInGhana.toLowerCase().includes(q)) ||
        s.relatedSkills.some(r => r.toLowerCase().includes(q)) ||
        (s.topCareers && s.topCareers.some(c => c.toLowerCase().includes(q))) ||
        (s.toolsAndSoftware && s.toolsAndSoftware.some(t => t.toLowerCase().includes(q))) ||
        (s.certifications && s.certifications.some(c => c.toLowerCase().includes(q)))
      );
    });
  }

  return result;
}

function getStructuredFirestoreError(err: any, operationType: string, path: string): Error {
  const rawMessage = err?.message || String(err);
  const code = err?.code || '';
  const payload = {
    error: rawMessage,
    code,
    operationType,
    path,
    authInfo: {
      userId: auth?.currentUser?.uid || null,
      email: auth?.currentUser?.email || null
    }
  };
  console.error('[SkillsService] Firestore Error:', JSON.stringify(payload));
  if (code === 'permission-denied' || rawMessage.toLowerCase().includes('permission')) {
    return new Error('Permission denied: your administrator account could not save this skill to Firestore. Please sign in again and verify Firestore rules.');
  }
  return new Error(rawMessage || `Failed to ${operationType} skill in Firestore.`);
}

async function getOptionalAuthToken(): Promise<string | null> {
  try {
    if (auth?.currentUser) {
      return await auth.currentUser.getIdToken();
    }
  } catch {}
  return null;
}

export const SkillsService = {
  /**
   * Synchronous read of cached published skills + verified defaults (for fast initial render).
   * Always filters to published skills unless filters.status is explicitly passed.
   */
  getAll(filters?: SkillFilters): Skill[] {
    const cachedPublished = readLocalPublishedCache();
    const merged = mergeAuthoritativeSkills(cachedPublished, true);
    return applySkillFilters(merged, filters);
  },

  /**
   * Authoritative async fetch of PUBLISHED skills from Firestore (with /api/skills fallback).
   * Updates the local public cache so newly published skills appear and unpublished/deleted skills disappear.
   */
  async fetchSkills(filters?: SkillFilters): Promise<Skill[]> {
    let remotePublished: Skill[] | null = null;

    // 1. Direct Firestore public query (strictly filtered to status == 'published')
    if (isFirebaseConfigured && db) {
      try {
        const q = query(
          collection(db, 'skills'),
          where('status', '==', 'published'),
          firestoreLimit(500)
        );
        const timeout = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('timeout')), 5000)
        );
        const snap: any = await Promise.race([getDocs(q), timeout]);
        remotePublished = snap.docs
          .map((d: any) => normalizeSkill({ id: d.id, ...d.data() }))
          .filter((s: Skill) => s.status === 'published');
      } catch (err: any) {
        if (err?.code !== 'unavailable' && err?.message !== 'timeout') {
          console.warn('[SkillsService] Direct Firestore published skills read error:', err?.message || err);
        }
      }
    }

    // 2. Fallback to public server API /api/skills if Firestore client read was unavailable or blocked
    if (remotePublished === null && typeof fetch !== 'undefined') {
      try {
        const resp = await fetch('/api/skills', {
          cache: 'no-store',
          signal: AbortSignal.timeout(6000)
        });
        if (resp.ok) {
          const data = await resp.json();
          if (Array.isArray(data)) {
            remotePublished = data
              .map(normalizeSkill)
              .filter((s: Skill) => s.status === 'published');
          }
        }
      } catch (err: any) {
        console.warn('[SkillsService] /api/skills fallback read error:', err?.message || err);
      }
    }

    if (remotePublished !== null) {
      const merged = mergeAuthoritativeSkills(remotePublished, true);
      const publishedOnly = merged.filter(s => s.status === 'published');
      writeLocalPublishedCache(publishedOnly);
      return applySkillFilters(publishedOnly, filters);
    }

    // Offline fallback: return cached published snapshot + verified defaults
    return this.getAll({ ...filters, status: filters?.status || 'published' });
  },

  /**
   * Admin async fetch returning ALL skills (published, review, pending, rejected, archived)
   * directly from Firestore (or authenticated /api/skills?includeUnpublished=true).
   */
  async fetchAllAdmin(filters?: SkillFilters): Promise<Skill[]> {
    let remoteAll: Skill[] | null = null;
    let lastError: string | null = null;

    if (isFirebaseConfigured && db) {
      try {
        const q = query(collection(db, 'skills'), firestoreLimit(500));
        const timeout = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('timeout')), 6000)
        );
        const snap: any = await Promise.race([getDocs(q), timeout]);
        remoteAll = snap.docs.map((d: any) => normalizeSkill({ id: d.id, ...d.data() }));
      } catch (err: any) {
        lastError = err?.message || 'Firestore read failed';
        console.warn('[SkillsService] Admin Firestore skills read error:', lastError);
      }
    }

    if (remoteAll === null && typeof fetch !== 'undefined') {
      const token = await getOptionalAuthToken();
      if (token) {
        try {
          const resp = await fetch('/api/skills?includeUnpublished=true', {
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store',
            signal: AbortSignal.timeout(7000)
          });
          if (resp.ok) {
            const data = await resp.json();
            if (Array.isArray(data)) {
              remoteAll = data.map(normalizeSkill);
            }
          } else {
            const errJson = await resp.json().catch(() => ({}));
            lastError = errJson?.error || `Server returned HTTP ${resp.status}`;
          }
        } catch (err: any) {
          lastError = err?.message || lastError;
        }
      }
    }

    if (remoteAll === null) {
      throw new Error(lastError || 'Could not load skills from Firestore. Please check your connection and administrator permissions.');
    }

    const merged = mergeAuthoritativeSkills(remoteAll, true);
    // Only keep published skills in the public localStorage cache so unpublished skills never leak to public views
    writeLocalPublishedCache(merged.filter(s => s.status === 'published'));

    return applySkillFilters(merged, { ...filters, status: filters?.status || 'all' });
  },

  /**
   * Synchronous single-skill lookup by slug (defaults to published only).
   */
  getBySlug(slug: string, options?: { includeUnpublished?: boolean }): Skill | null {
    if (!slug) return null;
    const clean = decodeURIComponent(slug).toLowerCase().trim();
    const all = this.getAll({ status: options?.includeUnpublished ? 'all' : 'published' });
    return (
      all.find(s => s.slug.toLowerCase().trim() === clean || s.id.toLowerCase().trim() === clean) ||
      null
    );
  },

  /**
   * Authoritative async lookup by slug. Only returns non-published skills when includeUnpublished is true.
   */
  async fetchBySlug(slug: string, options?: { includeUnpublished?: boolean }): Promise<Skill | null> {
    if (!slug) return null;
    const clean = decodeURIComponent(slug).toLowerCase().trim();

    if (options?.includeUnpublished) {
      try {
        const allAdmin = await this.fetchAllAdmin({ status: 'all' });
        return (
          allAdmin.find(s => s.slug.toLowerCase().trim() === clean || s.id.toLowerCase().trim() === clean) ||
          null
        );
      } catch {
        // Fall through to published fetch if admin fetch fails
      }
    }

    const published = await this.fetchSkills({ status: 'published' });
    return (
      published.find(s => s.slug.toLowerCase().trim() === clean || s.id.toLowerCase().trim() === clean) ||
      null
    );
  },

  /**
   * Synchronous single-skill lookup by ID (defaults to published only).
   */
  getById(id: string, options?: { includeUnpublished?: boolean }): Skill | null {
    if (!id) return null;
    const all = this.getAll({ status: options?.includeUnpublished ? 'all' : 'published' });
    return all.find(s => s.id === id) || null;
  },

  /**
   * Local-only cache sync after the backend has already published a skill to Firestore.
   * Prevents redundant client-side overwrites.
   */
  cachePublishedSkill(skill: Skill): void {
    const norm = normalizeSkill({ ...skill, status: 'published', isCustom: true });
    const cached = readLocalPublishedCache();
    const idx = cached.findIndex(s => s.id === norm.id || s.slug === norm.slug);
    if (idx >= 0) {
      cached[idx] = norm;
    } else {
      cached.unshift(norm);
    }
    writeLocalPublishedCache(cached);
    dispatchSkillsChanged({ id: norm.id, slug: norm.slug, action: 'published' });
  },

  /**
   * Persists a skill record to Firestore (never fakes success if backend persistence fails).
   * Sanitizes undefined fields before calling setDoc.
   */
  async saveSkill(skill: Skill): Promise<Skill> {
    const now = new Date().toISOString();
    const normalized = normalizeSkill({
      ...skill,
      isCustom: true,
      createdAt: skill.createdAt || now,
      updatedAt: now,
      ...(skill.status === 'published' && !skill.publishedAt ? { publishedAt: now } : {})
    });

    const sanitized = sanitizeForFirestore(normalized);

    let persisted = false;
    let firestoreErr: any = null;

    if (isFirebaseConfigured && db) {
      try {
        await setDoc(doc(db, 'skills', normalized.id), sanitized, { merge: true });
        persisted = true;
      } catch (err: any) {
        firestoreErr = err;
        console.warn('[SkillsService] Direct Firestore saveSkill error:', err?.message || err);
      }
    }

    // Fallback to authenticated server endpoint /api/skills if direct SDK write failed
    if (!persisted && typeof fetch !== 'undefined') {
      const token = await getOptionalAuthToken();
      if (token) {
        const resp = await fetch('/api/skills', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify(sanitized)
        });
        if (resp.ok) {
          persisted = true;
        } else {
          const errJson = await resp.json().catch(() => ({}));
          throw new Error(errJson?.error || 'Could not save skill to Firestore.');
        }
      }
    }

    if (!persisted) {
      throw getStructuredFirestoreError(
        firestoreErr || new Error('Database connection is not configured.'),
        'write',
        `skills/${normalized.id}`
      );
    }

    // Update public local cache ONLY after confirmed backend persistence
    const cached = readLocalPublishedCache().filter(
      s => s.id !== normalized.id && s.slug !== normalized.slug
    );
    if (normalized.status === 'published') {
      cached.unshift(normalized);
    }
    writeLocalPublishedCache(cached);
    dispatchSkillsChanged({ id: normalized.id, slug: normalized.slug, status: normalized.status, action: 'saved' });

    return normalized;
  },

  /**
   * Updates the status of a skill in Firestore and refreshes the public cache.
   */
  async updateSkillStatus(id: string, status: SkillStatus, existingSkill?: Skill): Promise<Skill> {
    let target = existingSkill || this.getById(id, { includeUnpublished: true });
    if (!target) {
      const allAdmin = await this.fetchAllAdmin({ status: 'all' });
      target = allAdmin.find(s => s.id === id) || null;
    }
    if (!target) {
      throw new Error('Skill record not found.');
    }
    const now = new Date().toISOString();
    return this.saveSkill({
      ...target,
      status,
      updatedAt: now,
      ...(status === 'published' ? { publishedAt: (target as any).publishedAt || now } : {})
    });
  },

  /**
   * Permanently deletes a skill record from Firestore and removes it from the public cache.
   */
  async deleteSkill(id: string): Promise<void> {
    let deleted = false;
    let firestoreErr: any = null;

    if (isFirebaseConfigured && db) {
      try {
        await deleteDoc(doc(db, 'skills', id));
        deleted = true;
      } catch (err: any) {
        firestoreErr = err;
        console.warn('[SkillsService] Direct Firestore deleteSkill error:', err?.message || err);
      }
    }

    if (!deleted && typeof fetch !== 'undefined') {
      const token = await getOptionalAuthToken();
      if (token) {
        const resp = await fetch(`/api/skills/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` }
        });
        if (resp.ok) {
          deleted = true;
        } else {
          const errJson = await resp.json().catch(() => ({}));
          throw new Error(errJson?.error || 'Could not delete skill from Firestore.');
        }
      }
    }

    if (!deleted) {
      throw getStructuredFirestoreError(
        firestoreErr || new Error('Database connection is not configured.'),
        'delete',
        `skills/${id}`
      );
    }

    const cached = readLocalPublishedCache().filter(s => s.id !== id);
    writeLocalPublishedCache(cached);
    dispatchSkillsChanged({ id, action: 'deleted' });
  },

  /**
   * Gets list of available categories
   */
  getCategories(): string[] {
    return Array.from(SKILL_CATEGORIES);
  },

  /**
   * Dynamically matches real opportunities (jobs, internships, scholarships, competitions) to a skill
   */
  async getRelatedOpportunities(skill: Skill, limit = 4): Promise<Opportunity[]> {
    const all = await OpportunitiesService.getAll();
    const keywords = [
      skill.name.toLowerCase(),
      ...skill.relatedSkills.map(r => r.toLowerCase()),
      ...(skill.toolsAndSoftware || []).map(t => t.toLowerCase()),
      ...(skill.topCareers || []).map(c => c.toLowerCase())
    ];

    const matched = all.filter((opp: Opportunity) => {
      const oppTitle = opp.title.toLowerCase();
      const oppDesc = (opp.description || '').toLowerCase();
      const oppSkills = (opp.skills || []).map((s: string) => s.toLowerCase());

      return keywords.some(k => {
        if (k.length <= 2) return false;
        return (
          oppSkills.includes(k) ||
          oppTitle.includes(k) ||
          oppDesc.includes(k)
        );
      });
    });

    return matched.slice(0, limit);
  },

  /**
   * Dynamically matches real verified courses and learning resources to a skill
   */
  async getRelatedCourses(skill: Skill, limit = 4): Promise<Resource[]> {
    const all = await ResourcesService.getAll();
    const keywords = [
      skill.name.toLowerCase(),
      ...skill.relatedSkills.map(r => r.toLowerCase()),
      ...(skill.toolsAndSoftware || []).map(t => t.toLowerCase())
    ];

    const matched = all.filter((res: Resource) => {
      const resTitle = res.title.toLowerCase();
      const resDesc = (res.description || '').toLowerCase();
      const resSkills = (res.skills || []).map((s: string) => s.toLowerCase());

      return keywords.some(k => {
        if (k.length <= 2) return false;
        return (
          resSkills.includes(k) ||
          resTitle.includes(k) ||
          resDesc.includes(k)
        );
      });
    });

    return matched.slice(0, limit);
  }
};
