import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  Plus,
  Search,
  Users,
} from "lucide-react";
import { AppShell } from "../components/AppShell";
import { Modal } from "../components/Modal";
import { ProgressBar } from "../components/ProgressBar";
import { Avatar } from "../components/StatusBadge";
import { ApiError, api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatShortDate } from "../lib/format";
import { useSyncHandler } from "../lib/sync";
import type { EmployeePublic, Project } from "../lib/types";

export function ProjectsPage() {
  const { user, isAdmin } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [projects, setProjects] = useState<Project[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterQuery, setFilterQuery] = useState("");

  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    if (isAdmin && searchParams.get("new") === "1") {
      setShowArchived(false);
      setCreateOpen(true);
      searchParams.delete("new");
      setSearchParams(searchParams, { replace: true });
    }
  }, [isAdmin, searchParams, setSearchParams]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [employees, setEmployees] = useState<EmployeePublic[]>([]);
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [memberSearch, setMemberSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!createOpen || !isAdmin) return;
    let active = true;
    api
      .listUsers(false)
      .then((resp) => {
        if (active) setEmployees(resp.items.filter((e) => e.is_active));
      })
      .catch(() => {
        // Non-blocking member picker load
      });
    return () => {
      active = false;
    };
  }, [createOpen, isAdmin]);

  const toggleMemberSelection = (empId: string) => {
    setSelectedMemberIds((prev) =>
      prev.includes(empId) ? prev.filter((id) => id !== empId) : [...prev, empId]
    );
  };

  const loadProjects = useCallback(async (forceRefresh = false) => {
    setError(null);
    setLoading(true);
    try {
      const resp = await api.listProjects(100, 0, showArchived, forceRefresh);
      setProjects(resp.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load projects.");
    } finally {
      setLoading(false);
    }
  }, [showArchived]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  useSyncHandler(() => loadProjects(true));

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      await api.createProject({
        name: name.trim(),
        description: description.trim() || null,
        member_ids: selectedMemberIds,
      });
      setName("");
      setDescription("");
      setSelectedMemberIds([]);
      setMemberSearch("");
      setCreateOpen(false);
      setShowArchived(false);
      await loadProjects();
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : "Failed to create project."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveToggle = async (project: Project) => {
    const label = project.is_archived ? "restore" : "archive";
    if (!window.confirm(`${label.charAt(0).toUpperCase() + label.slice(1)} "${project.name}"?`)) {
      return;
    }
    try {
      if (project.is_archived) {
        await api.restoreProject(project.id);
      } else {
        await api.archiveProject(project.id);
      }
      await loadProjects();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : `Failed to ${label} project.`
      );
    }
  };

  const visibleProjects = projects.filter((p) => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      (p.description || "").toLowerCase().includes(q)
    );
  });

  return (
    <AppShell>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-5 dark:border-zinc-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            Projects
          </h1>
          <div className="mt-2 inline-flex rounded-md border border-zinc-200 bg-white p-0.5 text-xs dark:border-zinc-800 dark:bg-[#111114]">
            <button
              type="button"
              onClick={() => setShowArchived(false)}
              className={`rounded px-2.5 py-1 font-medium transition-colors ${
                !showArchived
                  ? "bg-zinc-900 text-white dark:bg-zinc-800"
                  : "text-zinc-600 dark:text-zinc-400"
              }`}
            >
              Active
            </button>
            <button
              type="button"
              onClick={() => setShowArchived(true)}
              className={`rounded px-2.5 py-1 font-medium transition-colors ${
                showArchived
                  ? "bg-zinc-900 text-white dark:bg-zinc-800"
                  : "text-zinc-600 dark:text-zinc-400"
              }`}
            >
              Archived
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-400" />
            <input
              type="search"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="Filter..."
              className="w-48 rounded-md border border-zinc-200 bg-white py-1.5 pl-8 pr-2.5 text-xs text-zinc-900 placeholder:text-zinc-400 dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-100 dark:placeholder:text-zinc-600"
            />
          </div>
          {isAdmin && !showArchived && (
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setCreateOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-md bg-zinc-950 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-emerald-500 dark:text-zinc-950 dark:hover:bg-emerald-400"
            >
              <Plus className="h-3.5 w-3.5" />
              New project
            </button>
          )}
        </div>
      </div>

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
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-16 animate-pulse border-b border-zinc-200 dark:border-zinc-800"
            />
          ))}
        </div>
      ) : visibleProjects.length === 0 ? (
        <div className="py-20 text-center">
          <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
            {filterQuery
              ? "No matching projects"
              : showArchived
                ? "No archived projects"
                : "No active projects yet"}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            {isAdmin && !showArchived
              ? "Create a project to start tracking work."
              : showArchived
                ? "Archived projects appear here and remain read-only until restored."
                : "Projects you are assigned to will appear here."}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-zinc-200 border-b border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {visibleProjects.map((project) => (
            <div
              key={project.id}
              className="group flex flex-col justify-between gap-4 py-5 transition-colors hover:bg-zinc-100/60 dark:hover:bg-zinc-900/40 sm:flex-row sm:items-center sm:px-3"
            >
              <Link to={`/projects/${project.id}`} className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="truncate text-[15px] font-medium text-zinc-950 transition-colors group-hover:text-emerald-600 dark:text-zinc-100 dark:group-hover:text-emerald-400">
                    {project.name}
                  </h2>
                  {project.is_archived && (
                    <span className="rounded border border-amber-300/70 bg-amber-50 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                      archived
                    </span>
                  )}
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-zinc-300 transition-colors group-hover:text-emerald-500 dark:text-zinc-700" />
                </div>
                <p className="mt-1 line-clamp-1 max-w-xl text-xs text-zinc-500 dark:text-zinc-400">
                  {project.is_archived && project.archived_at
                    ? `Archived by ${project.archived_by_name || "Admin"} on ${formatShortDate(project.archived_at)}`
                    : project.description || "No description"}
                </p>
              </Link>

              <div className="flex shrink-0 items-center gap-5">
                <span className="hidden items-center gap-1 font-mono text-[11px] tabular-nums text-zinc-400 sm:inline-flex">
                  <Users className="h-3 w-3" />
                  {project.member_count}
                </span>
                <div className="w-28 space-y-1">
                  <div className="flex items-center justify-between font-mono text-[10px] tabular-nums text-zinc-500 dark:text-zinc-400">
                    <span>
                      {project.completed_tasks}/{project.total_tasks}
                    </span>
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                      {project.completion_percentage.toFixed(0)}%
                    </span>
                  </div>
                  <ProgressBar percentage={project.completion_percentage} size="xs" />
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => void handleArchiveToggle(project)}
                    title={project.is_archived ? "Restore project" : "Archive project"}
                    className="inline-flex items-center gap-1 rounded border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                  >
                    {project.is_archived ? (
                      <>
                        <ArchiveRestore className="h-3 w-3" />
                        Restore
                      </>
                    ) : (
                      <>
                        <Archive className="h-3 w-3" />
                        Archive
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New project"
        description="Start a new initiative."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {formError && (
            <div className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              {formError}
            </div>
          )}
          <div>
            <label
              htmlFor="project-name"
              className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
            >
              Name
            </label>
            <input
              id="project-name"
              required
              maxLength={200}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Core API v2"
              className="w-full rounded-md border border-zinc-300 bg-zinc-50/60 px-3 py-2 text-sm text-zinc-950 dark:border-zinc-700 dark:bg-[#09090b] dark:text-zinc-100"
            />
          </div>
          <div>
            <label
              htmlFor="project-desc"
              className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
            >
              Description / Project Brief
            </label>
            <textarea
              id="project-desc"
              rows={3}
              maxLength={10000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Explain goals, scope, and what newly added members should focus on..."
              className="w-full rounded-md border border-zinc-300 bg-zinc-50/60 px-3 py-2 text-sm text-zinc-950 dark:border-zinc-700 dark:bg-[#09090b] dark:text-zinc-100"
            />
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Add Team Members (optional)
              </label>
              {selectedMemberIds.length > 0 && (
                <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                  {selectedMemberIds.length} selected
                </span>
              )}
            </div>
            <input
              type="search"
              value={memberSearch}
              onChange={(e) => setMemberSearch(e.target.value)}
              placeholder="Search teammates by name or email..."
              className="mb-2 w-full rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 dark:border-zinc-800 dark:bg-[#09090b] dark:text-zinc-100"
            />
            <div className="max-h-36 divide-y divide-zinc-100 overflow-y-auto rounded-md border border-zinc-200 bg-zinc-50/40 dark:divide-zinc-800/80 dark:border-zinc-800 dark:bg-[#09090b]">
              {employees
                .filter((emp) => emp.id !== user?.id)
                .filter((emp) => {
                  const q = memberSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    emp.name.toLowerCase().includes(q) ||
                    emp.email.toLowerCase().includes(q)
                  );
                })
                .map((emp) => {
                  const checked = selectedMemberIds.includes(emp.id);
                  return (
                    <label
                      key={emp.id}
                      className={`flex cursor-pointer items-center gap-2.5 px-3 py-2 text-xs transition-colors ${
                        checked
                          ? "bg-emerald-50/70 dark:bg-emerald-500/10"
                          : "hover:bg-zinc-100/70 dark:hover:bg-zinc-900"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleMemberSelection(emp.id)}
                        className="h-3.5 w-3.5 rounded border-zinc-300 accent-emerald-600"
                      />
                      <Avatar name={emp.name} url={emp.avatar_url} size="xs" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-zinc-900 dark:text-zinc-100">
                          {emp.name}
                        </p>
                        <p className="truncate font-mono text-[10px] text-zinc-400">
                          {emp.email}
                        </p>
                      </div>
                    </label>
                  );
                })}
              {employees.filter((emp) => emp.id !== user?.id).length === 0 && (
                <p className="px-3 py-4 text-center font-mono text-[11px] text-zinc-400">
                  no other active teammates yet
                </p>
              )}
            </div>
            <p className="mt-1 font-mono text-[10px] text-zinc-400">
              Selected members are notified immediately with the project brief.
            </p>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-md border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-zinc-950 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-60 dark:bg-emerald-500 dark:text-zinc-950 dark:hover:bg-emerald-400"
            >
              {saving ? "Creating..." : "Create"}
            </button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
