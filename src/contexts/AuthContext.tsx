import {
  createContext,
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import {
  fetchProfile,
  fetchUserStats,
  signOutUser,
} from '@/services/authService';
import { fetchUserAchievements } from '@/services/profileService';
import { isSupabaseConfigured, supabase } from '@/services/supabase';
import type { UserAchievementItem, UserProfile, UserStats } from '@/types';

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: UserProfile | null;
  stats: UserStats | null;
  achievements: UserAchievementItem[];
  loading: boolean;
  isRecoveryMode: boolean;
  clearRecoveryMode: () => void;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [stats, setStats] = useState<UserStats | null>(null);
  const [achievements, setAchievements] = useState<UserAchievementItem[]>([]);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [isRecoveryMode, setIsRecoveryMode] = useState<boolean>(false);

  const loadUserDetails = useCallback(async (userId: string | undefined) => {
    if (!userId) {
      setProfile(null);
      setStats(null);
      setAchievements([]);
      return;
    }
    const [profileData, statsData, achievementData] = await Promise.all([
      fetchProfile(userId),
      fetchUserStats(userId),
      fetchUserAchievements(userId),
    ]);
    if (profileData && profileData.status !== 'active') {
      await signOutUser();
      setSession(null);
      setUser(null);
      setProfile(null);
      setStats(null);
      setAchievements([]);
      return;
    }
    setProfile(profileData);
    setStats(statsData);
    setAchievements(achievementData);
  }, []);

  const refreshProfile = useCallback(async () => {
    await loadUserDetails(user?.id);
  }, [loadUserDetails, user?.id]);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;

    void supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setUser(data.session?.user ?? null);
      await loadUserDetails(data.session?.user?.id);
      if (mounted) setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;
      if (event === 'PASSWORD_RECOVERY') {
        setIsRecoveryMode(true);
      }
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      void loadUserDetails(nextSession?.user?.id);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [loadUserDetails]);

  const signOut = useCallback(async () => {
    await signOutUser();
    setSession(null);
    setUser(null);
    setProfile(null);
    setStats(null);
    setAchievements([]);
    setIsRecoveryMode(false);
  }, []);

  const clearRecoveryMode = useCallback(() => {
    setIsRecoveryMode(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        stats,
        achievements,
        loading,
        isRecoveryMode,
        clearRecoveryMode,
        refreshProfile,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
