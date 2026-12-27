import React, { useState, useEffect } from 'react';
import { Resource } from '../types/database';
import { ResourcesService, ResourceFilters } from '../services/resourcesService';
import { ResourceCard } from '../components/cards/ResourceCard';
import { RESOURCE_CATEGORIES } from '../data/categories';
import { EmptyState, LoadingState } from '../components/common/CommonUI';
import {
  Award,
  BookOpen,
  CheckCircle2,
  FileText,
  GraduationCap,
  Layers,
  PlusCircle,
  ShieldCheck
} from 'lucide-react';

interface ResourcesPageProps {
  onNavigate: (path: string) => void;
  initialGroup?: 'all' | 'courses' | 'materials';
  initialType?: string;
  initialFree?: boolean;
  initialPaid?: boolean;
}

export const ResourcesPage: React.FC<ResourcesPageProps> = ({
  onNavigate,
  initialGroup = 'all',
  initialType = 'All',
  initialFree = false,
  initialPaid = false
}) => {
  const [resources, setResources] = useState<Resource[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedGroup, setSelectedGroup] = useState<'all' | 'courses' | 'materials'>(initialGroup);
  const [selectedType, setSelectedType] = useState<string>(initialType);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [costFilter, setCostFilter] = useState<'all' | 'paid' | 'free'>(
    initialPaid ? 'paid' : initialFree ? 'free' : 'all'
  );
  const [selectedPricingModel, setSelectedPricingModel] = useState<string>('All');
  const [onlyCert, setOnlyCert] = useState<boolean>(false);

  useEffect(() => {
    async function loadResources() {
      setLoading(true);
      try {
        const filters: ResourceFilters = {
          category: selectedCategory !== 'All' ? selectedCategory : undefined,
          resourceGroup: selectedGroup !== 'all' ? selectedGroup : undefined,
          resourceType: selectedType !== 'All' ? selectedType : undefined,
          isFree: costFilter === 'free' ? true : costFilter === 'paid' ? false : undefined,
          pricingModel: selectedPricingModel !== 'All' ? selectedPricingModel : undefined,
          hasCertificate: onlyCert ? true : undefined,
          search: searchTerm
        };
        const results = await ResourcesService.getAll(filters);
        setResources(results);
      } catch (err) {
        console.error('Failed to load resources', err);
      } finally {
        setLoading(false);
      }
    }

    loadResources();
  }, [selectedGroup, selectedType, selectedCategory, searchTerm, costFilter, selectedPricingModel, onlyCert]);

  const allTypeChips = [
    { id: 'All', label: 'All Types', group: 'all' },
    { id: 'course', label: 'Courses', group: 'courses' },
    { id: 'certification', label: 'Certifications', group: 'courses' },
    { id: 'bootcamp', label: 'Bootcamps', group: 'courses' },
    { id: 'ebook_pdf', label: 'E-books & PDFs', group: 'materials' },
    { id: 'tutorial_video', label: 'Tutorials & Videos', group: 'materials' },
    { id: 'research_report', label: 'Research & Reports', group: 'materials' },
    { id: 'study_guide', label: 'Study Guides', group: 'materials' },
    { id: 'other_material', label: 'Other Materials', group: 'materials' },
    { id: 'event', label: 'Events', group: 'materials' }
  ];

  const visibleTypeChips =
    selectedGroup === 'all'
      ? allTypeChips
      : allTypeChips.filter((chip) => chip.id === 'All' || chip.group === selectedGroup);

  const pricingModels = [
    { id: 'All', label: 'All Pricing Models' },
    { id: 'one-time', label: 'One-Time Payment / Exam' },
    { id: 'monthly', label: 'Monthly Subscription' },
    { id: 'per-course', label: 'Tiered / Per-Course' },
    { id: 'per-exam', label: 'Per-Exam Paper' }
  ];

  const paidCount = resources.filter((r) => !r.isFree).length;
  const isMaterialsView = selectedGroup === 'materials';

  const handleGroupChange = (group: 'all' | 'courses' | 'materials') => {
    setSelectedGroup(group);
    setSelectedType('All');
    if (group === 'materials') {
      setOnlyCert(false);
      setSelectedPricingModel('All');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-2.5 sm:px-3 md:px-6 lg:px-8 py-4 sm:py-6 md:py-8 space-y-5 sm:space-y-7">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                isMaterialsView
                  ? 'bg-indigo-600 dark:bg-indigo-400'
                  : 'bg-[#006B3F] dark:bg-emerald-400'
              }`}
            />
            <span
              className={`text-xs font-extrabold uppercase tracking-wider ${
                isMaterialsView
                  ? 'text-indigo-700 dark:text-indigo-300'
                  : 'text-[#006B3F] dark:text-emerald-400'
              }`}
            >
              {selectedGroup === 'courses'
                ? 'Resources • Courses & Credentials'
                : isMaterialsView
                ? 'Resources • Guides, PDFs & Materials'
                : 'Verified Educational Resources'}
            </span>
          </div>
          <h1 className="editorial-heading-1 text-[#111111] dark:text-slate-100 font-sans">
            {selectedGroup === 'courses'
              ? 'Courses, Certifications & Training'
              : isMaterialsView
              ? 'E-books, Study Guides, Videos & Research'
              : 'Learning Resources & Courses'}
          </h1>
          <p className="editorial-supporting text-slate-600 dark:text-slate-300 mt-1.5 font-sans max-w-3xl leading-relaxed">
            {selectedGroup === 'courses'
              ? 'Discover verified paid and free online courses, certifications, bootcamps, and workshops accessible to learners in Ghana.'
              : isMaterialsView
              ? 'Browse downloadable e-books, PDFs, tutorials, educational videos, research papers, study guides, and learning toolkits.'
              : 'Browse structured courses and credentials alongside e-books, PDFs, study guides, tutorials, research reports, and other educational materials.'}
          </p>
        </div>

        <button
          onClick={() => onNavigate('/submit-content/resource')}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#006B3F] dark:hover:border-emerald-400 text-slate-800 dark:text-slate-100 text-xs font-bold shrink-0 cursor-pointer transition-colors"
        >
          <PlusCircle className="w-4 h-4 text-[#006B3F] dark:text-emerald-400" />
          <span>Submit a Resource</span>
        </button>
      </div>

      {/* Primary Resource Group Tabs (All / Courses / General Materials) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => handleGroupChange('all')}
          className={`flex items-center justify-center gap-2 px-4 py-3 rounded-2xl text-xs sm:text-sm font-bold border transition-all cursor-pointer ${
            selectedGroup === 'all'
              ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 border-slate-900 dark:border-white shadow-xs'
              : 'bg-white dark:bg-[#141B29] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
          }`}
        >
          <Layers className="w-4 h-4 shrink-0" />
          <span>All Resources</span>
        </button>

        <button
          type="button"
          onClick={() => handleGroupChange('courses')}
          className={`flex items-center justify-center gap-2 px-4 py-3 rounded-2xl text-xs sm:text-sm font-bold border transition-all cursor-pointer ${
            selectedGroup === 'courses'
              ? 'bg-[#006B3F] text-white border-[#006B3F] shadow-xs'
              : 'bg-white dark:bg-[#141B29] text-[#006B3F] dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/70 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/30'
          }`}
        >
          <GraduationCap className="w-4 h-4 shrink-0" />
          <span>Explore Courses</span>
        </button>

        <button
          type="button"
          onClick={() => handleGroupChange('materials')}
          className={`flex items-center justify-center gap-2 px-4 py-3 rounded-2xl text-xs sm:text-sm font-bold border transition-all cursor-pointer ${
            selectedGroup === 'materials'
              ? 'bg-indigo-700 text-white border-indigo-700 shadow-xs'
              : 'bg-white dark:bg-[#141B29] text-indigo-700 dark:text-indigo-300 border-indigo-200/80 dark:border-indigo-800/70 hover:bg-indigo-50/70 dark:hover:bg-indigo-950/30'
          }`}
        >
          <FileText className="w-4 h-4 shrink-0" />
          <span>Explore Guides, PDFs &amp; Materials</span>
        </button>
      </div>

      {/* Cost Filter Tabs: Relevant across All & Courses */}
      {!isMaterialsView && (
        <div className="bg-slate-100 dark:bg-slate-800/80 p-1.5 rounded-2xl flex flex-wrap items-center gap-1.5 border border-slate-200/80 dark:border-slate-700">
          <button
            onClick={() => {
              setCostFilter('all');
              setSelectedPricingModel('All');
            }}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              costFilter === 'all'
                ? 'bg-white dark:bg-[#141B29] text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            All ({resources.length})
          </button>

          <button
            onClick={() => setCostFilter('paid')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              costFilter === 'paid'
                ? 'bg-[#006B3F] text-white shadow-xs'
                : 'text-slate-700 dark:text-slate-300 hover:text-[#006B3F] dark:hover:text-emerald-300 hover:bg-white/60 dark:hover:bg-slate-700/50'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            <span>Verified Paid Courses &amp; Certifications</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-md ${
                costFilter === 'paid'
                  ? 'bg-emerald-800 text-white'
                  : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              {paidCount}
            </span>
          </button>

          <button
            onClick={() => {
              setCostFilter('free');
              setSelectedPricingModel('All');
            }}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              costFilter === 'free'
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'text-slate-700 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-300 hover:bg-white/60 dark:hover:bg-slate-700/50'
            }`}
          >
            <span>100% Free Tuition</span>
            <span
              className={`text-[10px] px-1.5 py-0.2 rounded-md ${
                costFilter === 'free'
                  ? 'bg-emerald-900 text-white'
                  : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              Free
            </span>
          </button>
        </div>
      )}

      {/* Trust & Transparency Guarantee Callout (Visible for Paid Courses) */}
      {!isMaterialsView && costFilter === 'paid' && (
        <div className="bg-gradient-to-r from-emerald-950 via-slate-900 to-slate-950 rounded-2xl p-5 text-white border border-emerald-800/40 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-400">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">
                  Opportunity Ghana Paid Course Standards
                </h3>
                <p className="text-xs text-slate-300">
                  Every paid course is verified for authentic provider identity, transparent fee structures, certificate value, and Ghana payment compatibility.
                </p>
              </div>
            </div>
            <span className="text-[11px] font-bold text-[#FCD116] bg-white/10 px-3 py-1 rounded-lg border border-white/10 shrink-0 self-start sm:self-auto">
              Zero Hidden Fees Guaranteed
            </span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-3 border-t border-white/10 text-[11px] text-slate-300">
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Official Global Providers (AWS, Google, PMI, Harvard)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Upfront Prices (USD / GBP / GHS)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Financial Aid &amp; Discount Notes</span>
            </div>
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Accessible to Learners in Ghana</span>
            </div>
          </div>
        </div>
      )}

      {/* Trust & Transparency Guarantee Callout (Visible for Free Courses) */}
      {!isMaterialsView && costFilter === 'free' && (
        <div className="bg-gradient-to-r from-emerald-950 via-teal-950 to-slate-950 rounded-2xl p-5 text-white border border-emerald-800/40 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-400">
                <BookOpen className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">
                  Opportunity Ghana Verified Free Courses Standard
                </h3>
                <p className="text-xs text-slate-300">
                  Every free course is verified against the official provider to guarantee 100% free curriculum access, transparent certificate options, and full accessibility for learners in Ghana.
                </p>
              </div>
            </div>
            <span className="text-[11px] font-bold text-[#FCD116] bg-white/10 px-3 py-1 rounded-lg border border-white/10 shrink-0 self-start sm:self-auto">
              100% Free Tuition Verified
            </span>
          </div>
        </div>
      )}

      {/* Resource Type Filter Chips */}
      <div className="flex flex-wrap items-center gap-2">
        {visibleTypeChips.map((type) => (
          <button
            key={type.id}
            onClick={() => setSelectedType(type.id)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              selectedType === type.id
                ? type.group === 'materials'
                  ? 'bg-indigo-700 text-white shadow-2xs'
                  : 'bg-slate-900 dark:bg-emerald-600 text-white shadow-2xs'
                : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            {type.label}
          </button>
        ))}

        {!isMaterialsView && costFilter === 'paid' && (
          <div className="flex items-center gap-2 ml-0 sm:ml-4">
            <span className="text-xs text-slate-400 font-medium">Model:</span>
            <select
              value={selectedPricingModel}
              onChange={(e) => setSelectedPricingModel(e.target.value)}
              className="px-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            >
              {pricingModels.map((pm) => (
                <option key={pm.id} value={pm.id} className="dark:bg-slate-900 dark:text-slate-100">
                  {pm.label}
                </option>
              ))}
            </select>
          </div>
        )}

        {!isMaterialsView && (
          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={() => setOnlyCert(!onlyCert)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border cursor-pointer ${
                onlyCert
                  ? 'bg-indigo-600 dark:bg-indigo-500 text-white border-indigo-600 dark:border-indigo-500'
                  : 'bg-white dark:bg-slate-800 text-indigo-800 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/60 hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
              }`}
            >
              <Award className="w-3.5 h-3.5 inline mr-1" />
              Certificate Included
            </button>
          </div>
        )}
      </div>

      {/* Search Input and Category Selector */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="md:col-span-2">
          <input
            type="text"
            placeholder={
              isMaterialsView
                ? 'Search e-books, PDFs, study guides, tutorials, or research reports...'
                : 'Search courses, certifications, e-books, study guides, or skills...'
            }
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full px-4 py-2.5 bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 rounded-2xl text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
          />
        </div>
        <div>
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="w-full px-4 py-2.5 bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 rounded-2xl text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 cursor-pointer"
          >
            <option value="All" className="dark:bg-slate-900 dark:text-slate-100">
              All Subject Categories
            </option>
            {RESOURCE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat} className="dark:bg-slate-900 dark:text-slate-100">
                {cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Results Count Summary */}
      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800 pb-2">
        <span>
          Showing <strong className="text-slate-800 dark:text-slate-200">{resources.length}</strong>{' '}
          {selectedGroup === 'courses'
            ? 'courses & credentials'
            : isMaterialsView
            ? 'educational materials & guides'
            : 'learning resources'}
        </span>
        {(selectedGroup !== 'all' ||
          selectedType !== 'All' ||
          selectedCategory !== 'All' ||
          searchTerm ||
          costFilter !== 'all' ||
          selectedPricingModel !== 'All' ||
          onlyCert) && (
          <button
            onClick={() => {
              setSelectedGroup('all');
              setSelectedType('All');
              setSelectedCategory('All');
              setSearchTerm('');
              setCostFilter('all');
              setSelectedPricingModel('All');
              setOnlyCert(false);
            }}
            className="text-emerald-700 dark:text-emerald-400 hover:underline font-semibold cursor-pointer"
          >
            Clear all filters
          </button>
        )}
      </div>

      {/* Grid */}
      {loading ? (
        <LoadingState message="Loading verified resources..." />
      ) : resources.length > 0 ? (
        <div className="grid grid-cols-2 min-[431px]:grid-cols-3 md:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-2.5 md:gap-5">
          {resources.map((resource) => (
            <ResourceCard
              key={resource.id}
              resource={resource}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          title={
            isMaterialsView
              ? 'No educational materials match this filter yet'
              : 'No resources match your search'
          }
          description={
            isMaterialsView
              ? 'Try clearing filters, explore our Courses tab, or contribute an e-book, PDF, study guide, video, or research report.'
              : 'Try adjusting your keyword or clearing the filters to view all verified resources.'
          }
          actionText={isMaterialsView ? 'Explore All Resources' : 'Reset All Filters'}
          onAction={() => {
            setSelectedGroup('all');
            setSelectedType('All');
            setSelectedCategory('All');
            setSearchTerm('');
            setCostFilter('all');
            setSelectedPricingModel('All');
            setOnlyCert(false);
          }}
        />
      )}
    </div>
  );
};
