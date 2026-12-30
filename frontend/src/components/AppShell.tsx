import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  FolderKanban,
  LayoutGrid,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  ScrollText,
  Sun,
  User,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { useSync } from "../lib/sync";
import { useTheme } from "../lib/theme";
import { Avatar, RoleBadge } from "./StatusBadge";

const NAV_ITEMS = [
  { to: "/dashboard", label: "Overview", icon: LayoutGrid },
  { to: "/projects", label: "Projects", icon: FolderKanban },
  { to: "/team", label: "Team", icon: Users },
  { to: "/notifications", label: "Notifications", icon: Bell },
  { to: "/logs", label: "Logs", icon: ScrollText },
  { to: "/profile", label: "Profile", icon: User },
];

function routeTitle(pathname: string): string {
  if (pathname.startsWith("/dashboard")) return "Overview / Operations";
  if (pathname.startsWith("/projects/")) return "Projects / Detail";
  if (pathname.startsWith("/projects")) return "Projects";
  if (pathname.startsWith("/team/")) return "Team / Profile";
  if (pathname.startsWith("/team")) return "Team";
  if (pathname.startsWith("/notifications")) return "Inbox / Notifications";
  if (pathname.startsWith("/logs")) return "Audit / Logs";
  if (pathname.startsWith("/profile")) return "Account / Profile";
  return "Workspace";
}

export function AppShell({
  children,
  dense = false,
}: {
  children: ReactNode;
  dense?: boolean;
}) {
  const { user, loading, logout } = useAuth();
  const { unreadCount, syncing, lastSyncedAt, triggerSync } = useSync();
  const { isDark, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      navigate("/login", { replace: true });
    } else if (!loading && user && user.must_change_password) {
      navigate("/change-password", { replace: true });
    }
  }, [loading, user, navigate]);

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50 dark:bg-[#09090b]">
        <div className="h-5 w-5 animate-spin rounded-full border-2 border-zinc-300 border-t-emerald-500 dark:border-zinc-800 dark:border-t-emerald-400" />
      </div>
    );
  }

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white dark:bg-[#0c0c0f]">
      {/* Brand mark */}
      <div className="flex h-12 items-center gap-2.5 border-b border-zinc-200 px-4 dark:border-zinc-800/80">
        <span className="flex h-6 w-6 items-center justify-center rounded border border-zinc-900 bg-zinc-900 font-mono text-[10px] font-bold text-white dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-400">
          PF
        </span>
        <span className="font-mono text-xs font-semibold tracking-tight text-zinc-950 dark:text-zinc-100">
          PROJECTFLOW
        </span>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-0.5 px-2.5 py-3">
        <p className="mb-2 px-2 font-mono text-[10px] font-medium uppercase tracking-widest text-zinc-400 dark:text-zinc-500">
          Workspace
        </p>
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => {
          const active =
            location.pathname === to || location.pathname.startsWith(`${to}/`);
          return (
            <Link
              key={to}
              to={to}
              className={`group flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors ${
                active
                  ? "bg-zinc-900 text-white dark:bg-zinc-800/90 dark:text-zinc-50"
                  : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
              }`}
            >
              <Icon
                className={`h-3.5 w-3.5 ${
                  active
                    ? "text-emerald-400"
                    : "text-zinc-400 group-hover:text-zinc-700 dark:text-zinc-500 dark:group-hover:text-zinc-300"
                }`}
              />
              {label}
            </Link>
          );
        })}
      </nav>

      {/* Account footer */}
      <div className="border-t border-zinc-200 p-3 dark:border-zinc-800/80">
        <Link
          to="/profile"
          className="flex items-center gap-2.5 rounded-md p-1.5 transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-900"
        >
          <Avatar name={user.name} url={user.avatar_url} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-zinc-900 dark:text-zinc-100">
              {user.name}
            </p>
            <div className="mt-0.5">
              <RoleBadge role={user.role} />
            </div>
          </div>
        </Link>
        <button
          type="button"
          onClick={handleLogout}
          className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-md border border-zinc-200 bg-transparent px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-[#09090b] lg:flex">
      {/* Desktop sidebar */}
      <aside className="hidden w-56 shrink-0 border-r border-zinc-200 dark:border-zinc-800/80 lg:fixed lg:inset-y-0 lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 w-56 border-r border-zinc-200 shadow-2xl dark:border-zinc-800">
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close navigation"
              className="absolute right-2.5 top-3 rounded p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <X className="h-4 w-4" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-56">
        {/* Sleek top utility bar */}
        <header className="sticky top-0 z-20 flex h-12 items-center justify-between border-b border-zinc-200 bg-zinc-50/90 px-4 backdrop-blur-sm dark:border-zinc-800/80 dark:bg-[#09090b]/90 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
              className="rounded p-1 text-zinc-600 hover:bg-zinc-200/70 dark:text-zinc-400 dark:hover:bg-zinc-800 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
              {routeTitle(location.pathname)}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded border border-zinc-200 bg-white px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {user.role === "admin" ? "admin console" : "member view"}
            </span>
            <button
              type="button"
              onClick={() => void triggerSync()}
              disabled={syncing}
              aria-label="Sync workspace data and notifications"
              title={
                lastSyncedAt
                  ? `Sync latest updates (last synced ${lastSyncedAt.toLocaleTimeString()})`
                  : "Sync latest updates & notifications"
              }
              className="inline-flex h-7 items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 font-mono text-[10px] font-medium text-zinc-600 transition-colors hover:border-zinc-300 hover:text-zinc-950 disabled:opacity-60 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:text-zinc-100"
            >
              <RefreshCw className={`h-3 w-3 ${syncing ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">{syncing ? "SYNCING" : "SYNC"}</span>
            </button>
            <Link
              to="/notifications"
              aria-label="Notifications"
              className="relative inline-flex h-7 w-7 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-600 transition-colors hover:border-zinc-300 hover:text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:text-zinc-100"
            >
              <Bell className="h-3.5 w-3.5" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-emerald-500 px-1 font-mono text-[9px] font-bold text-zinc-950">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
              title={isDark ? "Light mode" : "Dark mode"}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-600 transition-colors hover:border-zinc-300 hover:text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:text-zinc-100"
            >
              {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
          </div>
        </header>

        <main
          className={`mx-auto w-full flex-1 ${
            dense
              ? "max-w-[1440px] px-4 py-4 sm:px-5"
              : "max-w-5xl px-4 py-8 sm:px-6"
          }`}
        >
          {children}
        </main>
      </div>
    </div>
  );
}
