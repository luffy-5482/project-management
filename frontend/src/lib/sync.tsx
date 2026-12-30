import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation } from "react-router-dom";
import { api } from "./api";
import { useAuth } from "./auth";

export type SyncHandler = () => Promise<void> | void;

interface SyncContextValue {
  unreadCount: number;
  setUnreadCount: (count: number) => void;
  syncing: boolean;
  lastSyncedAt: Date | null;
  refreshUnread: () => Promise<void>;
  triggerSync: () => Promise<void>;
  registerSyncHandler: (handler: SyncHandler) => () => void;
}

const SyncContext = createContext<SyncContextValue | null>(null);

export function SyncProvider({ children }: { children: ReactNode }) {
  const { user, refreshUser } = useAuth();
  const location = useLocation();
  const [unreadCount, setUnreadCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const handlersRef = useRef<Set<SyncHandler>>(new Set());
  const inFlightRef = useRef(false);

  const userId = user?.id ?? null;
  const mustChangePassword = Boolean(user?.must_change_password);

  const refreshUnread = useCallback(async () => {
    if (!userId || mustChangePassword) {
      setUnreadCount(0);
      return;
    }
    try {
      const res = await api.getUnreadCount();
      setUnreadCount(res.unread_count);
    } catch {
      // Non-blocking badge poll
    }
  }, [userId, mustChangePassword]);

  const registerSyncHandler = useCallback((handler: SyncHandler) => {
    handlersRef.current.add(handler);
    return () => {
      handlersRef.current.delete(handler);
    };
  }, []);

  const triggerSync = useCallback(async () => {
    if (!userId || inFlightRef.current) return;
    inFlightRef.current = true;
    setSyncing(true);
    try {
      const tasks: Promise<unknown>[] = [refreshUnread(), refreshUser()];
      for (const handler of handlersRef.current) {
        tasks.push(Promise.resolve(handler()));
      }
      await Promise.allSettled(tasks);
      setLastSyncedAt(new Date());
    } finally {
      inFlightRef.current = false;
      setSyncing(false);
    }
  }, [userId, refreshUnread, refreshUser]);

  // Reset unread count when logging out.
  useEffect(() => {
    if (!userId || mustChangePassword) {
      setUnreadCount(0);
    }
  }, [userId, mustChangePassword]);

  // Poll unread count on login, route changes, every 15s, and on tab focus.
  useEffect(() => {
    if (!userId || mustChangePassword) return;
    void refreshUnread();

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshUnread();
      }
    }, 15000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        void refreshUnread();
      }
    };

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, [userId, mustChangePassword, location.pathname, refreshUnread]);

  const value = useMemo<SyncContextValue>(
    () => ({
      unreadCount,
      setUnreadCount,
      syncing,
      lastSyncedAt,
      refreshUnread,
      triggerSync,
      registerSyncHandler,
    }),
    [
      unreadCount,
      syncing,
      lastSyncedAt,
      refreshUnread,
      triggerSync,
      registerSyncHandler,
    ]
  );

  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSync(): SyncContextValue {
  const ctx = useContext(SyncContext);
  if (!ctx) {
    throw new Error("useSync must be used inside SyncProvider");
  }
  return ctx;
}

/** Register a page's refresh callback with the global SYNC button. */
export function useSyncHandler(handler: SyncHandler): void {
  const { registerSyncHandler } = useSync();
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    return registerSyncHandler(() => handlerRef.current());
  }, [registerSyncHandler]);
}
