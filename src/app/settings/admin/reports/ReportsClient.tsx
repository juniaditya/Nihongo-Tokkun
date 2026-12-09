"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Flag, PencilLine, XCircle } from "lucide-react";
import { KOTOBA_SECTIONS, reportReasonLabel } from "@/lib/contentReports";
import type { ReportGroup } from "@/server/supabase/contentAdmin";

function sectionLabel(sourceId: string): string {
  const key = sourceId.split(":").pop() ?? "";
  if (key === "card") return "Flashcard";
  return KOTOBA_SECTIONS.find((s) => s.key === key)?.label ?? key;
}

const dateFmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function ReportsClient({ groups }: { groups: ReportGroup[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function close(sourceId: string, status: "resolved" | "dismissed") {
    setBusy(sourceId);
    setError("");
    try {
      const response = await fetch("/api/admin/reports", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sourceIds: [sourceId], status }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body?.ok) throw new Error(body?.error || `HTTP ${response.status}`);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <h2 className="panel-title"><Flag size={22} aria-hidden="true" /> Laporan kesalahan</h2>
      <p className="muted settings-intro">
        {groups.length ? `${groups.length} soal/kartu dilaporkan.` : "Tidak ada laporan terbuka."} Laporan dari tombol 🚩 saat latihan.
      </p>
      {error && <p className="settings-field-error" role="alert">{error}</p>}

      {groups.map((g) => (
        <article key={g.sourceId} className="settings-card report-card">
          <header className="report-card-head">
            <div>
              <h3 className="report-card-word" lang="ja">{g.word ?? g.sourceId}{g.reading && g.reading !== g.word ? <span>（{g.reading}）</span> : null}</h3>
              <p className="report-card-meta">
                {sectionLabel(g.sourceId)}{g.lessonLabel ? ` · ${g.lessonLabel}` : ""} · {g.count} laporan · terakhir {dateFmt.format(new Date(g.lastAt))}
              </p>
            </div>
            <span className="report-count" aria-hidden="true">{g.count}</span>
          </header>

          <ul className="report-notes">
            {g.notes.map((n, i) => (
              <li key={i}>
                <strong>{reportReasonLabel(n.reason)}</strong>
                {n.note ? <> — <span>{n.note}</span></> : null}
                <span className="report-note-by"> · {n.username}</span>
              </li>
            ))}
          </ul>

          <div className="settings-actions">
            {g.kotobaId ? (
              <Link className="btn-primary report-action" href={`/settings/admin/kotoba/${encodeURIComponent(g.kotobaId)}`}>
                <PencilLine size={16} aria-hidden="true" /> Perbaiki
              </Link>
            ) : (
              <span className="settings-field-hint">Bukan kotoba Master — perbaiki di sumber aslinya.</span>
            )}
            <button type="button" className="btn-ghost report-action" disabled={busy === g.sourceId} onClick={() => close(g.sourceId, "resolved")}>
              <CheckCircle2 size={16} aria-hidden="true" /> Tandai selesai
            </button>
            <button type="button" className="btn-ghost report-action" disabled={busy === g.sourceId} onClick={() => close(g.sourceId, "dismissed")}>
              <XCircle size={16} aria-hidden="true" /> Abaikan
            </button>
          </div>
        </article>
      ))}
    </>
  );
}
