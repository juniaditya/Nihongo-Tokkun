"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Flag, Info, Lock, Save } from "lucide-react";
import { KOTOBA_SECTIONS, reportReasonLabel } from "@/lib/contentReports";
import type { KotobaEdit, KotobaQuestionEdit, ReportGroup } from "@/server/supabase/contentAdmin";

type QuestionForm = Omit<KotobaQuestionEdit, "isActive">;
type SaveState = { status: "idle" | "saving" | "saved" | "error"; message: string };

const dateFmt = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });

function Field({ label, value, onChange, multiline = false, lang, readOnly = false, hint }: {
  label: string;
  value: string;
  onChange?: (value: string) => void;
  multiline?: boolean;
  lang?: string;
  readOnly?: boolean;
  hint?: string;
}) {
  return (
    <label className="settings-field">
      <span className="settings-field-label">{label}</span>
      {multiline ? (
        <textarea className="settings-input kotoba-textarea" rows={3} value={value} lang={lang} readOnly={readOnly}
          onChange={(e) => onChange?.(e.target.value)} />
      ) : (
        <input className="settings-input" type="text" value={value} lang={lang} readOnly={readOnly}
          onChange={(e) => onChange?.(e.target.value)} />
      )}
      {hint && <span className="settings-field-hint">{hint}</span>}
    </label>
  );
}

