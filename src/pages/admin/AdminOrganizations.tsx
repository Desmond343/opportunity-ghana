import React, { useMemo, useState } from 'react';
import { Organization } from '../../types/database';
import { Institution } from '../../types/institution';
import { AdminService } from '../../services/adminService';
import { InstitutionsService } from '../../services/institutionsService';
import { useAuth } from '../../services/authContext';
import {
  auditInstitutionUrls,
  formatUrlDisplayLabel,
  getSafeExternalUrl,
  validateInstitutionUrl
} from '../../utils/urlValidation';
import {
  AlertTriangle,
  Building,
  Building2,
  CheckCircle2,
  ExternalLink,
  Globe,
  GraduationCap,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  X
} from 'lucide-react';

interface ProbeResult {
  reachable: boolean;
  status: 'verified' | 'needs_review' | 'unreachable';
  httpStatus: number;
  finalUrl: string;
  title: string;
  note: string;
}

type AdminTab = 'institutions' | 'partners';
type VerificationFilter = 'all' | 'verified' | 'needs_review' | 'issues';

export const AdminOrganizations: React.FC<{ onNavigate: (path: string) => void }> = ({
  onNavigate
}) => {
  const { getIdToken } = useAuth();

  const [activeTab, setActiveTab] = useState<AdminTab>('institutions');
  const [refreshTick, setRefreshTick] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<VerificationFilter>('all');

  // Edit Institution URLs Modal State
  const [editingInst, setEditingInst] = useState<Institution | null>(null);
  const [formOfficial, setFormOfficial] = useState('');
  const [formAdmissions, setFormAdmissions] = useState('');
  const [formPortal, setFormPortal] = useState('');
  const [formStudentPortal, setFormStudentPortal] = useState('');
  const [formCatalogue, setFormCatalogue] = useState('');
  const [formVerificationStatus, setFormVerificationStatus] = useState<'verified' | 'needs_review' | 'unverified'>('verified');
  const [formVerificationNotes, setFormVerificationNotes] = useState('');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [probingField, setProbingField] = useState<string | null>(null);
  const [probeResults, setProbeResults] = useState<Record<string, ProbeResult>>({});

  // Registered Partner Organizations State
  const [orgs, setOrgs] = useState<Organization[]>(() => AdminService.getOrganizations());
  const [showAddOrg, setShowAddOrg] = useState(false);
  const [orgName, setOrgName] = useState('');
  const [orgLocation, setOrgLocation] = useState('Accra, Ghana');
  const [orgType, setOrgType] = useState<Organization['organizationType']>('corporate');
  const [orgWebsite, setOrgWebsite] = useState('https://');
  const [orgFormError, setOrgFormError] = useState<string | null>(null);

  const institutions = useMemo(() => InstitutionsService.getAll(), [refreshTick]);
  const auditMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof auditInstitutionUrls>>();
    institutions.forEach((inst) => {
      map.set(inst.id, auditInstitutionUrls(inst, institutions));
    });
    return map;
  }, [institutions]);

  const metrics = useMemo(() => {
    const total = institutions.length;
    const verified = institutions.filter((i) => i.urlVerification?.status === 'verified').length;
    const needsReview = institutions.filter((i) => i.urlVerification?.status === 'needs_review').length;
    const withSeparatePortals = institutions.filter(
      (i) =>
        Boolean(getSafeExternalUrl(i.studentPortalUrl)) ||
        (getSafeExternalUrl(i.applicationPortalUrl) &&
          getSafeExternalUrl(i.applicationPortalUrl) !== getSafeExternalUrl(i.officialWebsiteUrl))
    ).length;
    const withAuditIssues = institutions.filter((i) => {
      const report = auditMap.get(i.id);
      return Boolean(report && (report.hasErrors || report.hasWarnings));
    }).length;
    return { total, verified, needsReview, withSeparatePortals, withAuditIssues };
  }, [institutions, auditMap]);

  const filteredInstitutions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return institutions.filter((inst) => {
      if (q) {
        const hay = `${inst.name} ${inst.shortName} ${inst.officialWebsiteUrl} ${inst.applicationPortalUrl} ${inst.studentPortalUrl || ''} ${inst.location.city}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (statusFilter === 'verified') {
        return inst.urlVerification?.status === 'verified';
      }
      if (statusFilter === 'needs_review') {
        return inst.urlVerification?.status === 'needs_review';
      }
      if (statusFilter === 'issues') {
        const report = auditMap.get(inst.id);
        return Boolean(report && (report.hasErrors || report.hasWarnings));
      }
      return true;
    });
  }, [institutions, searchQuery, statusFilter, auditMap]);

  const openEditModal = (inst: Institution) => {
    setEditingInst(inst);
    setFormOfficial(inst.officialWebsiteUrl);
    setFormAdmissions(inst.admissionsPageUrl);
    setFormPortal(inst.applicationPortalUrl);
    setFormStudentPortal(inst.studentPortalUrl || '');
    setFormCatalogue(inst.programmesCatalogueUrl || '');
    setFormVerificationStatus(inst.urlVerification?.status || 'verified');
    setFormVerificationNotes(inst.urlVerification?.notes || '');
    setSaveError(null);
    setSaveSuccess(null);
    setProbeResults({});
  };

  const handleProbeUrl = async (fieldKey: string, urlValue: string) => {
    const check = validateInstitutionUrl(urlValue, fieldKey === 'official' ? 'official' : 'application', {
      required: true
    });
    if (!check.valid) {
      setProbeResults((prev) => ({
        ...prev,
        [fieldKey]: {
          reachable: false,
          status: 'unreachable',
          httpStatus: 0,
          finalUrl: urlValue,
          title: '',
          note: check.errors.join(' ')
        }
      }));
      return;
    }

    setProbingField(fieldKey);
    try {
      const token = await getIdToken().catch(() => null);
      const resp = await fetch('/api/admin/institutions/verify-url', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ url: check.normalizedUrl })
      });
      const data = await resp.json();
      if (!resp.ok) {
        setProbeResults((prev) => ({
          ...prev,
          [fieldKey]: {
            reachable: false,
            status: 'needs_review',
            httpStatus: resp.status,
            finalUrl: check.normalizedUrl,
            title: '',
            note: data?.error || 'Could not complete server probe; verify link manually in browser.'
          }
        }));
      } else {
        setProbeResults((prev) => ({
          ...prev,
          [fieldKey]: data as ProbeResult
        }));
      }
    } catch {
      setProbeResults((prev) => ({
        ...prev,
        [fieldKey]: {
          reachable: false,
          status: 'needs_review',
          httpStatus: 0,
          finalUrl: check.normalizedUrl,
          title: '',
          note: 'Network error while probing URL. Open link in a new tab to confirm manually.'
        }
      }));
    } finally {
      setProbingField(null);
    }
  };

  const handleSaveInstitutionUrls = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingInst) return;
    setSaveError(null);
    setSaveSuccess(null);

    const res = InstitutionsService.updateInstitutionUrls(editingInst.id, {
      officialWebsiteUrl: formOfficial,
      admissionsPageUrl: formAdmissions,
      applicationPortalUrl: formPortal,
      studentPortalUrl: formStudentPortal.trim() || undefined,
      programmesCatalogueUrl: formCatalogue.trim() || undefined,
      urlVerification: {
        status: formVerificationStatus,
        lastCheckedAt: new Date().toISOString().slice(0, 10),
        notes: formVerificationNotes.trim() || undefined
      }
    });

    if (!res.success) {
      setSaveError(res.errors?.join(' ') || 'Failed to save institution URLs.');
      return;
    }

    setRefreshTick((t) => t + 1);
    setSaveSuccess('Institution URLs validated and saved.');
    setTimeout(() => {
      setEditingInst(null);
      setSaveSuccess(null);
    }, 600);
  };

  const handleResetOverride = (instId: string) => {
    InstitutionsService.resetInstitutionOverride(instId);
    setRefreshTick((t) => t + 1);
    setEditingInst(null);
  };

  const handleCreatePartnerOrg = (e: React.FormEvent) => {
    e.preventDefault();
    setOrgFormError(null);
    const urlCheck = validateInstitutionUrl(orgWebsite, 'official', { required: false });
    if (!urlCheck.valid) {
      setOrgFormError(urlCheck.errors.join(' '));
      return;
    }

    const newOrg: Organization = {
      id: 'org_' + Math.random().toString(36).substring(2, 9),
      name: orgName.trim(),
      slug: orgName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      description: 'Partner organization verified on Opportunity Ghana.',
      website: urlCheck.normalizedUrl || undefined,
      organizationType: orgType,
      location: orgLocation.trim(),
      verified: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    AdminService.saveOrganization(newOrg);
    setOrgs(AdminService.getOrganizations());
    setShowAddOrg(false);
    setOrgName('');
    setOrgWebsite('https://');
  };

  const liveFieldValidations = useMemo(
    () => ({
      official: validateInstitutionUrl(formOfficial, 'official', { required: true }),
      admissions: validateInstitutionUrl(formAdmissions, 'admissions', { required: true }),
      portal: validateInstitutionUrl(formPortal, 'application', { required: true }),
      student: validateInstitutionUrl(formStudentPortal, 'student', { required: false }),
      catalogue: validateInstitutionUrl(formCatalogue, 'catalogue', { required: false })
    }),
    [formOfficial, formAdmissions, formPortal, formStudentPortal, formCatalogue]
  );

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Institutions &amp; Partner Organizations
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Audit, verify, and manage official university websites, admissions portals, student portals, and partner organizations.
          </p>
        </div>
        {activeTab === 'partners' && (
          <button
            type="button"
            onClick={() => setShowAddOrg(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Organization</span>
          </button>
        )}
      </div>

      {/* Section Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('institutions')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            activeTab === 'institutions'
              ? 'bg-emerald-700 text-white shadow-xs'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
          }`}
        >
          <GraduationCap className="w-4 h-4" />
          <span>Tertiary Institutions URL Audit ({institutions.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('partners')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            activeTab === 'partners'
              ? 'bg-emerald-700 text-white shadow-xs'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
          }`}
        >
          <Building className="w-4 h-4" />
          <span>Registered Partner Organizations ({orgs.length})</span>
        </button>
      </div>

      {activeTab === 'institutions' ? (
        <div className="space-y-5">
          {/* Summary Audit Metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Institutions Audited
              </p>
              <p className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1 tabular-nums">
                {metrics.total}
              </p>
            </div>
            <div className="bg-white dark:bg-[#141B29] border border-emerald-200 dark:border-emerald-800/60 rounded-2xl p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                Verified Live
              </p>
              <p className="text-2xl font-extrabold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
                {metrics.verified}
              </p>
            </div>
            <div className="bg-white dark:bg-[#141B29] border border-amber-200 dark:border-amber-800/60 rounded-2xl p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                Needs Manual Review
              </p>
              <p className="text-2xl font-extrabold text-amber-700 dark:text-amber-400 mt-1 tabular-nums">
                {metrics.needsReview}
              </p>
            </div>
            <div className="bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Separate Portals
              </p>
              <p className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1 tabular-nums">
                {metrics.withSeparatePortals}
              </p>
            </div>
            <div className="bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Format / Dup Issues
              </p>
              <p className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1 tabular-nums">
                {metrics.withAuditIssues}
              </p>
            </div>
          </div>

          {/* Search & Filter Toolbar */}
          <div className="bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by university, acronym, domain, or city..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {(
                [
                  { id: 'all', label: `All (${metrics.total})` },
                  { id: 'verified', label: `Verified (${metrics.verified})` },
                  { id: 'needs_review', label: `Needs Review (${metrics.needsReview})` },
                  { id: 'issues', label: `Format Issues (${metrics.withAuditIssues})` }
                ] as { id: VerificationFilter; label: string }[]
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setStatusFilter(pill.id)}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                    statusFilter === pill.id
                      ? 'bg-emerald-700 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>

          {/* Institutions Registry List */}
          <div className="space-y-3">
            {filteredInstitutions.map((inst) => {
              const report = auditMap.get(inst.id);
              const isModified = InstitutionsService.hasOverride(inst.id);
              const status = inst.urlVerification?.status || 'unverified';

              const safeOfficial = getSafeExternalUrl(inst.officialWebsiteUrl);
              const safeAdmissions = getSafeExternalUrl(inst.admissionsPageUrl);
              const safePortal = getSafeExternalUrl(inst.applicationPortalUrl);
              const safeStudent = getSafeExternalUrl(inst.studentPortalUrl);

              return (
                <div
                  key={inst.id}
                  className="bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                          {inst.name}{' '}
                          <span className="text-emerald-700 dark:text-emerald-400">
                            ({inst.shortName})
                          </span>
                        </h3>
                        {status === 'verified' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700/60">
                            <CheckCircle2 className="w-3 h-3" />
                            Verified
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-700/60">
                            <AlertTriangle className="w-3 h-3" />
                            {status === 'needs_review' ? 'Manual Review' : 'Unverified'}
                          </span>
                        )}
                        {isModified && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-sky-50 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                            Admin Edited
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {inst.institutionType} · {inst.location.city}, {inst.location.region}
                        {inst.urlVerification?.lastCheckedAt
                          ? ` · Checked ${inst.urlVerification.lastCheckedAt}`
                          : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onNavigate(`/institutions/${inst.slug}`)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        View Page
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(inst)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Edit &amp; Verify</span>
                      </button>
                    </div>
                  </div>

                  {/* Separated Institutional Link Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-0.5">
                        Official Website
                      </span>
                      {safeOfficial ? (
                        <a
                          href={safeOfficial}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 max-w-full"
                        >
                          <Globe className="w-3 h-3 shrink-0" />
                          <span className="truncate">{formatUrlDisplayLabel(safeOfficial)}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      ) : (
                        <span className="text-rose-600 font-semibold">Invalid URL</span>
                      )}
                    </div>

                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-0.5">
                        Admissions Info
                      </span>
                      {safeAdmissions ? (
                        <a
                          href={safeAdmissions}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-slate-800 dark:text-slate-200 hover:underline inline-flex items-center gap-1 max-w-full"
                        >
                          <span className="truncate">{formatUrlDisplayLabel(safeAdmissions)}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      ) : (
                        <span className="text-rose-600 font-semibold">Invalid URL</span>
                      )}
                    </div>

                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-0.5">
                        Application Portal
                      </span>
                      {safePortal ? (
                        <a
                          href={safePortal}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 max-w-full"
                        >
                          <span className="truncate">{formatUrlDisplayLabel(safePortal)}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      ) : (
                        <span className="text-rose-600 font-semibold">Invalid URL</span>
                      )}
                    </div>

                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-0.5">
                        Student Portal
                      </span>
                      {safeStudent ? (
                        <a
                          href={safeStudent}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-slate-800 dark:text-slate-200 hover:underline inline-flex items-center gap-1 max-w-full"
                        >
                          <span className="truncate">{formatUrlDisplayLabel(safeStudent)}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      ) : (
                        <span className="text-slate-400 italic">Not separated / N/A</span>
                      )}
                    </div>
                  </div>

                  {inst.urlVerification?.notes && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      <strong className="text-slate-700 dark:text-slate-300">Audit note: </strong>
                      {inst.urlVerification.notes}
                    </p>
                  )}

                  {report && report.issues.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-[11px] text-rose-800 dark:text-rose-200 space-y-1">
                      {report.issues.map((issue, idx) => (
                        <p key={idx}>
                          <strong>{issue.field}:</strong> {issue.message}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Registered Partner Organizations Tab */
        <>
          {orgs.length === 0 ? (
            <div className="bg-white dark:bg-[#141B29] rounded-3xl p-12 text-center border border-dashed border-slate-200 dark:border-slate-800 space-y-3">
              <Building className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
              <h3 className="text-sm font-bold text-slate-800 dark:text-white">
                No registered partner organizations yet
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                Click &apos;Add Organization&apos; to register additional corporate employers, NGOs, and government partners.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {orgs.map((org) => {
                const safeOrgSite = getSafeExternalUrl(org.website);
                return (
                  <div
                    key={org.id}
                    className="bg-white dark:bg-[#141B29] p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs space-y-3"
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-3">
                        {org.logo ? (
                          <img src={org.logo} alt={org.name} className="w-10 h-10 rounded-xl object-cover" />
                        ) : (
                          <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center font-bold text-slate-600 dark:text-slate-300">
                            <Building2 className="w-5 h-5" />
                          </div>
                        )}
                        <div>
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white">{org.name}</h3>
                          <span className="text-[10px] text-slate-400 capitalize">{org.organizationType}</span>
                        </div>
                      </div>
                      {org.verified && (
                        <span title="Verified Partner">
                          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{org.description}</p>
                    <div className="pt-2 flex items-center justify-between text-xs border-t border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <span className="flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-slate-400" />
                        {org.location}
                      </span>
                      {safeOrgSite && (
                        <a
                          href={safeOrgSite}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-1"
                        >
                          <span>Site</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Edit & Verify Institution URLs Modal */}
      {editingInst && (
        <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveInstitutionUrls}
            className="bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 w-full max-w-2xl space-y-4 text-xs my-8"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Edit &amp; Verify URLs — {editingInst.name} ({editingInst.shortName})
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Keep the Official Website distinct from Admissions and Student Portals. Live probes never overwrite links automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingInst(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {(
              [
                {
                  key: 'official',
                  label: 'Official Website URL *',
                  value: formOfficial,
                  setter: setFormOfficial,
                  validation: liveFieldValidations.official,
                  placeholder: 'https://htu.edu.gh'
                },
                {
                  key: 'admissions',
                  label: 'Admissions Information URL *',
                  value: formAdmissions,
                  setter: setFormAdmissions,
                  validation: liveFieldValidations.admissions,
                  placeholder: 'https://htu.edu.gh/admissions'
                },
                {
                  key: 'application',
                  label: 'Admissions Application Portal URL *',
                  value: formPortal,
                  setter: setFormPortal,
                  validation: liveFieldValidations.portal,
                  placeholder: 'https://app.htu.edu.gh/admissions'
                },
                {
                  key: 'student',
                  label: 'Current Student Portal URL (Optional)',
                  value: formStudentPortal,
                  setter: setFormStudentPortal,
                  validation: liveFieldValidations.student,
                  placeholder: 'https://app.htu.edu.gh/portal'
                },
                {
                  key: 'catalogue',
                  label: 'Programmes Catalogue / Prospectus URL (Optional)',
                  value: formCatalogue,
                  setter: setFormCatalogue,
                  validation: liveFieldValidations.catalogue,
                  placeholder: 'https://htu.edu.gh/programmes'
                }
              ] as const
            ).map((field) => {
              const probe = probeResults[field.key];
              return (
                <div key={field.key} className="space-y-1">
                  <label className="block font-bold text-slate-800 dark:text-slate-200">
                    {field.label}
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      required={field.key === 'official' || field.key === 'admissions' || field.key === 'application'}
                      value={field.value}
                      onChange={(e) => field.setter(e.target.value)}
                      placeholder={field.placeholder}
                      className="flex-1 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      disabled={!field.value.trim() || probingField === field.key}
                      onClick={() => handleProbeUrl(field.key, field.value)}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${probingField === field.key ? 'animate-spin' : ''}`} />
                      <span>Verify Live</span>
                    </button>
                  </div>

                  {field.validation.errors.length > 0 && (
                    <p className="text-[11px] text-rose-600 dark:text-rose-400">
                      {field.validation.errors.join(' ')}
                    </p>
                  )}
                  {field.validation.warnings.length > 0 && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-400">
                      {field.validation.warnings.join(' ')}
                    </p>
                  )}
                  {probe && (
                    <div
                      className={`p-2 rounded-lg text-[11px] border ${
                        probe.status === 'verified'
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                          : probe.status === 'needs_review'
                          ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
                          : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                      }`}
                    >
                      <p className="font-semibold">{probe.note}</p>
                      {probe.title && <p className="opacity-80 mt-0.5">Title: {probe.title}</p>}
                    </div>
                  )}
                </div>
              );
            })}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block font-bold mb-1 text-slate-800 dark:text-slate-200">
                  Verification Status
                </label>
                <select
                  value={formVerificationStatus}
                  onChange={(e) => setFormVerificationStatus(e.target.value as any)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
                >
                  <option value="verified">Verified</option>
                  <option value="needs_review">Needs Manual Review</option>
                  <option value="unverified">Unverified</option>
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1 text-slate-800 dark:text-slate-200">
                  Verification Notes
                </label>
                <input
                  type="text"
                  value={formVerificationNotes}
                  onChange={(e) => setFormVerificationNotes(e.target.value)}
                  placeholder="Optional audit note"
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                />
              </div>
            </div>

            {saveError && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-semibold">
                {saveError}
              </div>
            )}
            {saveSuccess && (
              <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-semibold">
                {saveSuccess}
              </div>
            )}

            <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800">
              {InstitutionsService.hasOverride(editingInst.id) ? (
                <button
                  type="button"
                  onClick={() => handleResetOverride(editingInst.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300 font-semibold hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset to Default</span>
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingInst(null)}
                  className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-xl cursor-pointer"
                >
                  Save Verified URLs
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Add Partner Organization Modal */}
      {showAddOrg && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreatePartnerOrg}
            className="bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 w-full max-w-md space-y-4 text-xs"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Add Verified Partner Organization
            </h3>
            <div>
              <label className="block font-bold mb-1 text-slate-800 dark:text-slate-200">
                Organization Name *
              </label>
              <input
                type="text"
                required
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block font-bold mb-1 text-slate-800 dark:text-slate-200">Type</label>
              <select
                value={orgType}
                onChange={(e) => setOrgType(e.target.value as any)}
                className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white"
              >
                <option value="university">University / Higher Education</option>
                <option value="government">Government Ministry / Agency</option>
                <option value="corporate">Corporate / Private Enterprise</option>
                <option value="ngo">NGO / Civil Society</option>
                <option value="startup">Startup Incubator</option>
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1 text-slate-800 dark:text-slate-200">Location</label>
              <input
                type="text"
                value={orgLocation}
                onChange={(e) => setOrgLocation(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block font-bold mb-1 text-slate-800 dark:text-slate-200">Website URL</label>
              <input
                type="url"
                value={orgWebsite}
                onChange={(e) => setOrgWebsite(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
            </div>
            {orgFormError && (
              <p className="text-[11px] text-rose-600 dark:text-rose-400 font-semibold">{orgFormError}</p>
            )}
            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddOrg(false)}
                className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-xl cursor-pointer"
              >
                Save Organization
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
