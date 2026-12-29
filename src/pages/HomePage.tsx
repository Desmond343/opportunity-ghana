import React, { useEffect, useState, useRef } from 'react';
import heroTrainingImage from '../assets/images/ghana_internship_training_1793142343043.jpg';
import { Opportunity, Resource, SuccessStory, Skill } from '../types/database';
import { OpportunitiesService } from '../services/opportunitiesService';
import { ResourcesService } from '../services/resourcesService';
import { SkillsService } from '../services/skillsService';
import { SuccessStoriesService } from '../services/successStoriesService';
import { AlertSubscriptionsService } from '../services/alertSubscriptionsService';
import { useAuth } from '../services/authContext';
import { buildAuthRedirectPath, savePendingAuthRedirect } from '../utils/authRedirect';
import { OpportunityCategorySection } from '../components/home/OpportunityCategorySection';
import { TailoredJourneysCarousel } from '../components/home/TailoredJourneysCarousel';
import {
  RevealOnScroll,
  AnimatedStatNumber,
  LiveHighlightsTicker
} from '../components/home/HomeMotion';
import { OpportunityCard } from '../components/cards/OpportunityCard';
import { ResourceCard } from '../components/cards/ResourceCard';
import { SkillCard } from '../components/cards/SkillCard';
import { OpportunitySkeleton } from '../components/common/CommonUI';
import { GHANA_REGIONS, OPPORTUNITY_CATEGORIES } from '../data/categories';
import { isCourseLikeResourceType } from '../utils/resourceTypeSchema';
import { ChristmasLightsBar } from '../components/seasonal/ChristmasLightsBar';
import { ChristmasGreetingBanner } from '../components/seasonal/ChristmasGreetingBanner';
import { ChristmasHeroDecor } from '../components/seasonal/ChristmasHeroDecor';
import {
  GraduationCap,
  Compass,
  BookOpen,
  ArrowRight,
  Sparkles,
  TrendingUp,
  ShieldCheck,
  Award,
  Search,
  MapPin,
  X,
  PlusCircle,
  Clock,
  Briefcase,
  Bookmark,
  ExternalLink,
  Share2,
  Layers,
  ChevronDown,
  ChevronUp
} from 'lucide-react';

interface HomePageProps {
  onNavigate: (path: string) => void;
}

const MOBILE_MEDIA_QUERY = '(max-width: 767px)';

function getInitialIsMobile(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia(MOBILE_MEDIA_QUERY).matches;
}

