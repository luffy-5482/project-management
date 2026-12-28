import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { AppShell } from "../components/AppShell";
import { Avatar, RoleBadge } from "../components/StatusBadge";
import { ApiError, api } from "../lib/api";
import { useAuth } from "../lib/auth";

const inputCls =
  "w-full rounded-md border border-zinc-300 bg-zinc-50/60 px-3 py-2 text-sm text-zinc-950 dark:border-zinc-700 dark:bg-[#09090b] dark:text-zinc-100";
const labelCls =
  "mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400";

export function ProfilePage() {
  const { user, setUser } = useAuth();

  const [name, setName] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [bio, setBio] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setName(user.name);
    setJobTitle(user.job_title || "");
    setBio(user.bio || "");
    setAvatarUrl(user.avatar_url || "");
  }, [user]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    setProfileErr(null);
    setSaving(true);
    try {
      const updated = await api.updateMe({
        name: name.trim(),
        job_title: jobTitle.trim() || null,
        bio: bio.trim() || null,
        avatar_url: avatarUrl.trim() || null,
      });
      setUser(updated);
      setProfileMsg("Profile saved.");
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
      setPwMsg("Password updated.");
    } catch (err) {
      setPwErr(
        err instanceof ApiError ? err.message : "Failed to change password."
      );
    } finally {
      setPwSaving(false);
    }
  };

  return (
    <AppShell>
      <div className="mb-8 border-b border-zinc-200 pb-5 dark:border-zinc-800">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
          Profile
        </h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Manage your public details and account security.
        </p>
      </div>

      {user && (
        <div className="grid gap-8 lg:grid-cols-3">
          <section className="rounded-lg border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-[#111114] lg:col-span-2">
            <div className="mb-6 flex items-center gap-4 border-b border-zinc-100 pb-5 dark:border-zinc-800">
              <Avatar name={user.name} url={user.avatar_url} size="lg" />
              <div>
                <h2 className="text-base font-semibold text-zinc-950 dark:text-zinc-100">
                  {user.name}
                </h2>
                <p className="font-mono text-xs text-zinc-500">{user.email}</p>
                <div className="mt-1.5">
                  <RoleBadge role={user.role} />
                </div>
              </div>
            </div>

            {profileMsg && (
              <div className="mb-4 flex items-center gap-2 rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                {profileMsg}
              </div>
            )}
            {profileErr && (
              <div className="mb-4 flex items-center gap-2 rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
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
                <label className={labelCls}>Avatar URL</label>
                <input
                  type="url"
                  maxLength={2048}
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                  placeholder="https://example.com/avatar.png"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Bio</label>
                <textarea
                  rows={4}
                  maxLength={2000}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="What do you work on?"
                  className={inputCls}
                />
              </div>
              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-zinc-950 px-4 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-60 dark:bg-emerald-500 dark:text-zinc-950 dark:hover:bg-emerald-400"
                >
                  {saving ? "Saving..." : "Save changes"}
                </button>
              </div>
            </form>
          </section>

          <section className="rounded-lg border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-[#111114]">
            <h2 className="text-sm font-semibold text-zinc-950 dark:text-zinc-100">
              Password
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              Minimum 8 characters.
            </p>

            {pwMsg && (
              <div className="mt-4 flex items-center gap-2 rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                {pwMsg}
              </div>
            )}
            {pwErr && (
              <div className="mt-4 flex items-center gap-2 rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                {pwErr}
              </div>
            )}

            <form onSubmit={handleChangePassword} className="mt-4 space-y-3.5">
              <div>
                <label className={labelCls}>Current password</label>
                <input
                  required
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>New password</label>
                <input
                  required
                  minLength={8}
                  maxLength={72}
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Confirm password</label>
                <input
                  required
                  minLength={8}
                  maxLength={72}
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className={inputCls}
                />
              </div>
              <button
                type="submit"
                disabled={pwSaving}
                className="w-full rounded-md border border-zinc-900 bg-zinc-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-800 dark:hover:bg-zinc-700"
              >
                {pwSaving ? "Updating..." : "Update password"}
              </button>
            </form>
          </section>
        </div>
      )}
    </AppShell>
  );
}
