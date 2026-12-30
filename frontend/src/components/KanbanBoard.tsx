import { useState, type DragEvent } from "react";
import { Lock } from "lucide-react";
import type { EmployeeSummary, Task, TaskPriority, TaskStatus } from "../lib/types";
import { Avatar, PriorityBadge } from "./StatusBadge";

const COLUMNS: { status: TaskStatus; label: string; dot: string }[] = [
  { status: "todo", label: "To Do", dot: "bg-zinc-400" },
  { status: "in_progress", label: "In Progress", dot: "bg-cyan-500" },
  { status: "in_review", label: "Review", dot: "bg-amber-500" },
  { status: "completed", label: "Completed", dot: "bg-emerald-500" },
];

export function KanbanBoard({
  tasks,
  employees,
  readOnly,
  canMoveTask,
  onSelectTask,
  onMoveTask,
}: {
  tasks: Task[];
  employees: EmployeeSummary[];
  readOnly: boolean;
  canMoveTask: (task: Task) => boolean;
  onSelectTask: (task: Task) => void;
  onMoveTask: (taskId: string, status: TaskStatus, position: number) => Promise<void>;
}) {
  const [assigneeFilter, setAssigneeFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | "">("");
  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<TaskStatus | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);

  const filtered = tasks.filter((t) => {
    if (assigneeFilter && t.assignee_id !== assigneeFilter) return false;
    if (priorityFilter && t.priority !== priorityFilter) return false;
    return true;
  });

  const handleDragStart = (e: DragEvent, task: Task) => {
    if (readOnly || !canMoveTask(task)) {
      e.preventDefault();
      return;
    }
    setDragTaskId(task.id);
    setMoveError(null);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", task.id);
  };

  const handleDrop = async (e: DragEvent, targetStatus: TaskStatus, targetPosition: number) => {
    e.preventDefault();
    setDragOverCol(null);
    const id = e.dataTransfer.getData("text/plain") || dragTaskId;
    setDragTaskId(null);
    if (!id || readOnly) return;
    const task = tasks.find((t) => t.id === id);
    if (!task || !canMoveTask(task)) return;

    try {
      setMoveError(null);
      await onMoveTask(id, targetStatus, targetPosition);
    } catch (err) {
      setMoveError(err instanceof Error ? err.message : "Failed to move task.");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={assigneeFilter}
          onChange={(e) => setAssigneeFilter(e.target.value)}
          aria-label="Filter board by assignee"
          className="rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-300"
        >
          <option value="">All assignees</option>
          {employees.map((emp) => (
            <option key={emp.id} value={emp.id}>
              {emp.name}
            </option>
          ))}
        </select>
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value as TaskPriority | "")}
          aria-label="Filter board by priority"
          className="rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-300"
        >
          <option value="">All priorities</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <span className="ml-auto font-mono text-[10px] uppercase tracking-wider text-zinc-400">
          {readOnly ? "read-only (archived)" : "drag cards between columns"}
        </span>
      </div>

      {moveError && (
        <div className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          {moveError}
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map(({ status, label, dot }) => {
          const columnTasks = filtered
            .filter((t) => t.status === status)
            .sort((a, b) => a.position - b.position);
          const isOver = dragOverCol === status;

          return (
            <div
              key={status}
              onDragOver={(e) => {
                if (readOnly) return;
                e.preventDefault();
                setDragOverCol(status);
              }}
              onDragLeave={() => {
                if (dragOverCol === status) setDragOverCol(null);
              }}
              onDrop={(e) => void handleDrop(e, status, columnTasks.length)}
              className={`flex min-h-[260px] flex-col rounded-lg border transition-colors ${
                isOver
                  ? "border-emerald-500 bg-emerald-50/40 dark:border-emerald-500/60 dark:bg-emerald-500/5"
                  : "border-zinc-200 bg-zinc-100/50 dark:border-zinc-800 dark:bg-[#0e0e11]"
              }`}
            >
              <div className="flex items-center justify-between border-b border-zinc-200 px-3 py-2 dark:border-zinc-800">
                <span className="inline-flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                  <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
                  {label}
                </span>
                <span className="font-mono text-[11px] tabular-nums text-zinc-400">
                  {columnTasks.length}
                </span>
              </div>

              <div className="flex-1 space-y-2 p-2">
                {columnTasks.length === 0 ? (
                  <p className="py-6 text-center font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-600">
                    drop here
                  </p>
                ) : (
                  columnTasks.map((task, idx) => {
                    const editable = !readOnly && canMoveTask(task);
                    return (
                      <div
                        key={task.id}
                        draggable={editable}
                        onDragStart={(e) => handleDragStart(e, task)}
                        onDragEnd={() => {
                          setDragTaskId(null);
                          setDragOverCol(null);
                        }}
                        onDragOver={(e) => {
                          if (!readOnly) e.preventDefault();
                        }}
                        onDrop={(e) => {
                          e.stopPropagation();
                          void handleDrop(e, status, idx);
                        }}
                        onClick={() => onSelectTask(task)}
                        className={`rounded-md border border-zinc-200 bg-white p-3 transition-all dark:border-zinc-800 dark:bg-[#111114] ${
                          editable
                            ? "cursor-grab hover:border-zinc-300 active:cursor-grabbing dark:hover:border-zinc-700"
                            : "cursor-pointer opacity-90"
                        } ${dragTaskId === task.id ? "opacity-40" : ""}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-[13px] font-medium leading-snug text-zinc-950 dark:text-zinc-100">
                            {task.title}
                          </p>
                          {!editable && (
                            <Lock
                              className="mt-0.5 h-3 w-3 shrink-0 text-zinc-400"
                              aria-label="Read-only"
                            />
                          )}
                        </div>
                        <div className="mt-3 flex items-center justify-between gap-2">
                          <PriorityBadge priority={task.priority} />
                          {task.assignee ? (
                            <Avatar
                              name={task.assignee.name}
                              url={task.assignee.avatar_url}
                              size="xs"
                            />
                          ) : (
                            <span className="font-mono text-[10px] text-zinc-400">
                              —
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
