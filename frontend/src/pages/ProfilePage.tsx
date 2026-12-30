import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  ArrowUpRight,
  Calendar,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  Mail,
  Shield,
  Trash2,
  User as UserIcon,
} from "lucide-react";
import { AppShell } from "../components/AppShell";
import { Avatar, PriorityBadge, RoleBadge, StatusBadge } from "../components/StatusBadge";
import { ApiError, api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatShortDate } from "../lib/format";
import type { EmployeeDetail } from "../lib/types";

const inputCls =
  "w-full rounded-md border border-zinc-300 bg-zinc-50/60 px-3 py-2 text-sm text-zinc-950 transition-colors focus:border-emerald-500 dark:border-zinc-700 dark:bg-[#09090b] dark:text-zinc-100";
const labelCls =
  "mb-1.5 block font-mono text-[10px] font-medium uppercase tracking-widest text-zinc-500 dark:text-zinc-400";

function passwordStrength(pw: string): { score: number; label: string; color: string } {
  if (!pw) return { score: 0, label: "", color: "bg-zinc-200 dark:bg-zinc-800" };
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) score++;
  if (score <= 1) return { score: 25, label: "Weak", color: "bg-rose-500" };
  if (score === 2) return { score: 50, label: "Fair", color: "bg-amber-500" };
  if (score === 3) return { score: 75, label: "Good", color: "bg-cyan-500" };
  return { score: 100, label: "Strong", color: "bg-emerald-500" };
}

