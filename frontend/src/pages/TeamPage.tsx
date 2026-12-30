import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  Check,
  Copy,
  Search,
  UserCheck,
  UserPlus,
  UserX,
} from "lucide-react";
import { AppShell } from "../components/AppShell";
import { Modal } from "../components/Modal";
import { Avatar, RoleBadge } from "../components/StatusBadge";
import { ApiError, api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useSyncHandler } from "../lib/sync";
import type { EmployeeOnboardResponse, EmployeePublic, UserRole } from "../lib/types";

const inputCls =
  "w-full rounded-md border border-zinc-300 bg-zinc-50/60 px-3 py-2 text-sm text-zinc-950 dark:border-zinc-700 dark:bg-[#09090b] dark:text-zinc-100";
const labelCls =
  "mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400";

export function TeamPage() {
  const { user: currentUser, isAdmin } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [employees, setEmployees] = useState<EmployeePublic[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const [onboardOpen, setOnboardOpen] = useState(false);

  useEffect(() => {
    if (isAdmin && searchParams.get("new") === "1") {
      setOnboardOpen(true);
      searchParams.delete("new");
      setSearchParams(searchParams, { replace: true });
    }
  }, [isAdmin, searchParams, setSearchParams]);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<UserRole>("member");
  const [jobTitle, setJobTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [onboardResult, setOnboardResult] =
    useState<EmployeeOnboardResponse | null>(null);
  const [copied, setCopied] = useState(false);

  const loadTeam = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const resp = await api.listUsers(true);
      setEmployees(resp.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load team.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTeam();
  }, [loadTeam]);

  useSyncHandler(loadTeam);

  const handleOnboard = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const result = await api.onboardEmployee({
        email: email.trim(),
        name: name.trim(),
        role,
        job_title: jobTitle.trim() || null,
      });
      setOnboardResult(result);
      setEmail("");
      setName("");
      setRole("member");
      setJobTitle("");
      await loadTeam();
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : "Failed to onboard employee."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (emp: EmployeePublic) => {
    setError(null);
    setBusyId(emp.id);
    try {
      await api.updateEmployeeStatus(emp.id, !emp.is_active);
      await loadTeam();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to update user status."
      );
    } finally {
      setBusyId(null);
    }
  };

  const copyTempPassword = async (password: string) => {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const visibleEmployees = employees.filter((emp) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      emp.name.toLowerCase().includes(q) ||
      emp.email.toLowerCase().includes(q) ||
      (emp.job_title || "").toLowerCase().includes(q)
    );
  });

  return (
    <AppShell>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 pb-5 dark:border-zinc-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            Team
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            {employees.filter((e) => e.is_active).length} active · {employees.length} total seats
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter team..."
              className="w-48 rounded-md border border-zinc-200 bg-white py-1.5 pl-8 pr-2.5 text-xs text-zinc-900 placeholder:text-zinc-400 dark:border-zinc-800 dark:bg-[#111114] dark:text-zinc-100 dark:placeholder:text-zinc-600"
            />
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setOnboardResult(null);
                setOnboardOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-md bg-zinc-950 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-emerald-500 dark:text-zinc-950 dark:hover:bg-emerald-400"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Onboard
            </button>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-5 flex items-center gap-2 rounded-md border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="overflow-hidden rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#111114]">
        {loading ? (
          <div className="py-12 text-center font-mono text-xs text-zinc-500">
            loading directory...
          </div>
        ) : visibleEmployees.length === 0 ? (
          <div className="py-12 text-center text-xs text-zinc-500">
            No employees match your search.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 bg-zinc-50 font-mono text-[10px] uppercase tracking-wider text-zinc-500 dark:border-zinc-800 dark:bg-[#16161b]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Employee</th>
                  <th className="px-3 py-2.5 font-medium">Title</th>
                  <th className="px-3 py-2.5 font-medium">Role</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  {isAdmin && (
                    <th className="px-4 py-2.5 text-right font-medium">Action</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                {visibleEmployees.map((emp) => (
                  <tr
                    key={emp.id}
                    className="transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-900/60"
                  >
                    <td className="px-4 py-3">
                      <Link
                        to={`/team/${emp.id}`}
                        className="flex items-center gap-3"
                      >
                        <Avatar name={emp.name} url={emp.avatar_url} size="sm" />
                        <div className="min-w-0">
                          <p className="text-[13px] font-medium text-zinc-950 hover:text-emerald-600 dark:text-zinc-100 dark:hover:text-emerald-400">
                            {emp.name}
                          </p>
                          <p className="truncate font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
                            {emp.email}
                          </p>
                        </div>
                      </Link>
                    </td>
                    <td className="px-3 py-3 text-zinc-600 dark:text-zinc-400">
                      {emp.job_title || "—"}
                    </td>
                    <td className="px-3 py-3">
                      <RoleBadge role={emp.role} />
                    </td>
                    <td className="px-3 py-3">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[11px]">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            emp.is_active ? "bg-emerald-500" : "bg-rose-500"
                          }`}
                        />
                        <span
                          className={
                            emp.is_active
                              ? "text-zinc-700 dark:text-zinc-300"
                              : "text-rose-600 dark:text-rose-400"
                          }
                        >
                          {emp.is_active ? "active" : "inactive"}
                        </span>
                      </span>
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-right">
                        {currentUser?.id !== emp.id ? (
                          <button
                            type="button"
                            disabled={busyId === emp.id}
                            onClick={() => void handleToggleStatus(emp)}
                            className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors disabled:opacity-60 ${
                              emp.is_active
                                ? "border-rose-200 text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-400 dark:hover:bg-rose-500/10"
                                : "border-emerald-200 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500/30 dark:text-emerald-400 dark:hover:bg-emerald-500/10"
                            }`}
                          >
                            {emp.is_active ? (
                              <>
                                <UserX className="h-3 w-3" />
                                Deactivate
                              </>
                            ) : (
                              <>
                                <UserCheck className="h-3 w-3" />
                                Restore
                              </>
                            )}
                          </button>
                        ) : (
                          <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-600">
                            you
                          </span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={onboardOpen}
        onClose={() => {
          setOnboardOpen(false);
          setOnboardResult(null);
        }}
        title={onboardResult ? "Account created" : "Onboard employee"}
      >
        {onboardResult ? (
          <div className="space-y-4">
            <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
              <p className="font-semibold">
                {onboardResult.employee.name} ({onboardResult.employee.email})
              </p>
              <p className="mt-1">
                {onboardResult.email_queued
                  ? "Welcome email with login credentials has been queued."
                  : "SMTP is disabled. Share this one-time temporary password securely:"}
              </p>
            </div>

            {onboardResult.temporary_password && (
              <div className="flex items-center justify-between gap-3 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 dark:border-zinc-700 dark:bg-[#09090b]">
                <code className="font-mono text-sm font-semibold text-zinc-950 dark:text-zinc-100">
                  {onboardResult.temporary_password}
                </code>
                <button
                  type="button"
                  onClick={() =>
                    void copyTempPassword(onboardResult.temporary_password!)
                  }
                  className="inline-flex items-center gap-1 rounded border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-500" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      Copy
                    </>
                  )}
                </button>
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => {
                  setOnboardOpen(false);
                  setOnboardResult(null);
                }}
                className="rounded-md bg-zinc-950 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-emerald-500 dark:text-zinc-950"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleOnboard} className="space-y-4">
            {formError && (
              <div className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                {formError}
              </div>
            )}
            <div>
              <label className={labelCls}>Full name</label>
              <input
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Priya Sharma"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Work email</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="priya@company.com"
                className={inputCls}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={labelCls}>Role</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className={inputCls}
                >
                  <option value="member">Member</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div>
                <label className={labelCls}>Job title</label>
                <input
                  maxLength={120}
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder="Engineer"
                  className={inputCls}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setOnboardOpen(false)}
                className="rounded-md border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-md bg-zinc-950 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-60 dark:bg-emerald-500 dark:text-zinc-950 dark:hover:bg-emerald-400"
              >
                {saving ? "Creating..." : "Create account"}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </AppShell>
  );
}
