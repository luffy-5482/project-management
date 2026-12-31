import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Bug,
  Columns3,
  List,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { AppShell } from "../components/AppShell";
import { AttachmentsPanel } from "../components/AttachmentsPanel";
import { IssuesPanel } from "../components/IssuesPanel";
import { KanbanBoard } from "../components/KanbanBoard";
import { Modal } from "../components/Modal";
import { ProgressBar } from "../components/ProgressBar";
import { Avatar, PriorityBadge, RoleBadge, StatusBadge } from "../components/StatusBadge";
import { ApiError, api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useSyncHandler } from "../lib/sync";
import {
  PRIORITY_OPTIONS,
  STATUS_OPTIONS,
  formatShortDate,
} from "../lib/format";
import type {
  EmployeePublic,
  Project,
  ProjectMember,
  SortDir,
  Task,
  TaskPriority,
  TaskSortBy,
  TaskStatus,
} from "../lib/types";

type Tab = "list" | "kanban" | "issues" | "files" | "members";

const inputCls =
  "w-full rounded-md border border-zinc-300 bg-zinc-50/60 px-3 py-2 text-sm text-zinc-950 disabled:opacity-60 dark:border-zinc-700 dark:bg-[#09090b] dark:text-zinc-100";
const filterCls =
  "rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-300";
const labelCls =
  "mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400";

