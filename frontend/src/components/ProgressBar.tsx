export function ProgressBar({
  percentage,
  size = "md",
}: {
  percentage: number;
  size?: "sm" | "md";
}) {
  const clamped = Math.max(0, Math.min(100, percentage));
  const barColor =
    clamped >= 100
      ? "bg-emerald-500"
      : clamped >= 50
        ? "bg-indigo-600"
        : "bg-indigo-500";
  const heightClass = size === "sm" ? "h-1.5" : "h-2";

  return (
    <div
      className={`w-full overflow-hidden rounded-full bg-slate-100 ${heightClass}`}
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={`${heightClass} ${barColor} rounded-full transition-all duration-300`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
