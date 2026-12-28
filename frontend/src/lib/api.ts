import type {
  DashboardSummary,
  EmployeeDetail,
  EmployeeListResponse,
  EmployeeOnboardResponse,
  EmployeePublic,
  Project,
  ProjectListResponse,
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
  if (options.body && !headers.has("Content-Type")) {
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

  listProjects(limit = 50, offset = 0): Promise<ProjectListResponse> {
    const params = new URLSearchParams({
      limit: String(limit),
      offset: String(offset),
    });
    return request<ProjectListResponse>(`/api/projects?${params.toString()}`);
  },

  getProject(id: string): Promise<Project> {
    return request<Project>(`/api/projects/${encodeURIComponent(id)}`);
  },

  createProject(payload: {
    name: string;
    description?: string | null;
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

  getDashboard(): Promise<DashboardSummary> {
    return request<DashboardSummary>("/api/dashboard");
  },
};
