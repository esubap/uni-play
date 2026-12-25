import { AuthServiceError } from '@/services/authService';
import { supabase } from '@/services/supabase';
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

function requireClient() {
  if (!supabase) {
    throw new AuthServiceError('supabaseNotConfigured');
  }
  return supabase;
}

export async function fetchAdminOverviewStats(): Promise<AdminOverviewStats> {
  const client = requireClient();
  const [
    { count: totalUsers },
    { count: activeUsers },
    { count: suspendedUsers },
    { count: bannedUsers },
    { count: openReports },
    { count: activeAnnouncements },
  ] = await Promise.all([
    client.from('profiles').select('id', { count: 'exact', head: true }),
    client.from('profiles').select('id', { count: 'exact', head: true }).eq('status', 'active'),
    client.from('profiles').select('id', { count: 'exact', head: true }).eq('status', 'suspended'),
    client.from('profiles').select('id', { count: 'exact', head: true }).eq('status', 'banned'),
    client.from('reports').select('id', { count: 'exact', head: true }).in('status', ['open', 'reviewing']),
    client.from('announcements').select('id', { count: 'exact', head: true }).eq('is_active', true),
  ]);

  return {
    totalUsers: totalUsers ?? 0,
    activeUsers: activeUsers ?? 0,
    suspendedUsers: suspendedUsers ?? 0,
    bannedUsers: bannedUsers ?? 0,
    openReports: openReports ?? 0,
    activeAnnouncements: activeAnnouncements ?? 0,
  };
}

export async function fetchUsersForAdmin(
  search: string,
  roleFilter: 'all' | UserRole,
  statusFilter: 'all' | AccountStatus,
  limit = 50
): Promise<UserProfile[]> {
  const client = requireClient();
  let query = client
    .from('profiles')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (roleFilter !== 'all') {
    query = query.eq('role', roleFilter);
  }
  if (statusFilter !== 'all') {
    query = query.eq('status', statusFilter);
  }
  const cleanSearch = search.trim();
  if (cleanSearch.length > 0) {
    query = query.or(
      `full_name.ilike.%${cleanSearch}%,username.ilike.%${cleanSearch}%,university.ilike.%${cleanSearch}%`
    );
  }

  const { data, error } = await query;
  if (error) {
    throw new AuthServiceError('unknown', error.message);
  }
  return (data ?? []) as UserProfile[];
}

export async function moderateAccountStatus(
  targetUserId: string,
  newStatus: AccountStatus,
  reason?: string,
  suspendedUntil?: string | null
): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc('admin_update_account_status', {
    p_target_user_id: targetUserId,
    p_new_status: newStatus,
    p_reason: reason?.trim() || null,
    p_suspended_until: suspendedUntil || null,
  });
  if (error) {
    throw new AuthServiceError('unknown', error.message);
  }
}

export async function updateUserRoleByAdmin(
  targetUserId: string,
  newRole: UserRole
): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc('admin_update_user_role', {
    p_target_user_id: targetUserId,
    p_new_role: newRole,
  });
  if (error) {
    throw new AuthServiceError('unknown', error.message);
  }
}

export async function triggerAdminPasswordRecovery(targetUserId: string): Promise<void> {
  const client = requireClient();
  const redirectTo =
    typeof window !== 'undefined' ? `${window.location.origin}/auth/reset-password` : undefined;

  const { data, error } = await client.functions.invoke('admin-password-recovery', {
    body: { targetUserId, redirectTo },
  });

  if (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string') {
    throw new AuthServiceError('unknown', data.error);
  }

  if (error) {
    let detail = error.message;
    const context = (error as { context?: Response }).context;
    if (context && typeof context.json === 'function') {
      try {
        const body = (await context.json()) as { error?: string; message?: string };
        if (body?.error || body?.message) {
          detail = body.error ?? body.message ?? detail;
          throw new AuthServiceError('unknown', detail);
        }
      } catch (inner) {
        if (inner instanceof AuthServiceError) throw inner;
      }
    }
    throw new AuthServiceError('recoveryEdgeFunctionUnavailable', detail);
  }
}

export async function fetchReportsForAdmin(
  statusFilter: 'all' | ReportStatus = 'all'
): Promise<ReportItem[]> {
  const client = requireClient();
  let query = client
    .from('reports')
    .select(
      '*, reporter:profiles!reports_reporter_id_fkey(id, full_name, username, avatar_url), target_user:profiles!reports_target_user_id_fkey(id, full_name, username, avatar_url)'
    )
    .order('created_at', { ascending: false })
    .limit(50);

  if (statusFilter !== 'all') {
    query = query.eq('status', statusFilter);
  }

  const { data, error } = await query;
  if (error) {
    throw new AuthServiceError('unknown', error.message);
  }
  return (data ?? []) as ReportItem[];
}