export const HomePage: React.FC<HomePageProps> = ({ onNavigate }) => {
  const [isMobile, setIsMobile] = useState<boolean>(getInitialIsMobile);
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const mobileExploreAnchorRef = useRef<HTMLDivElement | null>(null);
  const [featuredOpps, setFeaturedOpps] = useState<Opportunity[]>([]);
  const [closingSoon, setClosingSoon] = useState<Opportunity[]>([]);
  const [newlyAdded, setNewlyAdded] = useState<Opportunity[]>([]);
  const [scholarshipFundingOpps, setScholarshipFundingOpps] = useState<Opportunity[]>([]);
  const [jobsInternshipOpps, setJobsInternshipOpps] = useState<Opportunity[]>([]);
  const [freeCourses, setFreeCourses] = useState<Resource[]>([]);
  const [generalMaterials, setGeneralMaterials] = useState<Resource[]>([]);
  const [featuredSkills, setFeaturedSkills] = useState<Skill[]>([]);
  const [publishedStories, setPublishedStories] = useState<SuccessStory[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [resourceCount, setResourceCount] = useState(0);
  const [skillsCount, setSkillsCount] = useState(() =>
    SkillsService.getAll({ status: 'published' }).length
  );
  const [loading, setLoading] = useState(true);

  // Search input state in Hero
  const [searchTerm, setSearchTerm] = useState('');
  const [searchLocation, setSearchLocation] = useState('All Regions');
  const [selectedCategory, setSelectedCategory] = useState('All');

  const { currentUser } = useAuth();
  const [alertEmail, setAlertEmail] = useState('');
  const [alertSuccess, setAlertSuccess] = useState(false);
  const [alertSuccessMessage, setAlertSuccessMessage] = useState('');
  const [alertErrorMessage, setAlertErrorMessage] = useState('');
  const [alertLoading, setAlertLoading] = useState(false);
  const alertTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (alertTimerRef.current) clearTimeout(alertTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia(MOBILE_MEDIA_QUERY);
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const showExtendedSections = !isMobile || mobileExpanded;

  const handleToggleMobileCollapse = () => {
    setMobileExpanded(false);
    requestAnimationFrame(() => {
      mobileExploreAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        const [featured, closing, recent, allPublished, allResources, stories, liveSkills] =
          await Promise.all([
            OpportunitiesService.getFeatured(6),
            OpportunitiesService.getClosingSoon(4),
            OpportunitiesService.getNewlyAdded(6),
            OpportunitiesService.getPublishedOpportunities(),
            ResourcesService.getAll(),
            SuccessStoriesService.getPublishedStories(3),
            SkillsService.fetchSkills({ status: 'published' }).catch(() =>
              SkillsService.getAll({ status: 'published' })
            )
          ]);

        setFeaturedOpps(featured);
        setClosingSoon(closing);
        setNewlyAdded(recent);
        setTotalCount(allPublished.length);

        const scholarshipsAndFunding = allPublished
          .filter((o) =>
            ['Scholarships', 'Grants', 'Fellowships', 'Study Abroad'].includes(o.category)
          )
          .slice(0, 3);
        const jobsAndInternships = allPublished
          .filter((o) =>
            ['Jobs', 'Internships', 'Graduate Programmes'].includes(o.category)
          )
          .slice(0, 3);

        setScholarshipFundingOpps(scholarshipsAndFunding);
        setJobsInternshipOpps(jobsAndInternships);

        setResourceCount(allResources.length);
        const courseItems = allResources.filter((r) => isCourseLikeResourceType(r.resourceType));
        const freeCourseItems = courseItems.filter((r) => r.isFree);
        setFreeCourses((freeCourseItems.length > 0 ? freeCourseItems : courseItems).slice(0, 3));
        setGeneralMaterials(
          allResources.filter((r) => !isCourseLikeResourceType(r.resourceType)).slice(0, 3)
        );

        setSkillsCount(liveSkills.length);
        const veryHigh = liveSkills.filter((s) => s.demandLevel === 'Very High');
        setFeaturedSkills((veryHigh.length >= 3 ? veryHigh : liveSkills).slice(0, 3));

        setPublishedStories(stories);
      } catch (err) {
        console.error('Failed to load homepage data', err);
      } finally {
        setLoading(false);
      }
    }
    loadData();

    const handleUpdate = () => {
      loadData();
    };

    const handleStoriesUpdate = () => {
      SuccessStoriesService.getPublishedStories(3)
        .then(setPublishedStories)
        .catch(() => {});
    };

    window.addEventListener('opportunities-changed', handleUpdate);
    window.addEventListener('skills-changed', handleUpdate);
    window.addEventListener('success-stories-changed', handleStoriesUpdate);
    return () => {
      window.removeEventListener('opportunities-changed', handleUpdate);
      window.removeEventListener('skills-changed', handleUpdate);
      window.removeEventListener('success-stories-changed', handleStoriesUpdate);
    };
  }, []);

  const handleSubmitOpportunityClick = () => {
    if (!currentUser) {
      savePendingAuthRedirect('/submit-content');
      onNavigate(buildAuthRedirectPath('login', '/submit-content'));
      return;
    }
    onNavigate('/submit-content');
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (searchTerm.trim()) params.set('search', searchTerm.trim());
    if (searchLocation && searchLocation !== 'All Regions' && searchLocation !== 'All Ghana') {
      params.set('region', searchLocation);
    }
    if (selectedCategory && selectedCategory !== 'All') {
      params.set('category', selectedCategory);
    }
    onNavigate(`/opportunities?${params.toString()}`);
  };

  const handleAlertSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (alertLoading) return;

    const cleanEmail = alertEmail.trim();
    if (!cleanEmail) {
      setAlertErrorMessage('Please enter a valid email address.');
      return;
    }

    setAlertLoading(true);
    setAlertErrorMessage('');
    if (alertTimerRef.current) clearTimeout(alertTimerRef.current);

    try {
      const res = await AlertSubscriptionsService.subscribe({
        email: cleanEmail,
        source: 'Homepage Daily Alerts',
        frequency: 'daily',
        userId: currentUser?.id,
        consentGiven: true
      });
      setAlertSuccess(true);
      setAlertSuccessMessage(
        res.message ||
          'Your subscription has been saved successfully! You will receive opportunity alerts based on your selected preferences.'
      );
      setAlertEmail('');
      alertTimerRef.current = setTimeout(() => setAlertSuccess(false), 10000);
    } catch (err: any) {
      setAlertErrorMessage(err?.message || 'Failed to register alert email. Please try again.');
    } finally {
      setAlertLoading(false);
    }
  };

  // Build unique ticker items from real loaded listings
  const tickerItems = (() => {
    const seen = new Set<string>();
    const combined: Opportunity[] = [];
    for (const item of [...closingSoon, ...featuredOpps, ...newlyAdded]) {
      if (!item || !item.id || seen.has(item.id)) continue;
      seen.add(item.id);
      combined.push(item);
      if (combined.length >= 10) break;
    }
    return combined;
  })();

  // Show newlyAdded entries that aren't already in featuredOpps when enough remain
  const latestUniqueOpps = (() => {
    const featuredIds = new Set(featuredOpps.map((o) => o.id));
    const filtered = newlyAdded.filter((o) => !featuredIds.has(o.id));
    return (filtered.length >= 3 ? filtered : newlyAdded).slice(0, 3);
  })();

  const platformMetrics = [
    {
      label: 'Verified Opportunities',
      value: totalCount,
      suffix: '',
      description: 'Active scholarships, jobs, internships, grants, and programmes open to Ghanaians.',
      icon: ShieldCheck,
      onClick: () => onNavigate('/opportunities')
    },
    {
      label: 'Opportunity Categories',
      value: OPPORTUNITY_CATEGORIES.length,
      suffix: '',
      description: 'Structured pathways spanning funding, admissions, careers, fellowships, and startups.',
      icon: Layers,
      onClick: () => onNavigate('/categories')
    },
    {
      label: 'Learning Resources',
      value: resourceCount,
      suffix: '',
      description: 'Curated courses, certifications, and study resources from trusted global providers.',
      icon: BookOpen,
      onClick: () => onNavigate('/resources')
    },
    {
      label: 'High-Demand Skills',
      value: skillsCount,
      suffix: '',
      description: 'Practical career tracks aligned with Ghana’s evolving job and enterprise market.',
      icon: TrendingUp,
      onClick: () => onNavigate('/skills')
    }
  ];

  const howItWorksSteps = [
    {
      step: '01',
      title: 'Discover Verified Listings',
      description:
        'Search scholarships, jobs, internships, grants, and learning resources sourced directly from official institutions.',
      icon: Search
    },
    {
      step: '02',
      title: 'Save & Track Deadlines',
      description:
        'Bookmark promising listings, monitor closing-soon windows, and receive free deadline alerts straight to your inbox.',
      icon: Bookmark
    },
    {
      step: '03',
      title: 'Apply Directly',
      description:
        'Follow verified links straight to official employer, university, embassy, or foundation portals with zero platform fees.',
      icon: ExternalLink
    },
    {
      step: '04',
      title: 'Share With Ghana',
      description:
        'Know a genuine opportunity or free learning guide? Submit it for review to help students and professionals nationwide.',
      icon: Share2
    }
  ];

  return (
    <div className="flex flex-col gap-12 sm:gap-18 lg:gap-22 [&>*]:w-full pb-12 md:pb-24 stage-ambient-surface">
      {/* Top Seasonal Ribbon + Live Ticker + Hero Wrapper */}
      <div className="w-full">
        <ChristmasLightsBar />
        <ChristmasGreetingBanner />
        {!loading && !isMobile && tickerItems.length > 0 && (
          <LiveHighlightsTicker opportunities={tickerItems} onNavigate={onNavigate} />
        )}

        {/* ==================================================
            1. REDESIGNED HERO SECTION (Desktop, Tablet & Mobile)
               Strictly preserves Opportunity Ghana's brand palette:
               #006B3F, #10B981, #34D399, #FCD116, #CE1126
           ================================================== */}
        <section className="relative overflow-hidden bg-gradient-to-b from-[#F4FAF6] via-[#F8FCFA] to-[#F8FAFC] dark:from-[#0B0F17] dark:via-[#0D151B] dark:to-[#0F141F] pt-8 sm:pt-12 lg:pt-16 pb-10 sm:pb-14 lg:pb-20 border-b border-slate-200/80 dark:border-slate-800/80 transition-colors">
          {/* Top Ghanaian brand accent hairline */}
          <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-[#006B3F] via-[#FCD116] to-[#006B3F] opacity-85" />

          {/* Subtle dot-grid texture */}
          <div className="absolute inset-0 og-hero-grid-texture opacity-65 dark:opacity-50 pointer-events-none" />

          {/* Animated brand-coloured ambient radial auras */}
          <div className="og-hero-aura-a absolute -top-28 left-1/4 w-[420px] sm:w-[620px] h-[420px] sm:h-[620px] rounded-full bg-[radial-gradient(circle,rgba(0,107,63,0.14)_0%,rgba(16,185,129,0.06)_45%,transparent_72%)] dark:bg-[radial-gradient(circle,rgba(16,185,129,0.22)_0%,rgba(0,107,63,0.12)_45%,transparent_72%)] blur-3xl pointer-events-none" />
          <div className="og-hero-aura-b absolute top-16 -right-24 w-[360px] sm:w-[520px] h-[360px] sm:h-[520px] rounded-full bg-[radial-gradient(circle,rgba(252,209,22,0.14)_0%,rgba(0,107,63,0.05)_48%,transparent_74%)] dark:bg-[radial-gradient(circle,rgba(252,209,22,0.14)_0%,rgba(16,185,129,0.08)_48%,transparent_74%)] blur-3xl pointer-events-none" />
          <div className="hidden lg:block absolute -bottom-24 left-12 w-[380px] h-[380px] rounded-full bg-[radial-gradient(circle,rgba(0,107,63,0.1)_0%,transparent_70%)] dark:bg-[radial-gradient(circle,rgba(52,211,153,0.12)_0%,transparent_70%)] blur-3xl pointer-events-none" />

          {/* Subtle floating decorative brand micro-dots */}
          <span className="og-ambient-dot hidden sm:block absolute top-20 left-[10%] w-2 h-2 rounded-full bg-[#006B3F]/35 dark:bg-emerald-400/50 pointer-events-none" />
          <span
            className="og-ambient-dot hidden sm:block absolute top-36 right-[14%] w-1.5 h-1.5 rounded-full bg-[#FCD116]/75 pointer-events-none"
            style={{ animationDelay: '1.8s' }}
          />
          <span
            className="og-ambient-dot hidden md:block absolute bottom-28 left-[42%] w-1.5 h-1.5 rounded-full bg-emerald-500/40 pointer-events-none"
            style={{ animationDelay: '3.2s' }}
          />
          <span
            className="og-ambient-dot hidden lg:block absolute top-1/2 left-[6%] w-1 h-1 rounded-full bg-[#FCD116]/60 pointer-events-none"
            style={{ animationDelay: '2.4s' }}
          />

          <ChristmasHeroDecor />

          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              {/* HERO LEFT COLUMN: Headline, Copy & Dual CTAs */}
              <div className="lg:col-span-7 space-y-5 sm:space-y-6 text-left">
                {/* Clean Editorial Eyebrow */}
                <div className="og-hero-stagger-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] sm:text-xs font-bold uppercase tracking-[0.14em] text-[#006B3F] dark:text-[#FCD116]">
                  <span>Empowering Ghanaian Talent</span>
                  {totalCount > 0 && (
                    <>
                      <span className="text-slate-300 dark:text-slate-600">•</span>
                      <span className="text-slate-700 dark:text-emerald-300 tabular-nums tracking-[0.06em]">
                        {totalCount.toLocaleString()} Verified Listings
                      </span>
                    </>
                  )}
                </div>

                {/* Bold Modern Editorial Headline */}
                <h1 className="og-hero-stagger-2 hero-headline text-[34px] sm:text-5xl lg:text-[56px] xl:text-[64px] font-extrabold text-slate-900 dark:text-white leading-[1.06] text-balance">
                  <span className="block animated-gradient-text-1">Discover opportunities.</span>
                  <span className="block animated-gradient-text-2 mt-1">Build your skills.</span>
                  <span className="block animated-gradient-text-3 mt-1">Shape your future.</span>
                </h1>

                {/* Concise Supporting Description */}
                <p className="og-hero-stagger-3 text-sm sm:text-base lg:text-lg text-slate-600 dark:text-slate-300 max-w-xl leading-relaxed">
                  Your trusted platform for verified scholarships, jobs, internships, grants, free courses, and career pathways across Ghana and worldwide.
                </p>

                {/* Primary & Secondary Calls to Action */}
                <div className="og-hero-stagger-4 pt-1 mb-0 lg:mb-6 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigate('/opportunities')}
                    className="group px-6 sm:px-7 py-3.5 rounded-2xl bg-[#006B3F] hover:bg-[#005530] text-white text-sm sm:text-[15px] font-bold transition-all duration-200 shadow-[0_8px_24px_rgba(0,107,63,0.28)] hover:shadow-[0_12px_30px_rgba(0,107,63,0.38)] hover:-translate-y-0.5 cursor-pointer flex items-center justify-center gap-2 min-h-[48px]"
                  >
                    <span>Explore Opportunities</span>
                    <ArrowRight className="w-4 h-4 text-[#FCD116] group-hover:translate-x-1 transition-transform" />
                  </button>

                  <button
                    type="button"
                    onClick={handleSubmitOpportunityClick}
                    className="px-6 py-3.5 rounded-2xl bg-white/90 dark:bg-[#141B29]/90 hover:bg-emerald-50/80 dark:hover:bg-[#1A2234] border border-slate-300 dark:border-emerald-500/40 hover:border-[#006B3F] dark:hover:border-[#FCD116]/60 text-slate-900 dark:text-white text-sm sm:text-[15px] font-semibold transition-all duration-200 shadow-xs hover:shadow-md hover:-translate-y-0.5 cursor-pointer flex items-center justify-center gap-2 min-h-[48px]"
                  >
                    <PlusCircle className="w-4 h-4 text-[#006B3F] dark:text-[#FCD116]" />
                    <span>Submit an Opportunity</span>
                  </button>
                </div>

                {/* Clean Micro-Trust Indicators */}
                <div className="hidden lg:flex og-hero-stagger-4 pt-4 sm:pt-5 flex-wrap items-center gap-x-6 gap-y-2.5 text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 border-t border-slate-200/80 dark:border-slate-800/80">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#006B3F] dark:text-emerald-400 shrink-0" />
                    <span className="font-medium">Verified Official Sources</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#FCD116] shrink-0" />
                    <span className="font-medium">All 16 Regions &amp; Global</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Award className="w-4 h-4 text-[#006B3F] dark:text-emerald-400 shrink-0" />
                    <span className="font-medium">Zero Application Fees Policy</span>
                  </div>
                </div>
              </div>

              {/* HERO RIGHT COLUMN: Editorial Visual Composition (Desktop & Large Tablet) */}
              <div className="hidden lg:block lg:col-span-5 relative">
                {/* Brand-tinted ambient glow frame */}
                <div className="absolute -inset-4 bg-gradient-to-tr from-[#006B3F]/22 via-emerald-400/12 to-[#FCD116]/16 rounded-[32px] blur-2xl opacity-85 pointer-events-none" />

                <div className="relative rounded-3xl overflow-hidden shadow-[0_24px_60px_rgba(15,23,42,0.18)] dark:shadow-[0_28px_64px_rgba(0,0,0,0.6)] border border-slate-200/90 dark:border-emerald-500/25 bg-white dark:bg-[#141B29] group">
                  <div className="aspect-[4/3] relative overflow-hidden bg-slate-100 dark:bg-slate-900">
                    <img
                      src={heroTrainingImage || '/images/ghana_internship_training_1793142343043.jpg'}
                      onError={(e) => {
                        const target = e.currentTarget;
                        if (!target.dataset.triedPublic) {
                          target.dataset.triedPublic = 'true';
                          target.src = '/images/ghana_internship_training_1793142343043.jpg';
                        } else if (!target.dataset.triedAlias) {
                          target.dataset.triedAlias = 'true';
                          target.src = '/images/ghana_internship_training.jpg';
                        } else if (!target.dataset.triedFallback) {
                          target.dataset.triedFallback = 'true';
                          target.src = '/images/ghana_hero_professionals.jpg';
                        }
                      }}
                      alt="Young Ghanaian university students and professionals collaborating with laptops and learning digital skills"
                      className="w-full h-full object-cover object-center transform group-hover:scale-103 transition-transform duration-700 ease-out"
                      loading="eager"
                      decoding="async"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-slate-950/15 to-transparent pointer-events-none" />

                    {/* Subtle Ghana flag accent bar along frame bottom */}
                    <div className="absolute bottom-0 inset-x-0 h-1 bg-gradient-to-r from-[#CE1126] via-[#FCD116] to-[#006B3F] opacity-90" />
                  </div>
                </div>

                {/* Floating Panel 1: Top Right */}
                <div className="absolute -top-4 -right-4 bg-white/95 dark:bg-[#141B29]/95 backdrop-blur-xl rounded-2xl p-3.5 border border-slate-200/85 dark:border-emerald-500/30 shadow-xl max-w-[225px] animate-float-gentle">
                  <div className="flex items-start gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-200/60 dark:border-emerald-700/50 text-[#006B3F] dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Live Directory
                      </p>
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        Verified Opportunities
                      </p>
                      <p className="text-[11px] text-[#006B3F] dark:text-emerald-300 font-semibold tabular-nums">
                        {totalCount > 0 ? `${totalCount.toLocaleString()} Open Listings` : 'Official Portals Only'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Floating Panel 2: Bottom Left */}
                <div className="absolute -bottom-4 -left-4 bg-white/95 dark:bg-[#141B29]/95 backdrop-blur-xl rounded-2xl p-3.5 border border-slate-200/85 dark:border-[#FCD116]/30 shadow-xl max-w-[230px] animate-float-slow">
                  <div className="flex items-start gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/70 border border-amber-200/60 dark:border-amber-700/50 text-amber-700 dark:text-[#FCD116] flex items-center justify-center shrink-0">
                      <GraduationCap className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Global Access
                      </p>
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        Scholarships &amp; Grants
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        Ghana, Africa &amp; Worldwide
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* ==================================================
                PROMINENT HERO SEARCH BAR (Desktop, Tablet & Mobile)
               ================================================== */}
            <div className="hidden lg:block mt-8 sm:mt-11 lg:mt-14 max-w-5xl mx-auto">
              <form
                onSubmit={handleSearchSubmit}
                className="bg-white/95 dark:bg-[#141B29]/95 backdrop-blur-xl rounded-2xl p-2 sm:p-2.5 shadow-[0_14px_40px_rgba(15,23,42,0.09)] dark:shadow-[0_18px_46px_rgba(0,0,0,0.48)] border border-slate-200/90 dark:border-slate-700/80 focus-within:border-[#006B3F]/60 dark:focus-within:border-emerald-400/60 flex flex-col md:flex-row items-stretch md:items-center gap-2 transition-colors"
              >
                {/* Keyword Search Field */}
                <div className="relative flex-1 flex items-center pl-3">
                  <Search className="w-4 h-4 text-[#006B3F] dark:text-emerald-400 shrink-0" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Search scholarships, jobs, internships, grants..."
                    aria-label="Search opportunities by keyword"
                    className="w-full pl-2.5 pr-8 py-3 text-sm text-slate-900 dark:text-slate-100 bg-transparent placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
                  />
                  {searchTerm && (
                    <button
                      type="button"
                      onClick={() => setSearchTerm('')}
                      aria-label="Clear search query"
                      className="absolute right-2 p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-md cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Location Selector */}
                <div className="w-full md:w-48 border-t md:border-t-0 md:border-l border-slate-200 dark:border-slate-700/80 pt-1.5 md:pt-0 md:pl-3 px-2 md:px-0 flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
                  <select
                    value={searchLocation}
                    onChange={(e) => setSearchLocation(e.target.value)}
                    aria-label="Filter by region or remote"
                    className="w-full bg-transparent text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 py-2.5 focus:outline-none cursor-pointer"
                  >
                    <option value="All Regions" className="dark:bg-slate-900 dark:text-slate-100">
                      All Locations
                    </option>
                    <option value="Remote" className="dark:bg-slate-900 dark:text-slate-100">
                      Remote / Online
                    </option>
                    {GHANA_REGIONS.map((reg) => (
                      <option key={reg} value={reg} className="dark:bg-slate-900 dark:text-slate-100">
                        {reg}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Category Selector */}
                <div className="w-full md:w-48 border-t md:border-t-0 md:border-l border-slate-200 dark:border-slate-700/80 pt-1.5 md:pt-0 md:pl-3 px-2 md:px-0 flex items-center gap-2">
                  <select
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value)}
                    aria-label="Filter by opportunity category"
                    className="w-full bg-transparent text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 py-2.5 focus:outline-none cursor-pointer"
                  >
                    <option value="All" className="dark:bg-slate-900 dark:text-slate-100">
                      All Categories
                    </option>
                    {OPPORTUNITY_CATEGORIES.map((cat) => (
                      <option key={cat.id} value={cat.id} className="dark:bg-slate-900 dark:text-slate-100">
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Submit Button */}
                <button
                  type="submit"
                  className="w-full md:w-auto px-7 py-3 rounded-xl bg-[#006B3F] hover:bg-[#005530] text-white text-sm font-bold transition-all shadow-sm hover:shadow-md shrink-0 cursor-pointer flex items-center justify-center gap-2 min-h-[46px]"
                >
                  <span>Search</span>
                  <ArrowRight className="w-4 h-4 text-[#FCD116]" />
                </button>
              </form>
            </div>
          </div>
        </section>
      </div>

      {/* ==================================================
          2. REAL-DATA 4-COLUMN PLATFORM METRICS ROW
             Inspired by reference video's sleek card strip,
             strictly showing live counts from services.
         ================================================== */}
      <RevealOnScroll className="hidden lg:block max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-4 sm:-mt-8">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
          {platformMetrics.map((metric) => {
            const Icon = metric.icon;
            return (
              <button
                key={metric.label}
                type="button"
                onClick={metric.onClick}
                className="og-stat-card group rounded-2xl p-4 sm:p-6 text-left flex flex-col justify-between gap-3 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#006B3F] dark:focus-visible:ring-emerald-400"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200/60 dark:border-emerald-800/50 text-[#006B3F] dark:text-[#FCD116] flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 group-hover:text-[#006B3F] dark:group-hover:text-emerald-400 group-hover:translate-x-0.5 transition-all shrink-0" />
                </div>

                <div>
                  <p className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-white leading-none tabular-nums">
                    {loading && metric.value === 0 ? (
                      '—'
                    ) : (
                      <AnimatedStatNumber value={metric.value} suffix={metric.suffix} />
                    )}
                  </p>
                  <p className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 mt-2">
                    {metric.label}
                  </p>
                  <p className="hidden sm:block text-xs text-slate-500 dark:text-slate-400 leading-relaxed mt-1.5">
                    {metric.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </RevealOnScroll>

      {/* ==================================================
          3. OPPORTUNITY CATEGORY SECTION (Desktop & Mobile)
         ================================================== */}
      <RevealOnScroll className="hidden lg:block">
        <OpportunityCategorySection onNavigate={onNavigate} />
      </RevealOnScroll>

      {/* ==================================================
          4. TAILORED JOURNEYS (Desktop & Tablet in original slot;
             on mobile it reveals cleanly below Explore More when expanded)
         ================================================== */}
      {!isMobile && (
        <RevealOnScroll>
          <TailoredJourneysCarousel onNavigate={onNavigate} />
        </RevealOnScroll>
      )}

      {/* ==================================================
          5. FEATURED OPPORTUNITIES
         ================================================== */}
      <RevealOnScroll className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-4 sm:space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-slate-200/90 dark:border-slate-800/90 pb-3 sm:pb-4">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#006B3F] dark:text-[#FCD116]">
              Editor’s Selection
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#111111] dark:text-white tracking-tight mt-0.5">
              Featured Opportunities
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              Handpicked, verified notices actively open for application.
            </p>
          </div>
          <button
            onClick={() => onNavigate('/opportunities')}
            className="text-xs sm:text-sm font-bold text-[#006B3F] dark:text-emerald-400 hover:text-[#005530] dark:hover:text-[#FCD116] flex items-center gap-1.5 self-start sm:self-auto cursor-pointer group transition-colors"
          >
            <span>View all opportunities</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </button>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 min-[431px]:grid-cols-3 md:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4 md:gap-6">
            {[1, 2, 3].map((n) => (
              <OpportunitySkeleton key={n} />
            ))}
          </div>
        ) : featuredOpps.length > 0 ? (
          <div className="grid grid-cols-2 min-[431px]:grid-cols-3 md:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4 md:gap-6">
            {featuredOpps.map((opp) => (
              <OpportunityCard
                key={opp.id}
                opportunity={opp}
                onNavigate={onNavigate}
                featured={true}
              />
            ))}
          </div>
        ) : (
          <div className="og-brand-card rounded-3xl p-10 text-center space-y-3">
            <Compass className="w-10 h-10 text-[#006B3F] dark:text-emerald-400 mx-auto" />
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              No Opportunities Available Yet
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
              Check back soon for new opportunities or set free alerts to be notified immediately.
            </p>
            <button
              onClick={() => onNavigate('/alerts')}
              className="mt-2 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#006B3F] text-white text-xs font-bold transition-all shadow-xs cursor-pointer"
            >
              Set Opportunity Alerts
            </button>
          </div>
        )}
      </RevealOnScroll>

      {/* ==================================================
          6. LATEST OPPORTUNITIES (Recently Added)
         ================================================== */}
      {latestUniqueOpps.length > 0 && (
        <RevealOnScroll className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-4 sm:space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-slate-200/90 dark:border-slate-800/90 pb-3 sm:pb-4">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#006B3F] dark:text-emerald-400">
                Freshly Added
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#111111] dark:text-white tracking-tight mt-0.5">
                Latest Opportunities
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                Recently published verified openings from Ghana and around the world.
              </p>
            </div>
            <button
              onClick={() => onNavigate('/opportunities')}
              className="text-xs sm:text-sm font-bold text-[#006B3F] dark:text-emerald-400 hover:text-[#005530] dark:hover:text-[#FCD116] flex items-center gap-1.5 self-start sm:self-auto cursor-pointer group transition-colors"
            >
              <span>Browse newest listings</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>
          </div>

          <div className="grid grid-cols-2 min-[431px]:grid-cols-3 md:grid-cols-3 gap-2.5 sm:gap-4 md:gap-6">
            {latestUniqueOpps.map((opp) => (
              <OpportunityCard key={opp.id} opportunity={opp} onNavigate={onNavigate} />
            ))}
          </div>
        </RevealOnScroll>
      )}

      {/* Mobile-only discreet progressive disclosure control (< 768px) */}
      {isMobile && (
        <div
          ref={mobileExploreAnchorRef}
          className="md:hidden max-w-7xl mx-auto px-4"
        >
          <div className="og-brand-card rounded-2xl p-4 sm:p-5 text-center space-y-3 border border-emerald-200/70 dark:border-emerald-500/25">
            <div className="space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#006B3F] dark:text-[#FCD116]">
                More to Discover
              </span>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {mobileExpanded
                  ? 'Showing all homepage highlights, stories, resources, and guides.'
                  : 'Closing soon deadlines, tailored pathways, scholarships, jobs, resources, skills & stories.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <button
                type="button"
                onClick={() => onNavigate('/opportunities?category=Scholarships')}
                className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/70 text-[#006B3F] dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60 cursor-pointer"
              >
                Scholarships
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/opportunities?category=Jobs')}
                className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/70 text-[#006B3F] dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60 cursor-pointer"
              >
                Jobs
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/resources')}
                className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/70 text-[#006B3F] dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60 cursor-pointer"
              >
                Resources
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/skills')}
                className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/70 text-[#006B3F] dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60 cursor-pointer"
              >
                Skills
              </button>
            </div>

            <button
              type="button"
              aria-expanded={mobileExpanded}
              aria-controls="mobile-extended-sections"
              onClick={() =>
                mobileExpanded ? handleToggleMobileCollapse() : setMobileExpanded(true)
              }
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#006B3F] hover:bg-[#005530] text-white text-sm font-bold shadow-xs transition-colors cursor-pointer min-h-[44px]"
            >
              <span>{mobileExpanded ? 'Show Less' : 'Explore More Sections'}</span>
              {mobileExpanded ? (
                <ChevronUp className="w-4 h-4 text-[#FCD116]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#FCD116]" />
              )}
            </button>
          </div>
        </div>
      )}

      {/* On mobile when expanded, reveal Tailored Journeys below Explore More (never duplicated) */}
      {isMobile && mobileExpanded && (
        <div id="mobile-extended-sections">
          <RevealOnScroll>
            <TailoredJourneysCarousel onNavigate={onNavigate} />
          </RevealOnScroll>
        </div>
      )}

      {/* ==================================================
          7. CLOSING SOON (URGENT DEADLINES)
         ================================================== */}
      {showExtendedSections && closingSoon.length > 0 && (
        <RevealOnScroll className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-4 sm:space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-slate-200/90 dark:border-slate-800/90 pb-3 sm:pb-4">
            <div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#CE1126] dark:text-rose-400">
                <Clock className="w-3.5 h-3.5" />
                <span>Action Required</span>
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#111111] dark:text-white tracking-tight mt-0.5">
                Closing Soon
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                Verified application windows closing in the near future.
              </p>
            </div>
            <button
              onClick={() => onNavigate('/opportunities')}
              className="text-xs sm:text-sm font-bold text-[#CE1126] dark:text-rose-400 hover:underline flex items-center gap-1.5 self-start sm:self-auto cursor-pointer group"
            >
              <span>View all urgent deadlines</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>
          </div>

          <div className="grid grid-cols-2 min-[431px]:grid-cols-3 md:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 md:gap-5">
            {closingSoon.map((opp) => (
              <OpportunityCard key={opp.id} opportunity={opp} onNavigate={onNavigate} />
            ))}
          </div>
        </RevealOnScroll>
      )}

      {/* ==================================================
          8. SCHOLARSHIPS & FUNDING SHOWCASE
         ================================================== */}
      {showExtendedSections && scholarshipFundingOpps.length > 0 && (
        <RevealOnScroll className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-4 sm:space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-slate-200/90 dark:border-slate-800/90 pb-3 sm:pb-4">
            <div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#006B3F] dark:text-[#FCD116]">
                <GraduationCap className="w-3.5 h-3.5" />
                <span>Funding &amp; Study</span>
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#111111] dark:text-white tracking-tight mt-0.5">
                Scholarships &amp; Funding
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                Undergraduate, postgraduate, fellowship, and grant programmes open to Ghanaian applicants.
              </p>
            </div>
            <button
              onClick={() => onNavigate('/opportunities?category=Scholarships')}
              className="text-xs sm:text-sm font-bold text-[#006B3F] dark:text-emerald-400 hover:text-[#005530] dark:hover:text-[#FCD116] flex items-center gap-1.5 self-start sm:self-auto cursor-pointer group transition-colors"
            >
              <span>View all scholarships</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>
          </div>

          <div className="grid grid-cols-2 min-[431px]:grid-cols-3 md:grid-cols-3 gap-2.5 sm:gap-4 md:gap-6">
            {scholarshipFundingOpps.map((opp) => (
              <OpportunityCard key={opp.id} opportunity={opp} onNavigate={onNavigate} />
            ))}
          </div>
        </RevealOnScroll>
      )}

      {/* ==================================================
          9. JOBS & INTERNSHIPS SHOWCASE
         ================================================== */}
      {showExtendedSections && jobsInternshipOpps.length > 0 && (
        <RevealOnScroll className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-4 sm:space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-slate-200/90 dark:border-slate-800/90 pb-3 sm:pb-4">
            <div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#006B3F] dark:text-emerald-400">
                <Briefcase className="w-3.5 h-3.5" />
                <span>Career Launchpad</span>
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#111111] dark:text-white tracking-tight mt-0.5">
                Jobs &amp; Internships
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                Verified vacancies, graduate trainee tracks, and practical placements.
              </p>
            </div>
            <button
              onClick={() => onNavigate('/opportunities?category=Jobs')}
              className="text-xs sm:text-sm font-bold text-[#006B3F] dark:text-emerald-400 hover:text-[#005530] dark:hover:text-[#FCD116] flex items-center gap-1.5 self-start sm:self-auto cursor-pointer group transition-colors"
            >
              <span>View all jobs</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>
          </div>

          <div className="grid grid-cols-2 min-[431px]:grid-cols-3 md:grid-cols-3 gap-2.5 sm:gap-4 md:gap-6">
            {jobsInternshipOpps.map((opp) => (
              <OpportunityCard key={opp.id} opportunity={opp} onNavigate={onNavigate} />
            ))}
          </div>
        </RevealOnScroll>
      )}

      {/* ==================================================
          10. SUCCESS STORIES (Admin-Controlled: ONLY if published stories exist)
         ================================================== */}
      {showExtendedSections && publishedStories.length > 0 && (
        <RevealOnScroll className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200/90 dark:border-slate-800/90 pb-4">
            <div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#006B3F] dark:text-[#FCD116]">
                <Award className="w-3.5 h-3.5" />
                <span>Community Impact</span>
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#111111] dark:text-white tracking-tight mt-0.5">
                Success Stories
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                Real people. Real opportunities. Real journeys.
              </p>
            </div>
            <button
              onClick={() => onNavigate('/success-stories')}
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#006B3F] dark:text-emerald-400 hover:underline cursor-pointer self-start sm:self-auto group"
            >
              <span>Explore All Stories</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {publishedStories.map((story) => (
              <div
                key={story.id}
                onClick={() => onNavigate(`/success-stories?story=${story.slug}`)}
                className="og-brand-card group rounded-3xl p-6 flex flex-col justify-between cursor-pointer"
              >
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-100 dark:border-emerald-800 text-[#006B3F] dark:text-emerald-400 flex items-center justify-center font-bold text-base overflow-hidden shrink-0">
                      {story.storytellerAvatar ? (
                        <img
                          src={story.storytellerAvatar}
                          alt={story.storytellerName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        (story.storytellerName || 'S').charAt(0).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-slate-900 dark:text-white group-hover:text-[#006B3F] dark:group-hover:text-emerald-400 transition-colors truncate">
                        {story.storytellerName}
                      </h3>
                      {story.storytellerRole && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {story.storytellerRole}
                        </p>
                      )}
                      {story.institutionOrCareer && (
                        <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium truncate flex items-center gap-1 mt-0.5">
                          <GraduationCap className="w-3 h-3 shrink-0" />
                          {story.institutionOrCareer}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-[#0B0F17] border border-slate-100 dark:border-slate-800/80">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-[#006B3F] dark:text-[#FCD116]" />
                      Benefited From
                    </span>
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-200 line-clamp-1 mt-0.5">
                      {story.benefitedOpportunityTitle}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 line-clamp-2 leading-snug">
                      {story.title}
                    </h4>
                    {story.quote && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 italic line-clamp-3 leading-relaxed">
                        “{story.quote}”
                      </p>
                    )}
                  </div>
                </div>

                <div className="pt-5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between mt-5">
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#006B3F] dark:text-emerald-400 group-hover:underline">
                    Read Journey
                    <ArrowRight className="w-3 h-3" />
                  </span>
                  {story.publishedAt && (
                    <span className="text-[10px] text-slate-400 dark:text-slate-500 tabular-nums">
                      {new Date(story.publishedAt).toLocaleDateString(undefined, {
                        month: 'short',
                        year: 'numeric'
                      })}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </RevealOnScroll>
      )}

      {/* ==================================================
          11. RESOURCES (Courses & General Educational Materials)
         ================================================== */}
      {showExtendedSections && (freeCourses.length > 0 || generalMaterials.length > 0) && (
        <RevealOnScroll className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-slate-200/90 dark:border-slate-800/90 pb-3 sm:pb-4">
            <div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#006B3F] dark:text-emerald-400">
                <BookOpen className="w-3.5 h-3.5" />
                <span>Continuous Learning</span>
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#111111] dark:text-white tracking-tight mt-0.5">
                Learning Resources
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                Structured courses and credentials alongside e-books, study guides, tutorials, and research materials.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              <button
                onClick={() => onNavigate('/resources?group=courses')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#006B3F] hover:bg-[#005530] text-white text-xs font-bold cursor-pointer transition-colors"
              >
                <GraduationCap className="w-3.5 h-3.5 text-[#FCD116]" />
                <span>Explore Courses</span>
              </button>
              <button
                onClick={() => onNavigate('/resources?group=materials')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-[#141B29] border border-indigo-200 dark:border-indigo-700/70 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-xs font-bold cursor-pointer transition-colors"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Explore Resources</span>
              </button>
            </div>
          </div>

          {/* Subsection A: Courses & Credentials */}
          {freeCourses.length > 0 && (
            <div className="space-y-3 sm:space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                    <GraduationCap className="w-4 h-4 text-[#006B3F] dark:text-emerald-400" />
                    <span>Courses &amp; Credentials</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Verified online courses, certifications, and bootcamps for career growth.
                  </p>
                </div>
                <button
                  onClick={() => onNavigate('/resources?group=courses')}
                  className="text-xs font-bold text-[#006B3F] dark:text-emerald-400 hover:underline flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <span>Explore Courses</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 min-[431px]:grid-cols-3 md:grid-cols-3 gap-2.5 sm:gap-4 md:gap-6">
                {freeCourses.map((resource) => (
                  <ResourceCard key={resource.id} resource={resource} onNavigate={onNavigate} />
                ))}
              </div>
            </div>
          )}

          {/* Subsection B: General Educational Resources */}
          <div className="space-y-3 sm:space-y-4 pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <span>Guides, E-books &amp; Other Resources</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  E-books, PDFs, study guides, tutorials, educational videos, research papers, and learning materials.
                </p>
              </div>
              <button
                onClick={() => onNavigate('/resources?group=materials')}
                className="text-xs font-bold text-indigo-700 dark:text-indigo-300 hover:underline flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <span>Explore Resources</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {generalMaterials.length > 0 ? (
              <div className="grid grid-cols-2 min-[431px]:grid-cols-3 md:grid-cols-3 gap-2.5 sm:gap-4 md:gap-6">
                {generalMaterials.map((resource) => (
                  <ResourceCard key={resource.id} resource={resource} onNavigate={onNavigate} />
                ))}
              </div>
            ) : (
              <div className="og-brand-card rounded-2xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    Share study guides, e-books, tutorials &amp; research papers
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 max-w-xl">
                    Help students and professionals across Ghana by submitting verified PDFs, handbooks, video tutorials, or research reports directly under Resources.
                  </p>
                </div>
                <button
                  onClick={() => onNavigate('/submit-content/resource')}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold shrink-0 cursor-pointer transition-colors"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Submit a Resource</span>
                </button>
              </div>
            )}
          </div>
        </RevealOnScroll>
      )}

      {/* ==================================================
          12. HIGH-DEMAND SKILLS & CAREER TRACKS
         ================================================== */}
      {showExtendedSections && featuredSkills.length > 0 && (
        <RevealOnScroll className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-4 sm:space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-slate-200/90 dark:border-slate-800/90 pb-3 sm:pb-4">
            <div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#006B3F] dark:text-[#FCD116]">
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Career Readiness</span>
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#111111] dark:text-white tracking-tight mt-0.5">
                High-Demand Skills &amp; Career Tracks
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                Verified competencies, project blueprints, and career pathways in Ghana.
              </p>
            </div>
            <button
              onClick={() => onNavigate('/skills')}
              className="text-xs sm:text-sm font-bold text-[#006B3F] dark:text-emerald-400 hover:text-[#005530] dark:hover:text-[#FCD116] flex items-center gap-1.5 self-start sm:self-auto cursor-pointer group transition-colors"
            >
              <span>Explore all {skillsCount} skills</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>
          </div>

          <div className="grid grid-cols-2 min-[431px]:grid-cols-3 md:grid-cols-3 gap-2.5 sm:gap-4 md:gap-6">
            {featuredSkills.map((skill) => (
              <SkillCard key={skill.id} skill={skill} onNavigate={onNavigate} />
            ))}
          </div>
        </RevealOnScroll>
      )}

      {/* ==================================================
          13. HOW OPPORTUNITY GHANA WORKS
         ================================================== */}
      {showExtendedSections && (
      <RevealOnScroll className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#006B3F] dark:text-[#FCD116]">
            Simple &amp; Transparent
          </span>
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-[#111111] dark:text-white tracking-tight">
            How Opportunity Ghana Works
          </h2>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300">
            Built to connect Ghanaian talent directly with verified institutions, funding, and employers.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
          {howItWorksSteps.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.step}
                className="og-stat-card rounded-2xl p-5 sm:p-6 flex flex-col gap-4"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold tracking-widest text-[#006B3F] dark:text-[#FCD116] tabular-nums">
                    {item.step}
                  </span>
                  <span className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200/60 dark:border-emerald-800/50 text-[#006B3F] dark:text-emerald-400 flex items-center justify-center">
                    <Icon className="w-4 h-4" />
                  </span>
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {item.title}
                  </h3>
                  <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed">
                    {item.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </RevealOnScroll>
      )}

      {/* Mobile-only bottom collapse control after expanded sections */}
      {isMobile && mobileExpanded && (
        <div className="md:hidden max-w-7xl mx-auto px-4 -mt-4">
          <button
            type="button"
            onClick={handleToggleMobileCollapse}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-700 hover:border-[#006B3F] dark:hover:border-emerald-400 text-slate-800 dark:text-slate-100 text-sm font-semibold shadow-2xs transition-colors cursor-pointer min-h-[44px]"
          >
            <ChevronUp className="w-4 h-4 text-[#006B3F] dark:text-[#FCD116]" />
            <span>Show Fewer Sections</span>
          </button>
        </div>
      )}

      {/* ==================================================
          14. CONTRIBUTOR & DAILY ALERTS CTA (Tablet & Desktop)
         ================================================== */}
      <RevealOnScroll className="hidden md:block max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="relative bg-gradient-to-br from-[#003822] via-[#006B3F] to-[#0B0F17] rounded-3xl p-6 sm:p-10 lg:p-14 text-white text-center space-y-6 shadow-[0_24px_60px_rgba(0,107,63,0.22)] dark:shadow-[0_26px_64px_rgba(0,0,0,0.55)] border border-emerald-500/25 overflow-hidden">
          {/* Brand-harmonized subtle radial lighting & dot texture */}
          <div className="absolute inset-0 opacity-12 bg-[radial-gradient(#FCD116_1px,transparent_1px)] [background-size:22px_22px] pointer-events-none" />
          <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-[#FCD116]/15 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-emerald-400/18 blur-3xl pointer-events-none" />

          <div className="relative z-10 max-w-2xl mx-auto space-y-4">
            <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#FCD116]">
              Stay Ahead of Deadlines
            </span>
            <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
              Your next opportunity could be here.
            </h2>
            <p className="text-xs sm:text-sm md:text-base text-emerald-100/90 leading-relaxed max-w-xl mx-auto">
              Receive verified alerts for scholarships, internships, graduate recruitment, and grants—or contribute an opening to help others.
            </p>

            {alertSuccess ? (
              <div className="p-4 bg-white/10 backdrop-blur-md rounded-2xl text-xs sm:text-sm font-bold text-[#FCD116] border border-[#FCD116]/30">
                {alertSuccessMessage || '✓ Thank you! You will receive verified opportunity alerts directly.'}
              </div>
            ) : (
              <div className="space-y-2 max-w-lg mx-auto">
                <form
                  onSubmit={handleAlertSubmit}
                  className="pt-2 flex flex-col sm:flex-row gap-2.5"
                >
                  <input
                    type="email"
                    required
                    disabled={alertLoading}
                    placeholder="Enter your email for free alerts"
                    value={alertEmail}
                    onChange={(e) => {
                      setAlertEmail(e.target.value);
                      if (alertErrorMessage) setAlertErrorMessage('');
                    }}
                    className="flex-1 px-4 py-3.5 rounded-xl bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#FCD116] disabled:opacity-60 min-h-[48px]"
                  />
                  <button
                    type="submit"
                    disabled={alertLoading}
                    className="px-6 py-3.5 rounded-xl bg-[#FCD116] hover:bg-[#E5BC0B] disabled:opacity-60 text-[#111111] text-sm font-bold transition-all shadow-md shrink-0 cursor-pointer min-h-[48px]"
                  >
                    {alertLoading ? 'Saving...' : 'Set Free Alerts'}
                  </button>
                </form>
                {alertErrorMessage && (
                  <p className="text-xs text-rose-200 font-semibold bg-rose-950/50 p-2.5 rounded-lg border border-rose-700/50">
                    {alertErrorMessage}
                  </p>
                )}
              </div>
            )}

            <div className="pt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs sm:text-sm text-emerald-100/90">
              <button
                type="button"
                onClick={handleSubmitOpportunityClick}
                className="inline-flex items-center gap-1.5 font-bold text-[#FCD116] hover:text-white transition-colors cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" />
                <span>Submit an Opportunity</span>
              </button>
              <span className="text-emerald-300/40">•</span>
              <button
                type="button"
                onClick={() => onNavigate('/opportunities')}
                className="underline underline-offset-4 hover:text-white font-medium cursor-pointer"
              >
                Browse All Open Listings
              </button>
              <span className="text-emerald-300/40">•</span>
              <button
                type="button"
                onClick={() => onNavigate('/alerts')}
                className="underline underline-offset-4 hover:text-white font-medium cursor-pointer"
              >
                Alert Preferences
              </button>
            </div>
          </div>
        </div>
      </RevealOnScroll>
    </div>
  );
};
