import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  ArrowDown,
  Ban,
  Camera,
  Check,
  CheckCheck,
  CheckCircle2,
  CheckSquare,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Flag,
  Forward,
  Gamepad2,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Mic,
  Paperclip,
  Pencil,
  Search,
  Send,
  Smile,
  Square,
  Trash2,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  DeleteMessagesModal,
  ForwardMessagesModal,
  ImageLightboxModal,
} from '@/components/chat/ChatModals';
import { ChatPlayerProfileModal } from '@/components/chat/ChatPlayerProfileModal';
import { BackButton } from '@/components/common/BackButton';
import { RoleBadge } from '@/components/common/RoleBadge';
import { UserAvatar } from '@/components/common/UserAvatar';
import { GAME_CATALOG } from '@/games/catalog';
import { useAuth } from '@/hooks/useAuth';
import { submitReport } from '@/services/adminService';
import {
  blockUser,
  deleteChatMessages,
  editChatMessage,
  fetchConversationMessages,
  fetchConversationsForUser,
  fetchFriendshipsAndBlocks,
  forwardChatMessages,
  getOrCreateDmConversation,
  hydrateMessagesWithForwardProfiles,
  inviteFriendToGame,
  markConversationRead,
  removeFriendship,
  respondToFriendRequest,
  searchUsersByUsername,
  sendChatMessage,
  sendFriendRequest,
  subscribeToChatRoom,
  subscribeToInboxUpdates,
  unblockUser,
} from '@/services/chatService';
import type {
  ChatConversationSummary,
  ChatMessage,
  FriendshipItem,
  GameSlug,
  ProfileSummary,
  UserProfile,
} from '@/types';
import { cn } from '@/utils/cn';
import { setActiveChatConversationId } from '@/utils/pwaNotifications';

const QUICK_EMOJIS = ['😊', '😂', '🔥', '🎮', '👏', '👍', '🎉', '☕', '❤️', '🙌'];

interface StagedAttachment {
  kind: 'image' | 'document' | 'voice' | 'video';
  file: File;
  previewUrl: string | null;
  durationSeconds?: number;
}

