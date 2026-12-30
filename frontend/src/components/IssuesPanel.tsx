import { useCallback, useEffect, useState, type FormEvent } from "react";
import { MessageSquare, Plus, RotateCcw, Search, Send, Trash2 } from "lucide-react";
import { ApiError, api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useSyncHandler } from "../lib/sync";
import {
  ISSUE_SEVERITY_OPTIONS,
  ISSUE_STATUS_OPTIONS,
  actionLabel,
  formatRelativeTime,
} from "../lib/format";
import type {
  EmployeeSummary,
  Issue,
  IssueActivity,
  IssueComment,
  IssueSeverity,
  IssueStatus,
  Task,
} from "../lib/types";
import { AttachmentsPanel } from "./AttachmentsPanel";
import { Modal } from "./Modal";
import { Avatar } from "./StatusBadge";

const SEVERITY_BADGE: Record<IssueSeverity, string> = {
  critical:
    "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300",
  high:
    "border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-orange-300",
  medium:
    "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300",
  low:
    "border-zinc-200 bg-zinc-100 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
};

const ISSUE_STATUS_BADGE: Record<IssueStatus, string> = {
  open:
    "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300",
  in_progress:
    "border-cyan-200 bg-cyan-50 text-cyan-800 dark:border-cyan-500/30 dark:bg-cyan-500/10 dark:text-cyan-300",
  resolved:
    "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300",
  closed:
    "border-zinc-200 bg-zinc-100 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400",
};

const inputCls =
  "w-full rounded-md border border-zinc-300 bg-zinc-50/60 px-3 py-2 text-sm text-zinc-950 disabled:opacity-60 dark:border-zinc-700 dark:bg-[#09090b] dark:text-zinc-100";
const labelCls =
  "mb-1 block font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400";

