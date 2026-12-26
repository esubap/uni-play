import { Component, lazy, Suspense, useEffect, type ErrorInfo, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { BrowserRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ProtectedRoute } from '@/components/common/ProtectedRoute';
import { AuthProvider } from '@/contexts/AuthContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { useAuth } from '@/hooks/useAuth';
import { MainLayout } from '@/layouts/MainLayout';
import { markConversationRead, sendChatMessage } from '@/services/chatService';
import { markNotificationRead } from '@/services/socialService';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Unexpected application error' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Uni Play runtime error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-white px-4 text-center text-slate-900 dark:bg-navy-900 dark:text-slate-100">
          <div className="max-w-md rounded-2xl border border-rose-300 bg-rose-50 p-6 dark:border-rose-500/30 dark:bg-rose-500/10">
            <h1 className="text-lg font-extrabold text-rose-700 dark:text-rose-300">
              Something went wrong loading Uni Play
            </h1>
            <p className="mt-2 break-words text-xs text-slate-600 dark:text-slate-300">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-xl bg-purple-600 px-4 py-2 text-xs font-bold text-white hover:bg-purple-700"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const HomePage = lazy(() => import('@/pages/HomePage').then((m) => ({ default: m.HomePage })));
const GameCenterPage = lazy(() =>
  import('@/pages/GameCenterPage').then((m) => ({ default: m.GameCenterPage }))
);
const SettingsPage = lazy(() =>
  import('@/pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const AuthPage = lazy(() => import('@/pages/AuthPage').then((m) => ({ default: m.AuthPage })));
const ResetPasswordPage = lazy(() =>
  import('@/pages/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage }))
);
const DashboardPage = lazy(() =>
  import('@/pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const ProfilePage = lazy(() =>
  import('@/pages/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);
const PlayerProfilePage = lazy(() =>
  import('@/pages/PlayerProfilePage').then((m) => ({ default: m.PlayerProfilePage }))
);
const AdminPage = lazy(() => import('@/pages/AdminPage').then((m) => ({ default: m.AdminPage })));
const LeaderboardPage = lazy(() =>
  import('@/pages/LeaderboardPage').then((m) => ({ default: m.LeaderboardPage }))
);
const MatchesPage = lazy(() =>
  import('@/pages/MatchesPage').then((m) => ({ default: m.MatchesPage }))
);
const MatchDetailsPage = lazy(() =>
  import('@/pages/MatchDetailsPage').then((m) => ({ default: m.MatchDetailsPage }))
);
const ChatPage = lazy(() => import('@/pages/ChatPage').then((m) => ({ default: m.ChatPage })));
const SocialPage = lazy(() =>
  import('@/pages/SocialPage').then((m) => ({ default: m.SocialPage }))
);
const NotFoundPage = lazy(() =>
  import('@/pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage }))
);

const TicTacToePage = lazy(() =>
  import('@/pages/games/TicTacToePage').then((m) => ({ default: m.TicTacToePage }))
);
const RockPaperScissorsPage = lazy(() =>
  import('@/pages/games/RockPaperScissorsPage').then((m) => ({
    default: m.RockPaperScissorsPage,
  }))
);
const ConnectFourPage = lazy(() =>
  import('@/pages/games/ConnectFourPage').then((m) => ({ default: m.ConnectFourPage }))
);
const CheckersPage = lazy(() =>
  import('@/pages/games/CheckersPage').then((m) => ({ default: m.CheckersPage }))
);
const ChessPage = lazy(() =>
  import('@/pages/games/ChessPage').then((m) => ({ default: m.ChessPage }))
);
const NumberGuessingPage = lazy(() =>
  import('@/pages/games/NumberGuessingPage').then((m) => ({
    default: m.NumberGuessingPage,
  }))
);
const MathChallengePage = lazy(() =>
  import('@/pages/games/MathChallengePage').then((m) => ({
    default: m.MathChallengePage,
  }))
);
const LudoPage = lazy(() =>
  import('@/pages/games/LudoPage').then((m) => ({
    default: m.LudoPage,
  }))
);

function RouteFallback() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <Loader2 className="h-8 w-8 animate-spin text-purple-600 dark:text-violet-400" />
    </div>
  );
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function ServiceWorkerNavigationBridge() {
  const navigate = useNavigate();
  const { user } = useAuth();

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

    const onMessage = (event: MessageEvent) => {
      const data = event.data as {
        type?: string;
        action?: string;
        url?: string;
        conversationId?: string | null;
        notificationId?: string | null;
        replyText?: string;
      } | null;

      if (!data) return;

      if (data.type === 'UNIPLAY_NOTIFICATION_CLICK' && data.url) {
        navigate(data.url);
        return;
      }

      if (data.type === 'UNIPLAY_NOTIFICATION_ACTION') {
        if (data.action === 'mark_read' && user) {
          if (data.conversationId) {
            void markConversationRead(data.conversationId, user.id);
          } else if (data.notificationId) {
            void markNotificationRead(data.notificationId).then(() => {
              window.dispatchEvent(new CustomEvent('uniplay:notifications-changed'));
            });
          }
          return;
        }

        if (data.action === 'reply' && data.replyText && data.conversationId && user) {
          void sendChatMessage({
            conversationId: data.conversationId,
            senderId: user.id,
            content: data.replyText,
          }).then(() => markConversationRead(data.conversationId!, user.id));
          return;
        }

        if (data.url) {
          navigate(data.url);
        }
      }
    };

    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', onMessage);
    };
  }, [navigate, user]);

  return null;
}

export function App() {
  return (
    <AppErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <BrowserRouter>
            <ScrollToTop />
            <ServiceWorkerNavigationBridge />
            <MainLayout>
              <Suspense fallback={<RouteFallback />}>
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/games" element={<GameCenterPage />} />
                <Route path="/games/tic-tac-toe" element={<TicTacToePage />} />
                <Route path="/games/rock-paper-scissors" element={<RockPaperScissorsPage />} />
                <Route path="/games/connect-four" element={<ConnectFourPage />} />
                <Route path="/games/checkers" element={<CheckersPage />} />
                <Route path="/games/chess" element={<ChessPage />} />
                <Route path="/games/number-guessing" element={<NumberGuessingPage />} />
                <Route path="/games/math-challenge" element={<MathChallengePage />} />
                <Route path="/games/ludo" element={<LudoPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="/auth" element={<AuthPage />} />
                <Route path="/auth/reset-password" element={<ResetPasswordPage />} />
                <Route
                  path="/dashboard"
                  element={
                    <ProtectedRoute>
                      <DashboardPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/profile"
                  element={
                    <ProtectedRoute>
                      <ProfilePage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/players/:username"
                  element={
                    <ProtectedRoute>
                      <PlayerProfilePage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin"
                  element={
                    <ProtectedRoute>
                      <AdminPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="/leaderboard" element={<LeaderboardPage />} />
                <Route
                  path="/matches"
                  element={
                    <ProtectedRoute>
                      <MatchesPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/matches/:sessionId"
                  element={
                    <ProtectedRoute>
                      <MatchDetailsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/chat"
                  element={
                    <ProtectedRoute>
                      <ChatPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/social"
                  element={
                    <ProtectedRoute>
                      <SocialPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </Suspense>
          </MainLayout>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
    </AppErrorBoundary>
  );
}

export default App;
