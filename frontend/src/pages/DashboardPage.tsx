import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CheckSquare,
  FolderKanban,
  RefreshCw,
  TrendingUp,
  Users,
} from "lucide-react";
import { AppShell } from "../components/AppShell";
import { ActivityAreaChart, StatusBarChart } from "../components/DashboardCharts";
import { ProgressBar } from "../components/ProgressBar";
import { Avatar } from "../components/StatusBadge";
import { ApiError, api } from "../lib/api";
import { actionLabel, formatRelativeTime } from "../lib/format";
import type { DashboardSummary } from "../lib/types";

export function DashboardPage() {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const summary = await api.getDashboard();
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

  const overallCompletion =
    data && data.total_tasks > 0
      ? Math.round((data.status_counts.completed / data.total_tasks) * 100)
      : 0;

  return (
    <AppShell>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Dashboard
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Live overview of projects, task velocity, workload, and recent activity.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadDashboard()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-6 flex items-center gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white"
            />
          ))}
        </div>
      ) : data ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Total Projects"
              value={data.total_projects}
              icon={<FolderKanban className="h-5 w-5 text-indigo-600" />}
              accent="bg-indigo-50"
            />
            <KpiCard
              label="Active Employees"
              value={data.total_employees}
              icon={<Users className="h-5 w-5 text-sky-600" />}
              accent="bg-sky-50"
            />
            <KpiCard
              label="Total Tasks"
              value={data.total_tasks}
              icon={<CheckSquare className="h-5 w-5 text-amber-600" />}
              accent="bg-amber-50"
            />
            <KpiCard
              label="Completion Rate"
              value={`${overallCompletion}%`}
              subtitle={`${data.status_counts.completed} of ${data.total_tasks} done`}
              icon={<TrendingUp className="h-5 w-5 text-emerald-600" />}
              accent="bg-emerald-50"
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Activity (Last 14 Days)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Daily project, task, and team actions
                  </p>
                </div>
                <Activity className="h-4 w-4 text-slate-400" />
              </div>
              <ActivityAreaChart data={data.activity_chart} />
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="mb-4">
                <h2 className="text-sm font-semibold text-slate-900">
                  Tasks by Status
                </h2>
                <p className="text-xs text-slate-500">
                  Distribution across workflow stages
                </p>
              </div>
              <StatusBarChart counts={data.status_counts} />
            </section>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  Project Progress
                </h2>
                <Link
                  to="/projects"
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
                >
                  View all <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              {data.project_progress.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  No projects yet.
                </p>
              ) : (
                <div className="space-y-4">
                  {data.project_progress.map((project) => (
                    <Link
                      key={project.id}
                      to={`/projects/${project.id}`}
                      className="block rounded-lg p-2 transition-colors hover:bg-slate-50"
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2 text-sm">
                        <span className="truncate font-medium text-slate-800">
                          {project.name}
                        </span>
                        <span className="shrink-0 text-xs text-slate-500">
                          {project.completed_tasks}/{project.total_tasks} ·{" "}
                          <strong className="text-slate-800">
                            {project.completion_percentage}%
                          </strong>
                        </span>
                      </div>
                      <ProgressBar
                        percentage={project.completion_percentage}
                        size="sm"
                      />
                    </Link>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  Team Workload
                </h2>
                <Link
                  to="/team"
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
                >
                  Directory <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              {data.employee_distribution.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  No active employees yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 text-xs font-medium text-slate-500">
                        <th className="pb-2 pr-3">Employee</th>
                        <th className="px-2 pb-2 text-right">Assigned</th>
                        <th className="pb-2 pl-2 text-right">Completed</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.employee_distribution.map((emp) => (
                        <tr key={emp.id} className="hover:bg-slate-50">
                          <td className="py-2.5 pr-3">
                            <Link
                              to={`/team/${emp.id}`}
                              className="flex items-center gap-2.5"
                            >
                              <Avatar
                                name={emp.name}
                                url={emp.avatar_url}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <p className="truncate font-medium text-slate-800">
                                  {emp.name}
                                </p>
                                <p className="truncate text-xs text-slate-500">
                                  {emp.job_title || emp.email}
                                </p>
                              </div>
                            </Link>
                          </td>
                          <td className="px-2 py-2.5 text-right font-medium text-slate-700">
                            {emp.assigned_tasks}
                          </td>
                          <td className="py-2.5 pl-2 text-right font-medium text-emerald-700">
                            {emp.completed_tasks}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>

          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="mb-4 text-sm font-semibold text-slate-900">
              Recent Activity
            </h2>
            {data.recent_activity.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">
                Activity will appear here as your team creates and updates work.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {data.recent_activity.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                  >
                    <p className="text-slate-700">
                      <span className="font-medium text-slate-900">
                        {item.actor_name}
                      </span>{" "}
                      {actionLabel(item.action)}
                      {item.task_title ? (
                        <>
                          {" "}
                          <span className="font-medium text-slate-900">
                            {item.task_title}
                          </span>
                        </>
                      ) : item.project_name ? (
                        <>
                          {" "}
                          <span className="font-medium text-slate-900">
                            {item.project_name}
                          </span>
                        </>
                      ) : null}
                      {item.project_name && item.task_title && (
                        <span className="text-slate-500">
                          {" "}
                          in {item.project_name}
                        </span>
                      )}
                    </p>
                    <span className="shrink-0 text-xs text-slate-400">
                      {formatRelativeTime(item.created_at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : null}
    </AppShell>
  );
}

function KpiCard({
  label,
  value,
  subtitle,
  icon,
  accent,
}: {
  label: string;
  value: number | string;
  subtitle?: string;
  icon: ReactNode;
  accent: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            {label}
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
            {value}
          </p>
          {subtitle && <p className="mt-1 text-xs text-slate-500">{subtitle}</p>}
        </div>
        <div className={`rounded-lg p-2.5 ${accent}`}>{icon}</div>
      </div>
    </div>
  );
}
