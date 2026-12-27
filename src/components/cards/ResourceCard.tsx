import React, { useState } from 'react';
import { Resource } from '../../types/database';
import {
  Award,
  BookOpen,
  Bookmark,
  Calendar,
  Clock,
  FileText,
  FolderOpen,
  GraduationCap,
  PlayCircle,
  ScrollText
} from 'lucide-react';
import { resolveResourceMedia } from '../../utils/cardBackgrounds';
import { getResourceTypeMeta } from '../../utils/resourceTypeSchema';
import { CardVisualHeader } from './CardVisualHeader';

interface ResourceCardProps {
  resource: Resource;
  onNavigate: (route: string) => void;
}

function getTypeIcon(resourceType?: string) {
  switch ((resourceType || '').toLowerCase()) {
    case 'course':
    case 'certification':
    case 'training':
    case 'bootcamp':
    case 'workshop':
      return GraduationCap;
    case 'ebook_pdf':
      return FileText;
    case 'tutorial_video':
      return PlayCircle;
    case 'research_report':
      return ScrollText;
    case 'study_guide':
      return BookOpen;
    case 'event':
      return Calendar;
    case 'learning_resource':
    case 'other_material':
    default:
      return FolderOpen;
  }
}

export const ResourceCard: React.FC<ResourceCardProps> = ({ resource, onNavigate }) => {
  const [isSaved, setIsSaved] = useState(false);
  const media = resolveResourceMedia(resource);
  const typeMeta = getResourceTypeMeta(resource.resourceType);
  const isCourse = typeMeta.isCourseLike;
  const TypeIcon = getTypeIcon(resource.resourceType);

  const getCostBadge = () => {
    if (!resource.isFree) {
      return (
        <span className="text-[11px] font-bold text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/75 border border-amber-200/90 dark:border-amber-700/60 px-2 py-0.5 rounded-md whitespace-nowrap">
          {resource.currency === 'USD' ? '$' : resource.currency === 'GBP' ? '£' : `${resource.currency} `}
          {resource.cost.toLocaleString()}
          {resource.pricingModel === 'monthly'
            ? '/mo'
            : resource.pricingModel === 'per-course'
            ? ' /course'
            : resource.pricingModel === 'per-exam'
            ? ' /paper'
            : ''}
        </span>
      );
    }

    if (resource.costType === 'free_to_audit') {
      return (
        <span className="text-[10px] font-bold text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/75 border border-sky-200/90 dark:border-sky-700/60 px-2 py-0.5 rounded-md tracking-wider uppercase whitespace-nowrap">
          Free Audit
        </span>
      );
    }

    if (resource.costType === 'free_with_paid_certificate') {
      return (
        <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/75 border border-amber-200/90 dark:border-amber-700/60 px-2 py-0.5 rounded-md tracking-wider uppercase whitespace-nowrap">
          Free (Paid Cert)
        </span>
      );
    }

    return (
      <span className="text-[10px] font-bold text-[#006B3F] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/75 border border-emerald-300 dark:border-emerald-600/50 px-2 py-0.5 rounded-md tracking-wider uppercase whitespace-nowrap">
        {isCourse ? '100% Free' : 'Free Access'}
      </span>
    );
  };

  const materialFormatLabel =
    resource.fileFormat ||
    resource.resourceFormat ||
    (resource.publicationDate ? resource.publicationDate.slice(0, 4) : '') ||
    resource.level ||
    'Resource';

  const mobileCostText = resource.isFree
    ? isCourse ? 'Free' : 'Free Access'
    : `${resource.currency === 'USD' ? '$' : resource.currency === 'GBP' ? '£' : `${resource.currency} `}${resource.cost.toLocaleString()}`;

  const creatorLine = !isCourse && resource.author
    ? resource.author
    : resource.providerName || resource.originalSource || 'Certified Partner';

  return (
    <article
      onClick={() => onNavigate(`/resources/${resource.slug}`)}
      className={`floating-glass-tablet specular-rim-highlight group relative rounded-2xl cursor-pointer flex flex-col justify-between overflow-hidden h-full border-t-[3px] ${
        isCourse
          ? 'border-t-[#006B3F] dark:border-t-emerald-400'
          : 'border-t-indigo-500 dark:border-t-indigo-400'
      }`}
    >
      {/* Visual Header Banner */}
      <CardVisualHeader
        media={media}
        alt={resource.title}
        title={resource.title}
        subtitle={creatorLine}
        heightClass="h-[104px] min-[431px]:h-[88px] md:h-40"
        badgeTopLeft={
          <div className="flex flex-col items-start gap-1 max-w-[130px] md:max-w-[200px]">
            <span
              className={`inline-flex items-center gap-1 text-[8.5px] md:text-[10px] font-extrabold uppercase tracking-wider px-1.5 md:px-2 py-[2px] md:py-0.5 rounded md:rounded-md shadow-xs truncate max-w-full ${
                isCourse
                  ? 'bg-[#006B3F] text-white border border-emerald-300/40'
                  : 'bg-indigo-700 text-white border border-indigo-300/40'
              }`}
            >
              <TypeIcon className="w-2.5 h-2.5 md:w-3 md:h-3 shrink-0" />
              <span className="truncate">{typeMeta.shortLabel}</span>
            </span>
            <span className="hidden md:inline-block text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-slate-950/75 backdrop-blur-md text-white/95 border border-white/15 shadow-xs truncate max-w-[180px]">
              {resource.category}
            </span>
          </div>
        }
        actionsTopRight={
          <button
            onClick={(e) => {
              e.stopPropagation();
              setIsSaved(!isSaved);
            }}
            title={isSaved ? 'Remove from saved' : 'Save resource'}
            aria-label={isSaved ? 'Remove from saved' : 'Save resource'}
            className={`p-1 md:p-1.5 rounded-md md:rounded-lg backdrop-blur-md transition-all duration-200 cursor-pointer md:hover:scale-105 ${
              isSaved
                ? 'bg-[#006B3F] text-[#FCD116] border border-emerald-400/50 shadow-xs'
                : 'bg-slate-950/70 hover:bg-slate-950/90 text-white/95 hover:text-white border border-white/20 shadow-xs'
            }`}
          >
            <Bookmark className={`w-3 h-3 md:w-3.5 md:h-3.5 ${isSaved ? 'fill-[#FCD116]' : ''}`} />
          </button>
        }
      />

      {/* Card Content Area */}
      <div className="p-2 min-[431px]:p-1.5 md:p-4 flex-1 flex flex-col justify-between gap-1.5 md:gap-3 min-w-0">
        <div className="space-y-0.5 md:space-y-1.5 min-w-0">
          {/* Provider / Author Name */}
          <p className="text-[10.5px] min-[431px]:text-[10px] md:text-xs font-medium text-slate-500 dark:text-slate-400 truncate leading-tight">
            {creatorLine}
          </p>

          {/* Title */}
          <h3
            className={`text-[12.5px] min-[431px]:text-[11.5px] md:text-[17px] font-semibold md:font-bold text-slate-900 dark:text-slate-50 transition-colors line-clamp-2 leading-[1.25] min-[431px]:leading-[1.22] md:leading-snug md:min-h-[46px] font-sans text-left ${
              isCourse
                ? 'group-hover:text-[#006B3F] dark:group-hover:text-emerald-400'
                : 'group-hover:text-indigo-700 dark:group-hover:text-indigo-300'
            }`}
          >
            {resource.title}
          </h3>
        </div>

        {/* Mobile Compact Footer */}
        <div className="md:hidden pt-1.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-1 text-[10px] min-[431px]:text-[9.5px] leading-tight min-w-0">
          <span
            className={`font-bold truncate ${
              resource.isFree
                ? isCourse
                  ? 'text-[#006B3F] dark:text-emerald-400'
                  : 'text-indigo-700 dark:text-indigo-300'
                : 'text-amber-700 dark:text-amber-300'
            }`}
          >
            {mobileCostText}
          </span>
          <span className="font-semibold text-slate-500 dark:text-slate-400 truncate max-w-[70px]">
            {isCourse
              ? resource.hasCertificate
                ? 'Certificate'
                : resource.duration || 'Self-paced'
              : materialFormatLabel}
          </span>
        </div>

        {/* Desktop Clean Footer — tailored for Courses vs General Materials */}
        <div className="hidden md:flex pt-2.5 border-t border-slate-100 dark:border-slate-800/80 items-center justify-between gap-2 text-xs min-w-0">
          {getCostBadge()}
          {isCourse ? (
            <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 font-medium truncate">
              {resource.duration ? (
                <>
                  <Clock className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
                  <span className="truncate">{resource.duration}</span>
                </>
              ) : resource.hasCertificate ? (
                <>
                  <Award className="w-3.5 h-3.5 text-[#006B3F] dark:text-emerald-400 shrink-0" />
                  <span>Certificate</span>
                </>
              ) : (
                <span>Self-paced</span>
              )}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-indigo-700 dark:text-indigo-300 font-medium truncate">
              <TypeIcon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{materialFormatLabel}</span>
            </span>
          )}
        </div>
      </div>
    </article>
  );
};
