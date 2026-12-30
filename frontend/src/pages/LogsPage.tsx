import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, RefreshCw, Search, Trash2 } from "lucide-react";
import { AppShell } from "../components/AppShell";
import { ApiError, api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useSync, useSyncHandler } from "../lib/sync";
import { actionLabel, formatRelativeTime, formatShortDate } from "../lib/format";
import type { ActivityLogItem, Project } from "../lib/types";

const PAGE_SIZE = 30;

function actionBadge(action: string): { label: string; className: string } {
  if (action.includes("deleted") || action.includes("deactivated") || action.includes("removed")) {
    return {
      label: action.toUpperCase(),
      className:
        "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300",
    };
  }
  if (
    action.includes("created") ||
    action.includes("onboarded") ||
    action.includes("activated") ||
    action.includes("restored") ||
    action.includes("uploaded")
  ) {
    return {
      label: action.toUpperCase(),
      className:
        "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300",
    };
  }
  if (
    action.includes("status") ||
    action.includes("reassigned") ||
    action.includes("reopened") ||
    action.includes("archived")
  ) {
    return {
      label: action.toUpperCase(),
      className:
        "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300",
    };
  }
  return {
    label: action.toUpperCase(),
    className:
      "border-zinc-200 bg-zinc-100 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
  };
}

function summarizeDetails(details: Record<string, unknown>): string {
  const changes = details.changes;
  if (changes && typeof changes === "object") {
    const parts = Object.entries(changes as Record<string, unknown>).map(([k, v]) => {
      if (v && typeof v === "object" && "from" in v && "to" in v) {
        const diff = v as { from: unknown; to: unknown };
        return `${k}: ${String(diff.from ?? "none")} → ${String(diff.to ?? "none")}`;
      }
      return k;
    });
    if (parts.length > 0) return parts.join(" · ");
  }
  if (typeof details.from_status === "string" && typeof details.to_status === "string") {
    return `${details.from_status} → ${details.to_status}`;
  }
  if (typeof details.filename === "string") return details.filename;
  if (typeof details.email === "string") return details.email;
  if (typeof details.title === "string") return details.title;
  if (typeof details.name === "string") return details.name;
  return "";
}

