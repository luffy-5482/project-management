import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, ArrowUpRight, Plus, Search } from "lucide-react";
import { AppShell } from "../components/AppShell";
import { Modal } from "../components/Modal";
import { ProgressBar } from "../components/ProgressBar";
import { ApiError, api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatShortDate } from "../lib/format";
import type { Project } from "../lib/types";

export function ProjectsPage() {
  const { isAdmin } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterQuery, setFilterQuery] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadProjects = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const resp = await api.listProjects(100, 0);
      setProjects(resp.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load projects.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      await api.createProject({
        name: name.trim(),
        description: description.trim() || null,
      });
      setName("");
      setDescription("");
      setCreateOpen(false);
      await loadProjects();
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : "Failed to create project."
      );
    } finally {
      setSaving(false);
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
      {/* Minimal header */}
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-5 dark:border-zinc-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            Projects
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            {projects.length} {projects.length === 1 ? "workspace initiative" : "workspace initiatives"}
          </p>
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
          {isAdmin && (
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
            {filterQuery ? "No matching projects" : "No projects yet"}
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-500">
            {isAdmin
              ? "Create a project to start tracking work."
              : "Projects created by admins will appear here."}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-zinc-200 border-b border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {visibleProjects.map((project) => (
            <Link
              key={project.id}
              to={`/projects/${project.id}`}
              className="group flex flex-col justify-between gap-4 py-5 transition-colors hover:bg-zinc-100/60 dark:hover:bg-zinc-900/40 sm:flex-row sm:items-center sm:px-3"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="truncate text-[15px] font-medium text-zinc-950 transition-colors group-hover:text-emerald-600 dark:text-zinc-100 dark:group-hover:text-emerald-400">
                    {project.name}
                  </h2>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-zinc-300 transition-colors group-hover:text-emerald-500 dark:text-zinc-700" />
                </div>
                <p className="mt-1 line-clamp-1 max-w-xl text-xs text-zinc-500 dark:text-zinc-400">
                  {project.description || "No description"}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-6">
                <div className="w-32 space-y-1">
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
                <span className="hidden w-24 text-right font-mono text-[11px] text-zinc-400 dark:text-zinc-500 md:block">
                  {formatShortDate(project.created_at)}
                </span>
              </div>
            </Link>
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
              Description
            </label>
            <textarea
              id="project-desc"
              rows={3}
              maxLength={10000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Scope or notes..."
              className="w-full rounded-md border border-zinc-300 bg-zinc-50/60 px-3 py-2 text-sm text-zinc-950 dark:border-zinc-700 dark:bg-[#09090b] dark:text-zinc-100"
            />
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
