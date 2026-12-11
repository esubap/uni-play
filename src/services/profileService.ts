import { AuthServiceError, checkUsernameAvailable } from '@/services/authService';
import { supabase } from '@/services/supabase';
import type {
  Achievement,
  LanguageCode,
  ProfileUpdatePayload,
  PublicPlayerView,
  ThemeMode,
  UserAchievementItem,
  UserProfile,
  UserStats,
} from '@/types';
import { compressAvatarImage, validateAvatarFile } from '@/utils/avatar';

function requireClient() {
  if (!supabase) {
    throw new AuthServiceError('supabaseNotConfigured');
  }
  return supabase;
}

function extractAvatarStoragePath(avatarUrl: string | null | undefined): string | null {
  if (!avatarUrl) return null;
  const marker = '/storage/v1/object/public/avatars/';
  const index = avatarUrl.indexOf(marker);
  if (index === -1) return null;
  return decodeURIComponent(avatarUrl.slice(index + marker.length));
}

export async function updateMyProfile(
  userId: string,
  currentUsername: string,
  payload: ProfileUpdatePayload
): Promise<UserProfile> {
  const client = requireClient();
  const nextUsername = payload.username.trim();

  if (nextUsername.toLowerCase() !== currentUsername.toLowerCase()) {
    const available = await checkUsernameAvailable(nextUsername);
    if (!available) {
      throw new AuthServiceError('usernameTaken');
    }
  }

  const trimmedBio = payload.bio.trim();

  const { data, error } = await client
    .from('profiles')
    .update({
      full_name: payload.fullName.trim(),
      username: nextUsername,
      university: payload.university.trim(),
      department: payload.department.trim(),
      academic_year: payload.academicYear.trim(),
      bio: trimmedBio.length > 0 ? trimmedBio : null,
    })
    .eq('id', userId)
    .select('*')
    .single();

  if (error) {
    if (error.message.toLowerCase().includes('duplicate') || error.code === '23505') {
      throw new AuthServiceError('usernameTaken');
    }
    throw new AuthServiceError('unknown', error.message);
  }

  return data as UserProfile;
}

export async function uploadMyAvatar(
  userId: string,
  file: File,
  previousAvatarUrl?: string | null
): Promise<string> {
  const client = requireClient();
  const validation = validateAvatarFile(file);
  if (!validation.valid) {
    throw new AuthServiceError(
      validation.errorKey === 'tooLarge' ? 'avatarTooLarge' : 'avatarInvalidType'
    );
  }

  const compressed = await compressAvatarImage(file);
  const nextPath = `${userId}/avatar-${Date.now()}.webp`;

  const { error: uploadError } = await client.storage
    .from('avatars')
    .upload(nextPath, compressed, {
      contentType: 'image/webp',
      upsert: true,
    });

  if (uploadError) {
    throw new AuthServiceError('avatarUploadFailed', uploadError.message);
  }

  const { data: urlData } = client.storage.from('avatars').getPublicUrl(nextPath);
  const newUrl = urlData.publicUrl;

  const { error: updateError } = await client
    .from('profiles')
    .update({ avatar_url: newUrl })
    .eq('id', userId);

  if (updateError) {
    throw new AuthServiceError('avatarUploadFailed', updateError.message);
  }

  const oldPath = extractAvatarStoragePath(previousAvatarUrl);
  if (oldPath && oldPath !== nextPath && oldPath.startsWith(`${userId}/`)) {
    await client.storage.from('avatars').remove([oldPath]);
  }

  return newUrl;
}

export async function removeMyAvatar(
  userId: string,
  previousAvatarUrl?: string | null
): Promise<void> {
  const client = requireClient();

  const { error: updateError } = await client
    .from('profiles')
    .update({ avatar_url: null })
    .eq('id', userId);

  if (updateError) {
    throw new AuthServiceError('avatarRemoveFailed', updateError.message);
  }

  const oldPath = extractAvatarStoragePath(previousAvatarUrl);
  if (oldPath && oldPath.startsWith(`${userId}/`)) {
    await client.storage.from('avatars').remove([oldPath]);
  }
}

export async function syncUserPreferences(
  userId: string,
  prefs: { preferred_language?: LanguageCode; preferred_theme?: ThemeMode }
): Promise<void> {
  if (!supabase) return;
  await supabase.from('profiles').update(prefs).eq('id', userId);
}

export async function fetchUserAchievements(userId: string): Promise<UserAchievementItem[]> {
  if (!supabase) return [];

  const [{ data: catalogData, error: catalogErr }, { data: earnedData }] = await Promise.all([
    supabase.from('achievements').select('*').order('points_reward', { ascending: true }),
    supabase
      .from('user_achievements')
      .select('achievement_id, earned_at')
      .eq('user_id', userId),
  ]);

  if (catalogErr || !catalogData) {
    return [];
  }

  const earnedMap = new Map<string, string>();
  for (const row of earnedData ?? []) {
    earnedMap.set(row.achievement_id as string, row.earned_at as string);
  }

  return (catalogData as Achievement[]).map((achievement) => ({
    achievement,
    earned: earnedMap.has(achievement.id),
    earned_at: earnedMap.get(achievement.id) ?? null,
  }));
}

export async function fetchPlayerProfileByUsername(
  username: string
): Promise<PublicPlayerView | null> {
  const client = requireClient();
  const clean = username.trim().replace(/_/g, '\\_');

  const { data: profileData, error } = await client
    .from('profiles')
    .select('*')
    .ilike('username', clean)
    .maybeSingle();

  if (error || !profileData) {
    return null;
  }

  const profile = profileData as UserProfile;
  const [{ data: statsData }, achievements] = await Promise.all([
    client.from('user_stats').select('*').eq('user_id', profile.id).maybeSingle(),
    fetchUserAchievements(profile.id),
  ]);

  return {
    profile,
    stats: (statsData as UserStats | null) ?? null,
    achievements,
  };
}
