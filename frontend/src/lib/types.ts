export type UserRole = "admin" | "member";
export type TaskStatus = "todo" | "in_progress" | "in_review" | "completed";
export type TaskPriority = "low" | "medium" | "high" | "critical";
export type TaskSortBy = "created_at" | "priority";
export type SortDir = "asc" | "desc";

export interface EmployeeSummary {
  id: string;
  name: string;
  email: string;
  job_title: string | null;
  avatar_url: string | null;
  role: UserRole;
  is_active: boolean;
}

export interface EmployeePublic {
  id: string;
  email: string;
  role: UserRole;
  name: string;
  job_title: string | null;
  bio: string | null;
  avatar_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface EmployeeTaskSummary {
  total_assigned: number;
  todo: number;
  in_progress: number;
  in_review: number;
  completed: number;
}

export interface EmployeeAssignedTask {
  id: string;
  project_id: string;
  project_name: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  updated_at: string;
}

export interface EmployeeDetail extends EmployeePublic {
  task_summary: EmployeeTaskSummary;
  assigned_tasks: EmployeeAssignedTask[];
}

export interface EmployeeListResponse {
  items: EmployeePublic[];
  total: number;
}

export interface EmployeeOnboardResponse {
  employee: EmployeePublic;
  email_queued: boolean;
  temporary_password: string | null;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: EmployeePublic;
}

export interface Project {
  id: string;
  name: string;
  description: string | null;
  created_by: string;
  creator_name: string;
  total_tasks: number;
  completed_tasks: number;
  completion_percentage: number;
  created_at: string;
  updated_at: string;
}

export interface ProjectListResponse {
  items: Project[];
  total: number;
}

export interface Task {
  id: string;
  project_id: string;
  project_name: string;
  assignee_id: string | null;
  assignee: EmployeeSummary | null;
  created_by: string;
  creator: EmployeeSummary;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  created_at: string;
  updated_at: string;
}

export interface TaskListResponse {
  items: Task[];
  total: number;
}

export interface StatusCounts {
  todo: number;
  in_progress: number;
  in_review: number;
  completed: number;
}

export interface EmployeeDistributionItem {
  id: string;
  name: string;
  email: string;
  job_title: string | null;
  avatar_url: string | null;
  is_active: boolean;
  assigned_tasks: number;
  completed_tasks: number;
}

export interface ProjectProgressItem {
  id: string;
  name: string;
  total_tasks: number;
  completed_tasks: number;
  completion_percentage: number;
}

export interface ActivityChartPoint {
  date: string;
  count: number;
}

export interface RecentActivityItem {
  id: number;
  actor_id: string;
  actor_name: string;
  project_id: string | null;
  project_name: string | null;
  task_id: string | null;
  task_title: string | null;
  action: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface DashboardSummary {
  total_projects: number;
  total_employees: number;
  total_tasks: number;
  status_counts: StatusCounts;
  employee_distribution: EmployeeDistributionItem[];
  project_progress: ProjectProgressItem[];
  activity_chart: ActivityChartPoint[];
  recent_activity: RecentActivityItem[];
}
