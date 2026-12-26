"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertCircle, ArrowLeft, Mail } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Avatar, PriorityBadge, RoleBadge, StatusBadge } from "@/components/StatusBadge";
import { ApiError, api } from "@/lib/api";
import { formatShortDate } from "@/lib/format";
import type { EmployeeDetail } from "@/lib/types";

export default function TeamMemberProfilePage() {
  const params = useParams<{ id: string }>();
  const [profile, setProfile] = useState<EmployeeDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const detail = await api.getUser(params.id);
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
  }, [params.id]);

  return (
    <AppShell>
      <Link
        href="/team"
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-800"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to team directory
      </Link>

      {error && (
        <div
          role="alert"
          className="mb-6 flex items-center gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="h-48 animate-pulse rounded-xl border border-slate-200 bg-white" />
      ) : profile ? (
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap items-start gap-5">
              <Avatar name={profile.name} url={profile.avatar_url} size="lg" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                    {profile.name}
                  </h1>
                  <RoleBadge role={profile.role} />
                  {!profile.is_active && (
                    <span className="inline-flex items-center rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700 ring-1 ring-inset ring-rose-200">
                      Deactivated
                    </span>
                  )}
                </div>
                {profile.job_title && (
                  <p className="mt-1 text-sm font-medium text-slate-600">
                    {profile.job_title}
                  </p>
                )}
                <p className="mt-1.5 inline-flex items-center gap-1.5 text-sm text-slate-500">
                  <Mail className="h-3.5 w-3.5" />
                  {profile.email}
                </p>
                {profile.bio && (
                  <p className="mt-4 max-w-2xl text-sm leading-relaxed text-slate-700">
                    {profile.bio}
                  </p>
                )}
              </div>
            </div>
          </section>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[
              { label: "Total Assigned", value: profile.task_summary.total_assigned },
              { label: "To Do", value: profile.task_summary.todo },
              { label: "In Progress", value: profile.task_summary.in_progress },
              { label: "In Review", value: profile.task_summary.in_review },
              { label: "Completed", value: profile.task_summary.completed },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-slate-200 bg-white p-4"
              >
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  {item.label}
                </p>
                <p className="mt-1.5 text-2xl font-semibold text-slate-900">
                  {item.value}
                </p>
              </div>
            ))}
          </div>

          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 px-5 py-4">
              <h2 className="text-sm font-semibold text-slate-900">
                Assigned Tasks
              </h2>
            </div>
            {profile.assigned_tasks.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-slate-500">
                No tasks currently assigned to {profile.name}.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Task</th>
                      <th className="px-4 py-3">Project</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Priority</th>
                      <th className="px-4 py-3">Updated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {profile.assigned_tasks.map((task) => (
                      <tr key={task.id} className="hover:bg-slate-50">
                        <td className="px-5 py-3 font-medium text-slate-900">
                          <Link
                            href={`/projects/${task.project_id}`}
                            className="hover:text-indigo-700"
                          >
                            {task.title}
                          </Link>
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {task.project_name}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={task.status} />
                        </td>
                        <td className="px-4 py-3">
                          <PriorityBadge priority={task.priority} />
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">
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
