import type {
  ActivityLogListResponse,
  Attachment,
  AttachmentListResponse,
  DashboardSummary,
  EmployeeDetail,
  EmployeeListResponse,
  EmployeeOnboardResponse,
  EmployeePublic,
  Issue,
  IssueActivity,
  IssueComment,
  IssueListResponse,
  IssueSeverity,
  IssueSortBy,
  IssueStatus,
  NotificationItem,
  NotificationListResponse,
  Project,
  ProjectListResponse,
  ProjectMember,
  SortDir,
  Task,
  TaskListResponse,
  TaskPriority,
  TaskSortBy,
  TaskStatus,
  TokenResponse,
  UserRole,
} from "./types";

const rawApiUrl = (import.meta.env.VITE_API_URL || "").trim();
const API_BASE = (
  rawApiUrl && !rawApiUrl.includes(",")
    ? rawApiUrl
    : typeof window !== "undefined"
      ? `${window.location.protocol}//${window.location.hostname}:8000`
      : "http://localhost:8000"
).replace(/\/+$/, "");

export function resolveAssetUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith("/api/")) return `${API_BASE}${url}`;
  return url;
}

const TOKEN_STORAGE_KEY = "pm_access_token";

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function getStoredToken(): string | null {
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

function extractErrorMessage(body: unknown, fallback: string): string {
  if (body && typeof body === "object" && "detail" in body) {
    const detail = (body as { detail: unknown }).detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0];
      if (first && typeof first === "object" && "msg" in first) {
        return String((first as { msg: unknown }).msg);
      }
    }
  }
  return fallback;
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  auth = true
): Promise<T> {
  const headers = new Headers(options.headers);
  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }
  if (auth) {
    const token = getStoredToken();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    cache: "no-store",
  });

  if (response.status === 204) {
    return undefined as T;
  }

  let data: unknown = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const message = extractErrorMessage(
      data,
      `Request failed (${response.status})`
    );
    throw new ApiError(message, response.status);
  }

  return data as T;
}