export function ProjectDetailPage() {
  const { id: projectId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, isAdmin } = useAuth();

  const [tab, setTab] = useState<Tab>("list");
  const [project, setProject] = useState<Project | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [allTasks, setAllTasks] = useState<Task[]>([]);
  const [employees, setEmployees] = useState<EmployeePublic[]>([]);
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [queryQ, setQueryQ] = useState("");
  const [statusFilter, setStatusFilter] = useState<TaskStatus | "">("");
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | "">("");
  const [assigneeFilter, setAssigneeFilter] = useState("");
  const [sortBy, setSortBy] = useState<TaskSortBy>("created_at");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  const [memberToAdd, setMemberToAdd] = useState("");

  const [editProjectOpen, setEditProjectOpen] = useState(false);
  const [projName, setProjName] = useState("");
  const [projDesc, setProjDesc] = useState("");
  const [projSaving, setProjSaving] = useState(false);
  const [projError, setProjError] = useState<string | null>(null);

  const [createTaskOpen, setCreateTaskOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newStatus, setNewStatus] = useState<TaskStatus>("todo");
  const [newPriority, setNewPriority] = useState<TaskPriority>("medium");
  const [newAssigneeId, setNewAssigneeId] = useState("");
  const [taskSaving, setTaskSaving] = useState(false);
  const [taskFormError, setTaskFormError] = useState<string | null>(null);

  const [activeTask, setActiveTask] = useState<Task | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editStatus, setEditStatus] = useState<TaskStatus>("todo");
  const [editPriority, setEditPriority] = useState<TaskPriority>("medium");
  const [editAssigneeId, setEditAssigneeId] = useState("");
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setQueryQ(searchInput), 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadMeta = useCallback(async (forceRefresh = false) => {
    if (!projectId) return;
    try {
      const [proj, usersResp, mems, boardTasks] = await Promise.all([
        api.getProject(projectId, forceRefresh),
        api.listUsers(true),
        api.listProjectMembers(projectId),
        api.listTasks(projectId, { sort_by: "position", sort_dir: "asc" }),
      ]);
      setProject(proj);
      setEmployees(usersResp.items);
      setMembers(mems);
      setAllTasks(boardTasks.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load project.");
    }
  }, [projectId]);

  const loadTasks = useCallback(async () => {
    if (!projectId) return;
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
    void loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  const refreshAll = useCallback(
    async (forceRefresh = false) => {
      await Promise.all([loadMeta(forceRefresh), loadTasks()]);
    },
    [loadMeta, loadTasks]
  );

  useSyncHandler(() => refreshAll(true));

  const isArchived = Boolean(project?.is_archived);
  const canEditTask = (task: Task) =>
    !isArchived && (isAdmin || (user !== null && task.assignee_id === user.id));

  const openEditProject = () => {
    if (!project) return;
    setProjName(project.name);
    setProjDesc(project.description || "");
    setProjError(null);
    setEditProjectOpen(true);
  };

  const handleUpdateProject = async (e: FormEvent) => {
    e.preventDefault();
    if (!projectId) return;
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

  const handleArchiveToggle = async () => {
    if (!project || !projectId) return;
    const action = project.is_archived ? "restore" : "archive";
    if (!window.confirm(`${action.charAt(0).toUpperCase() + action.slice(1)} "${project.name}"?`)) {
      return;
    }
    try {
      const updated = project.is_archived
        ? await api.restoreProject(projectId)
        : await api.archiveProject(projectId);
      setProject(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : `Failed to ${action} project.`);
    }
  };

  const handleDeleteProject = async () => {
    if (!project || !projectId) return;
    if (
      !window.confirm(
        `Delete project "${project.name}" and all of its tasks? This cannot be undone.`
      )
    ) {
      return;
    }
    try {
      await api.deleteProject(projectId);
      navigate("/projects", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to delete project.");
    }
  };

  const handleCreateTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!projectId) return;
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

  const handleUpdateTask = async (e: FormEvent) => {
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

  const handleInlineStatusChange = async (task: Task, newStatus: TaskStatus) => {
    if (task.status === newStatus) return;
    const previousTasks = tasks;
    const previousAll = allTasks;
    setError(null);
    setTasks((prev) =>
      prev.map((t) => (t.id === task.id ? { ...t, status: newStatus } : t))
    );
    setAllTasks((prev) =>
      prev.map((t) => (t.id === task.id ? { ...t, status: newStatus } : t))
    );
    try {
      await api.updateTask(task.id, { status: newStatus });
      await refreshAll();
    } catch (err) {
      setTasks(previousTasks);
      setAllTasks(previousAll);
      setError(
        err instanceof ApiError ? err.message : "Failed to update task status."
      );
    }
  };

  const handleMoveTask = async (
    taskId: string,
    targetStatus: TaskStatus,
    targetPosition: number
  ) => {
    const previous = allTasks;
    setAllTasks((prev) =>
      prev.map((t) =>
        t.id === taskId ? { ...t, status: targetStatus, position: targetPosition } : t
      )
    );
    try {
      await api.moveTask(taskId, targetStatus, targetPosition);
      await refreshAll();
    } catch (err) {
      setAllTasks(previous);
      throw err;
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

  const handleAddMember = async () => {
    if (!projectId || !memberToAdd) return;
    try {
      const updated = await api.addProjectMember(projectId, memberToAdd);
      setMembers(updated);
      setMemberToAdd("");
      await loadMeta();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to add member.");
    }
  };

  const handleRemoveMember = async (empId: string) => {
    if (!projectId) return;
    try {
      await api.removeProjectMember(projectId, empId);
      await loadMeta();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to remove member.");
    }
  };

  const activeEmployees = employees.filter((e) => e.is_active);
  const memberIds = new Set(members.map((m) => m.employee_id));
  const addableEmployees = activeEmployees.filter((e) => !memberIds.has(e.id));

  return (
    <AppShell dense={tab === "kanban"}>
      <Link
        to="/projects"
        className="mb-4 inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-zinc-500 transition-colors hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Projects
      </Link>

      {error && (
        <div
          role="alert"
          className="mb-5 flex items-center gap-2 rounded-md border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {project && (
        <>
          {project.is_archived && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300/70 bg-amber-50 px-3.5 py-2 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
              <span>
                <strong>Archived (read-only)</strong> — archived by{" "}
                {project.archived_by_name || "Admin"} on{" "}
                {project.archived_at ? formatShortDate(project.archived_at) : "—"}.
                New tasks, edits, moves, issues, and uploads are blocked until restored.
              </span>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => void handleArchiveToggle()}
                  className="inline-flex items-center gap-1 rounded border border-amber-400/60 bg-white px-2.5 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100 dark:bg-zinc-900 dark:text-amber-300"
                >
                  <ArchiveRestore className="h-3 w-3" />
                  Restore
                </button>
              )}
            </div>
          )}

          <header className="mb-5 border-b border-zinc-200 pb-5 dark:border-zinc-800">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                  {project.name}
                </h1>
                <p className="mt-1.5 font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
                  Created by {project.creator_name} · {formatShortDate(project.created_at)} ·{" "}
                  <button
                    type="button"
                    onClick={() => setTab("members")}
                    className="underline decoration-zinc-300 underline-offset-2 hover:text-emerald-600 dark:decoration-zinc-700 dark:hover:text-emerald-400"
                  >
                    {project.member_count} {project.member_count === 1 ? "member" : "members"}
                  </button>
                </p>
              </div>

              {isAdmin && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTab("members")}
                    className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-300"
                  >
                    <UserPlus className="h-3 w-3" />
                    Add member
                  </button>
                  <button
                    type="button"
                    onClick={openEditProject}
                    className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-300"
                  >
                    <Pencil className="h-3 w-3" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleArchiveToggle()}
                    className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-300"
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
                  <button
                    type="button"
                    onClick={handleDeleteProject}
                    className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:bg-[#111114] dark:text-rose-400"
                  >
                    <Trash2 className="h-3 w-3" />
                    Delete
                  </button>
                  {!project.is_archived && (
                    <button
                      type="button"
                      onClick={() => {
                        setTaskFormError(null);
                        setCreateTaskOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md bg-zinc-950 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-emerald-500 dark:text-zinc-950 dark:hover:bg-emerald-400"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      New task
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Dedicated Project Brief / Description Section */}
            <section className="mt-4 rounded-lg border border-zinc-200 bg-white px-4 py-3.5 dark:border-zinc-800 dark:bg-[#111114]">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-medium uppercase tracking-widest text-zinc-400 dark:text-zinc-500">
                  Project Brief &amp; Description
                </span>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={openEditProject}
                    className="font-mono text-[10px] font-medium text-emerald-600 hover:underline dark:text-emerald-400"
                  >
                    {project.description ? "Edit brief" : "+ Add description"}
                  </button>
                )}
              </div>
              {project.description ? (
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                  {project.description}
                </p>
              ) : (
                <p className="text-xs italic text-zinc-400 dark:text-zinc-500">
                  No project description has been added yet.{" "}
                  {isAdmin
                    ? "Add a brief so newly added team members know the goal and scope."
                    : "Ask a project admin to add the project brief."}
                </p>
              )}
            </section>

            <div className="mt-4 max-w-sm space-y-1.5">
              <div className="flex items-center justify-between font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                <span>
                  {project.completed_tasks} / {project.total_tasks} completed
                </span>
                <span className="font-semibold text-zinc-950 dark:text-zinc-100">
                  {project.completion_percentage.toFixed(0)}%
                </span>
              </div>
              <ProgressBar percentage={project.completion_percentage} size="xs" />
            </div>

            {/* Clean view switcher tabs */}
            <nav className="mt-5 flex flex-wrap gap-1">
              {(
                [
                  { id: "list", label: "List", icon: List },
                  { id: "kanban", label: "Kanban", icon: Columns3 },
                  { id: "issues", label: "Issues", icon: Bug },
                  { id: "files", label: "Files", icon: Paperclip },
                  { id: "members", label: "Members", icon: Users },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    tab === id
                      ? "bg-zinc-900 text-white dark:bg-zinc-800 dark:text-zinc-50"
                      : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}
            </nav>
          </header>

          {/* TAB: LIST */}
          {tab === "list" && (
            <>
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <div className="relative min-w-[200px] flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-400" />
                  <input
                    type="search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search tasks..."
                    className="w-full rounded-md border border-zinc-200 bg-white py-1.5 pl-8 pr-2.5 text-xs dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-100"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as TaskStatus | "")}
                  className={filterCls}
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
                  className={filterCls}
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
                  className={filterCls}
                >
                  <option value="">All assignees</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name}
                    </option>
                  ))}
                </select>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as TaskSortBy)}
                  className={filterCls}
                >
                  <option value="created_at">Sort: Date</option>
                  <option value="priority">Sort: Priority</option>
                  <option value="position">Sort: Board</option>
                </select>
                <select
                  value={sortDir}
                  onChange={(e) => setSortDir(e.target.value as SortDir)}
                  className={filterCls}
                >
                  <option value="desc">Desc</option>
                  <option value="asc">Asc</option>
                </select>
              </div>

              <div className="overflow-hidden rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#111114]">
                {loading ? (
                  <div className="py-12 text-center font-mono text-xs text-zinc-500">
                    loading tasks...
                  </div>
                ) : tasks.length === 0 ? (
                  <div className="py-14 text-center">
                    <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                      No tasks found
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-zinc-200 bg-zinc-50 font-mono text-[10px] uppercase tracking-wider text-zinc-500 dark:border-zinc-800 dark:bg-[#16161b]">
                        <tr>
                          <th className="px-4 py-2.5 font-medium">Task</th>
                          <th className="px-3 py-2.5 font-medium">Status</th>
                          <th className="px-3 py-2.5 font-medium">Priority</th>
                          <th className="px-3 py-2.5 font-medium">Assignee</th>
                          <th className="px-4 py-2.5 text-right font-medium">Created</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                        {tasks.map((task) => (
                          <tr
                            key={task.id}
                            onClick={() => openTaskModal(task)}
                            className="cursor-pointer transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-900/60"
                          >
                            <td className="px-4 py-3">
                              <p className="text-[13px] font-medium text-zinc-950 dark:text-zinc-100">
                                {task.title}
                              </p>
                              {task.description && (
                                <p className="mt-0.5 line-clamp-1 max-w-md text-[11px] text-zinc-500">
                                  {task.description}
                                </p>
                              )}
                            </td>
                            <td
                              className="whitespace-nowrap px-3 py-3"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {canEditTask(task) ? (
                                <select
                                  aria-label={`Status for ${task.title}`}
                                  value={task.status}
                                  onChange={(e) =>
                                    void handleInlineStatusChange(
                                      task,
                                      e.target.value as TaskStatus
                                    )
                                  }
                                  className={`cursor-pointer rounded border px-2 py-0.5 text-[11px] font-medium leading-4 transition-colors ${
                                    task.status === "completed"
                                      ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
                                      : task.status === "in_progress"
                                        ? "border-cyan-200 bg-cyan-50 text-cyan-800 dark:border-cyan-500/30 dark:bg-cyan-500/10 dark:text-cyan-300"
                                        : task.status === "in_review"
                                          ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
                                          : "border-zinc-200 bg-zinc-100 text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                                  }`}
                                >
                                  {STATUS_OPTIONS.map((opt) => (
                                    <option
                                      key={opt.value}
                                      value={opt.value}
                                      className="bg-white text-zinc-900 dark:bg-[#111114] dark:text-zinc-100"
                                    >
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <StatusBadge status={task.status} />
                              )}
                            </td>
                            <td className="whitespace-nowrap px-3 py-3">
                              <PriorityBadge priority={task.priority} />
                            </td>
                            <td className="whitespace-nowrap px-3 py-3">
                              {task.assignee ? (
                                <div className="flex items-center gap-2">
                                  <Avatar
                                    name={task.assignee.name}
                                    url={task.assignee.avatar_url}
                                    size="xs"
                                  />
                                  <span className="text-zinc-700 dark:text-zinc-300">
                                    {task.assignee.name}
                                  </span>
                                </div>
                              ) : (
                                <span className="font-mono text-[11px] text-zinc-400">
                                  unassigned
                                </span>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[11px] tabular-nums text-zinc-400">
                              {formatShortDate(task.created_at)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}

          {/* TAB: KANBAN */}
          {tab === "kanban" && (
            <KanbanBoard
              tasks={allTasks}
              employees={employees}
              readOnly={isArchived}
              canMoveTask={canEditTask}
              onSelectTask={openTaskModal}
              onMoveTask={handleMoveTask}
            />
          )}

          {/* TAB: ISSUES */}
          {tab === "issues" && (
            <IssuesPanel
              projectId={project.id}
              tasks={allTasks}
              employees={employees}
              readOnly={isArchived}
            />
          )}

          {/* TAB: FILES */}
          {tab === "files" && (
            <AttachmentsPanel
              scope="project"
              scopeId={project.id}
              readOnly={isArchived}
              canUpload={true}
            />
          )}

          {/* TAB: MEMBERS */}
          {tab === "members" && (
            <div className="space-y-4">
              {isAdmin && (
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={memberToAdd}
                    onChange={(e) => setMemberToAdd(e.target.value)}
                    className={filterCls}
                  >
                    <option value="">Select employee to add...</option>
                    {addableEmployees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name} ({emp.email})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!memberToAdd}
                    onClick={() => void handleAddMember()}
                    className="inline-flex items-center gap-1.5 rounded-md bg-zinc-950 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-zinc-950"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Add member
                  </button>
                </div>
              )}

              <div className="divide-y divide-zinc-100 overflow-hidden rounded-lg border border-zinc-200 bg-white dark:divide-zinc-800/70 dark:border-zinc-800 dark:bg-[#111114]">
                {members.length === 0 ? (
                  <p className="py-10 text-center font-mono text-xs text-zinc-400">
                    no explicit members yet
                  </p>
                ) : (
                  members.map((m) => (
                    <div
                      key={m.employee_id}
                      className="flex items-center justify-between gap-3 px-4 py-3 text-xs"
                    >
                      <Link
                        to={`/team/${m.employee_id}`}
                        className="flex items-center gap-3"
                      >
                        <Avatar name={m.name} url={m.avatar_url} size="sm" />
                        <div>
                          <p className="font-medium text-zinc-950 dark:text-zinc-100">
                            {m.name}
                          </p>
                          <p className="font-mono text-[10px] text-zinc-400">
                            {m.email}
                          </p>
                        </div>
                      </Link>
                      <div className="flex items-center gap-2">
                        <RoleBadge role={m.role} />
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => void handleRemoveMember(m.employee_id)}
                            title="Remove from project"
                            className="rounded p-1 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* Edit project modal */}
      <Modal
        open={editProjectOpen}
        onClose={() => setEditProjectOpen(false)}
        title="Edit project"
      >
        <form onSubmit={handleUpdateProject} className="space-y-4">
          {projError && (
            <div className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              {projError}
            </div>
          )}
          <div>
            <label className={labelCls}>Name</label>
            <input
              required
              maxLength={200}
              value={projName}
              onChange={(e) => setProjName(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Description</label>
            <textarea
              rows={3}
              maxLength={10000}
              value={projDesc}
              onChange={(e) => setProjDesc(e.target.value)}
              className={inputCls}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditProjectOpen(false)}
              className="rounded-md border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={projSaving}
              className="rounded-md bg-zinc-950 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-60 dark:bg-emerald-500 dark:text-zinc-950"
            >
              {projSaving ? "Saving..." : "Save"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Create task modal */}
      <Modal
        open={createTaskOpen}
        onClose={() => setCreateTaskOpen(false)}
        title="New task"
      >
        <form onSubmit={handleCreateTask} className="space-y-4">
          {taskFormError && (
            <div className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              {taskFormError}
            </div>
          )}
          <div>
            <label className={labelCls}>Title</label>
            <input
              required
              maxLength={200}
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Description</label>
            <textarea
              rows={3}
              maxLength={10000}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              className={inputCls}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls}>Status</label>
              <select
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value as TaskStatus)}
                className={inputCls}
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Priority</label>
              <select
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value as TaskPriority)}
                className={inputCls}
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
            <label className={labelCls}>Assignee</label>
            <select
              value={newAssigneeId}
              onChange={(e) => setNewAssigneeId(e.target.value)}
              className={inputCls}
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
              className="rounded-md border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={taskSaving}
              className="rounded-md bg-zinc-950 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-60 dark:bg-emerald-500 dark:text-zinc-950"
            >
              {taskSaving ? "Creating..." : "Create task"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Task detail / edit modal with task-level attachments */}
      <Modal
        open={activeTask !== null}
        onClose={() => setActiveTask(null)}
        title={
          activeTask && canEditTask(activeTask) ? "Update task" : "Task details"
        }
        description={
          activeTask
            ? `${activeTask.creator.name} · ${formatShortDate(activeTask.created_at)}`
            : undefined
        }
        maxWidth="max-w-xl"
      >
        {activeTask && (
          <div className="space-y-5">
            <form onSubmit={handleUpdateTask} className="space-y-4">
              {editError && (
                <div className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                  {editError}
                </div>
              )}
              <div>
                <label className={labelCls}>Title</label>
                <input
                  required
                  disabled={!canEditTask(activeTask)}
                  maxLength={200}
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Description</label>
                <textarea
                  rows={3}
                  disabled={!canEditTask(activeTask)}
                  maxLength={10000}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>Status</label>
                  <select
                    disabled={!canEditTask(activeTask)}
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as TaskStatus)}
                    className={inputCls}
                  >
                    {STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Priority</label>
                  <select
                    disabled={!canEditTask(activeTask)}
                    value={editPriority}
                    onChange={(e) => setEditPriority(e.target.value as TaskPriority)}
                    className={inputCls}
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
                <label className={labelCls}>Assignee</label>
                <select
                  disabled={!isAdmin || isArchived}
                  value={editAssigneeId}
                  onChange={(e) => setEditAssigneeId(e.target.value)}
                  className={inputCls}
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
              </div>

              <div className="flex items-center justify-between pt-1">
                {isAdmin && !isArchived ? (
                  <button
                    type="button"
                    onClick={() => void handleDeleteTask(activeTask.id)}
                    className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTask(null)}
                    className="rounded-md border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300"
                  >
                    Close
                  </button>
                  {canEditTask(activeTask) && (
                    <button
                      type="submit"
                      disabled={editSaving}
                      className="rounded-md bg-zinc-950 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-60 dark:bg-emerald-500 dark:text-zinc-950"
                    >
                      {editSaving ? "Saving..." : "Save"}
                    </button>
                  )}
                </div>
              </div>
            </form>

            <div className="border-t border-zinc-100 pt-4 dark:border-zinc-800">
              <AttachmentsPanel
                scope="task"
                scopeId={activeTask.id}
                readOnly={isArchived}
                canUpload={canEditTask(activeTask)}
                compact
              />
            </div>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
