import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AlertCircle, ArrowLeft, Mail } from "lucide-react";
import { AppShell } from "../components/AppShell";
import { Avatar, PriorityBadge, RoleBadge, StatusBadge } from "../components/StatusBadge";
import { ApiError, api } from "../lib/api";
import { formatShortDate } from "../lib/format";
import type { EmployeeDetail } from "../lib/types";

export function TeamMemberProfilePage() {
  const { id } = useParams<{ id: string }>();
  const [profile, setProfile] = useState<EmployeeDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const detail = await api.getUser(id);
        if (active) setProfile(detail);
      } catch (err) {
        if (active) {
          setError(
            err instanceof ApiError ? err.message : "Failed to load profile."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [id]);

  return (
    <AppShell>
      <Link
        to="/team"
        className="mb-5 inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Team
      </Link>

      {error && (
        <div
          role="alert"
          className="mb-6 flex items-center gap-2 rounded-md border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="h-40 animate-pulse rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#111114]" />
      ) : profile ? (
        <div className="space-y-6">
          <section className="flex flex-wrap items-start gap-5 border-b border-zinc-200 pb-6 dark:border-zinc-800">
            <Avatar name={profile.name} url={profile.avatar_url} size="lg" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                  {profile.name}
                </h1>
                <RoleBadge role={profile.role} />
                {!profile.is_active && (
                  <span className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                    inactive
                  </span>
                )}
              </div>
              {profile.job_title && (
                <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                  {profile.job_title}
                </p>
              )}
              <p className="mt-1.5 inline-flex items-center gap-1.5 font-mono text-xs text-zinc-500">
                <Mail className="h-3.5 w-3.5" />
                {profile.email}
              </p>
              {profile.bio && (
                <p className="mt-4 max-w-2xl text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                  {profile.bio}
                </p>
              )}
            </div>
          </section>

          <div className="grid grid-cols-2 divide-x divide-y divide-zinc-200 overflow-hidden rounded-lg border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-[#111114] sm:grid-cols-5 sm:divide-y-0">
            {[
              { label: "ASSIGNED", value: profile.task_summary.total_assigned },
              { label: "TODO", value: profile.task_summary.todo },
              { label: "IN_PROGRESS", value: profile.task_summary.in_progress },
              { label: "IN_REVIEW", value: profile.task_summary.in_review },
              { label: "COMPLETED", value: profile.task_summary.completed },
            ].map((item) => (
              <div key={item.label} className="px-4 py-3">
                <p className="font-mono text-[10px] uppercase tracking-widest text-zinc-400 dark:text-zinc-500">
                  {item.label}
                </p>
                <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-zinc-950 dark:text-zinc-100">
                  {item.value}
                </p>
              </div>
            ))}
          </div>

          <section className="overflow-hidden rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#111114]">
            <div className="border-b border-zinc-200 bg-zinc-50 px-4 py-2.5 dark:border-zinc-800 dark:bg-[#16161b]">
              <h2 className="font-mono text-[11px] font-medium uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                Assigned Tasks
              </h2>
            </div>
            {profile.assigned_tasks.length === 0 ? (
              <p className="px-4 py-10 text-center font-mono text-xs text-zinc-500">
                no assigned tasks
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-100 font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:border-zinc-800/80 dark:text-zinc-500">
                    <tr>
                      <th className="px-4 py-2 font-medium">Task</th>
                      <th className="px-3 py-2 font-medium">Project</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      <th className="px-3 py-2 font-medium">Priority</th>
                      <th className="px-4 py-2 text-right font-medium">Updated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                    {profile.assigned_tasks.map((task) => (
                      <tr
                        key={task.id}
                        className="hover:bg-zinc-50 dark:hover:bg-zinc-900/60"
                      >
                        <td className="px-4 py-2.5 font-medium text-zinc-950 dark:text-zinc-100">
                          <Link
                            to={`/projects/${task.project_id}`}
                            className="hover:text-emerald-600 dark:hover:text-emerald-400"
                          >
                            {task.title}
                          </Link>
                        </td>
                        <td className="px-3 py-2.5 text-zinc-500 dark:text-zinc-400">
                          {task.project_name}
                        </td>
                        <td className="px-3 py-2.5">
                          <StatusBadge status={task.status} />
                        </td>
                        <td className="px-3 py-2.5">
                          <PriorityBadge priority={task.priority} />
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
                          {formatShortDate(task.updated_at)}
                        </td>
                      </tr>
                    ))}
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
