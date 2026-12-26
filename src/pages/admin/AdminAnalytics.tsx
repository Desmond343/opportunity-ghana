import React, { useCallback, useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from 'recharts';
import {
  BarChart3,
  Users,
  UserCheck,
  Repeat,
  Eye,
  Activity,
  Clock,
  Globe,
  Monitor,
  Smartphone,
  Tablet,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
  TrendingDown,
  Minus,
  Trash2,
  Calendar,
  ExternalLink
} from 'lucide-react';
import { useAuth } from '../../services/authContext';
import {
  fetchAdminAnalyticsOverview,
  fetchAdminRealtimeAnalytics,
  triggerAnalyticsCleanup,
  type AnalyticsOverviewData,
  type AnalyticsRangePreset,
  type RealtimeAnalyticsData
} from '../../services/analyticsService';

interface AdminAnalyticsProps {
  onNavigate: (path: string) => void;
}

const RANGE_OPTIONS: Array<{ value: AnalyticsRangePreset; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 Days' },
  { value: '30d', label: 'Last 30 Days' },
  { value: '90d', label: 'Last 90 Days' },
  { value: '12m', label: 'Last 12 Months' },
  { value: 'custom', label: 'Custom Range' }
];

const SOURCE_COLORS = ['#006B3F', '#0EA5E9', '#D97706', '#6366F1', '#14B8A6', '#64748B'];
const DEVICE_COLORS: Record<string, string> = {
  desktop: '#006B3F',
  mobile: '#0EA5E9',
  tablet: '#D97706'
};

type ChartMetric = 'pageViews' | 'totalVisitors' | 'uniqueVisitors' | 'sessions';

function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return '0s';
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins < 60) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hrs}h ${remMins}m`;
}

function formatNumber(n: number): string {
  return (n || 0).toLocaleString('en-GH');
}

function ChangeBadge({ value }: { value: number | null }) {
  if (value === null || Number.isNaN(value)) {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-400 dark:text-slate-500">
        <Minus className="w-3 h-3" />
        No prior data
      </span>
    );
  }
  if (value > 0) {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
        <TrendingUp className="w-3 h-3" />
        +{value}% vs prior
      </span>
    );
  }
  if (value < 0) {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-600 dark:text-rose-400">
        <TrendingDown className="w-3 h-3" />
        {value}% vs prior
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
      <Minus className="w-3 h-3" />
      0% vs prior
    </span>
  );
}

export const AdminAnalytics: React.FC<AdminAnalyticsProps> = ({ onNavigate }) => {
  const { isAdmin, getIdToken } = useAuth();
  const [range, setRange] = useState<AnalyticsRangePreset>('30d');
  const [customStart, setCustomStart] = useState<string>(() => {
    const d = new Date(Date.now() - 13 * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  });
  const [customEnd, setCustomEnd] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [activeWindow, setActiveWindow] = useState<number>(5);
  const [chartMetric, setChartMetric] = useState<ChartMetric>('pageViews');

  const [data, setData] = useState<AnalyticsOverviewData | null>(null);
  const [realtime, setRealtime] = useState<RealtimeAnalyticsData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [cleanupMsg, setCleanupMsg] = useState<string | null>(null);
  const [cleaning, setCleaning] = useState<boolean>(false);

  const loadAnalytics = useCallback(
    async (isManualRefresh = false) => {
      if (!isAdmin) return;
      if (isManualRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);

      try {
        const token = await getIdToken();
        if (!token) throw new Error('Please sign in again to access analytics.');

        const result = await fetchAdminAnalyticsOverview(token, {
          range,
          startDate: range === 'custom' ? customStart : undefined,
          endDate: range === 'custom' ? customEnd : undefined,
          activeWindowMinutes: activeWindow
        });
        setData(result);
        setRealtime(result.realtime);
      } catch (err) {
        setError((err as Error)?.message || 'Unable to load website analytics.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [isAdmin, getIdToken, range, customStart, customEnd, activeWindow]
  );

  useEffect(() => {
    loadAnalytics(false);
  }, [loadAnalytics]);

  // Real-time activity auto-refresh every 30s only while visible
  useEffect(() => {
    if (!isAdmin) return;
    const interval = setInterval(async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const token = await getIdToken();
        if (!token) return;
        const rt = await fetchAdminRealtimeAnalytics(token, activeWindow);
        setRealtime(rt);
      } catch {
        // Silent background refresh
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [isAdmin, getIdToken, activeWindow]);

  const handleCleanup = async () => {
    setCleaning(true);
    setCleanupMsg(null);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Authentication required.');
      const res = await triggerAnalyticsCleanup(token, 90);
      setCleanupMsg(
        `Retention cleanup complete: removed ${res.deletedEvents} raw event(s) older than ${res.cutoffDate}. Daily aggregates were preserved.`
      );
    } catch (err) {
      setCleanupMsg((err as Error)?.message || 'Could not run retention cleanup.');
    } finally {
      setCleaning(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center max-w-lg mx-auto my-8 space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h1 className="text-lg font-black text-slate-900 dark:text-slate-100">
          Administrator Access Required
        </h1>
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Website Analytics is restricted to authorised Opportunity Ghana administrators only.
        </p>
        <button
          onClick={() => onNavigate('/admin')}
          className="px-4 py-2 rounded-xl bg-[#006B3F] text-white text-xs font-bold hover:bg-emerald-800 cursor-pointer"
        >
          Back to Dashboard
        </button>
      </div>
    );
  }

  const metricConfig: Record<ChartMetric, { label: string; color: string }> = {
    pageViews: { label: 'Page Views', color: '#006B3F' },
    totalVisitors: { label: 'Total Visitors', color: '#0EA5E9' },
    uniqueVisitors: { label: 'Unique Visitors', color: '#6366F1' },
    sessions: { label: 'Sessions', color: '#D97706' }
  };

  const hasAnyData =
    data &&
    (data.overview.totalPageViews > 0 ||
      data.overview.totalSessions > 0 ||
      data.overview.activeSessions > 0);

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#006B3F] text-white flex items-center justify-center shadow-xs">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
                Website Analytics
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Privacy-first audience metrics, traffic sources, and real-time activity
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={range}
              onChange={(e) => setRange(e.target.value as AnalyticsRangePreset)}
              aria-label="Analytics date range"
              className="bg-transparent text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none cursor-pointer"
            >
              {RANGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value} className="dark:bg-slate-900">
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {range === 'custom' && (
            <div className="flex items-center gap-1.5 bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="bg-transparent text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none"
              />
              <span className="text-[10px] text-slate-400">to</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="bg-transparent text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none"
              />
            </div>
          )}

          <button
            type="button"
            onClick={() => loadAnalytics(true)}
            disabled={refreshing || loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <button
            type="button"
            onClick={handleCleanup}
            disabled={cleaning}
            title="Delete raw events older than 90 days while keeping daily aggregates"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer disabled:opacity-60"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Prune Raw Events
          </button>
        </div>
      </div>

      {cleanupMsg && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
          {cleanupMsg}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs font-semibold text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {data && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <span>
            Showing <strong className="text-slate-700 dark:text-slate-200">{data.startDate}</strong> to{' '}
            <strong className="text-slate-700 dark:text-slate-200">{data.endDate}</strong> (UTC)
          </span>
          <span>
            {data.trackingStartDate
              ? `Recorded data since ${data.trackingStartDate} · Bots & internal admin sessions excluded`
              : 'No recorded visits yet — counts begin automatically as visitors accept analytics'}
          </span>
        </div>
      )}

      {loading && !data ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-28 rounded-2xl bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-800 animate-pulse"
            />
          ))}
        </div>
      ) : data ? (
        <>
          {/* A. Overview Statistics */}
          <section aria-label="Overview statistics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Total Visitors
                </span>
                <Users className="w-4 h-4 text-[#006B3F] dark:text-emerald-400" />
              </div>
              <p className="text-2xl font-black text-slate-900 dark:text-slate-100 tabular-nums">
                {formatNumber(data.overview.totalVisitors)}
              </p>
              <ChangeBadge value={data.overview.changes.totalVisitorsPct} />
            </div>

            <div className="bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Unique Visitors
                </span>
                <UserCheck className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              </div>
              <p className="text-2xl font-black text-slate-900 dark:text-slate-100 tabular-nums">
                {formatNumber(data.overview.uniqueVisitors)}
              </p>
              <ChangeBadge value={data.overview.changes.uniqueVisitorsPct} />
            </div>

            <div className="bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Returning Visitors
                </span>
                <Repeat className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              </div>
              <p className="text-2xl font-black text-slate-900 dark:text-slate-100 tabular-nums">
                {formatNumber(data.overview.returningVisitors)}
              </p>
              <ChangeBadge value={data.overview.changes.returningVisitorsPct} />
            </div>

            <div className="bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Total Page Views
                </span>
                <Eye className="w-4 h-4 text-[#006B3F] dark:text-emerald-400" />
              </div>
              <p className="text-2xl font-black text-slate-900 dark:text-slate-100 tabular-nums">
                {formatNumber(data.overview.totalPageViews)}
              </p>
              <ChangeBadge value={data.overview.changes.totalPageViewsPct} />
            </div>

            <div className="bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Active Sessions
                </span>
                <Activity className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              </div>
              <p className="text-2xl font-black text-slate-900 dark:text-slate-100 tabular-nums">
                {formatNumber(realtime?.activeSessions ?? data.overview.activeSessions)}
              </p>
              <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                {formatNumber(data.overview.totalSessions)} total sessions in range
              </span>
            </div>

            <div className="bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Avg. Session Duration
                </span>
                <Clock className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              </div>
              <p className="text-2xl font-black text-slate-900 dark:text-slate-100 tabular-nums">
                {formatDuration(data.overview.avgSessionDurationSec)}
              </p>
              <ChangeBadge value={data.overview.changes.avgSessionDurationPct} />
            </div>
          </section>

          {/* B. Visitor Growth Chart */}
          <section className="bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-2xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                  Visitor Growth &amp; Activity Over Time
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Aggregated by {data.granularity} for {data.startDate} – {data.endDate}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(metricConfig) as ChartMetric[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setChartMetric(m)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      chartMetric === m
                        ? 'bg-[#006B3F] text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {metricConfig[m].label}
                  </button>
                ))}
              </div>
            </div>

            {!hasAnyData ? (
              <div className="h-64 flex flex-col items-center justify-center text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-xl p-6">
                <BarChart3 className="w-8 h-8 text-slate-300 dark:text-slate-600 mb-2" />
                <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  No visitor activity recorded for this period yet
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-sm mt-1">
                  Opportunity Ghana never fabricates historical metrics. Real visits will populate this chart automatically once visitors browse the public site.
                </p>
              </div>
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.series} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="ogAnalyticsGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={metricConfig[chartMetric].color} stopOpacity={0.28} />
                        <stop offset="95%" stopColor={metricConfig[chartMetric].color} stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748b' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#64748b' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: '1px solid #334155',
                        borderRadius: '10px',
                        fontSize: '11px',
                        color: '#f8fafc'
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey={chartMetric}
                      name={metricConfig[chartMetric].label}
                      stroke={metricConfig[chartMetric].color}
                      strokeWidth={2.5}
                      fill="url(#ogAnalyticsGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          {/* C & D: Most Visited Pages + Traffic Sources */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* C. Most Visited Pages */}
            <section className="bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-2xs">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                  Most Visited Pages
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Ranked by total page views and share of site traffic
                </p>
              </div>

              {data.topPages.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
                  No page views recorded in this range yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {data.topPages.map((page) => (
                    <div key={page.path} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-bold text-slate-800 dark:text-slate-100 truncate">
                            {page.pageName}
                          </p>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            {page.path}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
                            {formatNumber(page.views)}
                          </p>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {page.percentage}%
                          </p>
                        </div>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#006B3F] dark:bg-emerald-500"
                          style={{ width: `${Math.max(2, page.percentage)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* D. Traffic Sources */}
            <section className="bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-2xs">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                  Traffic Sources
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Referring hostnames &amp; UTM categories (full URLs are never stored)
                </p>
              </div>

              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={data.trafficSources}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 20, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 10, fill: '#64748b' }} />
                    <YAxis type="category" dataKey="label" width={92} tick={{ fontSize: 10, fill: '#64748b' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: '1px solid #334155',
                        borderRadius: '10px',
                        fontSize: '11px',
                        color: '#f8fafc'
                      }}
                    />
                    <Bar dataKey="sessions" name="Sessions" radius={[0, 6, 6, 0]}>
                      {data.trafficSources.map((_, idx) => (
                        <Cell key={idx} fill={SOURCE_COLORS[idx % SOURCE_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {(data.topReferrers.length > 0 || data.topCampaigns.length > 0) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {data.topReferrers.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Top Referrers
                      </p>
                      {data.topReferrers.slice(0, 5).map((ref) => (
                        <div key={ref.host} className="flex items-center justify-between text-[11px]">
                          <span className="truncate text-slate-700 dark:text-slate-300 flex items-center gap-1">
                            <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                            {ref.host}
                          </span>
                          <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                            {ref.sessions}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  {data.topCampaigns.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Top Campaigns (UTM)
                      </p>
                      {data.topCampaigns.slice(0, 5).map((c) => (
                        <div key={c.campaign} className="flex items-center justify-between text-[11px]">
                          <span className="truncate text-slate-700 dark:text-slate-300">{c.campaign}</span>
                          <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                            {c.sessions}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>

          {/* E. Audience Information */}
          <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Countries */}
            <div className="bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 shadow-2xs">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#006B3F] dark:text-emerald-400" />
                <h3 className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                  Countries
                </h3>
              </div>
              {data.audience.countries.length === 0 ? (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">No country data yet.</p>
              ) : (
                <div className="space-y-2">
                  {data.audience.countries.slice(0, 6).map((c) => (
                    <div key={c.name} className="flex items-center justify-between text-[11px]">
                      <span
                        className={`truncate ${
                          c.code === 'GH'
                            ? 'font-extrabold text-[#006B3F] dark:text-emerald-400'
                            : 'font-medium text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {c.name}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                        <strong className="text-slate-900 dark:text-slate-100">{c.count}</strong> ({c.percentage}%)
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <p className="text-[10px] text-slate-400 leading-snug pt-1 border-t border-slate-100 dark:border-slate-800">
                From CDN geo headers only. Unknown when unavailable locally.
              </p>
            </div>

            {/* Devices */}
            <div className="bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 shadow-2xs">
              <h3 className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                Device Types
              </h3>
              <div className="h-32 w-full">
                {data.overview.totalSessions > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data.audience.devices.filter((d) => d.count > 0)}
                        dataKey="count"
                        nameKey="name"
                        innerRadius={28}
                        outerRadius={48}
                        paddingAngle={3}
                      >
                        {data.audience.devices
                          .filter((d) => d.count > 0)
                          .map((d) => (
                            <Cell key={d.deviceType} fill={DEVICE_COLORS[d.deviceType] || '#64748B'} />
                          ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-[11px] text-slate-400">
                    No device data yet
                  </div>
                )}
              </div>
              <div className="space-y-1.5">
                {data.audience.devices.map((d) => (
                  <div key={d.deviceType} className="flex items-center justify-between text-[11px]">
                    <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                      {d.deviceType === 'desktop' && <Monitor className="w-3.5 h-3.5 text-[#006B3F]" />}
                      {d.deviceType === 'mobile' && <Smartphone className="w-3.5 h-3.5 text-sky-600" />}
                      {d.deviceType === 'tablet' && <Tablet className="w-3.5 h-3.5 text-amber-600" />}
                      {d.name}
                    </span>
                    <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {d.percentage}%
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Browsers */}
            <div className="bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 shadow-2xs">
              <h3 className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                Browsers
              </h3>
              {data.audience.browsers.length === 0 ? (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">No browser data yet.</p>
              ) : (
                <div className="space-y-2">
                  {data.audience.browsers.slice(0, 6).map((b) => (
                    <div key={b.name} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-medium text-slate-700 dark:text-slate-300 truncate">{b.name}</span>
                        <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                          {b.percentage}%
                        </span>
                      </div>
                      <div className="h-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full rounded-full bg-sky-600" style={{ width: `${Math.max(2, b.percentage)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Operating Systems */}
            <div className="bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3 shadow-2xs">
              <h3 className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                Operating Systems
              </h3>
              {data.audience.operatingSystems.length === 0 ? (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">No OS data yet.</p>
              ) : (
                <div className="space-y-2">
                  {data.audience.operatingSystems.slice(0, 6).map((os) => (
                    <div key={os.name} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-medium text-slate-700 dark:text-slate-300 truncate">{os.name}</span>
                        <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                          {os.percentage}%
                        </span>
                      </div>
                      <div className="h-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full rounded-full bg-amber-600" style={{ width: `${Math.max(2, os.percentage)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* F. Real-Time Visitor Activity (strictly aggregated) */}
          <section className="bg-white dark:bg-[#141B29] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-2xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
                </span>
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                    Real-Time Visitor Activity
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Aggregated active sessions only — individual visitor identities and histories are never exposed
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="rt-window" className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Inactivity window:
                </label>
                <select
                  id="rt-window"
                  value={activeWindow}
                  onChange={(e) => setActiveWindow(Number(e.target.value))}
                  className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-bold text-slate-800 dark:text-slate-100"
                >
                  <option value={5}>Last 5 minutes</option>
                  <option value={10}>Last 10 minutes</option>
                  <option value={15}>Last 15 minutes</option>
                  <option value={30}>Last 30 minutes</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/60 p-4 flex flex-col justify-center">
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                  Active Visitors Now
                </p>
                <p className="text-3xl font-black text-[#006B3F] dark:text-emerald-400 tabular-nums mt-1">
                  {formatNumber(realtime?.activeVisitors ?? 0)}
                </p>
                <p className="text-[10px] text-emerald-700/80 dark:text-emerald-300/80 mt-1">
                  {formatNumber(realtime?.activeSessions ?? 0)} active session(s) in last {activeWindow} min
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Popular Active Pages
                </p>
                {(realtime?.popularPages?.length || 0) === 0 ? (
                  <p className="text-[11px] text-slate-400">No active pages right now.</p>
                ) : (
                  <div className="space-y-1.5">
                    {realtime!.popularPages.slice(0, 5).map((p) => (
                      <div key={p.path} className="flex items-center justify-between text-[11px] gap-2">
                        <span className="truncate text-slate-700 dark:text-slate-300">{p.pageName}</span>
                        <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                          {p.activeSessions}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Active Device Breakdown
                </p>
                <div className="space-y-1.5">
                  {(realtime?.devices || []).map((d) => (
                    <div key={d.deviceType} className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-700 dark:text-slate-300">{d.name}</span>
                      <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {d.count} ({d.percentage}%)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
};
