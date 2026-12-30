import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatChartDay } from "../lib/format";
import { useTheme } from "../lib/theme";
import type { ActivityChartPoint, StatusCounts } from "../lib/types";

export function ActivityAreaChart({ data }: { data: ActivityChartPoint[] }) {
  const { isDark } = useTheme();
  const formatted = data.map((point) => ({
    ...point,
    label: formatChartDay(point.date),
  }));

  const gridColor = isDark ? "#27272a" : "#e4e4e7";
  const tickColor = isDark ? "#71717a" : "#71717a";
  const strokeColor = isDark ? "#10b981" : "#059669";

  return (
    <div className="h-52 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={formatted}
          margin={{ top: 6, right: 8, left: -24, bottom: 0 }}
        >
          <defs>
            <linearGradient id="velocityFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity={isDark ? 0.28 : 0.16} />
              <stop offset="100%" stopColor={strokeColor} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="2 3" stroke={gridColor} vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 10, fill: tickColor, fontFamily: "ui-monospace, monospace" }}
            tickLine={false}
            axisLine={{ stroke: gridColor }}
            interval="preserveStartEnd"
          />
          <YAxis
            allowDecimals={false}
            tick={{ fontSize: 10, fill: tickColor, fontFamily: "ui-monospace, monospace" }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            contentStyle={{
              borderRadius: "6px",
              border: `1px solid ${isDark ? "#27272a" : "#e4e4e7"}`,
              backgroundColor: isDark ? "#111114" : "#ffffff",
              color: isDark ? "#f4f4f5" : "#09090b",
              fontSize: "11px",
              fontFamily: "ui-monospace, monospace",
            }}
            labelStyle={{ color: isDark ? "#a1a1aa" : "#52525b" }}
          />
          <Area
            type="monotone"
            dataKey="count"
            name="events"
            stroke={strokeColor}
            strokeWidth={1.75}
            fill="url(#velocityFill)"
            activeDot={{ r: 3, fill: strokeColor, strokeWidth: 0 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function StatusBarChart({ counts }: { counts: StatusCounts }) {
  const { isDark } = useTheme();
  const chartData = [
    { name: "TODO", value: counts.todo, color: isDark ? "#71717a" : "#a1a1aa" },
    { name: "IN_PROG", value: counts.in_progress, color: "#06b6d4" },
    { name: "REVIEW", value: counts.in_review, color: "#f59e0b" },
    { name: "DONE", value: counts.completed, color: "#10b981" },
  ];

  const gridColor = isDark ? "#27272a" : "#e4e4e7";
  const tickColor = "#71717a";

  return (
    <div className="h-52 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={chartData}
          margin={{ top: 6, right: 8, left: -24, bottom: 0 }}
        >
          <CartesianGrid strokeDasharray="2 3" stroke={gridColor} vertical={false} />
          <XAxis
            dataKey="name"
            tick={{ fontSize: 10, fill: tickColor, fontFamily: "ui-monospace, monospace" }}
            tickLine={false}
            axisLine={{ stroke: gridColor }}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fontSize: 10, fill: tickColor, fontFamily: "ui-monospace, monospace" }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            cursor={{ fill: isDark ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.03)" }}
            contentStyle={{
              borderRadius: "6px",
              border: `1px solid ${isDark ? "#27272a" : "#e4e4e7"}`,
              backgroundColor: isDark ? "#111114" : "#ffffff",
              color: isDark ? "#f4f4f5" : "#09090b",
              fontSize: "11px",
              fontFamily: "ui-monospace, monospace",
            }}
          />
          <Bar dataKey="value" name="tasks" radius={[3, 3, 0, 0]} maxBarSize={42}>
            {chartData.map((entry) => (
              <Cell key={entry.name} fill={entry.color} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
