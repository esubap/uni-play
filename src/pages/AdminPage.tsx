import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Eye,
  EyeOff,
  FileWarning,
  KeyRound,
  Loader2,
  Lock,
  Megaphone,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BackButton } from '@/components/common/BackButton';
import { RoleBadge } from '@/components/common/RoleBadge';
import { UserAvatar } from '@/components/common/UserAvatar';
import { useAuth } from '@/hooks/useAuth';
import {
  createAnnouncementByAdmin,
  deleteAnnouncementByAdmin,
  fetchAdminGameTelemetry,
  fetchAdminLogs,
  fetchAdminOverviewStats,
  fetchAnnouncements,
  fetchReportsForAdmin,
  fetchSiteSettings,
  fetchUsersForAdmin,
  moderateAccountStatus,
  resolveReportByAdmin,
  setMaintenanceModeWithPassword,
  toggleAnnouncementByAdmin,
  triggerAdminPasswordRecovery,
  updateUserRoleByAdmin,
} from '@/services/adminService';
import { AuthServiceError } from '@/services/authService';
import type {
  AccountStatus,
  AdminGameTelemetry,
  AdminLogItem,
  AdminOverviewStats,
  AnnouncementItem,
  ReportItem,
  ReportStatus,
  SiteSettings,
  UserProfile,
  UserRole,
} from '@/types';
import { cn } from '@/utils/cn';

type AdminTab = 'overview' | 'users' | 'reports' | 'announcements' | 'logs';