function formatDuration(seconds: number | null | undefined): string {
  const s = Math.max(0, Math.round(seconds ?? 0));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatMessageTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function ChatPage() {
  const { t } = useTranslation();
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tab, setTab] = useState<'chat' | 'friends'>('chat');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<UserProfile[]>([]);
  const [discoveredPlayers, setDiscoveredPlayers] = useState<UserProfile[]>([]);
  const [friends, setFriends] = useState<FriendshipItem[]>([]);
  const [incoming, setIncoming] = useState<FriendshipItem[]>([]);
  const [outgoing, setOutgoing] = useState<FriendshipItem[]>([]);
  const [blockedIds, setBlockedIds] = useState<string[]>([]);

  const [conversations, setConversations] = useState<ChatConversationSummary[]>([]);
  const [activeConv, setActiveConv] = useState<ChatConversationSummary | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [msgText, setMsgText] = useState('');
  const [sending, setSending] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);
  const [inviteGameSlug, setInviteGameSlug] = useState<GameSlug>('tic-tac-toe');
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Telegram-style attachments & recording
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [showEmojiBar, setShowEmojiBar] = useState(false);
  const [staged, setStaged] = useState<StagedAttachment | null>(null);
  const [recordMode, setRecordMode] = useState<'voice' | 'video'>('voice');
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  // Smart scroll & down arrow
  const [showDownArrow, setShowDownArrow] = useState(false);

  // Selection, Edit, Forward, Delete, Profile preview, Lightbox
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [deleteTargetIds, setDeleteTargetIds] = useState<string[] | null>(null);
  const [forwardModalOpen, setForwardModalOpen] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [profileModalTarget, setProfileModalTarget] = useState<{
    username: string;
    fallback?: ProfileSummary | UserProfile | null;
    isCurrentUser?: boolean;
  } | null>(null);

  // Downloaded documents cache in localStorage
  const [downloadedDocIds, setDownloadedDocIds] = useState<string[]>([]);

  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);

  const typingTimerRef = useRef<number | null>(null);
  const sendTypingRef = useRef<(() => void) | null>(null);
  const isNearBottomRef = useRef(true);
  const pendingInitialScrollConvRef = useRef<string | null>(null);
  const lastMarkedConvCountRef = useRef<Record<string, number>>({});

  // Long-press & recording refs
  const longPressTimerRef = useRef<number | null>(null);
  const justLongPressedRef = useRef(false);
  const longPressClearTimerRef = useRef<number | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const isHoldingRecordRef = useRef(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordIntervalRef = useRef<number | null>(null);
  const recordStartTimeRef = useRef<number>(0);

  // Load downloaded docs tracking per user
  useEffect(() => {
    if (!user) return;
    try {
      const raw = localStorage.getItem(`uniplay_downloaded_docs_${user.id}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setDownloadedDocIds(parsed as string[]);
      }
    } catch {
      // ignore storage failure
    }
  }, [user]);

  const markDocDownloadedLocal = useCallback(
    (msgId: string) => {
      if (!user) return;
      setDownloadedDocIds((prev) => {
        if (prev.includes(msgId)) return prev;
        const next = [...prev, msgId].slice(-200);
        try {
          localStorage.setItem(`uniplay_downloaded_docs_${user.id}`, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
    },
    [user]
  );

  const clearBannerSoon = useCallback((msg: string) => {
    setBannerMsg(msg);
    window.setTimeout(() => {
      setBannerMsg((prev) => (prev === msg ? null : prev));
    }, 2800);
  }, []);

  const refreshConversations = useCallback(async () => {
    if (!user) return;
    const convs = await fetchConversationsForUser(user.id);
    setConversations(convs);
    setActiveConv((prev) => {
      if (!prev) return null;
      const updated = convs.find((c) => c.conversation_id === prev.conversation_id);
      return updated ? { ...prev, other_user: updated.other_user } : prev;
    });
  }, [user]);

  const loadAll = useCallback(async () => {
    if (!user) return;
    const [fs, convs, players] = await Promise.all([
      fetchFriendshipsAndBlocks(user.id),
      fetchConversationsForUser(user.id),
      searchUsersByUsername('', user.id),
    ]);
    setFriends(fs.friends);
    setIncoming(fs.incomingRequests);
    setOutgoing(fs.outgoingRequests);
    setBlockedIds(fs.blockedIds);
    setConversations(convs);
    setDiscoveredPlayers(players);
  }, [user]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Global live inbox updates (Realtime + 4s fallback poll)
  useEffect(() => {
    if (!user) return;
    let active = true;
    const unsub = subscribeToInboxUpdates(user.id, () => {
      if (active) void refreshConversations();
    });
    const poll = window.setInterval(() => {
      if (active) void refreshConversations();
    }, 4000);
    return () => {
      active = false;
      unsub();
      window.clearInterval(poll);
    };
  }, [refreshConversations, user]);

  // Auto-resize multi-line composer up to ~5 lines (Telegram style), then scroll inside
  useEffect(() => {
    const ta = composerInputRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    const maxHeight = 132;
    ta.style.height = `${Math.min(ta.scrollHeight, maxHeight)}px`;
  }, [msgText, activeConv]);

  // Open conversation directly if ?conv=... was passed (e.g., from NotificationsBell or popup)
  useEffect(() => {
    const convParam = searchParams.get('conv');
    if (!convParam || conversations.length === 0) return;
    const found = conversations.find((c) => c.conversation_id === convParam);
    if (found) {
      setActiveConv(found);
      setTab('chat');
      const focusReply = searchParams.get('focusReply') === '1';
      const next = new URLSearchParams(searchParams);
      next.delete('conv');
      next.delete('focusReply');
      setSearchParams(next, { replace: true });
      if (focusReply) {
        window.setTimeout(() => composerInputRef.current?.focus(), 120);
      }
    }
  }, [conversations, searchParams, setSearchParams]);

  // Friend search debounce
  useEffect(() => {
    if (!user || !searchQuery.trim()) {
      setSearchResults([]);
      return;
    }
    const timer = window.setTimeout(() => {
      void searchUsersByUsername(searchQuery, user.id).then(setSearchResults);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchQuery, user]);

  // Cleanup staged media preview URL on change/unmount
  useEffect(() => {
    return () => {
      if (staged?.previewUrl) URL.revokeObjectURL(staged.previewUrl);
    };
  }, [staged]);

  // Attach live camera stream once recording video preview mounts
  useEffect(() => {
    if (isRecording && recordMode === 'video' && liveVideoRef.current && mediaStreamRef.current) {
      liveVideoRef.current.srcObject = mediaStreamRef.current;
      void liveVideoRef.current.play().catch(() => {});
    }
  }, [isRecording, recordMode]);

  const isContainerAtBottom = useCallback(() => {
    const el = messagesContainerRef.current;
    if (!el) return true;
    return el.scrollHeight - el.scrollTop - el.clientHeight <= 52;
  }, []);

  const markConvReadAndSync = useCallback(
    async (convId: string) => {
      if (!user) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.sender_id !== user.id && !m.is_read ? { ...m, is_read: true } : m
        )
      );
      setConversations((prev) =>
        prev.map((c) =>
          c.conversation_id === convId ? { ...c, unread_count: 0 } : c
        )
      );
      await markConversationRead(convId, user.id);
      void refreshConversations();
    },
    [refreshConversations, user]
  );

  // Active conversation message loading, Realtime subscription & fallback poll
  const activeConvId = activeConv?.conversation_id ?? null;

  useEffect(() => {
    setActiveChatConversationId(activeConvId);
    return () => {
      setActiveChatConversationId(null);
    };
  }, [activeConvId]);

  // Handle ?markRead=<convId> when opened from a device notification button
  useEffect(() => {
    const markReadId = searchParams.get('markRead');
    if (!markReadId || !user) return;
    void markConversationRead(markReadId, user.id).then(() => {
      void refreshConversations();
    });
    const next = new URLSearchParams(searchParams);
    next.delete('markRead');
    setSearchParams(next, { replace: true });
  }, [refreshConversations, searchParams, setSearchParams, user]);

  useEffect(() => {
    if (!activeConvId || !user) {
      setMessages([]);
      setSelectedIds([]);
      setEditingMsg(null);
      setShowDownArrow(false);
      return;
    }

    let active = true;
    pendingInitialScrollConvRef.current = activeConvId;
    isNearBottomRef.current = true;
    setShowDownArrow(false);
    setSelectedIds([]);
    setEditingMsg(null);
    setPeerTyping(false);

    void fetchConversationMessages(activeConvId).then((msgs) => {
      if (!active) return;
      setMessages(msgs);
      // Jump straight to the latest message at bottom when entering a conversation
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          const el = messagesContainerRef.current;
          if (el) {
            el.scrollTop = el.scrollHeight;
          }
          isNearBottomRef.current = true;
          setShowDownArrow(false);
          pendingInitialScrollConvRef.current = null;
          void markConvReadAndSync(activeConvId);
        });
      });
    });

    const room = subscribeToChatRoom(activeConvId, user.id, {
      onMessage: (rawMsg) => {
        if (!active) return;
        // Completely remove deleted messages (deleted for everyone or only for current user)
        if (rawMsg.is_deleted || (rawMsg.deleted_for ?? []).includes(user.id)) {
          setMessages((prev) => prev.filter((m) => m.id !== rawMsg.id));
          void refreshConversations();
          return;
        }

        const handleResolved = (msg: ChatMessage) => {
          if (!active) return;
          const isIncoming = msg.sender_id !== user.id;
          let isBrandNew = false;

          setMessages((prev) => {
            const idx = prev.findIndex((m) => m.id === msg.id);
            if (idx !== -1) {
              const copy = [...prev];
              copy[idx] = {
                ...msg,
                forwarded_from: msg.forwarded_from ?? copy[idx].forwarded_from,
              };
              return copy;
            }
            isBrandNew = true;
            return [...prev, msg];
          });

          if (isBrandNew) {
            if (!isIncoming) {
              window.requestAnimationFrame(() => {
                const el = messagesContainerRef.current;
                if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
              });
            } else if (isNearBottomRef.current) {
              window.requestAnimationFrame(() => {
                const el = messagesContainerRef.current;
                if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
              });
              void markConvReadAndSync(activeConvId);
            } else {
              // Receiver is scrolled up reading older messages: DO NOT auto-scroll & keep unread!
              setShowDownArrow(true);
            }
          }
          void refreshConversations();
        };

        if (rawMsg.forwarded_from_id) {
          void hydrateMessagesWithForwardProfiles([rawMsg]).then(([hydrated]) =>
            handleResolved(hydrated ?? rawMsg)
          );
        } else {
          handleResolved(rawMsg);
        }
      },
      onTyping: () => {
        if (!active) return;
        setPeerTyping(true);
        if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
        typingTimerRef.current = window.setTimeout(() => setPeerTyping(false), 2000);
      },
    });

    sendTypingRef.current = room.sendTyping;

    // Fallback poll inside active room so read receipts (is_read -> double sky-blue check) & edits always stay fresh
    const roomPoll = window.setInterval(() => {
      if (!active) return;
      void fetchConversationMessages(activeConvId).then((latest) => {
        if (!active) return;
        const filteredLatest = latest.filter(
          (m) => !m.is_deleted && !(m.deleted_for ?? []).includes(user.id)
        );
        setMessages((prev) => {
          const prevIds = new Set(prev.map((m) => m.id));
          const brandNewIncoming = filteredLatest.filter(
            (m) => !prevIds.has(m.id) && m.sender_id !== user.id && !m.is_deleted
          );
          if (brandNewIncoming.length > 0) {
            if (isNearBottomRef.current) {
              window.requestAnimationFrame(() => {
                const el = messagesContainerRef.current;
                if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
              });
              void markConvReadAndSync(activeConvId);
            } else {
              setShowDownArrow(true);
            }
          }
          return filteredLatest;
        });
      });
    }, 4000);

    return () => {
      active = false;
      room.cleanup();
      window.clearInterval(roomPoll);
      sendTypingRef.current = null;
    };
  }, [activeConvId, markConvReadAndSync, refreshConversations, user]);

  // Derived unread count below current scroll viewport
  const floatingUnreadCount = useMemo(() => {
    if (!user) return 0;
    return messages.filter(
      (m) => m.sender_id !== user.id && !m.is_read && !m.is_deleted
    ).length;
  }, [messages, user]);

  const handleMessagesScroll = () => {
    if (!activeConvId || !user) return;
    const atBottom = isContainerAtBottom();
    isNearBottomRef.current = atBottom;
    setShowDownArrow(!atBottom);

    if (atBottom && pendingInitialScrollConvRef.current !== activeConvId) {
      const hasUnread = messages.some(
        (m) => m.sender_id !== user.id && !m.is_read && !m.is_deleted
      );
      if (hasUnread) {
        const prevCount = lastMarkedConvCountRef.current[activeConvId] ?? 0;
        if (prevCount !== floatingUnreadCount || floatingUnreadCount > 0) {
          lastMarkedConvCountRef.current[activeConvId] = 0;
          void markConvReadAndSync(activeConvId);
        }
      }
    }
  };

  const scrollToBottomAndRead = () => {
    const el = messagesContainerRef.current;
    if (el) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    }
    isNearBottomRef.current = true;
    setShowDownArrow(false);
    if (activeConvId) {
      void markConvReadAndSync(activeConvId);
    }
  };

  // Selection helpers
  const isSelectionMode = selectedIds.length > 0;
  const selectedMessages = useMemo(
    () => messages.filter((m) => selectedIds.includes(m.id)),
    [messages, selectedIds]
  );

  const toggleSelectMessage = (msgId: string) => {
    setSelectedIds((prev) =>
      prev.includes(msgId) ? prev.filter((id) => id !== msgId) : [...prev, msgId]
    );
  };

  const startLongPress = (msgId: string, clientX: number, clientY: number) => {
    if (isSelectionMode) return;
    pointerStartRef.current = { x: clientX, y: clientY };
    if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = window.setTimeout(() => {
      justLongPressedRef.current = true;
      if (longPressClearTimerRef.current) {
        window.clearTimeout(longPressClearTimerRef.current);
      }
      longPressClearTimerRef.current = window.setTimeout(() => {
        justLongPressedRef.current = false;
      }, 900);
      setSelectedIds((prev) => (prev.includes(msgId) ? prev : [...prev, msgId]));
      longPressTimerRef.current = null;
    }, 420);
  };

  const moveLongPress = (clientX: number, clientY: number) => {
    if (!longPressTimerRef.current || !pointerStartRef.current) return;
    const dx = Math.abs(clientX - pointerStartRef.current.x);
    const dy = Math.abs(clientY - pointerStartRef.current.y);
    if (dx > 10 || dy > 10) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const cancelLongPress = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  // Can edit when exactly 1 own non-forwarded text message is selected
  const editableSelectedMsg = useMemo(() => {
    if (!user || selectedMessages.length !== 1) return null;
    const m = selectedMessages[0];
    if (
      m.sender_id === user.id &&
      !m.is_deleted &&
      !m.forwarded_from_id &&
      (m.message_type ?? 'text') === 'text' &&
      Boolean(m.content)
    ) {
      return m;
    }
    return null;
  }, [selectedMessages, user]);

  const canCopySelected = selectedMessages.some((m) => !m.is_deleted && Boolean(m.content));
  const canForwardSelected = selectedMessages.some((m) => !m.is_deleted);

  const canDeleteForEveryone = useMemo(() => {
    if (!user || !deleteTargetIds || deleteTargetIds.length === 0) return false;
    const targets = messages.filter((m) => deleteTargetIds.includes(m.id));
    if (targets.length === 0) return false;
    const isStaff =
      profile?.role === 'admin' ||
      profile?.role === 'super_admin' ||
      profile?.role === 'moderator';
    return targets.every((m) => m.sender_id === user.id || isStaff);
  }, [deleteTargetIds, messages, profile?.role, user]);

  const handleToggleSelectAll = () => {
    if (selectedIds.length === messages.length && messages.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(messages.map((m) => m.id));
    }
  };

  const handleStartEdit = () => {
    if (!editableSelectedMsg) return;
    setEditingMsg(editableSelectedMsg);
    setMsgText(editableSelectedMsg.content ?? '');
    setSelectedIds([]);
    handleDiscardStaged();
    window.setTimeout(() => composerInputRef.current?.focus(), 50);
  };

  const handleCopySelected = async () => {
    const text = selectedMessages
      .filter((m) => !m.is_deleted && m.content)
      .map((m) => m.content)
      .join('\n');
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      clearBannerSoon(t('chat.copied'));
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
        clearBannerSoon(t('chat.copied'));
      } catch {
        setErrorMsg(t('chat.copyFailed'));
      }
    }
    setSelectedIds([]);
  };

  const handleConfirmDelete = async (forEveryone: boolean) => {
    if (!deleteTargetIds || deleteTargetIds.length === 0) return;
    setActionBusy(true);
    setErrorMsg(null);
    try {
      await deleteChatMessages(deleteTargetIds, forEveryone);
      setMessages((prev) => prev.filter((m) => !deleteTargetIds.includes(m.id)));
      setDeleteTargetIds(null);
      setSelectedIds([]);
      void refreshConversations();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmForward = async (
    targetConvIds: string[],
    newTargetUserIds: string[]
  ) => {
    const forwardIds = selectedMessages.filter((m) => !m.is_deleted).map((m) => m.id);
    if (forwardIds.length === 0) return;
    setActionBusy(true);
    setErrorMsg(null);
    try {
      const createdConvIds = await Promise.all(
        newTargetUserIds.map((uid) => getOrCreateDmConversation(uid))
      );
      const allTargetConvs = Array.from(new Set([...targetConvIds, ...createdConvIds]));
      const inserted = await forwardChatMessages(forwardIds, allTargetConvs);
      setForwardModalOpen(false);
      setSelectedIds([]);
      if (inserted > 0) {
        clearBannerSoon(t('chat.forwardedSuccess', { count: inserted }));
      }
      void refreshConversations();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
    } finally {
      setActionBusy(false);
    }
  };

  // Recording helpers (hold to record voice/video, release to preview + Discard/Send)
  const stopMediaTracks = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (liveVideoRef.current) {
      liveVideoRef.current.srcObject = null;
    }
    if (recordIntervalRef.current) {
      window.clearInterval(recordIntervalRef.current);
      recordIntervalRef.current = null;
    }
  };

  const startRecording = async (mode: 'voice' | 'video') => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setErrorMsg(t('chat.recordingUnsupported'));
      return;
    }

    setErrorMsg(null);
    setAttachMenuOpen(false);

    try {
      const stream = await navigator.mediaDevices.getUserMedia(
        mode === 'video'
          ? { audio: true, video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 480 } } }
          : { audio: true }
      );

      // If user released before permission finished resolving, stop immediately
      if (!isHoldingRecordRef.current) {
        stream.getTracks().forEach((tr) => tr.stop());
        return;
      }

      mediaStreamRef.current = stream;
      if (mode === 'video' && liveVideoRef.current) {
        liveVideoRef.current.srcObject = stream;
        void liveVideoRef.current.play().catch(() => {});
      }

      const preferredMime =
        mode === 'video'
          ? ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find((m) =>
              MediaRecorder.isTypeSupported(m)
            )
          : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((m) =>
              MediaRecorder.isTypeSupported(m)
            );

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      recordedChunksRef.current = [];
      recordStartTimeRef.current = Date.now();
      setRecordingSeconds(0);
      setIsRecording(true);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const elapsed = Math.max(
          1,
          Math.round((Date.now() - recordStartTimeRef.current) / 1000)
        );
        const rawType = recorder.mimeType || (mode === 'video' ? 'video/webm' : 'audio/webm');
        const baseMime = rawType.split(';')[0] || (mode === 'video' ? 'video/webm' : 'audio/webm');
        const ext = baseMime.includes('mp4')
          ? 'mp4'
          : baseMime.includes('ogg')
            ? 'ogg'
            : 'webm';
        const blob = new Blob(recordedChunksRef.current, { type: baseMime });
        stopMediaTracks();
        setIsRecording(false);
        setRecordingSeconds(0);

        if (blob.size > 0) {
          const file = new File([blob], `${mode}-${Date.now()}.${ext}`, { type: baseMime });
          const previewUrl = URL.createObjectURL(blob);
          setStaged({
            kind: mode,
            file,
            previewUrl,
            durationSeconds: elapsed,
          });
        }
      };

      recorderRef.current = recorder;
      recorder.start(250);

      recordIntervalRef.current = window.setInterval(() => {
        const secs = Math.floor((Date.now() - recordStartTimeRef.current) / 1000);
        setRecordingSeconds(secs);
        if (secs >= 60 && recorder.state === 'recording') {
          recorder.stop();
        }
      }, 300);
    } catch {
      stopMediaTracks();
      setIsRecording(false);
      setErrorMsg(t('chat.micCameraDenied'));
    }
  };

  const stopRecordingIfActive = () => {
    isHoldingRecordRef.current = false;
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
    }
  };

  const handleRecordPointerDown = () => {
    if (!activeConv || sending || editingMsg) return;
    isHoldingRecordRef.current = true;
    const pressStart = Date.now();

    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      if (isHoldingRecordRef.current) {
        void startRecording(recordMode);
      }
    }, 220);

    const onWindowUp = () => {
      window.removeEventListener('pointerup', onWindowUp);
      window.removeEventListener('pointercancel', onWindowUp);
      const heldMs = Date.now() - pressStart;
      const wasRecording = recorderRef.current?.state === 'recording' || isRecording;
      stopRecordingIfActive();
      if (heldMs < 220 && !wasRecording) {
        const nextMode = recordMode === 'voice' ? 'video' : 'voice';
        setRecordMode(nextMode);
        clearBannerSoon(
          nextMode === 'video' ? t('chat.switchedToVideo') : t('chat.switchedToVoice')
        );
      }
    };

    window.addEventListener('pointerup', onWindowUp);
    window.addEventListener('pointercancel', onWindowUp);
  };

  function handleDiscardStaged() {
    setStaged((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
    if (galleryInputRef.current) galleryInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    if (docInputRef.current) docInputRef.current.value = '';
  }

  const handleFilePicked = (
    e: ChangeEvent<HTMLInputElement>,
    kind: 'image' | 'document'
  ) => {
    const file = e.target.files?.[0];
    setAttachMenuOpen(false);
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg(t('chat.fileTooLarge'));
      e.target.value = '';
      return;
    }
    const previewUrl = kind === 'image' ? URL.createObjectURL(file) : null;
    setStaged({ kind, file, previewUrl });
  };

  const handleDownloadDocument = async (msg: ChatMessage) => {
    const url = msg.media_url ?? msg.image_url;
    if (!url) return;
    const filename = msg.file_name || 'document';
    markDocDownloadedLocal(msg.id);

    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error('fetch_failed');
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  if (!user) return null;

  const startChatWith = async (targetUser: UserProfile) => {
    setErrorMsg(null);
    try {
      const convId = await getOrCreateDmConversation(targetUser.id);
      const updatedConvs = await fetchConversationsForUser(user.id);
      setConversations(updatedConvs);
      const found = updatedConvs.find((c) => c.conversation_id === convId) ?? {
        conversation_id: convId,
        other_user: targetUser,
        unread_count: 0,
        last_message: null,
      };
      setActiveConv(found);
      setTab('chat');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
    }
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeConv || sending) return;

    // Save edit mode
    if (editingMsg) {
      const clean = msgText.trim();
      if (!clean) return;
      setSending(true);
      setErrorMsg(null);
      try {
        const updated = await editChatMessage(editingMsg.id, clean);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === updated.id
              ? { ...updated, forwarded_from: m.forwarded_from }
              : m
          )
        );
        setEditingMsg(null);
        setMsgText('');
        void refreshConversations();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
      } finally {
        setSending(false);
      }
      return;
    }

    if (!msgText.trim() && !staged) return;

    setSending(true);
    setErrorMsg(null);
    try {
      const sent = await sendChatMessage({
        conversationId: activeConv.conversation_id,
        senderId: user.id,
        content: msgText,
        imageFile: staged?.kind === 'image' ? staged.file : null,
        mediaFile: staged && staged.kind !== 'image' ? staged.file : null,
        messageType: staged?.kind ?? 'text',
        durationSeconds: staged?.durationSeconds,
      });
      setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
      setMsgText('');
      handleDiscardStaged();
      window.requestAnimationFrame(() => {
        const el = messagesContainerRef.current;
        if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      });
      void refreshConversations();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
    } finally {
      setSending(false);
    }
  };

  const handleInviteFriend = async (friend: UserProfile) => {
    setErrorMsg(null);
    try {
      const sess = await inviteFriendToGame(friend.id, inviteGameSlug);
      clearBannerSoon(t('friends.inviteSent', { name: friend.full_name }));
      navigate(`/games/${inviteGameSlug}?session=${sess.id}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
    }
  };

  const handleReport = async (targetUserId: string) => {
    const reason = window.prompt(t('chat.reportPrompt'));
    if (!reason || reason.trim().length < 3) return;
    setErrorMsg(null);
    try {
      await submitReport({
        reporterId: user.id,
        targetUserId,
        targetType: 'message',
        reason,
      });
      clearBannerSoon(t('chat.reportSent'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
    }
  };

  const handleBlockUser = async (targetUserId: string) => {
    try {
      await blockUser(user.id, targetUserId);
      setActiveConv(null);
      void loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('auth.errors.unknown'));
    }
  };

  const formatInboxPreview = (conv: ChatConversationSummary): string => {
    const last = conv.last_message;
    if (!last || last.is_deleted) return `@${conv.other_user.username}`;
    if (last.message_type === 'image' || last.image_url) {
      return last.content ? `📷 ${last.content}` : `📷 ${t('chat.photoLabel')}`;
    }
    if (last.message_type === 'document') {
      return `📄 ${last.file_name || t('chat.documentLabel')}`;
    }
    if (last.message_type === 'voice') return `🎤 ${t('chat.voiceLabel')}`;
    if (last.message_type === 'video') return `🎥 ${t('chat.videoLabel')}`;
    return last.content ?? `@${conv.other_user.username}`;
  };

  const isOutgoingPending = (uid: string) => outgoing.some((f) => f.other_user?.id === uid);
  const isFriendOrPending = (uid: string) =>
    friends.some((f) => f.other_user?.id === uid) ||
    incoming.some((f) => f.other_user?.id === uid) ||
    outgoing.some((f) => f.other_user?.id === uid);
  const displayedPlayers = searchQuery.trim() ? searchResults : discoveredPlayers;

  return (
    <div className="mx-auto max-w-7xl space-y-4 overflow-x-hidden px-3 py-4 sm:space-y-6 sm:px-6 sm:py-8 lg:px-8">
      {/* Header (hide on mobile when a conversation is open for full Telegram-style chat space) */}
      <div
        className={cn(
          'flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 dark:border-navy-700 md:flex-row md:items-end',
          tab === 'chat' && activeConv && 'hidden lg:flex'
        )}
      >
        <div className="space-y-1">
          <BackButton fallbackTo="/" />
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white sm:text-3xl">
            {t('chat.title')}
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-300 sm:text-sm">
            {t('chat.subtitle')}
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('chat')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold',
              tab === 'chat'
                ? 'bg-gradient-to-r from-purple-600 to-blue-600 text-white shadow-glow'
                : 'border border-slate-200 bg-slate-100 text-slate-700 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200'
            )}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>{t('chat.conversations')}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('friends')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold',
              tab === 'friends'
                ? 'bg-gradient-to-r from-purple-600 to-blue-600 text-white shadow-glow'
                : 'border border-slate-200 bg-slate-100 text-slate-700 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200'
            )}
          >
            <Users className="h-3.5 w-3.5" />
            <span>
              {t('friends.title')} ({friends.length})
            </span>
          </button>
        </div>
      </div>

      {bannerMsg && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
          {bannerMsg}
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* FRIENDS & DISCOVERY TAB */}
      {tab === 'friends' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="min-w-0 space-y-6 lg:col-span-6">
            <section className="uni-card space-y-4 p-4 sm:p-5">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {t('friends.title')}
              </h2>
              <label className="relative block">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('friends.searchPlaceholder')}
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-base dark:border-navy-700 dark:bg-navy-800 dark:text-white sm:text-sm"
                />
              </label>

              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {t('friends.discoverAll')}
                </p>
                {displayedPlayers.length === 0 ? (
                  <p className="text-xs text-slate-500">{t('friends.noResults')}</p>
                ) : (
                  displayedPlayers.map((p) => {
                    const isBlocked = blockedIds.includes(p.id);
                    const sentPending = isOutgoingPending(p.id);
                    return (
                      <div
                        key={p.id}
                        className="uni-surface flex flex-wrap items-center justify-between gap-2 p-3"
                      >
                        <Link to={`/players/${p.username}`} className="flex min-w-0 items-center gap-2.5">
                          <UserAvatar
                            name={p.full_name}
                            avatarUrl={p.avatar_url}
                            size="sm"
                            className="rounded-full"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="truncate text-xs font-bold">{p.full_name}</p>
                              <RoleBadge role={p.role} />
                            </div>
                            <p className="truncate text-[11px] text-purple-600 dark:text-violet-400">
                              @{p.username}
                            </p>
                          </div>
                        </Link>
                        <div className="flex flex-wrap gap-1.5">
                          {!isBlocked && !isFriendOrPending(p.id) && (
                            <button
                              type="button"
                              onClick={() =>
                                void sendFriendRequest(user.id, p.id)
                                  .then(loadAll)
                                  .catch((err) =>
                                    setErrorMsg(
                                      err instanceof Error ? err.message : t('auth.errors.unknown')
                                    )
                                  )
                              }
                              className="uni-btn-primary px-3 py-1 text-[11px]"
                            >
                              <UserPlus className="h-3 w-3" />
                              <span>{t('friends.addFriend')}</span>
                            </button>
                          )}
                          {sentPending && (
                            <span className="rounded-lg bg-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:bg-navy-700 dark:text-slate-200">
                              {t('friends.requested')}
                            </span>
                          )}
                          {!isBlocked && (
                            <button
                              type="button"
                              onClick={() => void startChatWith(p)}
                              className="uni-btn-secondary px-3 py-1 text-[11px]"
                            >
                              {t('friends.message')}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              void (isBlocked
                                ? unblockUser(user.id, p.id)
                                : blockUser(user.id, p.id)
                              )
                                .then(loadAll)
                                .catch((err) =>
                                  setErrorMsg(
                                    err instanceof Error ? err.message : t('auth.errors.unknown')
                                  )
                                )
                            }
                            className="uni-btn-secondary px-2.5 py-1 text-[11px]"
                          >
                            {isBlocked ? t('friends.unblock') : t('friends.block')}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            {outgoing.length > 0 && (
              <section className="uni-card space-y-3 p-4 sm:p-5">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  {t('friends.outgoing')}
                </h2>
                {outgoing.map((req) => (
                  <div
                    key={req.id}
                    className="uni-surface flex items-center justify-between gap-2 p-3"
                  >
                    <div className="flex items-center gap-2.5">
                      <UserAvatar
                        name={req.other_user?.full_name ?? 'User'}
                        avatarUrl={req.other_user?.avatar_url}
                        size="sm"
                        className="rounded-full"
                      />
                      <div>
                        <p className="text-xs font-bold">{req.other_user?.full_name}</p>
                        <p className="text-[11px] text-slate-500">
                          @{req.other_user?.username}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void removeFriendship(req.id).then(loadAll)}
                      className="rounded-lg px-2.5 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400"
                    >
                      {t('friends.remove')}
                    </button>
                  </div>
                ))}
              </section>
            )}

            {incoming.length > 0 && (
              <section className="uni-card space-y-3 p-4 sm:p-5">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  {t('friends.incoming')}
                </h2>
                {incoming.map((req) => (
                  <div
                    key={req.id}
                    className="uni-surface flex items-center justify-between gap-2 p-3"
                  >
                    <div className="flex items-center gap-2.5">
                      <UserAvatar
                        name={req.other_user?.full_name ?? 'User'}
                        avatarUrl={req.other_user?.avatar_url}
                        size="sm"
                        className="rounded-full"
                      />
                      <div>
                        <p className="text-xs font-bold">{req.other_user?.full_name}</p>
                        <p className="text-[11px] text-slate-500">
                          @{req.other_user?.username}
                        </p>
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          void respondToFriendRequest(req.id, 'accepted').then(loadAll)
                        }
                        className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void respondToFriendRequest(req.id, 'rejected').then(loadAll)
                        }
                        className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </section>
            )}
          </div>

          <section className="uni-card min-w-0 space-y-4 p-4 sm:p-5 lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {t('friends.myFriends')}
              </h2>
              <select
                value={inviteGameSlug}
                onChange={(e) => setInviteGameSlug(e.target.value as GameSlug)}
                className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold dark:border-navy-700 dark:bg-navy-800 dark:text-white"
              >
                {GAME_CATALOG.map((g) => (
                  <option key={g.slug} value={g.slug}>
                    {t(g.titleKey)}
                  </option>
                ))}
              </select>
            </div>

            {friends.length === 0 ? (
              <p className="uni-surface p-6 text-center text-xs text-slate-500">
                {t('friends.noFriends')}
              </p>
            ) : (
              <div className="space-y-2.5">
                {friends.map((f) => {
                  const friend = f.other_user;
                  if (!friend) return null;
                  return (
                    <div
                      key={f.id}
                      className="uni-surface flex flex-wrap items-center justify-between gap-2 p-3"
                    >
                      <Link to={`/players/${friend.username}`} className="flex items-center gap-2.5">
                        <UserAvatar
                          name={friend.full_name}
                          avatarUrl={friend.avatar_url}
                          size="sm"
                          className="rounded-full"
                        />
                        <div>
                          <div className="flex items-center gap-1.5">
                            <p className="text-xs font-bold">{friend.full_name}</p>
                            <RoleBadge role={friend.role} />
                          </div>
                          <p className="text-[11px] text-purple-600 dark:text-violet-400">
                            @{friend.username}
                          </p>
                        </div>
                      </Link>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => void startChatWith(friend)}
                          className="uni-btn-secondary px-2.5 py-1 text-[11px]"
                        >
                          {t('friends.message')}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleInviteFriend(friend)}
                          className="uni-btn-primary px-2.5 py-1 text-[11px]"
                        >
                          <Gamepad2 className="h-3 w-3" />
                          <span>{t('friends.inviteGame')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void removeFriendship(f.id).then(loadAll)}
                          className="rounded-lg px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400"
                        >
                          {t('friends.remove')}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* REALTIME TELEGRAM-STYLE CHAT TAB */}
      {tab === 'chat' && (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Conversation Inbox List */}
          <aside
            className={cn(
              'uni-card min-w-0 flex-col space-y-3 p-3.5 sm:p-4 lg:col-span-4',
              activeConv ? 'hidden lg:flex' : 'flex'
            )}
          >
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {t('chat.conversations')}
            </h2>
            {conversations.length === 0 ? (
              <div className="space-y-3">
                <p className="uni-surface p-4 text-center text-xs text-slate-500">
                  {t('chat.noConversations')}
                </p>
                {discoveredPlayers.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {t('chat.quickPlayers')}
                    </p>
                    {discoveredPlayers
                      .filter((p) => !blockedIds.includes(p.id))
                      .slice(0, 6)
                      .map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => void startChatWith(p)}
                          className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200/80 p-2.5 text-left transition-colors hover:border-purple-300 hover:bg-purple-50/50 dark:border-navy-700 dark:hover:bg-navy-800"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <UserAvatar
                              name={p.full_name}
                              avatarUrl={p.avatar_url}
                              size="sm"
                              className="rounded-full"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                                  {p.full_name}
                                </p>
                                <RoleBadge role={p.role} />
                              </div>
                              <p className="truncate text-[11px] text-purple-600 dark:text-violet-400">
                                @{p.username}
                              </p>
                            </div>
                          </div>
                          <span className="shrink-0 rounded-lg bg-purple-100 px-2 py-1 text-[10px] font-bold text-purple-700 dark:bg-violet-500/20 dark:text-violet-300">
                            {t('friends.message')}
                          </span>
                        </button>
                      ))}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setTab('friends')}
                  className="uni-btn-primary w-full justify-center py-2 text-xs"
                >
                  <Users className="h-3.5 w-3.5" />
                  <span>{t('chat.findPlayersBtn')}</span>
                </button>
              </div>
            ) : (
              <div className="max-h-[70dvh] space-y-1.5 overflow-y-auto lg:max-h-[540px]">
                {conversations.map((conv) => {
                  const isMineLast = conv.last_message?.sender_id === user.id;
                  return (
                    <button
                      key={conv.conversation_id}
                      type="button"
                      onClick={() => setActiveConv(conv)}
                      className={cn(
                        'flex w-full items-center justify-between gap-2.5 rounded-xl p-2.5 text-left transition-colors sm:p-3',
                        activeConv?.conversation_id === conv.conversation_id
                          ? 'bg-purple-50 ring-1 ring-purple-300 dark:bg-violet-500/15 dark:ring-violet-500/40'
                          : 'hover:bg-slate-50 dark:hover:bg-navy-800'
                      )}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <UserAvatar
                          name={conv.other_user.full_name}
                          avatarUrl={conv.other_user.avatar_url}
                          size="sm"
                          className="rounded-full"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                                {conv.other_user.full_name}
                              </p>
                              <RoleBadge role={conv.other_user.role} />
                            </div>
                            {conv.last_message && (
                              <span className="shrink-0 text-[10px] text-slate-400">
                                {formatMessageTime(conv.last_message.created_at)}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1">
                            {isMineLast && conv.last_message && !conv.last_message.is_deleted && (
                              conv.last_message.is_read ? (
                                <CheckCheck className="h-3 w-3 shrink-0 text-sky-500 dark:text-sky-400" />
                              ) : (
                                <Check className="h-3 w-3 shrink-0 text-slate-400" />
                              )
                            )}
                            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {formatInboxPreview(conv)}
                            </p>
                          </div>
                        </div>
                      </div>
                      {/* BLUE unread badge on conversation row */}
                      {conv.unread_count > 0 && (
                        <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-blue-600 px-1.5 text-[10px] font-extrabold text-white shadow-sm">
                          {conv.unread_count > 99 ? '99+' : conv.unread_count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </aside>

          {/* Active Chat Room */}
          <section
            className={cn(
              'uni-card relative min-w-0 flex-col overflow-hidden lg:col-span-8',
              activeConv
                ? 'flex h-[calc(100dvh-9.5rem)] min-h-[440px] sm:h-[600px] lg:h-[620px]'
                : 'hidden h-[620px] lg:flex'
            )}
          >
            {!activeConv ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
                <MessageSquare className="h-10 w-10 text-purple-500/60 dark:text-violet-400/60" />
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {t('chat.selectChat')}
                </p>
                <button
                  type="button"
                  onClick={() => setTab('friends')}
                  className="uni-btn-secondary text-xs"
                >
                  <Users className="h-3.5 w-3.5" />
                  <span>{t('chat.findPlayersBtn')}</span>
                </button>
              </div>
            ) : (
              <>
                {/* Top Chat Header OR Telegram Selection Action Bar */}
                {isSelectionMode ? (
                  <div className="flex items-center justify-between gap-2 border-b border-purple-200 bg-purple-50/90 px-3 py-2.5 dark:border-violet-500/30 dark:bg-navy-800 sm:px-4">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedIds([])}
                        aria-label={t('common.cancel')}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-200/70 dark:text-slate-200 dark:hover:bg-navy-700"
                      >
                        <X className="h-4 w-4" />
                      </button>
                      <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                        {selectedIds.length} {t('chat.selected')}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 sm:gap-1.5">
                      <button
                        type="button"
                        onClick={handleToggleSelectAll}
                        title={
                          selectedIds.length === messages.length
                            ? t('chat.unselectAll')
                            : t('chat.selectAll')
                        }
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100 dark:border-navy-600 dark:bg-navy-900 dark:text-slate-200"
                      >
                        {selectedIds.length === messages.length ? (
                          <CheckSquare className="h-3.5 w-3.5 text-purple-600" />
                        ) : (
                          <Square className="h-3.5 w-3.5" />
                        )}
                        <span className="hidden sm:inline">
                          {selectedIds.length === messages.length
                            ? t('chat.unselectAll')
                            : t('chat.selectAll')}
                        </span>
                      </button>

                      {editableSelectedMsg && (
                        <button
                          type="button"
                          onClick={handleStartEdit}
                          title={t('chat.editMessage')}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-navy-600 dark:bg-navy-900 dark:text-slate-200"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}

                      {canCopySelected && (
                        <button
                          type="button"
                          onClick={() => void handleCopySelected()}
                          title={t('chat.copyMessage')}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-navy-600 dark:bg-navy-900 dark:text-slate-200"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                      )}

                      {canForwardSelected && (
                        <button
                          type="button"
                          onClick={() => setForwardModalOpen(true)}
                          title={t('chat.forwardMessage')}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-navy-600 dark:bg-navy-900 dark:text-slate-200"
                        >
                          <Forward className="h-3.5 w-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setDeleteTargetIds(selectedIds)}
                        title={t('chat.deleteMessage')}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-rose-600 text-white hover:bg-rose-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2.5 dark:border-navy-700 sm:px-4">
                    <div className="flex min-w-0 items-center gap-2">
                      <BackButton
                        onClick={() => setActiveConv(null)}
                        className="shrink-0 lg:hidden"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setProfileModalTarget({
                            username: activeConv.other_user.username,
                            fallback: activeConv.other_user,
                          })
                        }
                        className="flex min-w-0 items-center gap-2.5 rounded-xl p-1 text-left transition-colors hover:bg-slate-100 dark:hover:bg-navy-800"
                      >
                        <UserAvatar
                          name={activeConv.other_user.full_name}
                          avatarUrl={activeConv.other_user.avatar_url}
                          size="sm"
                          className="rounded-full"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                              {activeConv.other_user.full_name}
                            </p>
                            <RoleBadge role={activeConv.other_user.role} />
                          </div>
                          <p className="truncate text-[11px] text-purple-600 dark:text-violet-400">
                            {peerTyping ? t('chat.typing') : `@${activeConv.other_user.username}`}
                          </p>
                        </div>
                      </button>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleReport(activeConv.other_user.id)}
                        title={t('chat.reportUser')}
                        className="uni-btn-secondary px-2.5 py-1.5 text-[11px]"
                      >
                        <Flag className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">{t('chat.reportUser')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleBlockUser(activeConv.other_user.id)}
                        title={t('friends.block')}
                        className="uni-btn-secondary px-2.5 py-1.5 text-[11px] text-rose-600 dark:text-rose-400"
                      >
                        <Ban className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">{t('friends.block')}</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Messages Scroll Viewport + Floating Down-Arrow */}
                <div className="relative flex-1 overflow-hidden">
                  <div
                    ref={messagesContainerRef}
                    onScroll={handleMessagesScroll}
                    className="h-full space-y-2.5 overflow-y-auto px-3 py-3 sm:px-5 sm:py-4"
                  >
                    {messages
                      .filter((m) => !m.is_deleted)
                      .map((m) => {
                      const isMine = m.sender_id === user.id;
                      const isSelected = selectedIds.includes(m.id);
                      const msgType = m.message_type ?? (m.image_url ? 'image' : 'text');
                      const mediaSrc = m.media_url ?? m.image_url;
                      const docDownloaded = downloadedDocIds.includes(m.id);
                      const forwardedSender = m.forwarded_from;

                      return (
                        <div
                          key={m.id}
                          style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none' }}
                          onPointerDown={(e) => {
                            if (e.button === 0) {
                              startLongPress(m.id, e.clientX, e.clientY);
                            }
                          }}
                          onPointerMove={(e) => moveLongPress(e.clientX, e.clientY)}
                          onPointerUp={cancelLongPress}
                          onPointerCancel={cancelLongPress}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (justLongPressedRef.current) return;
                            setSelectedIds((prev) =>
                              prev.includes(m.id) ? prev : [...prev, m.id]
                            );
                          }}
                          onClick={(e) => {
                            if (justLongPressedRef.current) {
                              justLongPressedRef.current = false;
                              e.preventDefault();
                              e.stopPropagation();
                              return;
                            }
                            if (isSelectionMode) {
                              toggleSelectMessage(m.id);
                            }
                          }}
                          className={cn(
                            'relative flex flex-col transition-all duration-150 select-none sm:select-text',
                            isSelectionMode && 'cursor-pointer pl-8 sm:pl-9',
                            isSelected &&
                              'rounded-xl bg-purple-500/10 py-1 pr-1 dark:bg-violet-500/15',
                            isMine ? 'items-end' : 'items-start'
                          )}
                        >
                          {/* Circular Selection Checkbox on the left */}
                          {isSelectionMode && (
                            <span
                              aria-hidden="true"
                              className={cn(
                                'absolute left-1 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full border-2 transition-colors',
                                isSelected
                                  ? 'border-purple-600 bg-purple-600 text-white'
                                  : 'border-slate-300 bg-white dark:border-navy-600 dark:bg-navy-800'
                              )}
                            >
                              {isSelected && <Check className="h-3 w-3" />}
                            </span>
                          )}

                          <div
                            className={cn(
                              'max-w-[84%] rounded-2xl px-3.5 py-2 text-sm shadow-sm sm:max-w-[75%]',
                              isMine
                                ? 'rounded-br-md bg-gradient-to-r from-purple-600 to-blue-600 text-white'
                                : 'rounded-bl-md bg-slate-100 text-slate-900 dark:bg-navy-800 dark:text-slate-100'
                            )}
                          >
                            {/* Clickable Forwarded Header */}
                            {!m.is_deleted && m.forwarded_from_id && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  if (isSelectionMode) return;
                                  e.stopPropagation();
                                  if (forwardedSender?.username) {
                                    setProfileModalTarget({
                                      username: forwardedSender.username,
                                      fallback: forwardedSender,
                                      isCurrentUser: forwardedSender.id === user.id,
                                    });
                                  }
                                }}
                                className={cn(
                                  'mb-1.5 flex w-full items-center gap-1.5 border-b pb-1 text-left text-[11px] font-semibold transition-opacity hover:opacity-85',
                                  isMine
                                    ? 'border-white/25 text-sky-100'
                                    : 'border-slate-200 text-purple-700 dark:border-navy-700 dark:text-violet-300'
                                )}
                              >
                                <Forward className="h-3 w-3 shrink-0" />
                                <span className="shrink-0">{t('chat.forwardedFrom')}</span>
                                <UserAvatar
                                  name={forwardedSender?.full_name ?? 'Player'}
                                  avatarUrl={forwardedSender?.avatar_url}
                                  size="sm"
                                  className="h-4 w-4 rounded-full text-[8px]"
                                />
                                <span className="truncate font-extrabold underline decoration-dotted">
                                  {forwardedSender?.full_name ?? t('chat.playerFallback')}
                                </span>
                              </button>
                            )}

                            <div className="space-y-1.5">
                                {msgType === 'image' && mediaSrc && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      if (isSelectionMode) return;
                                      e.stopPropagation();
                                      setLightboxUrl(mediaSrc);
                                    }}
                                    className="block overflow-hidden rounded-xl"
                                  >
                                    <img
                                      src={mediaSrc}
                                      alt={m.file_name || 'Photo'}
                                      className="max-h-60 w-full rounded-xl object-cover"
                                    />
                                  </button>
                                )}

                                {msgType === 'voice' && mediaSrc && (
                                  <div
                                    onClick={(e) => {
                                      if (!isSelectionMode) e.stopPropagation();
                                    }}
                                    className="flex flex-col gap-1"
                                  >
                                    <div className="flex items-center gap-1.5 text-[11px] font-bold opacity-90">
                                      <Mic className="h-3.5 w-3.5 shrink-0" />
                                      <span>
                                        {t('chat.voiceLabel')}
                                        {m.duration_seconds
                                          ? ` · ${formatDuration(m.duration_seconds)}`
                                          : ''}
                                      </span>
                                    </div>
                                    <audio
                                      controls
                                      preload="metadata"
                                      src={mediaSrc}
                                      className="h-9 w-56 max-w-full sm:w-64"
                                    />
                                  </div>
                                )}

                                {msgType === 'video' && mediaSrc && (
                                  <div
                                    onClick={(e) => {
                                      if (!isSelectionMode) e.stopPropagation();
                                    }}
                                    className="space-y-1"
                                  >
                                    <video
                                      controls
                                      playsInline
                                      preload="metadata"
                                      src={mediaSrc}
                                      className="max-h-56 w-56 max-w-full rounded-xl bg-black sm:w-64"
                                    />
                                    {m.duration_seconds ? (
                                      <p className="text-[10px] opacity-80">
                                        🎥 {formatDuration(m.duration_seconds)}
                                      </p>
                                    ) : null}
                                  </div>
                                )}

                                {msgType === 'document' && mediaSrc && (
                                  <div
                                    onClick={(e) => {
                                      if (!isSelectionMode) e.stopPropagation();
                                    }}
                                    className={cn(
                                      'flex items-center justify-between gap-2.5 rounded-xl p-2.5',
                                      isMine
                                        ? 'bg-white/15'
                                        : 'border border-slate-200 bg-white dark:border-navy-700 dark:bg-navy-900'
                                    )}
                                  >
                                    <div className="flex min-w-0 items-center gap-2">
                                      <div
                                        className={cn(
                                          'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                                          isMine
                                            ? 'bg-white/20 text-white'
                                            : 'bg-purple-100 text-purple-700 dark:bg-violet-500/20 dark:text-violet-300'
                                        )}
                                      >
                                        <FileText className="h-4 w-4" />
                                      </div>
                                      <div className="min-w-0">
                                        <p className="truncate text-xs font-bold">
                                          {m.file_name || t('chat.documentLabel')}
                                        </p>
                                        <p className="text-[10px] opacity-80">
                                          {formatBytes(m.file_size)}
                                          {docDownloaded ? ` · ${t('chat.downloadedLabel')}` : ''}
                                        </p>
                                      </div>
                                    </div>

                                    {docDownloaded ? (
                                      <div className="flex shrink-0 items-center gap-1">
                                        <span className="inline-flex items-center gap-0.5 rounded-lg bg-emerald-500/20 px-1.5 py-1 text-[10px] font-bold text-emerald-200 dark:text-emerald-300">
                                          <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                                        </span>
                                        <a
                                          href={mediaSrc}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className={cn(
                                            'inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold',
                                            isMine
                                              ? 'bg-white/20 text-white hover:bg-white/30'
                                              : 'bg-purple-600 text-white hover:bg-purple-700'
                                          )}
                                        >
                                          <ExternalLink className="h-3 w-3" />
                                          <span>{t('chat.viewAgain')}</span>
                                        </a>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => void handleDownloadDocument(m)}
                                        className={cn(
                                          'inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-[10px] font-bold',
                                          isMine
                                            ? 'bg-white text-purple-700 hover:bg-slate-100'
                                            : 'bg-purple-600 text-white hover:bg-purple-700'
                                        )}
                                      >
                                        <Download className="h-3 w-3" />
                                        <span>{t('chat.downloadFile')}</span>
                                      </button>
                                    )}
                                  </div>
                                )}

                                {m.content && (
                                  <p className="whitespace-pre-wrap break-words">{m.content}</p>
                                )}
                              </div>
                          </div>

                          {/* Timestamp + edited + Telegram checkmarks + single delete */}
                          <div className="mt-1 flex items-center gap-1.5 px-1 text-[10px] text-slate-400">
                            {m.edited_at && !m.is_deleted && (
                              <span className="italic">{t('chat.editedLabel')}</span>
                            )}
                            <span>{formatMessageTime(m.created_at)}</span>
                            {isMine && !m.is_deleted && (
                              m.is_read ? (
                                <CheckCheck
                                  aria-label={t('chat.seenLabel')}
                                  className="h-3.5 w-3.5 text-sky-500 dark:text-sky-400"
                                />
                              ) : (
                                <Check
                                  aria-label={t('chat.sentLabel')}
                                  className="h-3.5 w-3.5 text-slate-400"
                                />
                              )
                            )}
                            {!isSelectionMode && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDeleteTargetIds([m.id]);
                                }}
                                aria-label={t('chat.deleteMessage')}
                                className="ml-0.5 rounded p-0.5 hover:text-rose-500"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Floating Down-Arrow Button (shown when scrolled up, with unread count badge) */}
                  {(showDownArrow || floatingUnreadCount > 0) && (
                    <button
                      type="button"
                      onClick={scrollToBottomAndRead}
                      aria-label={t('chat.scrollToBottom')}
                      className="absolute bottom-3 right-3 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-lg transition-transform hover:scale-105 dark:border-navy-600 dark:bg-navy-800 dark:text-slate-100"
                    >
                      <ArrowDown className="h-4 w-4" />
                      {floatingUnreadCount > 0 && (
                        <span className="absolute -right-1 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-extrabold text-white shadow">
                          {floatingUnreadCount > 99 ? '99+' : floatingUnreadCount}
                        </span>
                      )}
                    </button>
                  )}
                </div>

                {/* Live Video Recording Preview while holding */}
                {isRecording && recordMode === 'video' && (
                  <div className="flex items-center gap-3 border-t border-rose-200 bg-rose-50/90 px-3 py-2 dark:border-rose-500/30 dark:bg-rose-500/10">
                    <video
                      ref={liveVideoRef}
                      muted
                      playsInline
                      className="h-16 w-16 rounded-full bg-black object-cover -scale-x-100 ring-2 ring-rose-500"
                    />
                    <div className="text-xs font-bold text-rose-700 dark:text-rose-300">
                      <p className="flex items-center gap-1.5">
                        <span className="h-2 w-2 animate-ping rounded-full bg-rose-600" />
                        <span>
                          {t('chat.recordingVideo')} · {formatDuration(recordingSeconds)}
                        </span>
                      </p>
                      <p className="text-[11px] font-medium opacity-80">
                        {t('chat.releaseToPreview')}
                      </p>
                    </div>
                  </div>
                )}

                {/* Recording Audio Banner while holding */}
                {isRecording && recordMode === 'voice' && (
                  <div className="flex items-center justify-between border-t border-rose-200 bg-rose-50/90 px-4 py-2 text-xs font-bold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                    <span className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 animate-ping rounded-full bg-rose-600" />
                      <span>
                        {t('chat.recordingVoice')} · {formatDuration(recordingSeconds)}
                      </span>
                    </span>
                    <span className="text-[11px] font-medium opacity-80">
                      {t('chat.releaseToPreview')}
                    </span>
                  </div>
                )}

                {/* Staged Voice/Video/Photo/Document Preview waiting for Discard or Send */}
                {staged && !isRecording && (
                  <div className="space-y-2 border-t border-purple-200 bg-purple-50/80 px-3 py-2.5 dark:border-violet-500/30 dark:bg-navy-800/90">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        {staged.kind === 'image' && staged.previewUrl && (
                          <div className="flex items-center gap-2.5">
                            <img
                              src={staged.previewUrl}
                              alt={staged.file.name}
                              className="h-12 w-12 rounded-xl object-cover"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-purple-900 dark:text-violet-200">
                                {staged.file.name}
                              </p>
                              <p className="text-[10px] text-slate-500">
                                {formatBytes(staged.file.size)}
                              </p>
                            </div>
                          </div>
                        )}
                        {staged.kind === 'document' && (
                          <div className="flex items-center gap-2">
                            <FileText className="h-4 w-4 shrink-0 text-purple-600" />
                            <span className="truncate text-xs font-bold text-purple-900 dark:text-violet-200">
                              {staged.file.name} ({formatBytes(staged.file.size)})
                            </span>
                          </div>
                        )}
                        {staged.kind === 'voice' && staged.previewUrl && (
                          <div className="flex items-center gap-2">
                            <Mic className="h-4 w-4 shrink-0 text-purple-600" />
                            <audio
                              controls
                              src={staged.previewUrl}
                              className="h-8 max-w-full flex-1"
                            />
                          </div>
                        )}
                        {staged.kind === 'video' && staged.previewUrl && (
                          <div className="flex items-center gap-2.5">
                            <video
                              controls
                              playsInline
                              src={staged.previewUrl}
                              className="max-h-28 rounded-xl bg-black"
                            />
                            <span className="text-xs font-bold text-purple-900 dark:text-violet-200">
                              {formatDuration(staged.durationSeconds)}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleDiscardStaged}
                          title={t('chat.discardRecording')}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:bg-navy-900 dark:text-rose-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={sending}
                          onClick={(e) => void handleSend(e as unknown as FormEvent)}
                          title={t('chat.send')}
                          className="uni-btn-primary h-9 px-3.5 text-xs"
                        >
                          {sending ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Send className="h-4 w-4" />
                          )}
                          <span>{t('chat.send')}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Edit Message Banner */}
                {editingMsg && (
                  <div className="flex items-center justify-between border-t border-purple-200 bg-purple-50/90 px-3 py-1.5 text-xs dark:border-violet-500/30 dark:bg-violet-500/15">
                    <div className="flex min-w-0 items-center gap-2">
                      <Pencil className="h-3.5 w-3.5 shrink-0 text-purple-600 dark:text-violet-300" />
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold text-purple-700 dark:text-violet-300">
                          {t('chat.editingMessage')}
                        </p>
                        <p className="truncate text-[11px] text-slate-600 dark:text-slate-300">
                          {editingMsg.content}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMsg(null);
                        setMsgText('');
                      }}
                      className="rounded-lg p-1 text-slate-500 hover:text-rose-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {/* Composer */}
                <form
                  onSubmit={handleSend}
                  className="relative space-y-2 border-t border-slate-200 bg-white p-2.5 dark:border-navy-700 dark:bg-navy-900 sm:p-3"
                >
                  {showEmojiBar && (
                    <div className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1.5 dark:border-navy-700 dark:bg-navy-800">
                      {QUICK_EMOJIS.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => setMsgText((prev) => prev + em)}
                          className="rounded-lg px-2 py-1 text-base hover:bg-slate-200/70 dark:hover:bg-navy-700"
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Hidden file inputs */}
                  <input
                    ref={galleryInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={(e) => handleFilePicked(e, 'image')}
                    className="hidden"
                  />
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => handleFilePicked(e, 'image')}
                    className="hidden"
                  />
                  <input
                    ref={docInputRef}
                    type="file"
                    accept=".pdf,.doc,.docx,.txt,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                    onChange={(e) => handleFilePicked(e, 'document')}
                    className="hidden"
                  />

                  {/* Attachment Popover Menu */}
                  {attachMenuOpen && (
                    <div className="absolute bottom-16 right-3 z-30 w-52 space-y-1 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl dark:border-navy-700 dark:bg-navy-850">
                      <button
                        type="button"
                        onClick={() => galleryInputRef.current?.click()}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-purple-50 dark:text-slate-200 dark:hover:bg-navy-800"
                      >
                        <ImageIcon className="h-4 w-4 text-purple-600" />
                        <span>{t('chat.attachGallery')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => cameraInputRef.current?.click()}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-purple-50 dark:text-slate-200 dark:hover:bg-navy-800"
                      >
                        <Camera className="h-4 w-4 text-blue-600" />
                        <span>{t('chat.attachCamera')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => docInputRef.current?.click()}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-purple-50 dark:text-slate-200 dark:hover:bg-navy-800"
                      >
                        <FileText className="h-4 w-4 text-emerald-600" />
                        <span>{t('chat.attachDocument')}</span>
                      </button>
                    </div>
                  )}

                  <div className="flex items-end gap-1.5 sm:gap-2">
                    <button
                      type="button"
                      onClick={() => setShowEmojiBar((prev) => !prev)}
                      aria-label="Emoji"
                      className="inline-flex h-10 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-navy-800"
                    >
                      <Smile className="h-5 w-5" />
                    </button>

                    <textarea
                      ref={composerInputRef}
                      rows={1}
                      value={msgText}
                      onChange={(e) => {
                        setMsgText(e.target.value);
                        sendTypingRef.current?.();
                      }}
                      onKeyDown={(e) => {
                        if (
                          e.key === 'Enter' &&
                          !e.shiftKey &&
                          !e.nativeEvent.isComposing &&
                          typeof window !== 'undefined' &&
                          !window.matchMedia('(pointer: coarse)').matches
                        ) {
                          e.preventDefault();
                          void handleSend(e as unknown as FormEvent);
                        }
                      }}
                      placeholder={t('chat.messagePlaceholder')}
                      className="min-h-[40px] max-h-[132px] min-w-0 flex-1 resize-none overflow-y-auto rounded-2xl border border-slate-300 bg-white px-3.5 py-2 text-[16px] leading-5 text-slate-900 outline-none focus:border-purple-600 dark:border-navy-700 dark:bg-navy-800 dark:text-white sm:text-sm sm:leading-5"
                    />

                    {/* Right side: Attachment FIRST, Hold-to-Record Mic/Video SECOND */}
                    <button
                      type="button"
                      disabled={Boolean(editingMsg)}
                      onClick={() => setAttachMenuOpen((prev) => !prev)}
                      title={t('chat.attachImage')}
                      aria-label={t('chat.attachImage')}
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-slate-700 transition-colors hover:bg-slate-200 disabled:opacity-40 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200 dark:hover:bg-navy-700"
                    >
                      <Paperclip className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      disabled={Boolean(editingMsg) || sending}
                      onPointerDown={handleRecordPointerDown}
                      title={t('chat.holdToRecordHint')}
                      aria-label={
                        recordMode === 'video' ? t('chat.videoLabel') : t('chat.voiceLabel')
                      }
                      className={cn(
                        'relative inline-flex h-10 w-10 shrink-0 touch-none items-center justify-center rounded-xl border transition-all select-none',
                        isRecording
                          ? 'scale-105 border-rose-500 bg-rose-600 text-white shadow-md'
                          : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:border-navy-700 dark:bg-navy-800 dark:text-slate-200 dark:hover:bg-navy-700',
                        Boolean(editingMsg) && 'opacity-40'
                      )}
                    >
                      {recordMode === 'video' ? (
                        <Video className="h-4 w-4 text-purple-600 dark:text-violet-400" />
                      ) : (
                        <Mic className="h-4 w-4 text-blue-600 dark:text-sky-400" />
                      )}
                    </button>

                    {(msgText.trim().length > 0 || Boolean(editingMsg) || Boolean(staged)) && (
                      <button
                        type="submit"
                        disabled={sending}
                        aria-label={t('chat.send')}
                        className="uni-btn-primary h-10 w-10 shrink-0 justify-center px-0"
                      >
                        {sending ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : editingMsg ? (
                          <Check className="h-4 w-4" />
                        ) : (
                          <Send className="h-4 w-4" />
                        )}
                      </button>
                    )}
                  </div>
                </form>
              </>
            )}
          </section>
        </div>
      )}

      {/* Modals */}
      <ChatPlayerProfileModal
        username={profileModalTarget?.username ?? null}
        fallbackProfile={profileModalTarget?.fallback}
        isCurrentUser={profileModalTarget?.isCurrentUser}
        onClose={() => setProfileModalTarget(null)}
        onChallenge={(targetProfile) => void handleInviteFriend(targetProfile)}
        onReport={(uid) => void handleReport(uid)}
        onBlock={(uid) => void handleBlockUser(uid)}
      />

      <DeleteMessagesModal
        open={Boolean(deleteTargetIds && deleteTargetIds.length > 0)}
        count={deleteTargetIds?.length ?? 0}
        otherUserName={activeConv?.other_user.full_name ?? t('chat.playerFallback')}
        canDeleteForEveryone={canDeleteForEveryone}
        busy={actionBusy}
        onCancel={() => setDeleteTargetIds(null)}
        onConfirm={(forEveryone) => void handleConfirmDelete(forEveryone)}
      />

      <ForwardMessagesModal
        open={forwardModalOpen}
        count={selectedMessages.filter((m) => !m.is_deleted).length}
        conversations={conversations}
        players={discoveredPlayers}
        blockedIds={blockedIds}
        busy={actionBusy}
        onCancel={() => setForwardModalOpen(false)}
        onConfirm={(convIds, uids) => void handleConfirmForward(convIds, uids)}
      />

      <ImageLightboxModal
        imageUrl={lightboxUrl}
        onClose={() => setLightboxUrl(null)}
      />
    </div>
  );
}
