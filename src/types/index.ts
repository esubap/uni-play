export type ThemeMode = 'light' | 'dark';

export type LanguageCode = 'en' | 'am' | 'om';

export type UserRole = 'user' | 'moderator' | 'admin' | 'super_admin';

export type AccountStatus = 'active' | 'suspended' | 'banned';

export type GameSlug =
  | 'tic-tac-toe'
  | 'rock-paper-scissors'
  | 'connect-four'
  | 'checkers'
  | 'chess'
  | 'number-guessing'
  | 'math-challenge'
  | 'ludo';

export interface GameDefinition {
  slug: GameSlug;
  titleKey: string;
  descriptionKey: string;
  rulesKey: string;
  category: 'strategy' | 'quick' | 'brain';
  playersLabelKey: string;
  durationLabel: string;
  accentGradient: string;
  stageNumber: number;
  isFeatured?: boolean;
}

export interface LanguageOption {
  code: LanguageCode;
  nativeLabel: string;
  englishLabel: string;
  shortLabel: string;
}

export interface UserProfile {
  id: string;
  full_name: string;
  username: string;
  university: string;
  department: string;
  academic_year: string;
  avatar_url: string | null;
  bio: string | null;
  role: UserRole;
  status: AccountStatus;
  preferred_language: LanguageCode;
  preferred_theme: ThemeMode;
  created_at: string;
  updated_at: string;
}

export interface UserStats {
  user_id: string;
  wins: number;
  losses: number;
  draws: number;
  total_games: number;
  points: number;
  updated_at: string;
}

export interface RegisterPayload {
  fullName: string;
  username: string;
  email: string;
  password: string;
  university: string;
  department: string;
  academicYear: string;
  preferredLanguage: LanguageCode;
  preferredTheme: ThemeMode;
}

export interface ProfileUpdatePayload {
  fullName: string;
  username: string;
  university: string;
  department: string;
  academicYear: string;
  bio: string;
}

export interface Achievement {
  id: string;
  code: string;
  title_key: string;
  description_key: string;
  icon: string;
  points_reward: number;
}

export interface UserAchievementItem {
  achievement: Achievement;
  earned: boolean;
  earned_at: string | null;
}

export interface PublicPlayerView {
  profile: UserProfile;
  stats: UserStats | null;
  achievements: UserAchievementItem[];
}

export type ReportStatus = 'open' | 'reviewing' | 'resolved' | 'dismissed';

export interface ProfileSummary {
  id: string;
  full_name: string;
  username: string;
  avatar_url?: string | null;
  role?: UserRole;
}

export interface ReportItem {
  id: string;
  reporter_id: string;
  target_user_id: string | null;
  target_type: 'user' | 'post' | 'message' | 'match' | 'other';
  target_id: string | null;
  reason: string;
  status: ReportStatus;
  resolution_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  reporter?: ProfileSummary | null;
  target_user?: ProfileSummary | null;
}

export interface AnnouncementItem {
  id: string;
  author_id: string | null;
  title: string;
  body: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  author?: ProfileSummary | null;
}

export interface AdminLogItem {
  id: string;
  actor_id: string | null;
  action: string;
  target_user_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
  actor?: ProfileSummary | null;
  target_user?: ProfileSummary | null;
}

export interface AdminOverviewStats {
  totalUsers: number;
  activeUsers: number;
  suspendedUsers: number;
  bannedUsers: number;
  openReports: number;
  activeAnnouncements: number;
}

export interface SiteSettings {
  id: number;
  maintenance_mode: boolean;
  maintenance_message: string;
  updated_at: string;
  updated_by: string | null;
}

export type GameSessionStatus = 'waiting' | 'active' | 'paused' | 'completed' | 'abandoned';

export interface GameSession {
  id: string;
  game_slug: GameSlug;
  room_code: string;
  status: GameSessionStatus;
  player1_id: string;
  player2_id: string | null;
  player3_id?: string | null;
  player4_id?: string | null;
  current_turn_user_id: string | null;
  winner_id: string | null;
  is_draw: boolean;
  config: Record<string, unknown>;
  state: Record<string, unknown>;
  rematch_p1_accepted: boolean;
  rematch_p2_accepted: boolean;
  rematch_session_id: string | null;
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
  updated_at: string;
  player1?: UserProfile | null;
  player2?: UserProfile | null;
  player3?: UserProfile | null;
  player4?: UserProfile | null;
}

