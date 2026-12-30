import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  ArrowUpRight,
  Bell,
  FolderKanban,
  Plus,
  RefreshCw,
  ScrollText,
  User,
  UserPlus,
} from "lucide-react";
import { AppShell } from "../components/AppShell";
import { ActivityAreaChart, StatusBarChart } from "../components/DashboardCharts";
import { ProgressBar } from "../components/ProgressBar";
import { Avatar } from "../components/StatusBadge";
import { ApiError, api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useSync, useSyncHandler } from "../lib/sync";
import { actionLabel, formatRelativeTime } from "../lib/format";
import type { DashboardSummary } from "../lib/types";

function actionTag(action: string): { label: string; className: string } {
  if (action.includes("deleted") || action.includes("deactivated")) {
    return {
      label: action.split(".")[1]?.toUpperCase() || "DEL",
      className:
        "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300",
    };
  }
  if (action.includes("created") || action.includes("onboarded") || action.includes("activated")) {
    return {
      label: action.split(".")[1]?.toUpperCase() || "NEW",
      className:
        "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300",
    };
  }
  if (action.includes("status") || action.includes("reassigned")) {
    return {
      label: action.includes("status") ? "STATUS" : "ASSIGN",
      className:
        "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300",
    };
  }
  return {
    label: "UPDATE",
    className:
      "border-zinc-200 bg-zinc-100 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
  };
}