export function ProfilePage() {
  const { user, setUser } = useAuth();
  const [detail, setDetail] = useState<EmployeeDetail | null>(null);

  const [name, setName] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [bio, setBio] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setName(user.name);
    setJobTitle(user.job_title || "");
    setBio(user.bio || "");
    setAvatarUrl(user.avatar_url || "");
    let active = true;
    api
      .getUser(user.id)
      .then((d) => {
        if (active) setDetail(d);
      })
      .catch(() => {
        // Non-blocking stats fetch
      });
    return () => {
      active = false;
    };
  }, [user]);

  const strength = passwordStrength(newPassword);

  const isLocalAvatar = avatarUrl.startsWith("/api/");

  const handleAvatarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setProfileMsg(null);
    setProfileErr(null);
    setAvatarUploading(true);
    try {
      const updated = await api.uploadAvatar(file);
      setUser(updated);
      setAvatarUrl(updated.avatar_url || "");
      setProfileMsg("Profile photo uploaded.");
    } catch (err) {
      setProfileErr(
        err instanceof ApiError ? err.message : "Failed to upload photo."
      );
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleAvatarRemove = async () => {
    setProfileMsg(null);
    setProfileErr(null);
    setAvatarUploading(true);
    try {
      const updated = await api.deleteAvatar();
      setUser(updated);
      setAvatarUrl("");
      setProfileMsg("Profile photo removed.");
    } catch (err) {
      setProfileErr(
        err instanceof ApiError ? err.message : "Failed to remove photo."
      );
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    setProfileErr(null);
    setSaving(true);
    try {
      const payload: {
        name: string;
        job_title: string | null;
        bio: string | null;
        avatar_url?: string | null;
      } = {
        name: name.trim(),
        job_title: jobTitle.trim() || null,
        bio: bio.trim() || null,
      };
      if (!isLocalAvatar) {
        payload.avatar_url = avatarUrl.trim() || null;
      }
      const updated = await api.updateMe(payload);
      setUser(updated);
      setProfileMsg("Profile updated.");
    } catch (err) {
      setProfileErr(
        err instanceof ApiError ? err.message : "Failed to update profile."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    setPwErr(null);
    if (newPassword !== confirmPassword) {
      setPwErr("New passwords do not match.");
      return;
    }
    setPwSaving(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPwMsg("Password updated successfully.");
    } catch (err) {
      setPwErr(
        err instanceof ApiError ? err.message : "Failed to change password."
      );
    } finally {
      setPwSaving(false);
    }
  };

  const summary = detail?.task_summary;

  return (
    <AppShell>
      {user && (
        <div className="space-y-6">
          {/* Sleek Hero Identity Card */}
          <section className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#111114]">
            <div className="h-24 bg-gradient-to-r from-zinc-900 via-zinc-800 to-emerald-950 dark:from-[#0f1714] dark:via-[#111815] dark:to-emerald-950/60" />
            <div className="px-6 pb-6">
              <div className="-mt-10 flex flex-wrap items-end justify-between gap-4">
                <div className="flex items-end gap-4">
                  <div className="relative rounded-full bg-white p-1 shadow-sm ring-1 ring-zinc-200 dark:bg-[#111114] dark:ring-zinc-800">
                    <Avatar name={name || user.name} url={avatarUrl || user.avatar_url} size="lg" />
                    <label
                      title="Upload profile photo"
                      className={`absolute -bottom-0.5 -right-0.5 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-700 shadow-sm transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 ${
                        avatarUploading ? "pointer-events-none opacity-60" : ""
                      }`}
                    >
                      <Camera className="h-3 w-3" />
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/gif,image/webp"
                        className="sr-only"
                        disabled={avatarUploading}
                        onChange={(e) => void handleAvatarUpload(e)}
                      />
                    </label>
                  </div>
                  <div className="pb-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="text-xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                        {name || user.name}
                      </h1>
                      <RoleBadge role={user.role} />
                    </div>
                    <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                      {jobTitle || user.job_title || "Team Member"}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 pb-1 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5" />
                    {user.email}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5" />
                    Joined {formatShortDate(user.created_at)}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    active
                  </span>
                </div>
              </div>

              {summary && (
                <div className="mt-6 grid grid-cols-2 divide-x divide-y divide-zinc-100 overflow-hidden rounded-lg border border-zinc-200/80 bg-zinc-50/50 dark:divide-zinc-800/80 dark:border-zinc-800 dark:bg-[#0c0c0f] sm:grid-cols-5 sm:divide-y-0">
                  {[
                    { label: "ASSIGNED", value: summary.total_assigned, accent: "text-zinc-950 dark:text-zinc-100" },
                    { label: "TODO", value: summary.todo, accent: "text-zinc-600 dark:text-zinc-300" },
                    { label: "IN_PROGRESS", value: summary.in_progress, accent: "text-cyan-600 dark:text-cyan-400" },
                    { label: "IN_REVIEW", value: summary.in_review, accent: "text-amber-600 dark:text-amber-400" },
                    { label: "COMPLETED", value: summary.completed, accent: "text-emerald-600 dark:text-emerald-400" },
                  ].map((item) => (
                    <div key={item.label} className="px-4 py-2.5">
                      <p className="font-mono text-[9px] uppercase tracking-widest text-zinc-400 dark:text-zinc-500">
                        {item.label}
                      </p>
                      <p className={`mt-0.5 font-mono text-lg font-semibold tabular-nums ${item.accent}`}>
                        {item.value}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-3">
            {/* Profile Editor */}
            <section className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-[#111114] lg:col-span-2">
              <div className="mb-5 flex items-center gap-2 border-b border-zinc-100 pb-3 dark:border-zinc-800">
                <UserIcon className="h-4 w-4 text-emerald-500" />
                <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
                  Profile Information
                </h2>
              </div>

              {profileMsg && (
                <div className="mb-4 flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  {profileMsg}
                </div>
              )}
              {profileErr && (
                <div className="mb-4 flex items-center gap-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  {profileErr}
                </div>
              )}

              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className={labelCls}>Display name</label>
                    <input
                      required
                      maxLength={120}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Job title</label>
                    <input
                      maxLength={120}
                      value={jobTitle}
                      onChange={(e) => setJobTitle(e.target.value)}
                      placeholder="Senior Engineer"
                      className={inputCls}
                    />
                  </div>
                </div>
                <div>
                  <label className={labelCls}>Profile Photo</label>
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 ${
                        avatarUploading ? "pointer-events-none opacity-60" : ""
                      }`}
                    >
                      <Camera className="h-3.5 w-3.5" />
                      {avatarUploading ? "Uploading..." : "Upload photo"}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/gif,image/webp"
                        className="sr-only"
                        disabled={avatarUploading}
                        onChange={(e) => void handleAvatarUpload(e)}
                      />
                    </label>
                    {(avatarUrl || user.avatar_url) && (
                      <button
                        type="button"
                        disabled={avatarUploading}
                        onClick={() => void handleAvatarRemove()}
                        className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-60 dark:border-rose-500/30 dark:text-rose-400 dark:hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3 w-3" />
                        Remove
                      </button>
                    )}
                    <span className="font-mono text-[10px] text-zinc-400">
                      PNG, JPEG, GIF, WebP · max 5 MB
                    </span>
                  </div>
                  {!isLocalAvatar && (
                    <input
                      type="url"
                      maxLength={2048}
                      value={avatarUrl}
                      onChange={(e) => setAvatarUrl(e.target.value)}
                      placeholder="Or paste an image URL (https://...)"
                      className={`${inputCls} mt-2`}
                    />
                  )}
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <label className={labelCls}>Bio</label>
                    <span className="font-mono text-[10px] text-zinc-400">
                      {bio.length}/2000
                    </span>
                  </div>
                  <textarea
                    rows={4}
                    maxLength={2000}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Share your role, focus areas, and timezone..."
                    className={inputCls}
                  />
                </div>
                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-md bg-zinc-950 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-60 dark:bg-emerald-500 dark:text-zinc-950 dark:hover:bg-emerald-400"
                  >
                    {saving ? "Saving..." : "Save changes"}
                  </button>
                </div>
              </form>
            </section>

            {/* Security / Password Card */}
            <section className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-[#111114]">
              <div className="mb-5 flex items-center gap-2 border-b border-zinc-100 pb-3 dark:border-zinc-800">
                <Shield className="h-4 w-4 text-emerald-500" />
                <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
                  Security
                </h2>
              </div>

              {pwMsg && (
                <div className="mb-4 flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  {pwMsg}
                </div>
              )}
              {pwErr && (
                <div className="mb-4 flex items-center gap-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  {pwErr}
                </div>
              )}

              <form onSubmit={handleChangePassword} className="space-y-3.5">
                <div>
                  <label className={labelCls}>Current password</label>
                  <div className="relative">
                    <input
                      required
                      type={showCurrent ? "text" : "password"}
                      autoComplete="current-password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className={`${inputCls} pr-9`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrent((s) => !s)}
                      className="absolute right-2.5 top-2.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                      aria-label="Toggle password"
                    >
                      {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className={labelCls}>New password</label>
                  <div className="relative">
                    <input
                      required
                      minLength={8}
                      maxLength={72}
                      type={showNew ? "text" : "password"}
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className={`${inputCls} pr-9`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowNew((s) => !s)}
                      className="absolute right-2.5 top-2.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                      aria-label="Toggle new password"
                    >
                      {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {newPassword && (
                    <div className="mt-2 space-y-1">
                      <div className="h-1 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                        <div
                          className={`h-full transition-all duration-200 ${strength.color}`}
                          style={{ width: `${strength.score}%` }}
                        />
                      </div>
                      <p className="font-mono text-[10px] text-zinc-500">
                        {strength.label}
                      </p>
                    </div>
                  )}
                </div>
                <div>
                  <label className={labelCls}>Confirm password</label>
                  <input
                    required
                    minLength={8}
                    maxLength={72}
                    type={showNew ? "text" : "password"}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <button
                  type="submit"
                  disabled={pwSaving}
                  className="w-full rounded-md border border-zinc-900 bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-800 dark:hover:bg-zinc-700"
                >
                  {pwSaving ? "Updating..." : "Update password"}
                </button>
              </form>
            </section>
          </div>

          {/* Assigned Tasks Preview */}
          {detail && detail.assigned_tasks.length > 0 && (
            <section className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#111114]">
              <div className="flex items-center justify-between border-b border-zinc-200 bg-zinc-50 px-5 py-2.5 dark:border-zinc-800 dark:bg-[#16161b]">
                <h2 className="font-mono text-[11px] font-medium uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                  My Recent Assigned Tasks
                </h2>
                <Link
                  to="/projects"
                  className="inline-flex items-center gap-0.5 font-mono text-[10px] uppercase tracking-wider text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100"
                >
                  projects <ArrowUpRight className="h-3 w-3" />
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                    {detail.assigned_tasks.slice(0, 6).map((t) => (
                      <tr
                        key={t.id}
                        className="hover:bg-zinc-50 dark:hover:bg-zinc-900/60"
                      >
                        <td className="px-5 py-2.5 font-medium text-zinc-900 dark:text-zinc-100">
                          <Link
                            to={`/projects/${t.project_id}`}
                            className="hover:text-emerald-600 dark:hover:text-emerald-400"
                          >
                            {t.title}
                          </Link>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-zinc-400">
                          {t.project_name}
                        </td>
                        <td className="px-3 py-2.5">
                          <StatusBadge status={t.status} />
                        </td>
                        <td className="px-5 py-2.5 text-right">
                          <PriorityBadge priority={t.priority} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}
    </AppShell>
  );
}
