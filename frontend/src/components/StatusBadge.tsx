import { useEffect, useState } from "react";
import { resolveAssetUrl } from "../lib/api";
import { getInitials, isSafeHttpUrl, priorityLabel, statusLabel } from "../lib/format";
import type { TaskPriority, TaskStatus, UserRole } from "../lib/types";

const STATUS_DOT: Record<TaskStatus, string> = {
  todo: "bg-zinc-400 dark:bg-zinc-500",
  in_progress: "bg-cyan-500",
  in_review: "bg-amber-500",
  completed: "bg-emerald-500",
};

const STATUS_STYLES: Record<TaskStatus, string> = {
  todo: "border-zinc-200 bg-zinc-100/80 text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300",
  in_progress:
    "border-cyan-200/80 bg-cyan-50 text-cyan-800 dark:border-cyan-500/25 dark:bg-cyan-500/10 dark:text-cyan-300",
  in_review:
    "border-amber-200/80 bg-amber-50 text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300",
  completed:
    "border-emerald-200/80 bg-emerald-50 text-emerald-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-300",
};

const PRIORITY_DOT: Record<TaskPriority, string> = {
  low: "bg-zinc-400",
  medium: "bg-sky-500",
  high: "bg-orange-500",
  critical: "bg-rose-500",
};

const PRIORITY_TEXT: Record<TaskPriority, string> = {
  low: "text-zinc-600 dark:text-zinc-400",
  medium: "text-sky-700 dark:text-sky-400",
  high: "text-orange-700 dark:text-orange-400",
  critical: "text-rose-700 dark:text-rose-400",
};

export function StatusBadge({ status }: { status: TaskStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-medium leading-4 ${STATUS_STYLES[status]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[status]}`} />
      {statusLabel(status)}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: TaskPriority }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-wider ${PRIORITY_TEXT[priority]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-sm ${PRIORITY_DOT[priority]}`} />
      {priorityLabel(priority)}
    </span>
  );
}

export function RoleBadge({ role }: { role: UserRole }) {
  const classes =
    role === "admin"
      ? "border-emerald-300/70 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
      : "border-zinc-200 bg-zinc-100 text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400";
  return (
    <span
      className={`inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-widest ${classes}`}
    >
      {role}
    </span>
  );
}

export function Avatar({
  name,
  url,
  size = "md",
}: {
  name: string;
  url?: string | null;
  size?: "xs" | "sm" | "md" | "lg";
}) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [url]);
  const sizeClass =
    size === "xs"
      ? "h-5 w-5 text-[9px]"
      : size === "sm"
        ? "h-6 w-6 text-[10px]"
        : size === "lg"
          ? "h-14 w-14 text-lg"
          : "h-8 w-8 text-[11px]";

  const resolvedUrl = resolveAssetUrl(url);

  if (url && isSafeHttpUrl(url) && resolvedUrl && !imgError) {
    return (
      <img
        src={resolvedUrl}
        alt={name}
        onError={() => setImgError(true)}
        className={`${sizeClass} shrink-0 rounded-full border border-zinc-200 object-cover dark:border-zinc-700`}
      />
    );
  }

  return (
    <span
      className={`${sizeClass} inline-flex shrink-0 items-center justify-center rounded-full border border-zinc-300/80 bg-zinc-100 font-mono font-semibold text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200`}
      aria-label={name}
    >
      {getInitials(name)}
    </span>
  );
}
