export function ProgressBar({
  percentage,
  size = "md",
}: {
  percentage: number;
  size?: "xs" | "sm" | "md";
}) {
  const clamped = Math.max(0, Math.min(100, percentage));
  const barColor =
    clamped >= 100
      ? "bg-emerald-500"
      : clamped >= 50
        ? "bg-emerald-600 dark:bg-emerald-500"
        : "bg-zinc-800 dark:bg-zinc-300";
  const heightClass =
    size === "xs" ? "h-1" : size === "sm" ? "h-1.5" : "h-2";

  return (
    <div
      className={`w-full overflow-hidden rounded-sm bg-zinc-200/80 dark:bg-zinc-800 ${heightClass}`}
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={`${heightClass} ${barColor} transition-all duration-300`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