export function KotobaEditForm({ kotoba, reports }: { kotoba: KotobaEdit; reports: ReportGroup[] }) {
  const router = useRouter();
  const [form, setForm] = useState({
    word: kotoba.word,
    reading: kotoba.reading,
    meaning: kotoba.meaning,
    flashcardMeaning: kotoba.flashcardMeaning,
    explanation: kotoba.explanation,
  });
  const activeQuestions = kotoba.questions.filter((q) => q.isActive);
  const [questions, setQuestions] = useState<Record<string, QuestionForm>>(() =>
    Object.fromEntries(activeQuestions.map((q) => {
      const { isActive, ...rest } = q;
      void isActive;
      return [q.section, rest];
    })));
  const reportCount = reports.reduce((sum, r) => sum + r.count, 0);
  const [closeReports, setCloseReports] = useState(reportCount > 0);
  const [state, setState] = useState<SaveState>({ status: "idle", message: "" });

  function setField(key: keyof typeof form, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setState({ status: "idle", message: "" });
  }
  function setQuestion(section: string, key: keyof QuestionForm, value: string) {
    setQuestions((prev) => ({ ...prev, [section]: { ...prev[section], [key]: value } }));
    setState({ status: "idle", message: "" });
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (state.status === "saving") return;
    setState({ status: "saving", message: "Menyimpan..." });
    try {
      const response = await fetch("/api/admin/kotoba", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "edit",
          id: kotoba.id,
          ...form,
          questions: Object.values(questions),
          resolveReports: closeReports && reportCount > 0,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body?.ok) throw new Error(body?.error || `HTTP ${response.status}`);
      setState({
        status: "saved",
        message: `Tersimpan dan langsung berlaku.${body.closedReports ? ` ${body.closedReports} laporan ditandai selesai.` : ""}`,
      });
      router.refresh();
    } catch (error) {
      setState({ status: "error", message: error instanceof Error ? error.message : String(error) });
    }
  }

  return (
    <form className="settings-admin-form" onSubmit={save} noValidate>
      <h2 className="panel-title kotoba-edit-title">
        <span lang="ja">{kotoba.word}</span>
        <span className="kotoba-edit-sub">{kotoba.level ?? "—"} · Lesson {kotoba.lessonNumber ?? "—"}{kotoba.source === "admin" ? " · Kotoba Kalimat" : ""}</span>
      </h2>

      {kotoba.webEditedAt ? (
        <p className="kotoba-lock-note is-locked">
          <Lock size={16} aria-hidden="true" />
          <span>Diedit di web oleh <strong>{kotoba.webEditedBy ?? "admin"}</strong> pada {dateFmt.format(new Date(kotoba.webEditedAt))}.
          Push dari sheet tidak menimpa baris ini sampai kuncinya dilepas di Editor Kotoba.</span>
        </p>
      ) : (
        <p className="kotoba-lock-note">
          <Info size={16} aria-hidden="true" />
          <span>Setelah disimpan, baris ini <strong>dikunci</strong> dari Push Semua supaya perbaikannya tidak tertimpa.
          Samakan juga di spreadsheet, lalu lepas kuncinya.</span>
        </p>
      )}

      {reports.length > 0 && (
        <section className="settings-card report-card" aria-labelledby="kotoba-reports">
          <h3 id="kotoba-reports" className="settings-card-title"><Flag size={17} aria-hidden="true" /> {reportCount} laporan terbuka</h3>
          <ul className="report-notes">
            {reports.flatMap((r) => r.notes.map((n, i) => (
              <li key={`${r.sourceId}-${i}`}>
                <strong>{reportReasonLabel(n.reason)}</strong> ({r.sourceId.split(":").pop() === "card" ? "Flashcard" : KOTOBA_SECTIONS.find((s) => r.sourceId.endsWith(`:${s.key}`))?.label ?? ""})
                {n.note ? <> — <span>{n.note}</span></> : null}
                <span className="report-note-by"> · {n.username}</span>
              </li>
            )))}
          </ul>
          <label className="settings-toggle">
            <input type="checkbox" checked={closeReports} onChange={(e) => setCloseReports(e.target.checked)} />
            <span>Tandai laporan selesai setelah disimpan</span>
          </label>
        </section>
      )}

      <section className="settings-card" aria-labelledby="kotoba-main">
        <h3 id="kotoba-main" className="settings-card-title">Kotoba &amp; flashcard</h3>
        <div className="settings-grid">
          <Field label="Kotoba" value={form.word} onChange={(v) => setField("word", v)} lang="ja" />
          <Field label="Cara baca" value={form.reading} onChange={(v) => setField("reading", v)} lang="ja" />
        </div>
        <Field label="Arti" value={form.meaning} onChange={(v) => setField("meaning", v)}
          hint="Juga menjadi jawaban benar soal Arti." />
        <Field label="Arti di flashcard (opsional)" value={form.flashcardMeaning} onChange={(v) => setField("flashcardMeaning", v)}
          hint="Kosongkan untuk memakai Arti di atas." />
        <Field label="Penjelasan" value={form.explanation} onChange={(v) => setField("explanation", v)} multiline />
      </section>

      {KOTOBA_SECTIONS.map(({ key, label }) => {
        const q = questions[key];
        if (!q) {
          return (
            <section key={key} className="settings-card kotoba-section is-empty">
              <h3 className="settings-card-title">{label}</h3>
              <p className="settings-field-hint">Soal ini kosong/nonaktif di sheet. Isi lewat spreadsheet Kotoba Master.</p>
            </section>
          );
        }
        const derived = key === "arti";
        return (
          <section key={key} className="settings-card kotoba-section" aria-label={`Soal ${label}`}>
            <h3 className="settings-card-title">Soal {label}</h3>
            <Field label="Soal" value={derived ? form.word : q.prompt} onChange={(v) => setQuestion(key, "prompt", v)}
              multiline={!derived} lang="ja" readOnly={derived} hint={derived ? "Otomatis dari Kotoba." : undefined} />
            <div className="settings-grid">
              <Field label="Jawaban benar" value={derived ? form.meaning : q.correct} onChange={(v) => setQuestion(key, "correct", v)}
                readOnly={derived} hint={derived ? "Otomatis dari Arti." : undefined} />
              <Field label="Penjelasan jawaban benar" value={q.explCorrect} onChange={(v) => setQuestion(key, "explCorrect", v)} />
            </div>
            {([1, 2, 3] as const).map((n) => (
              <div key={n} className="settings-grid">
                <Field label={`Pilihan salah ${n}`} value={q[`wrong${n}`]} onChange={(v) => setQuestion(key, `wrong${n}`, v)} />
                <Field label={`Penjelasan salah ${n}`} value={q[`explWrong${n}`]} onChange={(v) => setQuestion(key, `explWrong${n}`, v)} />
              </div>
            ))}
          </section>
        );
      })}

      <div className="settings-actions kotoba-save-bar">
        <button type="submit" className="btn-primary" disabled={state.status === "saving"}>
          <Save size={16} aria-hidden="true" /> {state.status === "saving" ? "Menyimpan..." : "Simpan perbaikan"}
        </button>
        {state.message && (
          <span className={`settings-save-note ${state.status === "error" ? "is-error" : ""}`} role={state.status === "error" ? "alert" : "status"}>
            {state.message}
          </span>
        )}
      </div>
    </form>
  );
}
