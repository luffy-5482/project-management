import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, Check, CheckCheck, EyeOff, RefreshCw } from "lucide-react";
import { AppShell } from "../components/AppShell";
import { ApiError, api } from "../lib/api";
import { formatRelativeTime } from "../lib/format";
import { useSync, useSyncHandler } from "../lib/sync";
import type { NotificationItem } from "../lib/types";

type FilterTab = "all" | "unread" | "read";

export function NotificationsPage() {
  const { unreadCount, setUnreadCount, syncing, triggerSync } = useSync();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [tab, setTab] = useState<FilterTab>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await api.listNotifications(tab);
      setItems(resp.items);
      setUnreadCount(resp.unread_count);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load notifications."
      );
    } finally {
      setLoading(false);
    }
  }, [tab, setUnreadCount]);

  useEffect(() => {
    void load();
  }, [load]);

  useSyncHandler(load);

  const handleMarkRead = async (id: string) => {
    try {
      await api.markNotificationRead(id);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Action failed.");
    }
  };

  const handleMarkUnread = async (id: string) => {
    try {
      await api.markNotificationUnread(id);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Action failed.");
    }
  };

  const handleMarkAll = async () => {
    try {
      await api.markAllNotificationsRead();
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Action failed.");
    }
  };

  return (
    <AppShell>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-5 dark:border-zinc-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            Notifications
          </h1>
          <p className="mt-1 font-mono text-xs text-zinc-500">
            {unreadCount} unread · read state tracked per item
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-zinc-200 bg-white p-0.5 text-xs dark:border-zinc-800 dark:bg-[#111114]">
            {(
              [
                { id: "all", label: "All" },
                { id: "unread", label: "Unread" },
                { id: "read", label: "Read" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTab(opt.id)}
                className={`rounded px-2.5 py-1 font-medium transition-colors ${
                  tab === opt.id
                    ? "bg-zinc-900 text-white dark:bg-zinc-800"
                    : "text-zinc-600 dark:text-zinc-400"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void handleMarkAll()}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Mark all read
            </button>
          )}
          <button
            type="button"
            onClick={() => void triggerSync()}
            disabled={loading || syncing}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 font-mono text-[11px] font-medium text-zinc-600 hover:text-zinc-950 disabled:opacity-60 dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-400 dark:hover:text-zinc-100"
          >
            <RefreshCw className={`h-3 w-3 ${loading || syncing ? "animate-spin" : ""}`} />
            SYNC
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <p className="py-12 text-center font-mono text-xs text-zinc-500">
          loading notifications...
        </p>
      ) : items.length === 0 ? (
        <div className="py-16 text-center">
          <Bell className="mx-auto h-8 w-8 text-zinc-300 dark:text-zinc-700" />
          <p className="mt-3 text-sm font-medium text-zinc-800 dark:text-zinc-200">
            {tab === "unread"
              ? "No unread notifications"
              : tab === "read"
                ? "No read notifications yet"
                : "All caught up"}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-zinc-200 overflow-hidden rounded-lg border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-[#111114]">
          {items.map((n) => (
            <div
              key={n.id}
              className={`flex flex-wrap items-start justify-between gap-3 px-4 py-3.5 text-xs transition-colors ${
                n.is_read
                  ? "opacity-75"
                  : "bg-emerald-50/40 dark:bg-emerald-500/5"
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  {!n.is_read && (
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                  )}
                  <p className="text-[13px] font-medium text-zinc-950 dark:text-zinc-100">
                    {n.title}
                  </p>
                </div>
                <p className="mt-1 text-zinc-600 dark:text-zinc-400">
                  {n.message}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-3 font-mono text-[10px] text-zinc-400">
                  <span>{formatRelativeTime(n.created_at)}</span>
                  {n.is_read && n.read_at && (
                    <span className="text-emerald-600/80 dark:text-emerald-400/80">
                      read {formatRelativeTime(n.read_at)}
                    </span>
                  )}
                  {n.project_id && (
                    <Link
                      to={`/projects/${n.project_id}`}
                      onClick={() => {
                        if (!n.is_read) {
                          setUnreadCount(Math.max(0, unreadCount - 1));
                          void api.markNotificationRead(n.id).catch(() => void load());
                        }
                      }}
                      className="text-emerald-600 hover:underline dark:text-emerald-400"
                    >
                      open project →
                    </Link>
                  )}
                </div>
              </div>

              {n.is_read ? (
                <button
                  type="button"
                  onClick={() => void handleMarkUnread(n.id)}
                  className="inline-flex shrink-0 items-center gap-1 rounded border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400"
                >
                  <EyeOff className="h-3 w-3" />
                  Mark unread
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleMarkRead(n.id)}
                  className="inline-flex shrink-0 items-center gap-1 rounded border border-emerald-300/70 bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
                >
                  <Check className="h-3 w-3" />
                  Mark read
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
