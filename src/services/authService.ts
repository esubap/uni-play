import { supabase } from '@/services/supabase';
import type { RegisterPayload, UserProfile, UserStats } from '@/types';
import { compressAvatarImage, validateAvatarFile } from '@/utils/avatar';

export class AuthServiceError extends Error {
  code: string;
  constructor(code: string, message?: string) {
    super(message ?? code);
    this.code = code;
  }
}

function mapSupabaseAuthError(message: string): AuthServiceError {
  const lower = message.toLowerCase();
  if (lower.includes('rate limit') || lower.includes('security purposes') || lower.includes('too many') || lower.includes('email rate limit')) {
    return new AuthServiceError('rateLimited', message);
  }
  if (lower.includes('expired')) {
    return new AuthServiceError('otpExpired', message);
  }
  if (lower.includes('invalid') && (lower.includes('token') || lower.includes('otp'))) {
    return new AuthServiceError('otpInvalid', message);
  }
  if (lower.includes('email not confirmed')) {
    return new AuthServiceError('emailNotConfirmed', message);
  }
  if (lower.includes('invalid login credentials')) {
    return new AuthServiceError('invalidCredentials', message);
  }
  if (lower.includes('current password') || lower.includes('current_password')) {
    return new AuthServiceError('invalidCurrentPassword', message);
  }
  if (lower.includes('already registered')) {
    return new AuthServiceError('emailAlreadyRegistered', message);
  }
  if (lower.includes('same password') || lower.includes('different from the old password')) {
    return new AuthServiceError('samePassword', message);
  }
  if (
    lower.includes('password') &&
    (lower.includes('at least') || lower.includes('character') || lower.includes('weak'))
  ) {
    return new AuthServiceError('passwordWeak', message);
  }
  if (
    lower.includes('could not find the function') ||
    lower.includes('does not exist') ||
    lower.includes('schema cache') ||
    lower.includes('database error saving new user')
  ) {
    return new AuthServiceError('databaseSetupIncomplete', message);
  }
  if (lower.includes('sending confirmation email') || lower.includes('smtp') || lower.includes('error sending')) {
    return new AuthServiceError('emailDeliveryFailed', message);
  }
  if (lower.includes('signups not allowed') || lower.includes('signup is disabled')) {
    return new AuthServiceError('signupsDisabled', message);
  }
  return new AuthServiceError('unknown', message);
}

function requireClient() {
  if (!supabase) {
    throw new AuthServiceError('supabaseNotConfigured');
  }
  return supabase;
}

export async function checkUsernameAvailable(username: string): Promise<boolean> {
  const client = requireClient();
  const normalized = username.trim();
  const { data, error } = await client.rpc('check_username_available', {
    p_username: normalized,
  });
  if (error) {
    throw mapSupabaseAuthError(error.message);
  }
  return Boolean(data);
}

export async function signUpWithOtp(payload: RegisterPayload): Promise<void> {
  const client = requireClient();
  const normalizedUsername = payload.username.trim();

  const available = await checkUsernameAvailable(normalizedUsername);
  if (!available) {
    throw new AuthServiceError('usernameTaken');
  }

  const { data, error } = await client.auth.signUp({
    email: payload.email.trim().toLowerCase(),
    password: payload.password,
    options: {
      data: {
        full_name: payload.fullName.trim(),
        username: normalizedUsername,
        university: payload.university.trim(),
        department: payload.department.trim(),
        academic_year: payload.academicYear.trim(),
        preferred_language: payload.preferredLanguage,
        preferred_theme: payload.preferredTheme,
      },
    },
  });

  if (error) {
    throw mapSupabaseAuthError(error.message);
  }

  // Supabase returns empty identities when an email is already registered and confirmed
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new AuthServiceError('emailAlreadyRegistered');
  }

  // If Supabase has "Confirm email" turned OFF, signUp returns an active session immediately without sending an OTP
  if (data.session) {
    await client.auth.signOut();
    throw new AuthServiceError('emailConfirmDisabled');
  }
}

export async function verifySignupOtp(email: string, token: string): Promise<string | null> {
  const client = requireClient();
  const { data, error } = await client.auth.verifyOtp({
    email: email.trim().toLowerCase(),
    token: token.trim(),
    type: 'signup',
  });

  if (error) {
    throw mapSupabaseAuthError(error.message);
  }
  return data.user?.id ?? null;
}

export async function resendSignupOtp(email: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.auth.resend({
    type: 'signup',
    email: email.trim().toLowerCase(),
  });
  if (error) {
    throw mapSupabaseAuthError(error.message);
  }
}

export async function uploadInitialAvatar(userId: string, file: File): Promise<string | null> {
  const client = requireClient();
  const validation = validateAvatarFile(file);
  if (!validation.valid) {
    return null;
  }

  const compressed = await compressAvatarImage(file);
  const path = `${userId}/avatar-${Date.now()}.webp`;

  const { error: uploadError } = await client.storage.from('avatars').upload(path, compressed, {
    contentType: 'image/webp',
    upsert: true,
  });
  if (uploadError) {
    return null;
  }

  const { data: publicUrlData } = client.storage.from('avatars').getPublicUrl(path);
  const avatarUrl = publicUrlData.publicUrl;

  await client.from('profiles').update({ avatar_url: avatarUrl }).eq('id', userId);
  return avatarUrl;
}

export async function signInWithEmail(email: string, password: string): Promise<UserProfile | null> {
  const client = requireClient();
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });

  if (error) {
    throw mapSupabaseAuthError(error.message);
  }

  if (!data.user) {
    throw new AuthServiceError('unknown');
  }

  const profile = await fetchProfile(data.user.id);
  if (profile && profile.status !== 'active') {
    await client.auth.signOut();
    throw new AuthServiceError(
      profile.status === 'banned' ? 'accountBanned' : 'accountSuspended'
    );
  }
  return profile;
}

export async function sendPasswordRecovery(email: string): Promise<void> {
  const client = requireClient();
  const redirectTo =
    typeof window !== 'undefined' ? `${window.location.origin}/auth/reset-password` : undefined;

  const { error } = await client.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo,
  });
  if (error) {
    throw mapSupabaseAuthError(error.message);
  }
}

export async function verifyRecoveryOtp(email: string, token: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.auth.verifyOtp({
    email: email.trim().toLowerCase(),
    token: token.trim(),
    type: 'recovery',
  });
  if (error) {
    throw mapSupabaseAuthError(error.message);
  }
}

export async function updatePassword(newPassword: string): Promise<void> {
  const client = requireClient();
  const { error } = await client.auth.updateUser({
    password: newPassword,
  });
  if (error) {
    throw mapSupabaseAuthError(error.message);
  }
}

export async function changePasswordWithCurrent(
  email: string,
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const client = requireClient();
  if (newPassword === currentPassword) {
    throw new AuthServiceError('samePassword');
  }

  // Verify current password first so invalid current passwords are always caught cleanly
  const { error: checkError } = await client.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password: currentPassword,
  });
  if (checkError) {
    throw new AuthServiceError('invalidCurrentPassword');
  }

  const { error } = await client.auth.updateUser({
    password: newPassword,
    current_password: currentPassword,
  });
  if (error) {
    throw mapSupabaseAuthError(error.message);
  }
}

export async function signOutUser(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}

export async function fetchProfile(userId: string): Promise<UserProfile | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    return null;
  }
  return data as UserProfile | null;
}

export async function fetchUserStats(userId: string): Promise<UserStats | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('user_stats')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    return null;
  }
  return data as UserStats | null;
}