export async function resolveReportByAdmin(
  reportId: string,
  status: ReportStatus,
  resolutionNote?: string
): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc('admin_resolve_report', {
    p_report_id: reportId,
    p_status: status,
    p_resolution_note: resolutionNote?.trim() || null,
  });
  if (error) {
    throw new AuthServiceError('unknown', error.message);
  }
}

export async function submitReport(payload: {
  reporterId: string;
  targetUserId?: string | null;
  targetType: 'user' | 'post' | 'message' | 'match' | 'other';
  targetId?: string | null;
  reason: string;
}): Promise<void> {
  const client = requireClient();
  const { error } = await client.from('reports').insert({
    reporter_id: payload.reporterId,
    target_user_id: payload.targetUserId ?? null,
    target_type: payload.targetType,
    target_id: payload.targetId ?? null,
    reason: payload.reason.trim(),
  });
  if (error) {
    throw new AuthServiceError('unknown', error.message);
  }
}

export async function fetchAnnouncements(activeOnly = false): Promise<AnnouncementItem[]> {
  if (!supabase) return [];
  let query = supabase
    .from('announcements')
    .select('*, author:profiles!announcements_author_id_fkey(id, full_name, username)')
    .order('created_at', { ascending: false })
    .limit(20);

  if (activeOnly) {
    query = query.eq('is_active', true);
  }

  const { data, error } = await query;
  if (error) return [];
  return (data ?? []) as AnnouncementItem[];
}

export async function createAnnouncementByAdmin(title: string, body: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc('admin_create_announcement', {
    p_title: title.trim(),
    p_body: body.trim(),
  });
  if (error) {
    throw new AuthServiceError('unknown', error.message);
  }
}

export async function toggleAnnouncementByAdmin(id: string, isActive: boolean): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc('admin_toggle_announcement', {
    p_announcement_id: id,
    p_is_active: isActive,
  });
  if (error) {
    throw new AuthServiceError('unknown', error.message);
  }
}

export async function deleteAnnouncementByAdmin(id: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.rpc('admin_delete_announcement', {
    p_announcement_id: id,
  });
  if (error) {
    throw new AuthServiceError('unknown', error.message);
  }
}

export async function fetchAdminLogs(limit = 50): Promise<AdminLogItem[]> {
  const client = requireClient();
  const { data, error } = await client
    .from('admin_logs')
    .select(
      '*, actor:profiles!admin_logs_actor_id_fkey(id, full_name, username), target_user:profiles!admin_logs_target_user_id_fkey(id, full_name, username)'
    )
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    throw new AuthServiceError('unknown', error.message);
  }
  return (data ?? []) as AdminLogItem[];
}

export async function fetchAdminGameTelemetry(): Promise<AdminGameTelemetry | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('get_admin_game_telemetry');
  if (error || !data) return null;
  return data as AdminGameTelemetry;
}

export async function fetchSiteSettings(): Promise<SiteSettings | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('site_settings')
    .select('*')
    .eq('id', 1)
    .maybeSingle();
  if (error || !data) return null;
  return data as SiteSettings;
}

export function subscribeToSiteSettings(
  onUpdate: (settings: SiteSettings) => void
): () => void {
  if (!supabase) return () => {};
  const channel = supabase
    .channel(`site_settings_${Math.random().toString(36).slice(2, 7)}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'site_settings',
        filter: 'id=eq.1',
      },
      (payload) => {
        if (payload.new && typeof payload.new === 'object' && 'maintenance_mode' in payload.new) {
          onUpdate(payload.new as SiteSettings);
        }
      }
    )
    .subscribe();

  return () => {
    void supabase?.removeChannel(channel);
  };
}

export async function setMaintenanceModeWithPassword(
  email: string,
  adminPassword: string,
  enabled: boolean,
  message?: string
): Promise<SiteSettings> {
  const client = requireClient();

  if (!adminPassword) {
    throw new AuthServiceError('invalidCurrentPassword');
  }

  const { error: checkError } = await client.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password: adminPassword,
  });
  if (checkError) {
    throw new AuthServiceError('invalidCurrentPassword');
  }

  const { data, error } = await client.rpc('admin_set_maintenance_mode', {
    p_enabled: enabled,
    p_message: message?.trim() || null,
  });

  if (error || !data) {
    throw new AuthServiceError('unknown', error?.message);
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('uniplay:site-settings-changed'));
  }

  return data as SiteSettings;
}