export function DashboardPage() {
  const { isAdmin } = useAuth();
  const { syncing, triggerSync } = useSync();
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async (forceRefresh = false) => {
    setError(null);
    setLoading(true);
    try {
      const summary = await api.getDashboard(forceRefresh);
      setData(summary);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to load dashboard."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  useSyncHandler(() => loadDashboard(true));

  const totalTasks = data?.total_tasks ?? 0;
  const overallCompletion =
    totalTasks > 0
      ? ((data!.status_counts.completed / totalTasks) * 100).toFixed(1)
      : "0.0";
  const eventsLast14d =
    data?.activity_chart.reduce((sum, pt) => sum + pt.count, 0) ?? 0;

  const pct = (count: number) =>
    totalTasks > 0 ? (count / totalTasks) * 100 : 0;

  return (
    <AppShell dense>
      {/* Compact Operations Header */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-3 dark:border-zinc-800">
        <div className="flex items-center gap-3">
          <h1 className="text-base font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            Operations Dashboard
          </h1>
          <span className="rounded border border-zinc-200 bg-white px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-zinc-500 dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-400">
            window: 14d
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {isAdmin && (
            <>
              <Link
                to="/projects"
                className="inline-flex items-center gap-1 rounded border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:text-zinc-950 dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:text-zinc-100"
              >
                <Plus className="h-3 w-3" />
                Project
              </Link>
              <Link
                to="/team"
                className="inline-flex items-center gap-1 rounded border border-zinc-900 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:border-emerald-500/40 dark:bg-emerald-500 dark:text-zinc-950 dark:hover:bg-emerald-400"
              >
                <Plus className="h-3 w-3" />
                Member
              </Link>
            </>
          )}
          <button
            type="button"
            onClick={() => void triggerSync()}
            disabled={loading || syncing}
            className="inline-flex items-center gap-1.5 rounded border border-zinc-200 bg-white px-2.5 py-1 font-mono text-[11px] font-medium text-zinc-600 transition-colors hover:border-zinc-300 hover:text-zinc-950 disabled:opacity-60 dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:text-zinc-100"
          >
            <RefreshCw className={`h-3 w-3 ${loading || syncing ? "animate-spin" : ""}`} />
            SYNC
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-3 flex items-center gap-2 rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !data ? (
        <div className="grid gap-3">
          <div className="h-20 animate-pulse rounded border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#111114]" />
          <div className="grid gap-3 lg:grid-cols-2">
            <div className="h-64 animate-pulse rounded border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#111114]" />
            <div className="h-64 animate-pulse rounded border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#111114]" />
          </div>
        </div>
      ) : data ? (
        <div className="space-y-3">
          {/* Role-Tailored Quick Actions */}
          <div className="flex flex-wrap items-center gap-1.5 rounded border border-zinc-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-[#111114]">
            <span className="mr-1.5 font-mono text-[10px] font-medium uppercase tracking-widest text-zinc-400 dark:text-zinc-500">
              Quick Actions
            </span>
            {isAdmin ? (
              <>
                <Link
                  to="/projects?new=1"
                  className="inline-flex items-center gap-1.5 rounded border border-zinc-900 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-zinc-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
                >
                  <Plus className="h-3 w-3" />
                  New Project
                </Link>
                <Link
                  to="/team?new=1"
                  className="inline-flex items-center gap-1.5 rounded border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <UserPlus className="h-3 w-3" />
                  Onboard Member
                </Link>
                <Link
                  to="/projects"
                  className="inline-flex items-center gap-1.5 rounded border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <FolderKanban className="h-3 w-3" />
                  Manage Projects
                </Link>
                <Link
                  to="/notifications"
                  className="inline-flex items-center gap-1.5 rounded border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <Bell className="h-3 w-3" />
                  Notifications
                </Link>
                <Link
                  to="/logs"
                  className="inline-flex items-center gap-1.5 rounded border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <ScrollText className="h-3 w-3" />
                  Audit Logs
                </Link>
              </>
            ) : (
              <>
                <Link
                  to="/projects"
                  className="inline-flex items-center gap-1.5 rounded border border-zinc-900 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-zinc-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
                >
                  <FolderKanban className="h-3 w-3" />
                  My Projects
                </Link>
                <Link
                  to="/notifications"
                  className="inline-flex items-center gap-1.5 rounded border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <Bell className="h-3 w-3" />
                  Notifications
                </Link>
                <Link
                  to="/logs"
                  className="inline-flex items-center gap-1.5 rounded border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <ScrollText className="h-3 w-3" />
                  My Logs
                </Link>
                <Link
                  to="/profile"
                  className="inline-flex items-center gap-1.5 rounded border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <User className="h-3 w-3" />
                  My Tasks &amp; Profile
                </Link>
              </>
            )}
          </div>

          {/* Data-Dense 6-Cell KPI Telemetry Strip */}
          <div className="grid grid-cols-2 divide-x divide-y divide-zinc-200 overflow-hidden rounded border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-[#111114] sm:grid-cols-3 lg:grid-cols-6 lg:divide-y-0">
            <MetricCell label="PROJECTS" value={data.total_projects} meta="active repos" />
            <MetricCell label="SEATS" value={data.total_employees} meta="active users" />
            <MetricCell label="TASKS" value={data.total_tasks} meta="tracked total" />
            <MetricCell
              label="IN_PROGRESS"
              value={data.status_counts.in_progress}
              accent="text-cyan-600 dark:text-cyan-400"
              meta="currently active"
            />
            <MetricCell
              label="IN_REVIEW"
              value={data.status_counts.in_review}
              accent="text-amber-600 dark:text-amber-400"
              meta="awaiting signoff"
            />
            <MetricCell
              label="COMPLETION"
              value={`${overallCompletion}%`}
              accent="text-emerald-600 dark:text-emerald-400"
              meta={`${data.status_counts.completed}/${data.total_tasks} closed`}
            />
          </div>

          {/* Workflow Segmented Bar */}
          <section className="rounded border border-zinc-200 bg-white px-3.5 py-2.5 dark:border-zinc-800 dark:bg-[#111114]">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-medium uppercase tracking-widest text-zinc-500 dark:text-zinc-400">
                Pipeline Distribution
              </span>
              <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] tabular-nums text-zinc-600 dark:text-zinc-400">
                <LegendDot color="bg-zinc-400" label="todo" count={data.status_counts.todo} />
                <LegendDot color="bg-cyan-500" label="in_progress" count={data.status_counts.in_progress} />
                <LegendDot color="bg-amber-500" label="in_review" count={data.status_counts.in_review} />
                <LegendDot color="bg-emerald-500" label="completed" count={data.status_counts.completed} />
              </div>
            </div>
            <div className="flex h-2 w-full overflow-hidden rounded-sm bg-zinc-200/80 dark:bg-zinc-800">
              {totalTasks > 0 && (
                <>
                  <div
                    className="h-full bg-zinc-400 transition-all duration-300"
                    style={{ width: `${pct(data.status_counts.todo)}%` }}
                  />
                  <div
                    className="h-full bg-cyan-500 transition-all duration-300"
                    style={{ width: `${pct(data.status_counts.in_progress)}%` }}
                  />
                  <div
                    className="h-full bg-amber-500 transition-all duration-300"
                    style={{ width: `${pct(data.status_counts.in_review)}%` }}
                  />
                  <div
                    className="h-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${pct(data.status_counts.completed)}%` }}
                  />
                </>
              )}
            </div>
          </section>

          {/* Dual Analytical Panels */}
          <div className="grid gap-3 lg:grid-cols-2">
            <section className="rounded border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-[#111114]">
              <div className="mb-3 flex items-center justify-between border-b border-zinc-100 pb-2 dark:border-zinc-800/80">
                <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                  Activity Velocity · 14D
                </span>
                <span className="font-mono text-[11px] tabular-nums text-emerald-600 dark:text-emerald-400">
                  {eventsLast14d} events
                </span>
              </div>
              <ActivityAreaChart data={data.activity_chart} />
            </section>

            <section className="rounded border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-[#111114]">
              <div className="mb-3 flex items-center justify-between border-b border-zinc-100 pb-2 dark:border-zinc-800/80">
                <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                  Workflow Status Volume
                </span>
                <span className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                  {totalTasks} total
                </span>
              </div>
              <StatusBarChart counts={data.status_counts} />
            </section>
          </div>

          {/* Dual Dense Matrices */}
          <div className="grid gap-3 lg:grid-cols-2">
            {/* Project Health Matrix */}
            <section className="overflow-hidden rounded border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#111114]">
              <div className="flex items-center justify-between border-b border-zinc-200 bg-zinc-50 px-3.5 py-2 dark:border-zinc-800 dark:bg-[#16161b]">
                <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                  Project Health ({data.project_progress.length})
                </span>
                <Link
                  to="/projects"
                  className="inline-flex items-center gap-0.5 font-mono text-[10px] uppercase tracking-wider text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
                >
                  all <ArrowUpRight className="h-3 w-3" />
                </Link>
              </div>
              {data.project_progress.length === 0 ? (
                <p className="px-3.5 py-8 text-center font-mono text-xs text-zinc-500">
                  no projects created
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-zinc-100 font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:border-zinc-800/80 dark:text-zinc-500">
                      <tr>
                        <th className="px-3.5 py-2 font-medium">Project</th>
                        <th className="w-36 px-2 py-2 font-medium">Health</th>
                        <th className="px-2 py-2 text-right font-medium">Done</th>
                        <th className="px-3.5 py-2 text-right font-medium">Pct</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                      {data.project_progress.map((project) => (
                        <tr
                          key={project.id}
                          className="transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-900/60"
                        >
                          <td className="px-3.5 py-2">
                            <Link
                              to={`/projects/${project.id}`}
                              className="font-medium text-zinc-900 hover:text-emerald-600 dark:text-zinc-100 dark:hover:text-emerald-400"
                            >
                              {project.name}
                            </Link>
                          </td>
                          <td className="px-2 py-2">
                            <ProgressBar
                              percentage={project.completion_percentage}
                              size="xs"
                            />
                          </td>
                          <td className="px-2 py-2 text-right font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                            {project.completed_tasks}/{project.total_tasks}
                          </td>
                          <td className="px-3.5 py-2 text-right font-mono font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                            {project.completion_percentage.toFixed(0)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Team Utilization Matrix */}
            <section className="overflow-hidden rounded border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#111114]">
              <div className="flex items-center justify-between border-b border-zinc-200 bg-zinc-50 px-3.5 py-2 dark:border-zinc-800 dark:bg-[#16161b]">
                <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                  Team Load ({data.employee_distribution.length})
                </span>
                <Link
                  to="/team"
                  className="inline-flex items-center gap-0.5 font-mono text-[10px] uppercase tracking-wider text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
                >
                  all <ArrowUpRight className="h-3 w-3" />
                </Link>
              </div>
              {data.employee_distribution.length === 0 ? (
                <p className="px-3.5 py-8 text-center font-mono text-xs text-zinc-500">
                  no active seats
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-zinc-100 font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:border-zinc-800/80 dark:text-zinc-500">
                      <tr>
                        <th className="px-3.5 py-2 font-medium">Employee</th>
                        <th className="px-2 py-2 text-right font-medium">Asgn</th>
                        <th className="px-2 py-2 text-right font-medium">Done</th>
                        <th className="px-3.5 py-2 text-right font-medium">Rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                      {data.employee_distribution.map((emp) => {
                        const rate =
                          emp.assigned_tasks > 0
                            ? Math.round((emp.completed_tasks / emp.assigned_tasks) * 100)
                            : 0;
                        return (
                          <tr
                            key={emp.id}
                            className="transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-900/60"
                          >
                            <td className="px-3.5 py-2">
                              <Link
                                to={`/team/${emp.id}`}
                                className="flex items-center gap-2 hover:text-emerald-600 dark:hover:text-emerald-400"
                              >
                                <Avatar name={emp.name} url={emp.avatar_url} size="xs" />
                                <span className="truncate font-medium text-zinc-900 dark:text-zinc-100">
                                  {emp.name}
                                </span>
                              </Link>
                            </td>
                            <td className="px-2 py-2 text-right font-mono tabular-nums text-zinc-600 dark:text-zinc-300">
                              {emp.assigned_tasks}
                            </td>
                            <td className="px-2 py-2 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                              {emp.completed_tasks}
                            </td>
                            <td className="px-3.5 py-2 text-right font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                              {rate}%
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          {/* Dense Audit Event Stream / Recent Activities (both roles, server-scoped) */}
          <section className="overflow-hidden rounded border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#111114]">
            <div className="flex items-center justify-between border-b border-zinc-200 bg-zinc-50 px-3.5 py-2 dark:border-zinc-800 dark:bg-[#16161b]">
              <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                Recent Activities
              </span>
              <Link
                to="/logs"
                className="inline-flex items-center gap-0.5 font-mono text-[10px] uppercase tracking-wider text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
              >
                view all logs <ArrowUpRight className="h-3 w-3" />
              </Link>
            </div>
            {data.recent_activity.length === 0 ? (
              <p className="px-3.5 py-8 text-center font-mono text-xs text-zinc-500">
                no events recorded yet
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                    {data.recent_activity.map((item) => {
                      const tag = actionTag(item.action);
                      return (
                        <tr
                          key={item.id}
                          className="transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-900/60"
                        >
                          <td className="w-24 whitespace-nowrap px-3.5 py-2 font-mono text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
                            {formatRelativeTime(item.created_at)}
                          </td>
                          <td className="w-24 whitespace-nowrap px-2 py-2">
                            <span
                              className={`inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wider ${tag.className}`}
                            >
                              {tag.label}
                            </span>
                          </td>
                          <td className="px-2 py-2 text-zinc-700 dark:text-zinc-300">
                            <span className="font-medium text-zinc-950 dark:text-zinc-100">
                              {item.actor_name}
                            </span>{" "}
                            <span className="text-zinc-500 dark:text-zinc-400">
                              {actionLabel(item.action)}
                            </span>
                            {item.task_title ? (
                              <span className="font-medium text-zinc-900 dark:text-zinc-100">
                                {" "}
                                {item.task_title}
                              </span>
                            ) : item.project_name ? (
                              <span className="font-medium text-zinc-900 dark:text-zinc-100">
                                {" "}
                                {item.project_name}
                              </span>
                            ) : null}
                            {item.project_name && item.task_title && (
                              <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
                                {" "}
                                [{item.project_name}]
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : null}
    </AppShell>
  );
}

function MetricCell({
  label,
  value,
  meta,
  accent = "text-zinc-950 dark:text-zinc-50",
}: {
  label: string;
  value: number | string;
  meta: string;
  accent?: string;
}) {
  return (
    <div className="px-3.5 py-2.5">
      <p className="font-mono text-[10px] font-medium uppercase tracking-widest text-zinc-400 dark:text-zinc-500">
        {label}
      </p>
      <p className={`mt-1 font-mono text-2xl font-semibold tabular-nums tracking-tight ${accent}`}>
        {value}
      </p>
      <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-500">
        {meta}
      </p>
    </div>
  );
}

function LegendDot({
  color,
  label,
  count,
}: {
  color: string;
  label: string;
  count: number;
}) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`h-1.5 w-1.5 rounded-sm ${color}`} />
      <span>{label}</span>
      <strong className="text-zinc-900 dark:text-zinc-200">{count}</strong>
    </span>
  );
}
