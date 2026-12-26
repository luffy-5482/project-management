"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Modal } from "@/components/Modal";
import { ProgressBar } from "@/components/ProgressBar";
import { Avatar, PriorityBadge, StatusBadge } from "@/components/StatusBadge";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  PRIORITY_OPTIONS,
  STATUS_OPTIONS,
  formatShortDate,
} from "@/lib/format";
import type {
  EmployeePublic,
  Project,
  SortDir,
  Task,
  TaskPriority,
  TaskSortBy,
  TaskStatus,
} from "@/lib/types";

export default function ProjectDetailPage() {
  const params = useParams<{ id: string }>();
  const projectId = params.id;
  const router = useRouter();
  const { user, isAdmin } = useAuth();

  const [project, setProject] = useState<Project | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [employees, setEmployees] = useState<EmployeePublic[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Server-side filters / search / sort
  const [searchInput, setSearchInput] = useState("");
  const [queryQ, setQueryQ] = useState("");
  const [statusFilter, setStatusFilter] = useState<TaskStatus | "">("");
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | "">("");
  const [assigneeFilter, setAssigneeFilter] = useState("");
  const [sortBy, setSortBy] = useState<TaskSortBy>("created_at");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  // Project edit modal
  const [editProjectOpen, setEditProjectOpen] = useState(false);
  const [projName, setProjName] = useState("");
  const [projDesc, setProjDesc] = useState("");
  const [projSaving, setProjSaving] = useState(false);
  const [projError, setProjError] = useState<string | null>(null);

  // Create task modal
  const [createTaskOpen, setCreateTaskOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newStatus, setNewStatus] = useState<TaskStatus>("todo");
  const [newPriority, setNewPriority] = useState<TaskPriority>("medium");
  const [newAssigneeId, setNewAssigneeId] = useState("");
  const [taskSaving, setTaskSaving] = useState(false);
  const [taskFormError, setTaskFormError] = useState<string | null>(null);

  // Task detail / edit modal
  const [activeTask, setActiveTask] = useState<Task | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editStatus, setEditStatus] = useState<TaskStatus>("todo");
  const [editPriority, setEditPriority] = useState<TaskPriority>("medium");
  const [editAssigneeId, setEditAssigneeId] = useState("");
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Debounce search input before hitting PostgreSQL
  useEffect(() => {
    const timer = window.setTimeout(() => setQueryQ(searchInput), 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadProjectAndUsers = useCallback(async () => {
    try {
      const [proj, usersResp] = await Promise.all([
        api.getProject(projectId),
        api.listUsers(true),
      ]);
      setProject(proj);
      setEmployees(usersResp.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load project.");
    }
  }, [projectId]);

  const loadTasks = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const resp = await api.listTasks(projectId, {
        status: statusFilter,
        priority: priorityFilter,
        assignee_id: assigneeFilter,
        q: queryQ,
        sort_by: sortBy,
        sort_dir: sortDir,
      });
      setTasks(resp.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load tasks.");
    } finally {
      setLoading(false);
    }
  }, [projectId, statusFilter, priorityFilter, assigneeFilter, queryQ, sortBy, sortDir]);

  useEffect(() => {
    void loadProjectAndUsers();
  }, [loadProjectAndUsers]);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  const refreshAll = async () => {
    await Promise.all([loadProjectAndUsers(), loadTasks()]);
  };

  const openEditProject = () => {
    if (!project) return;
    setProjName(project.name);
    setProjDesc(project.description || "");
    setProjError(null);
    setEditProjectOpen(true);
  };

  const handleUpdateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setProjError(null);
    setProjSaving(true);
    try {
      const updated = await api.updateProject(projectId, {
        name: projName.trim(),
        description: projDesc.trim() || null,
      });
      setProject(updated);
      setEditProjectOpen(false);
    } catch (err) {
      setProjError(
        err instanceof ApiError ? err.message : "Failed to update project."
      );
    } finally {
      setProjSaving(false);
    }
  };

  const handleDeleteProject = async () => {
    if (!project) return;
    const confirmed = window.confirm(
      `Delete project "${project.name}" and all of its tasks? This cannot be undone.`
    );
    if (!confirmed) return;
    try {
      await api.deleteProject(projectId);
      router.replace("/projects");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to delete project.");
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setTaskFormError(null);
    setTaskSaving(true);
    try {
      await api.createTask(projectId, {
        title: newTitle.trim(),
        description: newDesc.trim() || null,
        status: newStatus,
        priority: newPriority,
        assignee_id: newAssigneeId || null,
      });
      setNewTitle("");
      setNewDesc("");
      setNewStatus("todo");
      setNewPriority("medium");
      setNewAssigneeId("");
      setCreateTaskOpen(false);
      await refreshAll();
    } catch (err) {
      setTaskFormError(
        err instanceof ApiError ? err.message : "Failed to create task."
      );
    } finally {
      setTaskSaving(false);
    }
  };

  const openTaskModal = (task: Task) => {
    setActiveTask(task);
    setEditTitle(task.title);
    setEditDesc(task.description || "");
    setEditStatus(task.status);
    setEditPriority(task.priority);
    setEditAssigneeId(task.assignee_id || "");
    setEditError(null);
  };

  const canEditTask = (task: Task) =>
    isAdmin || (user !== null && task.assignee_id === user.id);

  const handleUpdateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTask) return;
    setEditError(null);
    setEditSaving(true);
    try {
      const payload: {
        title?: string;
        description?: string | null;
        status?: TaskStatus;
        priority?: TaskPriority;
        assignee_id?: string | null;
      } = {
        title: editTitle.trim(),
        description: editDesc.trim() || null,
        status: editStatus,
        priority: editPriority,
      };
      if (isAdmin) {
        payload.assignee_id = editAssigneeId || null;
      }
      await api.updateTask(activeTask.id, payload);
      setActiveTask(null);
      await refreshAll();
    } catch (err) {
      setEditError(
        err instanceof ApiError ? err.message : "Failed to update task."
      );
    } finally {
      setEditSaving(false);
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    if (!window.confirm("Delete this task permanently?")) return;
    try {
      await api.deleteTask(taskId);
      setActiveTask(null);
      await refreshAll();
    } catch (err) {
      setEditError(
        err instanceof ApiError ? err.message : "Failed to delete task."
      );
    }
  };

  const activeEmployees = employees.filter((e) => e.is_active);

  return (
    <AppShell>
      <Link
        href="/projects"
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-800"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to projects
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

      {project && (
        <section className="mb-6 rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                {project.name}
              </h1>
              <p className="mt-1.5 text-sm text-slate-600">
                {project.description || "No description provided."}
              </p>
              <p className="mt-2 text-xs text-slate-400">
                Created by {project.creator_name} on{" "}
                {formatShortDate(project.created_at)}
              </p>
            </div>

            {isAdmin && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={openEditProject}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={handleDeleteProject}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-sm font-medium text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTaskFormError(null);
                    setCreateTaskOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  <Plus className="h-4 w-4" />
                  New task
                </button>
              </div>
            )}
          </div>

          <div className="mt-5 max-w-md space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">
                {project.completed_tasks} of {project.total_tasks} tasks completed
              </span>
              <span className="font-semibold text-slate-900">
                {project.completion_percentage}%
              </span>
            </div>
            <ProgressBar percentage={project.completion_percentage} />
          </div>
        </section>
      )}

      {/* Filter bar */}
      <div className="mb-4 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search tasks by title or description..."
            className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as TaskStatus | "")}
          aria-label="Filter by status"
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="">All statuses</option>
          {STATUS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value as TaskPriority | "")}
          aria-label="Filter by priority"
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="">All priorities</option>
          {PRIORITY_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <select
          value={assigneeFilter}
          onChange={(e) => setAssigneeFilter(e.target.value)}
          aria-label="Filter by assignee"
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="">All assignees</option>
          {employees.map((emp) => (
            <option key={emp.id} value={emp.id}>
              {emp.name}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-5">
          <span className="text-xs font-medium text-slate-500">Sort by:</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as TaskSortBy)}
            aria-label="Sort field"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
          >
            <option value="created_at">Created date</option>
            <option value="priority">Priority (Critical &gt; Low)</option>
          </select>
          <select
            value={sortDir}
            onChange={(e) => setSortDir(e.target.value as SortDir)}
            aria-label="Sort direction"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
          >
            <option value="desc">Descending</option>
            <option value="asc">Ascending</option>
          </select>
        </div>
      </div>

      {/* Tasks table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Loading tasks...
          </div>
        ) : tasks.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-slate-800">No tasks found</p>
            <p className="mt-1 text-sm text-slate-500">
              Try adjusting your filters or create a new task.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3">Task</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Assignee</th>
                  <th className="px-4 py-3">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tasks.map((task) => (
                  <tr
                    key={task.id}
                    onClick={() => openTaskModal(task)}
                    className="cursor-pointer transition-colors hover:bg-slate-50"
                  >
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-slate-900">{task.title}</p>
                      {task.description && (
                        <p className="mt-0.5 line-clamp-1 max-w-md text-xs text-slate-500">
                          {task.description}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={task.status} />
                    </td>
                    <td className="px-4 py-3.5">
                      <PriorityBadge priority={task.priority} />
                    </td>
                    <td className="px-4 py-3.5">
                      {task.assignee ? (
                        <div className="flex items-center gap-2">
                          <Avatar
                            name={task.assignee.name}
                            url={task.assignee.avatar_url}
                            size="sm"
                          />
                          <span className="text-slate-700">
                            {task.assignee.name}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">Unassigned</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-500">
                      {formatShortDate(task.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit project modal */}
      <Modal
        open={editProjectOpen}
        onClose={() => setEditProjectOpen(false)}
        title="Edit project"
      >
        <form onSubmit={handleUpdateProject} className="space-y-4">
          {projError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {projError}
            </div>
          )}
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Project name
            </label>
            <input
              required
              maxLength={200}
              value={projName}
              onChange={(e) => setProjName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Description
            </label>
            <textarea
              rows={4}
              maxLength={10000}
              value={projDesc}
              onChange={(e) => setProjDesc(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditProjectOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={projSaving}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {projSaving ? "Saving..." : "Save changes"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Create task modal */}
      <Modal
        open={createTaskOpen}
        onClose={() => setCreateTaskOpen(false)}
        title="New task"
        description="Assign an owner, priority, and initial status."
      >
        <form onSubmit={handleCreateTask} className="space-y-4">
          {taskFormError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {taskFormError}
            </div>
          )}
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Title
            </label>
            <input
              required
              maxLength={200}
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="e.g. Implement OAuth callback"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Description
            </label>
            <textarea
              rows={3}
              maxLength={10000}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Status
              </label>
              <select
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value as TaskStatus)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Priority
              </label>
              <select
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value as TaskPriority)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {PRIORITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Assignee
            </label>
            <select
              value={newAssigneeId}
              onChange={(e) => setNewAssigneeId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">Unassigned</option>
              {activeEmployees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} ({emp.email})
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateTaskOpen(false)}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={taskSaving}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {taskSaving ? "Creating..." : "Create task"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Task detail / edit modal */}
      <Modal
        open={activeTask !== null}
        onClose={() => setActiveTask(null)}
        title={
          activeTask && canEditTask(activeTask) ? "Update task" : "Task details"
        }
        description={
          activeTask
            ? `Created by ${activeTask.creator.name} on ${formatShortDate(activeTask.created_at)}`
            : undefined
        }
      >
        {activeTask && (
          <form onSubmit={handleUpdateTask} className="space-y-4">
            {editError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                {editError}
              </div>
            )}
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Title
              </label>
              <input
                required
                disabled={!canEditTask(activeTask)}
                maxLength={200}
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-600"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Description
              </label>
              <textarea
                rows={3}
                disabled={!canEditTask(activeTask)}
                maxLength={10000}
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-600"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Status
                </label>
                <select
                  disabled={!canEditTask(activeTask)}
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as TaskStatus)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-600"
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Priority
                </label>
                <select
                  disabled={!canEditTask(activeTask)}
                  value={editPriority}
                  onChange={(e) => setEditPriority(e.target.value as TaskPriority)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-600"
                >
                  {PRIORITY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Assignee
              </label>
              <select
                disabled={!isAdmin}
                value={editAssigneeId}
                onChange={(e) => setEditAssigneeId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-600"
              >
                <option value="">Unassigned</option>
                {employees.map((emp) => (
                  <option
                    key={emp.id}
                    value={emp.id}
                    disabled={!emp.is_active && emp.id !== activeTask.assignee_id}
                  >
                    {emp.name}
                    {!emp.is_active ? " (inactive)" : ""}
                  </option>
                ))}
              </select>
              {!isAdmin && canEditTask(activeTask) && (
                <p className="mt-1 text-xs text-slate-400">
                  Only admins can reassign tasks.
                </p>
              )}
            </div>

            <div className="flex items-center justify-between pt-2">
              {isAdmin ? (
                <button
                  type="button"
                  onClick={() => void handleDeleteTask(activeTask.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-2 text-sm font-medium text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 className="h-4 w-4" />
                  Delete
                </button>
              ) : (
                <span />
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTask(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Close
                </button>
                {canEditTask(activeTask) && (
                  <button
                    type="submit"
                    disabled={editSaving}
                    className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                  >
                    {editSaving ? "Saving..." : "Save changes"}
                  </button>
                )}
              </div>
            </div>
          </form>
        )}
      </Modal>
    </AppShell>
  );
}