export function AdminPage() {
  const { t } = useTranslation();
  const { user: authUser, profile: currentProfile, loading: authLoading } = useAuth();

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [loadingData, setLoadingData] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [overview, setOverview] = useState<AdminOverviewStats | null>(null);
  const [telemetry, setTelemetry] = useState<AdminGameTelemetry | null>(null);
  const [siteSettings, setSiteSettings] = useState<SiteSettings | null>(null);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | AccountStatus>('all');

  const [reports, setReports] = useState<ReportItem[]>([]);
  const [reportFilter, setReportFilter] = useState<'all' | ReportStatus>('all');
  const [reportNotes, setReportNotes] = useState<Record<string, string>>({});

  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [publishing, setPublishing] = useState(false);

  const [logs, setLogs] = useState<AdminLogItem[]>([]);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  // Super Admin Maintenance Mode Modal
  const [maintModalOpen, setMaintModalOpen] = useState(false);
  const [maintTargetState, setMaintTargetState] = useState(true);
  const [maintMessage, setMaintMessage] = useState('');
  const [maintPassword, setMaintPassword] = useState('');
  const [showMaintPw, setShowMaintPw] = useState(false);
  const [maintBusy, setMaintBusy] = useState(false);
  const [maintError, setMaintError] = useState<string | null>(null);

  const isStaff = Boolean(
    currentProfile &&
      currentProfile.status === 'active' &&
      ['moderator', 'admin', 'super_admin'].includes(currentProfile.role)
  );
  const isAdminOrHigher = Boolean(
    currentProfile &&
      currentProfile.status === 'active' &&
      ['admin', 'super_admin'].includes(currentProfile.role)
  );
  const isSuperAdmin = currentProfile?.role === 'super_admin';

  const loadTabData = useCallback(async () => {
    if (!isStaff) return;
    setLoadingData(true);
    setErrorMsg(null);
    try {
      if (activeTab === 'overview') {
        const [stats, gameTelemetry, settings] = await Promise.all([
          fetchAdminOverviewStats(),
          fetchAdminGameTelemetry(),
          fetchSiteSettings(),
        ]);
        setOverview(stats);
        setTelemetry(gameTelemetry);
        setSiteSettings(settings);
      } else if (activeTab === 'users') {
        const list = await fetchUsersForAdmin(userSearch, roleFilter, statusFilter);
        setUsers(list);
      } else if (activeTab === 'reports') {
        const list = await fetchReportsForAdmin(reportFilter);
        setReports(list);
      } else if (activeTab === 'announcements') {
        const list = await fetchAnnouncements(false);
        setAnnouncements(list);
      } else if (activeTab === 'logs') {
        const list = await fetchAdminLogs();
        setLogs(list);
      }
    } catch (err) {
      const msg = err instanceof AuthServiceError ? err.message : t('auth.errors.unknown');
      setErrorMsg(msg);
    } finally {
      setLoadingData(false);
    }
  }, [activeTab, isStaff, reportFilter, roleFilter, statusFilter, t, userSearch]);

  useEffect(() => {
    void loadTabData();
  }, [loadTabData]);

  if (authLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-purple-600 dark:text-violet-400" />
      </div>
    );
  }

  if (!currentProfile || !isStaff) {
    const sampleUsername = currentProfile?.username ?? 'your_username';
    return (
      <div className="mx-auto max-w-2xl px-4 py-14 sm:px-6">
        <div className="uni-card p-8 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <h1 className="mt-4 text-2xl font-extrabold text-slate-900 dark:text-white">
            {t('admin.accessDeniedTitle')}
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            {t('admin.accessDeniedDesc', {
              role: currentProfile ? t(`admin.roles.${currentProfile.role}`) : 'guest',
            })}
          </p>

          <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-left dark:border-navy-700 dark:bg-navy-800/80">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              {t('admin.promoteHint')}
            </p>
            <pre className="mt-2 overflow-x-auto rounded-xl bg-navy-950 p-3 text-xs text-violet-200">
              {`BEGIN;\nSET LOCAL app.admin_override = 'true';\nUPDATE public.profiles\nSET role = 'super_admin'\nWHERE username = '${sampleUsername}';\nCOMMIT;`}
            </pre>
          </div>
        </div>
      </div>
    );
  }

  const openMaintenanceModal = (enable: boolean) => {
    setMaintTargetState(enable);
    setMaintMessage(
      siteSettings?.maintenance_message || t('admin.maintenance.messagePlaceholder')
    );
    setMaintPassword('');
    setShowMaintPw(false);
    setMaintError(null);
    setMaintModalOpen(true);
  };

  const handleConfirmMaintenance = async (e: FormEvent) => {
    e.preventDefault();
    if (!authUser?.email || maintBusy) return;
    setMaintBusy(true);
    setMaintError(null);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const updated = await setMaintenanceModeWithPassword(
        authUser.email,
        maintPassword,
        maintTargetState,
        maintMessage
      );
      setSiteSettings(updated);
      setMaintModalOpen(false);
      setMaintPassword('');
      setSuccessMsg(
        updated.maintenance_mode
          ? t('admin.maintenance.enabledSuccess')
          : t('admin.maintenance.disabledSuccess')
      );
    } catch (err) {
      if (err instanceof AuthServiceError && err.code === 'invalidCurrentPassword') {
        setMaintError(t('auth.errors.invalidCurrentPassword'));
      } else {
        setMaintError(err instanceof Error ? err.message : t('auth.errors.unknown'));
      }
    } finally {
      setMaintBusy(false);
    }
  };

  const handleStatusChange = async (target: UserProfile, nextStatus: AccountStatus) => {
    if (target.id === currentProfile.id) {
      setErrorMsg(t('admin.users.selfActionBlocked'));
      return;
    }
    const reason =
      nextStatus === 'active' ? '' : (window.prompt(t('admin.users.reasonPrompt')) ?? '');

    setBusyUserId(target.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await moderateAccountStatus(target.id, nextStatus, reason);
      setSuccessMsg(t('admin.users.statusUpdated'));
      await loadTabData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleRoleChange = async (target: UserProfile, nextRole: UserRole) => {
    if (target.id === currentProfile.id) {
      setErrorMsg(t('admin.users.selfActionBlocked'));
      return;
    }
    setBusyUserId(target.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await updateUserRoleByAdmin(target.id, nextRole);
      setSuccessMsg(t('admin.users.roleUpdated'));
      await loadTabData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleTriggerRecovery = async (target: UserProfile) => {
    setBusyUserId(target.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await triggerAdminPasswordRecovery(target.id);
      setSuccessMsg(t('admin.users.recoverySent', { username: target.username }));
    } catch (err) {
      if (err instanceof AuthServiceError && err.code === 'recoveryEdgeFunctionUnavailable') {
        setErrorMsg(
          err.message && err.message !== err.code
            ? `${t('admin.users.recoveryEdgeError')} (${err.message})`
            : t('admin.users.recoveryEdgeError')
        );
      } else if (err instanceof Error && err.message) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(t('auth.errors.unknown'));
      }
    } finally {
      setBusyUserId(null);
    }
  };

  const handleResolveReport = async (reportId: string, nextStatus: ReportStatus) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await resolveReportByAdmin(reportId, nextStatus, reportNotes[reportId]);
      setSuccessMsg(t('admin.reports.updated'));
      await loadTabData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
    }
  };

  const handlePublishAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) return;
    setPublishing(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await createAnnouncementByAdmin(annTitle, annBody);
      setAnnTitle('');
      setAnnBody('');
      setSuccessMsg(t('admin.announcements.created'));
      await loadTabData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
    } finally {
      setPublishing(false);
    }
  };

  const tabs: Array<{ key: AdminTab; label: string; icon: typeof Users }> = [
    { key: 'overview', label: t('admin.tabs.overview'), icon: ShieldCheck },
    { key: 'users', label: t('admin.tabs.users'), icon: Users },
    { key: 'reports', label: t('admin.tabs.reports'), icon: FileWarning },
    { key: 'announcements', label: t('admin.tabs.announcements'), icon: Megaphone },
    { key: 'logs', label: t('admin.tabs.logs'), icon: Activity },
  ];

  const isMaintenanceOn = Boolean(siteSettings?.maintenance_mode);

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      {/* Bold High-Contrast Admin Header */}
      <div className="uni-card flex flex-col justify-between gap-5 border-purple-200/80 bg-gradient-to-br from-purple-50/70 via-white to-blue-50/70 p-6 dark:border-violet-500/30 dark:from-navy-850 dark:via-navy-900 dark:to-navy-850 md:flex-row md:items-end">
        <div className="space-y-2">
          <BackButton fallbackTo="/dashboard" />
          <div className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-purple-600 to-amber-500 px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider text-white shadow-sm">
            <ShieldCheck className="h-4 w-4" />
            <span>{t('admin.badge')}</span>
            <span>·</span>
            <span>{t(`admin.roles.${currentProfile.role}`)}</span>
          </div>
          <h1 className="text-3xl font-black tracking-tight text-slate-900 dark:text-white sm:text-4xl">
            {t('admin.title')}
          </h1>
          <p className="max-w-2xl text-sm font-medium text-slate-700 dark:text-slate-200">
            {t('admin.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setSuccessMsg(null);
                  setActiveTab(tab.key);
                }}
                className={cn(
                  'inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold transition-all sm:text-sm',
                  active
                    ? 'bg-gradient-to-r from-purple-600 via-violet-600 to-blue-600 text-white shadow-glow'
                    : 'border border-slate-200 bg-white text-slate-800 hover:border-purple-300 hover:bg-purple-50 dark:border-navy-700 dark:bg-navy-800 dark:text-white dark:hover:bg-navy-700'
                )}
              >
                <Icon className="h-4 w-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {loadingData ? (
        <div className="flex min-h-[30vh] items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-purple-600 dark:text-violet-400" />
        </div>
      ) : (
        <>
          {/* OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Super Admin Password-Confirmed Maintenance Mode Panel */}
              {isSuperAdmin && (
                <div
                  className={cn(
                    'uni-card flex flex-col justify-between gap-4 border-2 p-6 sm:flex-row sm:items-center',
                    isMaintenanceOn
                      ? 'border-amber-400 bg-amber-50/70 dark:border-amber-500/50 dark:bg-amber-500/10'
                      : 'border-purple-300/70 dark:border-violet-500/30'
                  )}
                >
                  <div className="flex items-start gap-3.5">
                    <div
                      className={cn(
                        'flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white shadow-sm',
                        isMaintenanceOn
                          ? 'bg-gradient-to-br from-amber-500 to-rose-600'
                          : 'bg-gradient-to-br from-purple-600 to-blue-600'
                      )}
                    >
                      <Wrench className="h-6 w-6" />
                    </div>
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                          {t('admin.maintenance.title')}
                        </h2>
                        <span
                          className={cn(
                            'rounded-full px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider',
                            isMaintenanceOn
                              ? 'bg-amber-500 text-slate-950'
                              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                          )}
                        >
                          {isMaintenanceOn
                            ? t('admin.maintenance.statusActive')
                            : t('admin.maintenance.statusOnline')}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-slate-700 dark:text-slate-200 sm:text-sm">
                        {t('admin.maintenance.subtitle')}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => openMaintenanceModal(!isMaintenanceOn)}
                    className={cn(
                      'inline-flex shrink-0 items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-extrabold text-white shadow-md transition-all',
                      isMaintenanceOn
                        ? 'bg-emerald-600 hover:bg-emerald-700'
                        : 'bg-gradient-to-r from-amber-500 to-rose-600 hover:brightness-110'
                    )}
                  >
                    <Lock className="h-4 w-4" />
                    <span>
                      {isMaintenanceOn
                        ? t('admin.maintenance.disableBtn')
                        : t('admin.maintenance.enableBtn')}
                    </span>
                  </button>
                </div>
              )}

              {overview && (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {[
                    {
                      label: t('admin.stats.totalUsers'),
                      value: overview.totalUsers,
                      accent: 'from-purple-600 to-violet-600',
                      icon: Users,
                    },
                    {
                      label: t('admin.stats.activeUsers'),
                      value: overview.activeUsers,
                      accent: 'from-emerald-500 to-teal-600',
                      icon: UserCheck,
                    },
                    {
                      label: t('admin.stats.suspendedUsers'),
                      value: overview.suspendedUsers,
                      accent: 'from-amber-500 to-orange-600',
                      icon: ShieldAlert,
                    },
                    {
                      label: t('admin.stats.bannedUsers'),
                      value: overview.bannedUsers,
                      accent: 'from-rose-500 to-pink-600',
                      icon: Ban,
                    },
                    {
                      label: t('admin.stats.openReports'),
                      value: overview.openReports,
                      accent: 'from-blue-600 to-indigo-600',
                      icon: FileWarning,
                    },
                    {
                      label: t('admin.stats.activeAnnouncements'),
                      value: overview.activeAnnouncements,
                      accent: 'from-violet-600 to-fuchsia-600',
                      icon: Megaphone,
                    },
                  ].map((card) => {
                    const Icon = card.icon;
                    return (
                      <div key={card.label} className="uni-card flex items-center gap-4 p-5">
                        <div
                          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${card.accent} text-white shadow-sm`}
                        >
                          <Icon className="h-6 w-6" />
                        </div>
                        <div>
                          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                            {card.label}
                          </p>
                          <p className="mt-0.5 text-3xl font-black text-slate-900 dark:text-white">
                            {card.value}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="uni-card p-6">
                <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                  {t('admin.overviewNoteTitle')}
                </h2>
                <p className="mt-1.5 text-sm font-medium leading-relaxed text-slate-700 dark:text-slate-200">
                  {t('admin.overviewNoteBody')}
                </p>
              </div>

              {telemetry && (
                <div className="uni-card space-y-4 p-6">
                  <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    {t('matches.telemetryTitle')}
                  </h2>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="uni-surface p-4">
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                        {t('matches.totalSessions')}
                      </p>
                      <p className="mt-1 text-2xl font-black text-slate-900 dark:text-white">
                        {telemetry.total_sessions}
                      </p>
                    </div>
                    <div className="uni-surface p-4">
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                        {t('matches.activeNow')}
                      </p>
                      <p className="mt-1 text-2xl font-black text-emerald-600 dark:text-emerald-400">
                        {telemetry.active_sessions}
                      </p>
                    </div>
                    <div className="uni-surface p-4">
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                        {t('matches.completedMatches')}
                      </p>
                      <p className="mt-1 text-2xl font-black text-purple-600 dark:text-violet-300">
                        {telemetry.completed_matches}
                      </p>
                    </div>
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                    {telemetry.by_game.map((item) => (
                      <div
                        key={item.slug}
                        className="uni-surface flex items-center justify-between px-4 py-3 text-sm"
                      >
                        <span className="font-bold text-slate-800 dark:text-slate-100">
                          {item.name}
                        </span>
                        <span className="font-black text-purple-600 dark:text-violet-300">
                          {item.matches_played}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* USERS */}
          {activeTab === 'users' && (
            <div className="space-y-4">
              <div className="uni-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                <label className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder={t('admin.users.searchPlaceholder')}
                    className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm font-medium text-slate-900 outline-none focus:border-purple-600 dark:border-navy-700 dark:bg-navy-800 dark:text-white"
                  />
                </label>

                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value as 'all' | UserRole)}
                  className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-800 dark:border-navy-700 dark:bg-navy-800 dark:text-white sm:text-sm"
                >
                  <option value="all">{t('admin.users.allRoles')}</option>
                  <option value="user">{t('admin.roles.user')}</option>
                  <option value="moderator">{t('admin.roles.moderator')}</option>
                  <option value="admin">{t('admin.roles.admin')}</option>
                  <option value="super_admin">{t('admin.roles.super_admin')}</option>
                </select>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'all' | AccountStatus)}
                  className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-800 dark:border-navy-700 dark:bg-navy-800 dark:text-white sm:text-sm"
                >
                  <option value="all">{t('admin.users.allStatuses')}</option>
                  <option value="active">{t('admin.statuses.active')}</option>
                  <option value="suspended">{t('admin.statuses.suspended')}</option>
                  <option value="banned">{t('admin.statuses.banned')}</option>
                </select>
              </div>

              {users.length === 0 ? (
                <div className="uni-card p-8 text-center text-sm font-semibold text-slate-600 dark:text-slate-300">
                  {t('admin.users.empty')}
                </div>
              ) : (
                <div className="space-y-3">
                  {users.map((u) => {
                    const isSelf = u.id === currentProfile.id;
                    const busy = busyUserId === u.id;
                    return (
                      <div
                        key={u.id}
                        className="uni-card flex flex-col justify-between gap-4 p-4 sm:p-5 lg:flex-row lg:items-center"
                      >
                        <div className="flex items-center gap-3.5">
                          <UserAvatar name={u.full_name} avatarUrl={u.avatar_url} size="md" />
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-base font-extrabold text-slate-900 dark:text-white">
                                {u.full_name}
                              </span>
                              <span className="text-xs font-bold text-purple-600 dark:text-violet-300">
                                @{u.username}
                              </span>
                              <RoleBadge role={u.role} />
                              <span
                                className={cn(
                                  'rounded-full px-2.5 py-0.5 text-[11px] font-extrabold',
                                  u.status === 'active' &&
                                    'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300',
                                  u.status === 'suspended' &&
                                    'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
                                  u.status === 'banned' &&
                                    'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300'
                                )}
                              >
                                {t(`admin.statuses.${u.status}`)}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                              {u.university} · {u.department} ({u.academic_year})
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={`/players/${u.username}`}
                            className="uni-btn-secondary px-3.5 py-2 text-xs font-bold"
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            <span>{t('admin.users.viewProfile')}</span>
                          </Link>

                          {!isSelf && isAdminOrHigher && (
                            <select
                              disabled={
                                busy || (!isSuperAdmin && ['admin', 'super_admin'].includes(u.role))
                              }
                              value={u.role}
                              onChange={(e) => void handleRoleChange(u, e.target.value as UserRole)}
                              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 dark:border-navy-700 dark:bg-navy-800 dark:text-white"
                            >
                              <option value="user">{t('admin.roles.user')}</option>
                              <option value="moderator">{t('admin.roles.moderator')}</option>
                              {isSuperAdmin && (
                                <>
                                  <option value="admin">{t('admin.roles.admin')}</option>
                                  <option value="super_admin">{t('admin.roles.super_admin')}</option>
                                </>
                              )}
                            </select>
                          )}

                          {!isSelf && u.status !== 'active' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleStatusChange(u, 'active')}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-60"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>{t('admin.users.restore')}</span>
                            </button>
                          )}

                          {!isSelf && u.status === 'active' && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleStatusChange(u, 'suspended')}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
                              >
                                <ShieldAlert className="h-3.5 w-3.5" />
                                <span>{t('admin.users.suspend')}</span>
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleStatusChange(u, 'banned')}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-rose-700 disabled:opacity-60"
                              >
                                <Ban className="h-3.5 w-3.5" />
                                <span>{t('admin.users.ban')}</span>
                              </button>
                            </>
                          )}

                          {!isSelf && isAdminOrHigher && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleTriggerRecovery(u)}
                              className="uni-btn-secondary px-3.5 py-2 text-xs font-bold"
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                              <span>{t('admin.users.sendRecovery')}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* REPORTS */}
          {activeTab === 'reports' && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {(['all', 'open', 'reviewing', 'resolved', 'dismissed'] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setReportFilter(status)}
                    className={cn(
                      'rounded-xl px-4 py-2 text-xs font-extrabold',
                      reportFilter === status
                        ? 'bg-purple-600 text-white shadow-sm'
                        : 'border border-slate-200 bg-slate-100 text-slate-800 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-100'
                    )}
                  >
                    {t(`admin.reports.${status}`)}
                  </button>
                ))}
              </div>

              {reports.length === 0 ? (
                <div className="uni-card p-8 text-center text-sm font-semibold text-slate-600 dark:text-slate-300">
                  {t('admin.reports.empty')}
                </div>
              ) : (
                <div className="space-y-3">
                  {reports.map((rep) => (
                    <div key={rep.id} className="uni-card space-y-3 p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="rounded-full bg-purple-100 px-2.5 py-0.5 font-extrabold text-purple-800 dark:bg-violet-500/20 dark:text-violet-200">
                            {rep.target_type}
                          </span>
                          <span className="font-bold text-slate-800 dark:text-slate-100">
                            {t('admin.reports.reportedBy', {
                              username: rep.reporter?.username ?? 'user',
                            })}
                          </span>
                          {rep.target_user && (
                            <span className="font-bold text-rose-600 dark:text-rose-400">
                              {t('admin.reports.targetUser', {
                                username: rep.target_user.username,
                              })}
                            </span>
                          )}
                        </div>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-extrabold text-slate-800 dark:bg-navy-800 dark:text-slate-100">
                          {t(`admin.reports.${rep.status}`)}
                        </span>
                      </div>

                      <p className="text-sm font-medium text-slate-900 dark:text-white">
                        {rep.reason}
                      </p>

                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <input
                          type="text"
                          value={reportNotes[rep.id] ?? rep.resolution_note ?? ''}
                          onChange={(e) =>
                            setReportNotes((prev) => ({ ...prev, [rep.id]: e.target.value }))
                          }
                          placeholder={t('admin.reports.notePlaceholder')}
                          className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium dark:border-navy-700 dark:bg-navy-800 dark:text-white"
                        />
                        <div className="flex flex-wrap gap-1.5">
                          {(['reviewing', 'resolved', 'dismissed'] as ReportStatus[]).map((next) => (
                            <button
                              key={next}
                              type="button"
                              onClick={() => void handleResolveReport(rep.id, next)}
                              className="uni-btn-secondary px-3 py-2 text-xs font-bold"
                            >
                              {t(`admin.reports.${next}`)}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ANNOUNCEMENTS */}
          {activeTab === 'announcements' && (
            <div className="grid gap-6 lg:grid-cols-12">
              {isAdminOrHigher && (
                <form
                  onSubmit={handlePublishAnnouncement}
                  className="uni-card space-y-4 p-6 lg:col-span-5"
                >
                  <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    {t('admin.announcements.createTitle')}
                  </h2>
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-100">
                    {t('admin.announcements.titleLabel')}
                    <input
                      type="text"
                      required
                      value={annTitle}
                      onChange={(e) => setAnnTitle(e.target.value)}
                      placeholder={t('admin.announcements.titlePlaceholder')}
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium dark:border-navy-700 dark:bg-navy-800 dark:text-white"
                    />
                  </label>
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-100">
                    {t('admin.announcements.bodyLabel')}
                    <textarea
                      rows={4}
                      required
                      value={annBody}
                      onChange={(e) => setAnnBody(e.target.value)}
                      placeholder={t('admin.announcements.bodyPlaceholder')}
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium dark:border-navy-700 dark:bg-navy-800 dark:text-white"
                    />
                  </label>
                  <button type="submit" disabled={publishing} className="uni-btn-primary w-full font-bold">
                    {publishing && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>
                      {publishing
                        ? t('admin.announcements.publishing')
                        : t('admin.announcements.publish')}
                    </span>
                  </button>
                </form>
              )}

              <div className={cn('space-y-3', isAdminOrHigher ? 'lg:col-span-7' : 'lg:col-span-12')}>
                {announcements.length === 0 ? (
                  <div className="uni-card p-8 text-center text-sm font-semibold text-slate-600 dark:text-slate-300">
                    {t('admin.announcements.empty')}
                  </div>
                ) : (
                  announcements.map((ann) => (
                    <div key={ann.id} className="uni-card space-y-2 p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <span
                            className={cn(
                              'rounded-full px-2.5 py-0.5 text-[11px] font-extrabold',
                              ann.is_active
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                                : 'bg-slate-100 text-slate-700 dark:bg-navy-800 dark:text-slate-300'
                            )}
                          >
                            {ann.is_active
                              ? t('admin.announcements.active')
                              : t('admin.announcements.inactive')}
                          </span>
                          <h3 className="mt-1.5 text-base font-extrabold text-slate-900 dark:text-white">
                            {ann.title}
                          </h3>
                        </div>

                        {isAdminOrHigher && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                void toggleAnnouncementByAdmin(ann.id, !ann.is_active).then(
                                  loadTabData
                                )
                              }
                              className="uni-btn-secondary px-3 py-1.5 text-xs font-bold"
                            >
                              {ann.is_active ? (
                                <EyeOff className="h-3.5 w-3.5" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" />
                              )}
                              <span>
                                {ann.is_active
                                  ? t('admin.announcements.toggleHide')
                                  : t('admin.announcements.toggleActive')}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void deleteAnnouncementByAdmin(ann.id).then(loadTabData)
                              }
                              className="inline-flex items-center gap-1 rounded-xl bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:bg-rose-500/10 dark:text-rose-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>{t('admin.announcements.delete')}</span>
                            </button>
                          </div>
                        )}
                      </div>
                      <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                        {ann.body}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* ACTIVITY LOGS */}
          {activeTab === 'logs' && (
            <div className="uni-card overflow-x-auto">
              {logs.length === 0 ? (
                <p className="p-8 text-center text-sm font-semibold text-slate-600 dark:text-slate-300">
                  {t('admin.logs.empty')}
                </p>
              ) : (
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 dark:border-navy-700 dark:bg-navy-800/70">
                    <tr>
                      <th className="px-4 py-3 font-extrabold">{t('admin.logs.actor')}</th>
                      <th className="px-4 py-3 font-extrabold">{t('admin.logs.action')}</th>
                      <th className="px-4 py-3 font-extrabold">{t('admin.logs.target')}</th>
                      <th className="px-4 py-3 font-extrabold">{t('admin.logs.date')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-navy-700/70">
                    {logs.map((log) => (
                      <tr key={log.id}>
                        <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">
                          @{log.actor?.username ?? 'system'}
                        </td>
                        <td className="px-4 py-3 font-mono font-bold text-purple-700 dark:text-violet-300">
                          {log.action}
                        </td>
                        <td className="px-4 py-3 font-medium">
                          {log.target_user ? `@${log.target_user.username}` : '—'}
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                          {new Date(log.created_at).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </>
      )}

      {/* Super Admin Password-Confirmed Maintenance Modal */}
      {maintModalOpen && isSuperAdmin && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
          onClick={() => {
            if (!maintBusy) setMaintModalOpen(false);
          }}
        >
          <form
            onSubmit={handleConfirmMaintenance}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-navy-700 dark:bg-navy-900"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={cn(
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white',
                    maintTargetState ? 'bg-amber-500' : 'bg-emerald-600'
                  )}
                >
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    {maintTargetState
                      ? t('admin.maintenance.modalTitleEnable')
                      : t('admin.maintenance.modalTitleDisable')}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                    {t('admin.maintenance.modalDesc')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={maintBusy}
                onClick={() => setMaintModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-navy-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {maintError && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
                {maintError}
              </div>
            )}

            {maintTargetState && (
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-100">
                {t('admin.maintenance.messageLabel')}
                <textarea
                  rows={3}
                  value={maintMessage}
                  onChange={(e) => setMaintMessage(e.target.value)}
                  placeholder={t('admin.maintenance.messagePlaceholder')}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 outline-none focus:border-purple-600 dark:border-navy-700 dark:bg-navy-800 dark:text-white"
                />
              </label>
            )}

            <label className="block text-xs font-bold text-slate-800 dark:text-slate-100">
              {t('admin.maintenance.passwordLabel')}
              <div className="relative mt-1.5">
                <input
                  type={showMaintPw ? 'text' : 'password'}
                  required
                  value={maintPassword}
                  onChange={(e) => setMaintPassword(e.target.value)}
                  placeholder={t('admin.maintenance.passwordPlaceholder')}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 pr-10 text-sm font-medium text-slate-900 outline-none focus:border-purple-600 dark:border-navy-700 dark:bg-navy-800 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => setShowMaintPw((prev) => !prev)}
                  className="absolute inset-y-0 right-3 flex items-center text-slate-500 dark:text-slate-400"
                  aria-label="Toggle password visibility"
                >
                  {showMaintPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={maintBusy}
                onClick={() => setMaintModalOpen(false)}
                className="uni-btn-secondary px-4 py-2 text-xs font-bold"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={maintBusy}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-white shadow-sm disabled:opacity-60',
                  maintTargetState
                    ? 'bg-gradient-to-r from-amber-500 to-rose-600'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                )}
              >
                {maintBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Lock className="h-3.5 w-3.5" />
                )}
                <span>{t('admin.maintenance.confirmAction')}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