export function IssuesPanel({
  projectId,
  tasks,
  employees,
  readOnly = false,
}: {
  projectId: string;
  tasks: Task[];
  employees: EmployeeSummary[];
  readOnly?: boolean;
}) {
  const { user, isAdmin } = useAuth();
  const [issues, setIssues] = useState<Issue[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState<IssueStatus | "">("");
  const [severityFilter, setSeverityFilter] = useState<IssueSeverity | "">("");

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [severity, setSeverity] = useState<IssueSeverity>("medium");
  const [taskId, setTaskId] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [saving, setSaving] = useState(false);

  const [active, setActive] = useState<Issue | null>(null);
  const [comments, setComments] = useState<IssueComment[]>([]);
  const [activity, setActivity] = useState<IssueActivity[]>([]);
  const [commentBody, setCommentBody] = useState("");
  const [commentSaving, setCommentSaving] = useState(false);

  const loadIssues = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await api.listIssues(projectId, {
        q,
        status: statusFilter,
        severity: severityFilter,
        sort_by: "severity",
        sort_dir: "desc",
      });
      setIssues(resp.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load issues.");
    } finally {
      setLoading(false);
    }
  }, [projectId, q, statusFilter, severityFilter]);

  useEffect(() => {
    void loadIssues();
  }, [loadIssues]);

  useSyncHandler(loadIssues);

  const openIssueDetail = async (issue: Issue) => {
    setActive(issue);
    try {
      const [c, a] = await Promise.all([
        api.listIssueComments(issue.id),
        api.listIssueActivity(issue.id),
      ]);
      setComments(c);
      setActivity(a);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load issue details.");
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.createIssue(projectId, {
        title: title.trim(),
        description: description.trim() || null,
        severity,
        task_id: taskId || null,
        assignee_id: assigneeId || null,
      });
      setTitle("");
      setDescription("");
      setSeverity("medium");
      setTaskId("");
      setAssigneeId("");
      setCreateOpen(false);
      await loadIssues();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create issue.");
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateField = async (patch: {
    status?: IssueStatus;
    severity?: IssueSeverity;
    assignee_id?: string | null;
  }) => {
    if (!active) return;
    try {
      const updated = await api.updateIssue(active.id, patch);
      setActive(updated);
      const a = await api.listIssueActivity(updated.id);
      setActivity(a);
      await loadIssues();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update issue.");
    }
  };

  const handleReopen = async () => {
    if (!active) return;
    try {
      const updated = await api.reopenIssue(active.id);
      setActive(updated);
      const a = await api.listIssueActivity(updated.id);
      setActivity(a);
      await loadIssues();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to reopen issue.");
    }
  };

  const handleComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!active || !commentBody.trim()) return;
    setCommentSaving(true);
    try {
      await api.addIssueComment(active.id, commentBody.trim());
      setCommentBody("");
      const [c, a] = await Promise.all([
        api.listIssueComments(active.id),
        api.listIssueActivity(active.id),
      ]);
      setComments(c);
      setActivity(a);
      await loadIssues();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to post comment.");
    } finally {
      setCommentSaving(false);
    }
  };

  const handleDelete = async (issueId: string) => {
    if (!window.confirm("Delete this issue permanently?")) return;
    try {
      await api.deleteIssue(issueId);
      setActive(null);
      await loadIssues();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to delete issue.");
    }
  };

  const canEditActive =
    active !== null &&
    !readOnly &&
    (isAdmin ||
      (user !== null &&
        (active.reporter_id === user.id || active.assignee_id === user.id)));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-400" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search issues..."
            className="w-full rounded-md border border-zinc-200 bg-white py-1.5 pl-8 pr-2.5 text-xs dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-100"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as IssueStatus | "")}
          className="rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-300"
        >
          <option value="">All statuses</option>
          {ISSUE_STATUS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <select
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value as IssueSeverity | "")}
          className="rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-300"
        >
          <option value="">All severities</option>
          {ISSUE_SEVERITY_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        {!readOnly && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-zinc-950 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-emerald-500 dark:text-zinc-950 dark:hover:bg-emerald-400"
          >
            <Plus className="h-3.5 w-3.5" />
            Raise issue
          </button>
        )}
      </div>

      {error && (
        <div className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#111114]">
        {loading ? (
          <p className="py-10 text-center font-mono text-xs text-zinc-500">
            loading issues...
          </p>
        ) : issues.length === 0 ? (
          <p className="py-12 text-center font-mono text-xs text-zinc-400">
            no issues reported
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 bg-zinc-50 font-mono text-[10px] uppercase tracking-wider text-zinc-500 dark:border-zinc-800 dark:bg-[#16161b]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Issue</th>
                  <th className="px-3 py-2.5 font-medium">Severity</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="px-3 py-2.5 font-medium">Assignee</th>
                  <th className="px-4 py-2.5 text-right font-medium">Comments</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                {issues.map((issue) => (
                  <tr
                    key={issue.id}
                    onClick={() => void openIssueDetail(issue)}
                    className="cursor-pointer transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-900/60"
                  >
                    <td className="px-4 py-3">
                      <p className="text-[13px] font-medium text-zinc-950 dark:text-zinc-100">
                        {issue.title}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] text-zinc-400">
                        by {issue.reporter.name}
                        {issue.task_title ? ` · linked: ${issue.task_title}` : ""}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      <span
                        className={`inline-flex rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider ${SEVERITY_BADGE[issue.severity]}`}
                      >
                        {issue.severity}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      <span
                        className={`inline-flex rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider ${ISSUE_STATUS_BADGE[issue.status]}`}
                      >
                        {issue.status.replace("_", " ")}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      {issue.assignee ? (
                        <div className="flex items-center gap-2">
                          <Avatar
                            name={issue.assignee.name}
                            url={issue.assignee.avatar_url}
                            size="xs"
                          />
                          <span className="text-zinc-700 dark:text-zinc-300">
                            {issue.assignee.name}
                          </span>
                        </div>
                      ) : (
                        <span className="font-mono text-[11px] text-zinc-400">
                          unassigned
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-zinc-500">
                      <span className="inline-flex items-center gap-1">
                        <MessageSquare className="h-3 w-3" />
                        {issue.comment_count}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create issue modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Raise issue"
        description="Track bugs, blockers, or risks against this project."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className={labelCls}>Title</label>
            <input
              required
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Description</label>
            <textarea
              rows={3}
              maxLength={10000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={inputCls}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className={labelCls}>Severity</label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as IssueSeverity)}
                className={inputCls}
              >
                {ISSUE_SEVERITY_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Assignee</label>
              <select
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                className={inputCls}
              >
                <option value="">Unassigned</option>
                {employees
                  .filter((e) => e.is_active)
                  .map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>
          <div>
            <label className={labelCls}>Link to task (optional)</label>
            <select
              value={taskId}
              onChange={(e) => setTaskId(e.target.value)}
              className={inputCls}
            >
              <option value="">None</option>
              {tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-md border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-zinc-950 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-60 dark:bg-emerald-500 dark:text-zinc-950"
            >
              {saving ? "Submitting..." : "Raise issue"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Issue detail, comments & activity modal */}
      <Modal
        open={active !== null}
        onClose={() => setActive(null)}
        title={active?.title || "Issue"}
        description={
          active
            ? `Reported by ${active.reporter.name} · ${formatRelativeTime(active.created_at)}`
            : undefined
        }
        maxWidth="max-w-2xl"
      >
        {active && (
          <div className="space-y-5">
            {active.description && (
              <p className="text-sm text-zinc-700 dark:text-zinc-300">
                {active.description}
              </p>
            )}

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className={labelCls}>Status</label>
                <select
                  disabled={!canEditActive}
                  value={active.status}
                  onChange={(e) =>
                    void handleUpdateField({ status: e.target.value as IssueStatus })
                  }
                  className={inputCls}
                >
                  {ISSUE_STATUS_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Severity</label>
                <select
                  disabled={!canEditActive}
                  value={active.severity}
                  onChange={(e) =>
                    void handleUpdateField({
                      severity: e.target.value as IssueSeverity,
                    })
                  }
                  className={inputCls}
                >
                  {ISSUE_SEVERITY_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Assignee</label>
                <select
                  disabled={readOnly || (!isAdmin && active.reporter_id !== user?.id)}
                  value={active.assignee_id || ""}
                  onChange={(e) =>
                    void handleUpdateField({
                      assignee_id: e.target.value || null,
                    })
                  }
                  className={inputCls}
                >
                  <option value="">Unassigned</option>
                  {employees
                    .filter((e) => e.is_active)
                    .map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-y border-zinc-100 py-2.5 dark:border-zinc-800">
              <div className="flex items-center gap-2">
                {!readOnly &&
                  (active.status === "resolved" || active.status === "closed") && (
                    <button
                      type="button"
                      onClick={() => void handleReopen()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Reopen issue
                    </button>
                  )}
              </div>
              {isAdmin && !readOnly && (
                <button
                  type="button"
                  onClick={() => void handleDelete(active.id)}
                  className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-400"
                >
                  <Trash2 className="h-3 w-3" />
                  Delete
                </button>
              )}
            </div>

            {/* Attachments */}
            <div className="border-t border-zinc-100 pt-3 dark:border-zinc-800">
              <AttachmentsPanel
                scope="issue"
                scopeId={active.id}
                readOnly={readOnly}
                canUpload={true}
                compact
              />
            </div>

            {/* Comments */}
            <div className="space-y-3">
              <h3 className="font-mono text-[10px] uppercase tracking-widest text-zinc-400">
                Comments ({comments.length}) · use @name or @email to notify
              </h3>
              <div className="max-h-48 space-y-2 overflow-y-auto">
                {comments.length === 0 ? (
                  <p className="font-mono text-xs text-zinc-400">no comments yet</p>
                ) : (
                  comments.map((c) => (
                    <div
                      key={c.id}
                      className="rounded border border-zinc-200 bg-zinc-50/70 p-2.5 text-xs dark:border-zinc-800 dark:bg-[#09090b]"
                    >
                      <div className="mb-1 flex items-center justify-between">
                        <span className="font-medium text-zinc-900 dark:text-zinc-100">
                          {c.author.name}
                        </span>
                        <span className="font-mono text-[10px] text-zinc-400">
                          {formatRelativeTime(c.created_at)}
                        </span>
                      </div>
                      <p className="whitespace-pre-wrap text-zinc-700 dark:text-zinc-300">
                        {c.body}
                      </p>
                    </div>
                  ))
                )}
              </div>

              {!readOnly && (
                <form onSubmit={handleComment} className="flex gap-2">
                  <input
                    value={commentBody}
                    onChange={(e) => setCommentBody(e.target.value)}
                    placeholder="Write a comment... mention with @name"
                    className={inputCls}
                  />
                  <button
                    type="submit"
                    disabled={commentSaving || !commentBody.trim()}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-zinc-950 px-3 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-60 dark:bg-emerald-500 dark:text-zinc-950"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Post
                  </button>
                </form>
              )}
            </div>

            {/* Activity history */}
            <div className="space-y-2 border-t border-zinc-100 pt-3 dark:border-zinc-800">
              <h3 className="font-mono text-[10px] uppercase tracking-widest text-zinc-400">
                Activity History
              </h3>
              <ul className="max-h-36 space-y-1.5 overflow-y-auto text-[11px]">
                {activity.map((ev) => (
                  <li
                    key={ev.id}
                    className="flex items-center justify-between gap-2 text-zinc-600 dark:text-zinc-400"
                  >
                    <span>
                      <strong className="text-zinc-900 dark:text-zinc-200">
                        {ev.actor_name}
                      </strong>{" "}
                      {actionLabel(ev.action)}
                    </span>
                    <span className="font-mono text-[10px] text-zinc-400">
                      {formatRelativeTime(ev.created_at)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