export const api = {
  login(email: string, password: string): Promise<TokenResponse> {
    return request<TokenResponse>(
      "/api/auth/login",
      {
        method: "POST",
        body: JSON.stringify({ email, password }),
      },
      false
    );
  },

  changePassword(current_password: string, new_password: string): Promise<void> {
    return request<void>("/api/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ current_password, new_password }),
    });
  },

  getMe(): Promise<EmployeePublic> {
    return request<EmployeePublic>("/api/users/me");
  },

  updateMe(payload: {
    name?: string | null;
    job_title?: string | null;
    bio?: string | null;
    avatar_url?: string | null;
  }): Promise<EmployeePublic> {
    return request<EmployeePublic>("/api/users/me", {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  listUsers(includeInactive = true): Promise<EmployeeListResponse> {
    const params = new URLSearchParams({
      include_inactive: String(includeInactive),
      limit: "200",
    });
    return request<EmployeeListResponse>(`/api/users?${params.toString()}`);
  },

  getUser(id: string): Promise<EmployeeDetail> {
    return request<EmployeeDetail>(`/api/users/${encodeURIComponent(id)}`);
  },

  onboardEmployee(payload: {
    email: string;
    name: string;
    role: UserRole;
    job_title?: string | null;
    bio?: string | null;
  }): Promise<EmployeeOnboardResponse> {
    return request<EmployeeOnboardResponse>("/api/admin/employees", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateEmployeeStatus(id: string, is_active: boolean): Promise<EmployeePublic> {
    return request<EmployeePublic>(
      `/api/admin/employees/${encodeURIComponent(id)}/status`,
      {
        method: "PATCH",
        body: JSON.stringify({ is_active }),
      }
    );
  },

  listProjects(
    limit = 50,
    offset = 0,
    archived = false,
    refresh = false
  ): Promise<ProjectListResponse> {
    const params = new URLSearchParams({
      limit: String(limit),
      offset: String(offset),
      archived: String(archived),
    });
    if (refresh) params.set("refresh", "true");
    return request<ProjectListResponse>(`/api/projects?${params.toString()}`);
  },

  archiveProject(id: string): Promise<Project> {
    return request<Project>(`/api/projects/${encodeURIComponent(id)}/archive`, {
      method: "POST",
    });
  },

  restoreProject(id: string): Promise<Project> {
    return request<Project>(`/api/projects/${encodeURIComponent(id)}/restore`, {
      method: "POST",
    });
  },

  listProjectMembers(projectId: string): Promise<ProjectMember[]> {
    return request<ProjectMember[]>(
      `/api/projects/${encodeURIComponent(projectId)}/members`
    );
  },

  addProjectMember(projectId: string, employee_id: string): Promise<ProjectMember[]> {
    return request<ProjectMember[]>(
      `/api/projects/${encodeURIComponent(projectId)}/members`,
      {
        method: "POST",
        body: JSON.stringify({ employee_id }),
      }
    );
  },

  removeProjectMember(projectId: string, employeeId: string): Promise<void> {
    return request<void>(
      `/api/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(employeeId)}`,
      { method: "DELETE" }
    );
  },

  getProject(id: string, refresh = false): Promise<Project> {
    const qs = refresh ? "?refresh=true" : "";
    return request<Project>(`/api/projects/${encodeURIComponent(id)}${qs}`);
  },

  createProject(payload: {
    name: string;
    description?: string | null;
    member_ids?: string[];
  }): Promise<Project> {
    return request<Project>("/api/projects", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateProject(
    id: string,
    payload: { name?: string; description?: string | null }
  ): Promise<Project> {
    return request<Project>(`/api/projects/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  deleteProject(id: string): Promise<void> {
    return request<void>(`/api/projects/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  },

  listTasks(
    projectId: string,
    filters: {
      status?: TaskStatus | "";
      priority?: TaskPriority | "";
      assignee_id?: string;
      q?: string;
      sort_by?: TaskSortBy;
      sort_dir?: SortDir;
    } = {}
  ): Promise<TaskListResponse> {
    const params = new URLSearchParams();
    if (filters.status) params.set("status", filters.status);
    if (filters.priority) params.set("priority", filters.priority);
    if (filters.assignee_id) params.set("assignee_id", filters.assignee_id);
    if (filters.q && filters.q.trim()) params.set("q", filters.q.trim());
    if (filters.sort_by) params.set("sort_by", filters.sort_by);
    if (filters.sort_dir) params.set("sort_dir", filters.sort_dir);
    params.set("limit", "200");
    const qs = params.toString();
    return request<TaskListResponse>(
      `/api/projects/${encodeURIComponent(projectId)}/tasks${qs ? `?${qs}` : ""}`
    );
  },

  createTask(
    projectId: string,
    payload: {
      title: string;
      description?: string | null;
      assignee_id?: string | null;
      status?: TaskStatus;
      priority?: TaskPriority;
    }
  ): Promise<Task> {
    return request<Task>(
      `/api/projects/${encodeURIComponent(projectId)}/tasks`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },

  updateTask(
    taskId: string,
    payload: {
      title?: string;
      description?: string | null;
      assignee_id?: string | null;
      status?: TaskStatus;
      priority?: TaskPriority;
    }
  ): Promise<Task> {
    return request<Task>(`/api/tasks/${encodeURIComponent(taskId)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  deleteTask(taskId: string): Promise<void> {
    return request<void>(`/api/tasks/${encodeURIComponent(taskId)}`, {
      method: "DELETE",
    });
  },

  moveTask(taskId: string, status: TaskStatus, position: number): Promise<Task> {
    return request<Task>(`/api/tasks/${encodeURIComponent(taskId)}/move`, {
      method: "PATCH",
      body: JSON.stringify({ status, position }),
    });
  },

  getDashboard(refresh = false): Promise<DashboardSummary> {
    const qs = refresh ? "?refresh=true" : "";
    return request<DashboardSummary>(`/api/dashboard${qs}`);
  },

  listNotifications(
    status: "all" | "unread" | "read" = "all"
  ): Promise<NotificationListResponse> {
    const params = new URLSearchParams({
      status,
      limit: "100",
    });
    return request<NotificationListResponse>(`/api/notifications?${params.toString()}`);
  },

  getUnreadCount(): Promise<{ unread_count: number }> {
    return request<{ unread_count: number }>("/api/notifications/unread-count");
  },

  markNotificationRead(id: string): Promise<NotificationItem> {
    return request<NotificationItem>(
      `/api/notifications/${encodeURIComponent(id)}/read`,
      { method: "PATCH" }
    );
  },

  markNotificationUnread(id: string): Promise<NotificationItem> {
    return request<NotificationItem>(
      `/api/notifications/${encodeURIComponent(id)}/unread`,
      { method: "PATCH" }
    );
  },

  markAllNotificationsRead(): Promise<{ unread_count: number }> {
    return request<{ unread_count: number }>("/api/notifications/read-all", {
      method: "POST",
    });
  },

  listProjectAttachments(projectId: string): Promise<AttachmentListResponse> {
    return request<AttachmentListResponse>(
      `/api/projects/${encodeURIComponent(projectId)}/attachments`
    );
  },

  async uploadProjectAttachment(projectId: string, file: File): Promise<Attachment> {
    const form = new FormData();
    form.append("file", file);
    return request<Attachment>(
      `/api/projects/${encodeURIComponent(projectId)}/attachments`,
      { method: "POST", body: form }
    );
  },

  listTaskAttachments(taskId: string): Promise<AttachmentListResponse> {
    return request<AttachmentListResponse>(
      `/api/tasks/${encodeURIComponent(taskId)}/attachments`
    );
  },

  async uploadTaskAttachment(taskId: string, file: File): Promise<Attachment> {
    const form = new FormData();
    form.append("file", file);
    return request<Attachment>(
      `/api/tasks/${encodeURIComponent(taskId)}/attachments`,
      { method: "POST", body: form }
    );
  },

  listIssueAttachments(issueId: string): Promise<AttachmentListResponse> {
    return request<AttachmentListResponse>(
      `/api/issues/${encodeURIComponent(issueId)}/attachments`
    );
  },

  async uploadIssueAttachment(issueId: string, file: File): Promise<Attachment> {
    const form = new FormData();
    form.append("file", file);
    return request<Attachment>(
      `/api/issues/${encodeURIComponent(issueId)}/attachments`,
      { method: "POST", body: form }
    );
  },

  async uploadAvatar(file: File): Promise<EmployeePublic> {
    const form = new FormData();
    form.append("file", file);
    return request<EmployeePublic>("/api/users/me/avatar", {
      method: "POST",
      body: form,
    });
  },

  deleteAvatar(): Promise<EmployeePublic> {
    return request<EmployeePublic>("/api/users/me/avatar", {
      method: "DELETE",
    });
  },

  async fetchAttachmentBlob(attachmentId: string, inline = false): Promise<Blob> {
    const headers = new Headers();
    const token = getStoredToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);
    const response = await fetch(
      `${API_BASE}/api/attachments/${encodeURIComponent(attachmentId)}/download${inline ? "?inline=true" : ""}`,
      { headers, cache: "no-store" }
    );
    if (!response.ok) {
      throw new ApiError(`Download failed (${response.status})`, response.status);
    }
    return response.blob();
  },

  deleteAttachment(attachmentId: string): Promise<void> {
    return request<void>(`/api/attachments/${encodeURIComponent(attachmentId)}`, {
      method: "DELETE",
    });
  },

  listIssues(
    projectId: string,
    filters: {
      status?: IssueStatus | "";
      severity?: IssueSeverity | "";
      assignee_id?: string;
      q?: string;
      sort_by?: IssueSortBy;
      sort_dir?: SortDir;
    } = {}
  ): Promise<IssueListResponse> {
    const params = new URLSearchParams();
    if (filters.status) params.set("status", filters.status);
    if (filters.severity) params.set("severity", filters.severity);
    if (filters.assignee_id) params.set("assignee_id", filters.assignee_id);
    if (filters.q && filters.q.trim()) params.set("q", filters.q.trim());
    if (filters.sort_by) params.set("sort_by", filters.sort_by);
    if (filters.sort_dir) params.set("sort_dir", filters.sort_dir);
    params.set("limit", "200");
    return request<IssueListResponse>(
      `/api/projects/${encodeURIComponent(projectId)}/issues?${params.toString()}`
    );
  },

  createIssue(
    projectId: string,
    payload: {
      title: string;
      description?: string | null;
      task_id?: string | null;
      assignee_id?: string | null;
      severity?: IssueSeverity;
    }
  ): Promise<Issue> {
    return request<Issue>(
      `/api/projects/${encodeURIComponent(projectId)}/issues`,
      { method: "POST", body: JSON.stringify(payload) }
    );
  },

  updateIssue(
    issueId: string,
    payload: {
      title?: string;
      description?: string | null;
      task_id?: string | null;
      assignee_id?: string | null;
      severity?: IssueSeverity;
      status?: IssueStatus;
    }
  ): Promise<Issue> {
    return request<Issue>(`/api/issues/${encodeURIComponent(issueId)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  reopenIssue(issueId: string): Promise<Issue> {
    return request<Issue>(`/api/issues/${encodeURIComponent(issueId)}/reopen`, {
      method: "POST",
    });
  },

  deleteIssue(issueId: string): Promise<void> {
    return request<void>(`/api/issues/${encodeURIComponent(issueId)}`, {
      method: "DELETE",
    });
  },

  listIssueComments(issueId: string): Promise<IssueComment[]> {
    return request<IssueComment[]>(
      `/api/issues/${encodeURIComponent(issueId)}/comments`
    );
  },

  addIssueComment(issueId: string, body: string): Promise<IssueComment> {
    return request<IssueComment>(
      `/api/issues/${encodeURIComponent(issueId)}/comments`,
      { method: "POST", body: JSON.stringify({ body }) }
    );
  },

  listIssueActivity(issueId: string): Promise<IssueActivity[]> {
    return request<IssueActivity[]>(
      `/api/issues/${encodeURIComponent(issueId)}/activity`
    );
  },

  listLogs(filters: {
    project_id?: string;
    action?: string;
    q?: string;
    limit?: number;
    offset?: number;
  } = {}): Promise<ActivityLogListResponse> {
    const params = new URLSearchParams();
    if (filters.project_id) params.set("project_id", filters.project_id);
    if (filters.action) params.set("action", filters.action);
    if (filters.q && filters.q.trim()) params.set("q", filters.q.trim());
    params.set("limit", String(filters.limit ?? 50));
    params.set("offset", String(filters.offset ?? 0));
    return request<ActivityLogListResponse>(`/api/logs?${params.toString()}`);
  },

  cleanupLogs(olderThanDays?: number): Promise<{ deleted_count: number; older_than_days: number }> {
    const qs = olderThanDays ? `?older_than_days=${olderThanDays}` : "";
    return request<{ deleted_count: number; older_than_days: number }>(
      `/api/logs/cleanup${qs}`,
      { method: "POST" }
    );
  },
};
