import type { IssueSeverity, IssueStatus, TaskPriority, TaskStatus } from "./types";

export const ISSUE_STATUS_OPTIONS: { value: IssueStatus; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "in_progress", label: "In Progress" },
  { value: "resolved", label: "Resolved" },
  { value: "closed", label: "Closed" },
];

export const ISSUE_SEVERITY_OPTIONS: { value: IssueSeverity; label: string }[] = [
  { value: "critical", label: "Critical" },
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" },
];

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const STATUS_OPTIONS: { value: TaskStatus; label: string }[] = [
  { value: "todo", label: "To Do" },
  { value: "in_progress", label: "In Progress" },
  { value: "in_review", label: "In Review" },
  { value: "completed", label: "Completed" },
];

export const PRIORITY_OPTIONS: { value: TaskPriority; label: string }[] = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "critical", label: "Critical" },
];

export function statusLabel(status: TaskStatus): string {
  switch (status) {
    case "todo":
      return "To Do";
    case "in_progress":
      return "In Progress";
    case "in_review":
      return "In Review";
    case "completed":
      return "Completed";
  }
}

export function priorityLabel(priority: TaskPriority): string {
  switch (priority) {
    case "low":
      return "Low";
    case "medium":
      return "Medium";
    case "high":
      return "High";
    case "critical":
      return "Critical";
  }
}

export function actionLabel(action: string): string {
  switch (action) {
    case "project.created":
      return "created project";
    case "project.updated":
      return "updated project";
    case "project.deleted":
      return "deleted project";
    case "project.archived":
      return "archived project";
    case "project.restored":
      return "restored project";
    case "project.member_added":
      return "added a member to";
    case "project.member_removed":
      return "removed a member from";
    case "task.created":
      return "created task";
    case "task.updated":
      return "updated task";
    case "task.status_changed":
      return "changed status on";
    case "task.reordered":
      return "reordered task";
    case "task.reassigned":
      return "reassigned task";
    case "task.deleted":
      return "deleted task";
    case "issue.created":
      return "raised issue";
    case "issue.updated":
      return "updated issue";
    case "issue.status_changed":
      return "changed status on issue";
    case "issue.reassigned":
      return "reassigned issue";
    case "issue.reopened":
      return "reopened issue";
    case "issue.commented":
      return "commented on issue";
    case "issue.deleted":
      return "deleted issue";
    case "attachment.uploaded":
      return "uploaded file in";
    case "attachment.deleted":
      return "deleted file in";
    case "employee.onboarded":
      return "onboarded a new employee";
    case "employee.activated":
      return "activated an employee";
    case "employee.deactivated":
      return "deactivated an employee";
    case "employee.profile_updated":
      return "updated their profile";
    default:
      return action.replaceAll(".", " ");
  }
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatRelativeTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diffSec < 60) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return formatShortDate(iso);
}

export function formatChartDay(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function isSafeHttpUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  if (/^\/api\/users\/[0-9a-fA-F-]{36}\/avatar(\?v=\d+)?$/.test(url)) {
    return true;
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}
