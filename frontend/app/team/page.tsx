"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Check,
  Copy,
  Search,
  UserCheck,
  UserPlus,
  UserX,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { Modal } from "@/components/Modal";
import { Avatar, RoleBadge } from "@/components/StatusBadge";
import { ApiError, api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { EmployeeOnboardResponse, EmployeePublic, UserRole } from "@/lib/types";

export default function TeamPage() {
  const { user: currentUser, isAdmin } = useAuth();
  const [employees, setEmployees] = useState<EmployeePublic[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  // Onboarding modal
  const [onboardOpen, setOnboardOpen] = useState(false);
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

  const handleOnboard = async (e: React.FormEvent) => {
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
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Team
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Organization directory, member roles, and task workload profiles.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setOnboardResult(null);
              setOnboardOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <UserPlus className="h-4 w-4" />
            Onboard employee
          </button>
        )}
      </div>

      <div className="mb-6 max-w-sm">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, email, or title..."
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400"
          />
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-6 flex items-center gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Loading team directory...
          </div>
        ) : visibleEmployees.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">
            No employees match your search.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3">Employee</th>
                  <th className="px-4 py-3">Title</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  {isAdmin && <th className="px-5 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleEmployees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3.5">
                      <Link
                        href={`/team/${emp.id}`}
                        className="flex items-center gap-3"
                      >
                        <Avatar name={emp.name} url={emp.avatar_url} size="md" />
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 hover:text-indigo-700">
                            {emp.name}
                          </p>
                          <p className="truncate text-xs text-slate-500">
                            {emp.email}
                          </p>
                        </div>
                      </Link>
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">
                      {emp.job_title || "—"}
                    </td>
                    <td className="px-4 py-3.5">
                      <RoleBadge role={emp.role} />
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${
                          emp.is_active
                            ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
                            : "bg-rose-50 text-rose-700 ring-rose-200"
                        }`}
                      >
                        {emp.is_active ? "Active" : "Deactivated"}
                      </span>
                    </td>
                    {isAdmin && (
                      <td className="px-5 py-3.5 text-right">
                        {currentUser?.id !== emp.id ? (
                          <button
                            type="button"
                            disabled={busyId === emp.id}
                            onClick={() => void handleToggleStatus(emp)}
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium disabled:opacity-60 ${
                              emp.is_active
                                ? "border-rose-200 text-rose-600 hover:bg-rose-50"
                                : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                            }`}
                          >
                            {emp.is_active ? (
                              <>
                                <UserX className="h-3.5 w-3.5" />
                                Deactivate
                              </>
                            ) : (
                              <>
                                <UserCheck className="h-3.5 w-3.5" />
                                Reactivate
                              </>
                            )}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">You</span>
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

      {/* Onboard modal */}
      <Modal
        open={onboardOpen}
        onClose={() => {
          setOnboardOpen(false);
          setOnboardResult(null);
        }}
        title={onboardResult ? "Employee onboarded" : "Onboard employee"}
        description={
          onboardResult
            ? "Account created successfully."
            : "Create an employee account and send welcome credentials."
        }
      >
        {onboardResult ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
              <p className="font-semibold">
                {onboardResult.employee.name} ({onboardResult.employee.email})
              </p>
              <p className="mt-1">
                {onboardResult.email_queued
                  ? "A welcome email with temporary login credentials has been queued."
                  : "SMTP is disabled in this environment. Share the temporary password below securely:"}
              </p>
            </div>

            {onboardResult.temporary_password && (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                <code className="text-sm font-semibold text-slate-900">
                  {onboardResult.temporary_password}
                </code>
                <button
                  type="button"
                  onClick={() =>
                    void copyTempPassword(onboardResult.temporary_password!)
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy
                    </>
                  )}
                </button>
              </div>
            )}

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => {
                  setOnboardOpen(false);
                  setOnboardResult(null);
                }}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleOnboard} className="space-y-4">
            {formError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                {formError}
              </div>
            )}
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Full name
              </label>
              <input
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Priya Sharma"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Work email
              </label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="priya@company.com"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Role
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="member">Member</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  Job title
                </label>
                <input
                  maxLength={120}
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder="e.g. Frontend Engineer"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setOnboardOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {saving ? "Onboarding..." : "Create account"}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </AppShell>
  );
}
