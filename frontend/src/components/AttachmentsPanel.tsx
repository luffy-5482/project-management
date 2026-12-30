import { useCallback, useEffect, useState, type ChangeEvent } from "react";
import { Download, Eye, FileText, Image as ImageIcon, Trash2, Upload } from "lucide-react";
import { ApiError, api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useSyncHandler } from "../lib/sync";
import { formatBytes, formatShortDate } from "../lib/format";
import type { Attachment } from "../lib/types";
import { Modal } from "./Modal";

export function AttachmentsPanel({
  scope,
  scopeId,
  readOnly = false,
  canUpload = true,
  compact = false,
}: {
  scope: "project" | "task" | "issue";
  scopeId: string;
  readOnly?: boolean;
  canUpload?: boolean;
  compact?: boolean;
}) {
  const { user, isAdmin } = useAuth();
  const [items, setItems] = useState<Attachment[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ name: string; url: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const resp =
        scope === "project"
          ? await api.listProjectAttachments(scopeId)
          : scope === "task"
            ? await api.listTaskAttachments(scopeId)
            : await api.listIssueAttachments(scopeId);
      setItems(resp.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load files.");
    } finally {
      setLoading(false);
    }
  }, [scope, scopeId]);

  useEffect(() => {
    void load();
  }, [load]);

  useSyncHandler(load);

  useEffect(() => {
    return () => {
      if (preview?.url) URL.revokeObjectURL(preview.url);
    };
  }, [preview]);

  const handleUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      if (scope === "project") {
        await api.uploadProjectAttachment(scopeId, file);
      } else if (scope === "task") {
        await api.uploadTaskAttachment(scopeId, file);
      } else {
        await api.uploadIssueAttachment(scopeId, file);
      }
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (att: Attachment) => {
    try {
      const blob = await api.fetchAttachmentBlob(att.id, false);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = att.original_filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Download failed.");
    }
  };

  const handlePreview = async (att: Attachment) => {
    try {
      const blob = await api.fetchAttachmentBlob(att.id, true);
      const url = URL.createObjectURL(blob);
      setPreview({ name: att.original_filename, url });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Preview failed.");
    }
  };

  const handleDelete = async (att: Attachment) => {
    if (!window.confirm(`Delete "${att.original_filename}"?`)) return;
    try {
      await api.deleteAttachment(att.id);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Delete failed.");
    }
  };

  return (
    <div className={compact ? "space-y-2.5" : "space-y-4"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
          {compact ? "Attachments" : "PNG, JPEG, GIF, WebP or PDF · max 10 MB"}
        </p>
        {!readOnly && canUpload && (
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-[#111114] dark:text-zinc-200 dark:hover:bg-zinc-800">
            <Upload className="h-3.5 w-3.5" />
            {uploading ? "Uploading..." : "Upload file"}
            <input
              type="file"
              accept="image/png,image/jpeg,image/gif,image/webp,application/pdf"
              className="hidden"
              disabled={uploading}
              onChange={(e) => void handleUpload(e)}
            />
          </label>
        )}
      </div>

      {error && (
        <div className="rounded border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <p className="py-4 text-center font-mono text-xs text-zinc-500">loading...</p>
      ) : items.length === 0 ? (
        <p className="rounded-md border border-dashed border-zinc-300 py-6 text-center font-mono text-xs text-zinc-400 dark:border-zinc-800">
          no attachments yet
        </p>
      ) : (
        <div className="divide-y divide-zinc-100 overflow-hidden rounded-lg border border-zinc-200 bg-white dark:divide-zinc-800/70 dark:border-zinc-800 dark:bg-[#111114]">
          {items.map((att) => {
            const canDelete =
              !readOnly && (isAdmin || (user !== null && att.uploaded_by === user.id));
            return (
              <div
                key={att.id}
                className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  {att.is_image ? (
                    <ImageIcon className="h-4 w-4 shrink-0 text-emerald-500" />
                  ) : (
                    <FileText className="h-4 w-4 shrink-0 text-amber-500" />
                  )}
                  <div className="min-w-0">
                    <p className="truncate font-medium text-zinc-900 dark:text-zinc-100">
                      {att.original_filename}
                    </p>
                    <p className="font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
                      {att.mime_type} · {formatBytes(att.file_size)} · {att.uploader_name} ·{" "}
                      {formatShortDate(att.created_at)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  {att.is_image && (
                    <button
                      type="button"
                      onClick={() => void handlePreview(att)}
                      title="Preview image"
                      className="rounded p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                    >
                      <Eye className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDownload(att)}
                    title="Download"
                    className="rounded p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(att)}
                      title="Delete"
                      className="rounded p-1.5 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={preview !== null}
        onClose={() => {
          if (preview?.url) URL.revokeObjectURL(preview.url);
          setPreview(null);
        }}
        title={preview?.name || "Preview"}
        maxWidth="max-w-3xl"
      >
        {preview && (
          <img
            src={preview.url}
            alt={preview.name}
            className="mx-auto max-h-[70vh] rounded object-contain"
          />
        )}
      </Modal>
    </div>
  );
}