export interface GameResultItem {
  id: string;
  session_id: string;
  game_slug: GameSlug;
  player1_id: string;
  player2_id: string | null;
  winner_id: string | null;
  is_draw: boolean;
  player1_score: number;
  player2_score: number;
  duration_seconds: number;
  summary: Record<string, unknown>;
  created_at: string;
  player1?: ProfileSummary | null;
  player2?: ProfileSummary | null;
}

export type RpsChoice = 'rock' | 'paper' | 'scissors';

export interface RpsRoundHistoryItem {
  round: number;
  p1_choice: RpsChoice;
  p2_choice: RpsChoice;
  winner: 'p1' | 'p2' | 'draw';
}

export type LeaderboardTimeframe = 'weekly' | 'monthly' | 'all_time';

export interface LeaderboardEntry {
  rank: number;
  user_id: string;
  full_name: string;
  username: string;
  university: string;
  avatar_url: string | null;
  role?: UserRole;
  wins: number;
  losses: number;
  draws: number;
  total_games: number;
  points: number;
  win_rate: number;
}

export interface AdminGameTelemetry {
  total_sessions: number;
  active_sessions: number;
  completed_matches: number;
  by_game: Array<{
    slug: GameSlug;
    name: string;
    matches_played: number;
  }>;
}

export type FriendshipStatus = 'pending' | 'accepted' | 'rejected';

export interface FriendshipItem {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: FriendshipStatus;
  created_at: string;
  other_user?: UserProfile | null;
}

export type ChatMessageType = 'text' | 'image' | 'document' | 'voice' | 'video';

export interface ChatConversationSummary {
  conversation_id: string;
  other_user: UserProfile;
  last_message?: ChatMessage | null;
  unread_count: number;
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string | null;
  image_url: string | null;
  message_type?: ChatMessageType;
  media_url?: string | null;
  file_name?: string | null;
  file_size?: number | null;
  mime_type?: string | null;
  duration_seconds?: number | null;
  is_read?: boolean;
  read_at?: string | null;
  edited_at?: string | null;
  deleted_for?: string[];
  forwarded_from_id?: string | null;
  forwarded_from?: ProfileSummary | null;
  is_deleted: boolean;
  created_at: string;
}

export type ReactionEmoji = 'like' | 'love' | 'gg' | 'fire';

export interface PostCommentItem {
  id: string;
  post_id: string;
  author_id: string;
  content: string;
  created_at: string;
  author?: ProfileSummary | null;
}

export interface PostReactionItem {
  id: string;
  post_id: string;
  user_id: string;
  emoji: ReactionEmoji;
}

export interface SocialPostItem {
  id: string;
  author_id: string;
  content: string;
  image_url: string | null;
  created_at: string;
  author?: UserProfile | null;
  comments: PostCommentItem[];
  reactions: PostReactionItem[];
}

export type TreatCategory = 'coffee' | 'tea' | 'juice' | 'snacks' | 'food' | 'other';
export type InvitationStatus = 'pending' | 'accepted' | 'declined' | 'cancelled' | 'completed';

export interface TreatInvitationItem {
  id: string;
  sender_id: string;
  recipient_id: string;
  category: TreatCategory;
  message: string | null;
  suggested_time: string | null;
  meeting_place: string | null;
  status: InvitationStatus;
  created_at: string;
  sender?: ProfileSummary | null;
  recipient?: ProfileSummary | null;
}

export type NotificationType =
  | 'friend_request'
  | 'friend_accepted'
  | 'game_invite'
  | 'match_result'
  | 'message'
  | 'reaction'
  | 'comment'
  | 'treat_invite'
  | 'announcement';

export interface NotificationItem {
  id: string;
  user_id: string;
  type: NotificationType;
  title: string;
  body: string;
  link: string | null;
  is_read: boolean;
  created_at: string;
}
