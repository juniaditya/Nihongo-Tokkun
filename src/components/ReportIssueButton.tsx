"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Flag } from "lucide-react";
import { REPORT_NOTE_MAX, REPORT_REASONS, type ReportContext, type ReportReason } from "@/lib/contentReports";

// Items already reported in this browser tab, so the flag stays "terkirim" when
// the same question comes back (retry, review) without asking the server.
const reportedThisSession = new Set<string>();

type Status = { kind: "idle" | "sending" | "error"; message: string };

/**
 * 🚩 button for quiz questions and flashcards. Opens a small dialog (reason + note)
 * and sends a report that admins see under Pengaturan Admin → Laporan kesalahan.
 */
export function ReportIssueButton({
  sourceId,
  lessonId,
  context,
}: {
  sourceId: string;
  lessonId?: string | null;
  context: ReportContext;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | "">("");
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<Status>({ kind: "idle", message: "" });
  const [sentFor, setSentFor] = useState<string | null>(null);
  const sent = sentFor === sourceId || reportedThisSession.has(sourceId);
  const titleId = useId();
  const firstRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  function close() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    firstRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); triggerRef.current?.focus(); }
    };
    // Capture phase: keep Escape away from quiz/flashcard shortcuts while the dialog is open.
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open]);

  function openDialog(event: React.MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    setReason("");
    setNote("");
    setStatus({ kind: "idle", message: "" });
    setOpen(true);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!reason || status.kind === "sending") return;
    setStatus({ kind: "sending", message: "" });
    try {
      const response = await fetch("/api/content-report", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sourceId, lessonId, context, reason, note }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body?.ok) throw new Error(body?.error || `HTTP ${response.status}`);
      reportedThisSession.add(sourceId);
      setSentFor(sourceId);
      close();
    } catch (error) {
      setStatus({ kind: "error", message: error instanceof Error ? error.message : String(error) });
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`report-issue-btn ${sent ? "is-sent" : ""}`}
        onClick={openDialog}
        disabled={sent}
        aria-label={sent ? "Laporan kesalahan sudah dikirim" : "Laporkan kesalahan pada soal ini"}
        title={sent ? "Laporan sudah dikirim — terima kasih!" : "Laporkan kesalahan"}
      >
        <Flag size={14} aria-hidden="true" />
        <span>{sent ? "Dilaporkan" : "Laporkan"}</span>
      </button>

      {open && (
        <div
          className="app-dialog-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onClick={(e) => { if (e.target === e.currentTarget) close(); }}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <form className="app-dialog report-dialog" onSubmit={submit}>
            <h2 id={titleId} className="app-dialog-title"><Flag size={18} aria-hidden="true" /> Laporkan kesalahan</h2>
            <p className="app-dialog-desc">Admin akan memeriksa dan memperbaiki soal/kartu ini.</p>

            <fieldset className="report-reasons">
              <legend className="settings-field-label">Apa yang salah?</legend>
              {REPORT_REASONS.map((r, i) => (
                <label key={r.value} className="report-reason">
                  <input
                    ref={i === 0 ? firstRef : undefined}
                    type="radio"
                    name="report-reason"
                    value={r.value}
                    checked={reason === r.value}
                    onChange={() => setReason(r.value)}
                  />
                  <span>{r.label}</span>
                </label>
              ))}
            </fieldset>

            <label className="settings-field">
              <span className="settings-field-label">Catatan {reason === "lainnya" ? "(wajib)" : "(opsional)"}</span>
              <textarea
                className="settings-input report-note"
                rows={3}
                maxLength={REPORT_NOTE_MAX}
                placeholder="mis. arti yang benar adalah …"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>

            {status.kind === "error" && <p className="app-dialog-note is-error" role="alert">{status.message}</p>}

            <div className="app-dialog-actions">
              <button type="button" className="btn-ghost" onClick={close}>Batal</button>
              <button
                type="submit"
                className="btn-primary"
                disabled={!reason || (reason === "lainnya" && !note.trim()) || status.kind === "sending"}
              >
                {status.kind === "sending" ? "Mengirim..." : "Kirim laporan"}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
