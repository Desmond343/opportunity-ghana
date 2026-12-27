import React from 'react';
import {
  GraduationCap,
  Briefcase,
  Compass,
  Coins,
  Award,
  BookOpen,
  Layers,
  Trophy,
  Landmark,
  TrendingUp,
  Globe,
  Rocket,
  ArrowRight
} from 'lucide-react';

interface OpportunityCategorySectionProps {
  onNavigate: (path: string) => void;
}

interface CompactCategoryItem {
  id: string;
  label: string;
  icon: React.ElementType;
  href: string;
}

export const OpportunityCategorySection: React.FC<OpportunityCategorySectionProps> = ({
  onNavigate
}) => {
  const categories: CompactCategoryItem[] = [
    {
      id: 'scholarships',
      label: 'Scholarships',
      icon: GraduationCap,
      href: '/opportunities?category=Scholarships'
    },
    {
      id: 'jobs',
      label: 'Jobs',
      icon: Briefcase,
      href: '/opportunities?category=Jobs'
    },
    {
      id: 'internships',
      label: 'Internships',
      icon: Compass,
      href: '/opportunities?category=Internships'
    },
    {
      id: 'grants',
      label: 'Grants',
      icon: Coins,
      href: '/opportunities?category=Grants'
    },
    {
      id: 'fellowships',
      label: 'Fellowships',
      icon: Award,
      href: '/opportunities?category=Fellowships'
    },
    {
      id: 'training',
      label: 'Training',
      icon: Layers,
      href: '/opportunities?category=Training'
    },
    {
      id: 'admissions',
      label: 'Admissions & Study',
      icon: BookOpen,
      href: '/institutions'
    },
    {
      id: 'competitions',
      label: 'Competitions',
      icon: Trophy,
      href: '/opportunities?category=Competitions'
    },
    {
      id: 'government',
      label: 'Government',
      icon: Landmark,
      href: '/opportunities?category=Government+Programmes'
    },
    {
      id: 'graduate',
      label: 'Graduate Schemes',
      icon: TrendingUp,
      href: '/opportunities?category=Graduate+Programmes'
    },
    {
      id: 'study-abroad',
      label: 'Study Abroad',
      icon: Globe,
      href: '/opportunities?category=Study+Abroad'
    },
    {
      id: 'entrepreneurship',
      label: 'Startups',
      icon: Rocket,
      href: '/opportunities?category=Entrepreneurship'
    }
  ];

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#006B3F] dark:text-[#FCD116]">
            Browse Pathways
          </span>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight mt-0.5">
            Explore Opportunities by Category
          </h2>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/categories')}
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#006B3F] dark:text-emerald-400 hover:text-[#005530] dark:hover:text-[#FCD116] shrink-0 cursor-pointer py-1 self-start sm:self-auto group transition-colors"
        >
          <span>All categories</span>
          <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5 sm:gap-3">
        {categories.map((cat) => {
          const Icon = cat.icon;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => onNavigate(cat.href)}
              aria-label={`Explore ${cat.label}`}
              className="og-brand-card group min-h-[44px] rounded-2xl px-3 py-3 flex items-center gap-2.5 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#006B3F] dark:focus-visible:ring-emerald-400"
            >
              <span className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200/60 dark:border-emerald-800/50 text-[#006B3F] dark:text-emerald-400 flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 group-hover:bg-[#006B3F] group-hover:text-[#FCD116] group-hover:border-[#006B3F] dark:group-hover:bg-emerald-500/20 dark:group-hover:text-[#FCD116] dark:group-hover:border-emerald-500/40">
                <Icon className="w-4 h-4" />
              </span>
              <span className="text-xs sm:text-[13px] font-semibold text-slate-800 dark:text-slate-100 group-hover:text-[#006B3F] dark:group-hover:text-emerald-300 truncate transition-colors">
                {cat.label}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
