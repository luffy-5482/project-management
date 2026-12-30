export function BrandLogo({
  size = "sm",
  showWordmark = false,
}: {
  size?: "sm" | "md" | "lg";
  showWordmark?: boolean;
}) {
  const iconSize =
    size === "lg" ? "h-11 w-11" : size === "md" ? "h-8 w-8" : "h-6 w-6";
  const textSize =
    size === "lg" ? "text-lg" : size === "md" ? "text-sm" : "text-xs";

  return (
    <span className="inline-flex items-center gap-2.5">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 64 64"
        fill="none"
        className={`${iconSize} shrink-0`}
        aria-hidden="true"
      >
        <rect width="64" height="64" rx="14" fill="#09090b" />
        <rect
          x="1.5"
          y="1.5"
          width="61"
          height="61"
          rx="12.5"
          stroke="#10b981"
          strokeOpacity="0.55"
          strokeWidth="2.5"
        />
        <rect x="14" y="16" width="10" height="32" rx="3" fill="#fafafa" />
        <rect x="27" y="16" width="10" height="22" rx="3" fill="#10b981" />
        <rect
          x="40"
          y="16"
          width="10"
          height="14"
          rx="3"
          fill="#34d399"
          fillOpacity="0.8"
        />
        <circle cx="45" cy="43" r="5" fill="#10b981" />
      </svg>
      {showWordmark && (
        <span
          className={`font-mono ${textSize} font-semibold tracking-tight text-zinc-950 dark:text-zinc-100`}
        >
          PROJECT<span className="text-emerald-600 dark:text-emerald-400">FLOW</span>
        </span>
      )}
    </span>
  );
}