export function LogsPage() {
  const { isAdmin } = useAuth();
  const { syncing, triggerSync } = useSync();
  const [items, setItems] = useState<ActivityLogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [q, setQ] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [projectFilter, setProjectFilter] = useState("");
  const [offset, setOffset] = useState(0);
  const [retentionDays, setRetentionDays] = useState(90);
  const [cleaning, setCleaning] = useState(false);
  const [cleanupMsg, setCleanupMsg] = useState<string | null>(null);

  const handleCleanup = async () => {
    if (
      !window.confirm(
        `Permanently delete audit log entries older than ${retentionDays} days?`
      )
    ) {
      return;
    }
    setCleaning(true);
    setCleanupMsg(null);
    setError(null);
    try {
      const res = await api.cleanupLogs(retentionDays);
      setCleanupMsg(
        `Deleted ${res.deleted_count} log ${res.deleted_count === 1 ? "entry" : "entries"} older than ${res.older_than_days} days.`
      );
      setOffset(0);
      await loadLogs();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Log cleanup failed.");
    } finally {
      setCleaning(false);
    }
  };

  useEffect(() => {
    const t = window.setTimeout(() => {
      setQ(searchInput);
      setOffset(0);
    }, 250);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    const loadProjects = async () => {
      try {
        const [active, archived] = await Promise.all([
          api.listProjects(100, 0, false),
          api.listProjects(100, 0, true),
        ]);
        setProjects([...active.items, ...archived.items]);
      } catch {
        // Non-blocking filter options load
      }
    };
    void loadProjects();
  }, []);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await api.listLogs({
        project_id: projectFilter || undefined,
        action: actionFilter || undefined,
        q: q || undefined,
        limit: PAGE_SIZE,
        offset,
      });
      setItems(resp.items);
      setTotal(resp.total);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load logs.");
    } finally {
      setLoading(false);
    }
  }, [projectFilter, actionFilter, q, offset]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  useSyncHandler(loadLogs);

  const pageStart = total === 0 ? 0 : offset + 1;
  const pageEnd = Math.min(offset + PAGE_SIZE, total);

  return (
    <AppShell dense>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-3 dark:border-zinc-800">
        <div className="flex items-center gap-3">
          <h1 className="text-base font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            Audit Logs
          </h1>
          <span className="rounded border border-zinc-200 bg-white px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-zinc-500 dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-400">
            scope: {isAdmin ? "all organization" : "my projects & actions"}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {isAdmin && (
            <>
              <select
                value={retentionDays}
                onChange={(e) => setRetentionDays(Number(e.target.value))}
                aria-label="Log retention days"
                className="rounded border border-zinc-200 bg-white px-2 py-1 font-mono text-[11px] text-zinc-700 dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-300"
              >
                <option value={30}>&gt; 30d</option>
                <option value={90}>&gt; 90d</option>
                <option value={180}>&gt; 180d</option>
                <option value={365}>&gt; 365d</option>
              </select>
              <button
                type="button"
                disabled={cleaning}
                onClick={() => void handleCleanup()}
                className="inline-flex items-center gap-1 rounded border border-rose-200 bg-white px-2.5 py-1 font-mono text-[11px] font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-60 dark:border-rose-500/30 dark:bg-[#111114] dark:text-rose-400"
              >
                <Trash2 className="h-3 w-3" />
                {cleaning ? "CLEANING..." : "PURGE"}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => void triggerSync()}
            disabled={loading || syncing}
            className="inline-flex items-center gap-1.5 rounded border border-zinc-200 bg-white px-2.5 py-1 font-mono text-[11px] font-medium text-zinc-600 hover:text-zinc-950 disabled:opacity-60 dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-400 dark:hover:text-zinc-100"
          >
            <RefreshCw className={`h-3 w-3 ${loading || syncing ? "animate-spin" : ""}`} />
            SYNC
          </button>
        </div>
      </div>

      {cleanupMsg && (
        <div className="mb-3 flex items-center gap-2 rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>{cleanupMsg}</span>
        </div>
      )}

      {/* Filters */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-400" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search actor, project, task, issue, action..."
            className="w-full rounded-md border border-zinc-200 bg-white py-1.5 pl-8 pr-2.5 text-xs dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-100"
          />
        </div>
        <select
          value={actionFilter}
          onChange={(e) => {
            setActionFilter(e.target.value);
            setOffset(0);
          }}
          className="rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-300"
        >
          <option value="">All categories</option>
          <option value="project">Projects</option>
          <option value="task">Tasks</option>
          <option value="issue">Issues</option>
          <option value="attachment">Attachments</option>
          <option value="employee">Employees</option>
        </select>
        <select
          value={projectFilter}
          onChange={(e) => {
            setProjectFilter(e.target.value);
            setOffset(0);
          }}
          className="rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-300"
        >
          <option value="">All accessible projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.is_archived ? " (archived)" : ""}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="mb-3 flex items-center gap-2 rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="overflow-hidden rounded border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#111114]">
        {loading ? (
          <p className="py-12 text-center font-mono text-xs text-zinc-500">
            loading audit logs...
          </p>
        ) : items.length === 0 ? (
          <p className="py-14 text-center font-mono text-xs text-zinc-400">
            no logs match your filters
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 bg-zinc-50 font-mono text-[10px] uppercase tracking-wider text-zinc-500 dark:border-zinc-800 dark:bg-[#16161b]">
                <tr>
                  <th className="px-3.5 py-2 font-medium">Time</th>
                  <th className="px-2 py-2 font-medium">Action</th>
                  <th className="px-2 py-2 font-medium">Actor</th>
                  <th className="px-2 py-2 font-medium">Event</th>
                  <th className="px-3.5 py-2 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                {items.map((log) => {
                  const badge = actionBadge(log.action);
                  const summary = summarizeDetails(log.details);
                  return (
                    <tr
                      key={log.id}
                      className="transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-900/60"
                    >
                      <td
                        className="whitespace-nowrap px-3.5 py-2 font-mono text-[11px] tabular-nums text-zinc-400"
                        title={formatShortDate(log.created_at)}
                      >
                        {formatRelativeTime(log.created_at)}
                      </td>
                      <td className="whitespace-nowrap px-2 py-2">
                        <span
                          className={`inline-flex rounded border px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wider ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-2 py-2">
                        <span className="font-medium text-zinc-900 dark:text-zinc-100">
                          {log.actor_name}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-zinc-600 dark:text-zinc-300">
                        {actionLabel(log.action)}
                        {log.issue_title ? (
                          <span className="font-medium text-zinc-900 dark:text-zinc-100">
                            {" "}
                            {log.issue_title}
                          </span>
                        ) : log.task_title ? (
                          <span className="font-medium text-zinc-900 dark:text-zinc-100">
                            {" "}
                            {log.task_title}
                          </span>
                        ) : null}
                        {log.project_id && log.project_name && (
                          <Link
                            to={`/projects/${log.project_id}`}
                            className="ml-1.5 font-mono text-[10px] text-emerald-600 hover:underline dark:text-emerald-400"
                          >
                            [{log.project_name}]
                          </Link>
                        )}
                      </td>
                      <td className="max-w-xs truncate px-3.5 py-2 font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                        {summary || "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-zinc-200 bg-zinc-50 px-3.5 py-2 font-mono text-[11px] text-zinc-500 dark:border-zinc-800 dark:bg-[#16161b]">
          <span>
            {pageStart}–{pageEnd} of {total}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={offset === 0}
              onClick={() => setOffset((o) => Math.max(0, o - PAGE_SIZE))}
              className="inline-flex items-center rounded border border-zinc-200 bg-white px-2 py-1 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={offset + PAGE_SIZE >= total}
              onClick={() => setOffset((o) => o + PAGE_SIZE)}
              className="inline-flex items-center rounded border border-zinc-200 bg-white px-2 py-1 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
