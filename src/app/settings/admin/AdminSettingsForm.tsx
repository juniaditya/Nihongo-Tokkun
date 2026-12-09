"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Activity, CalendarClock, LayoutGrid, ShieldCheck, Target } from "lucide-react";
import { LEVELS } from "@/lib/levels";
import {
  CATEGORY_LABELS,
  EXAM_LABEL_MAX,
  STUDY_CATEGORIES,
  PASS_THRESHOLD_MAX,
  PASS_THRESHOLD_MIN,
  daysUntilExam,
  formatExamDate,
  parseAppSettingsInput,
  type AppSettings,
} from "@/lib/settings";

type SaveState = { status: "idle" | "saving" | "saved" | "error"; message: string };

export function AdminSettingsForm({ initial }: { initial: AppSettings }) {
  const router = useRouter();
  const [form, setForm] = useState({ ...initial, passThreshold: String(initial.passThreshold) });
  const [state, setState] = useState<SaveState>({ status: "idle", message: "" });

  const dirty = form.examLevel !== initial.examLevel
    || form.examDate !== initial.examDate
    || form.examLabel !== initial.examLabel
    || form.passThreshold !== String(initial.passThreshold)
    || form.enabledCategories.join() !== initial.enabledCategories.join();

  let validationError = "";
  try { parseAppSettingsInput(form); } catch (error) { validationError = error instanceof Error ? error.message : String(error); }

  const days = validationError ? null : daysUntilExam(form.examDate);

  function update<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (state.status !== "saving") setState({ status: "idle", message: "" });
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (validationError || state.status === "saving") return;
    setState({ status: "saving", message: "Menyimpan..." });
    try {
      const response = await fetch("/api/settings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ scope: "admin", ...form, passThreshold: Number(form.passThreshold) }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body?.ok) throw new Error(body?.error || `HTTP ${response.status}`);
      setState({ status: "saved", message: "Tersimpan. Berlaku untuk semua user." });
      router.refresh();
    } catch (error) {
      setState({ status: "error", message: error instanceof Error ? error.message : String(error) });
    }
  }

  return (
    <form className="settings-admin-form" onSubmit={submit} noValidate>
      <h2 className="panel-title"><ShieldCheck size={22} aria-hidden="true" /> Pengaturan Admin</h2>
      <p className="muted settings-intro">Pengaturan ini berlaku untuk semua user.</p>

      <section className="settings-card" aria-labelledby="admin-exam">
        <h3 id="admin-exam" className="settings-card-title"><CalendarClock size={17} aria-hidden="true" /> Countdown ujian JLPT</h3>
        <div className="settings-grid">
          <label className="settings-field">
            <span className="settings-field-label">Level ujian</span>
            <select className="settings-select" value={form.examLevel} onChange={(e) => update("examLevel", e.target.value as AppSettings["examLevel"])}>
              {LEVELS.map((level) => <option key={level} value={level}>{level}</option>)}
            </select>
          </label>
          <label className="settings-field">
            <span className="settings-field-label">Tanggal ujian</span>
            <input className="settings-input" type="date" value={form.examDate} onChange={(e) => update("examDate", e.target.value)} required />
          </label>
        </div>
        <label className="settings-field">
          <span className="settings-field-label">Keterangan (opsional)</span>
          <input
            className="settings-input"
            type="text"
            maxLength={EXAM_LABEL_MAX}
            placeholder="mis. JLPT Desember 2026 — Jakarta"
            value={form.examLabel}
            onChange={(e) => update("examLabel", e.target.value)}
          />
        </label>
        <div className="settings-preview" aria-live="polite">
          <span className="settings-preview-label">Pratinjau Dashboard</span>
          {days == null ? (
            <span>—</span>
          ) : (
            <span>
              <strong>Target JLPT {form.examLevel}</strong> · {days > 0 ? `${days} hari lagi` : days === 0 ? "Hari ini ujian!" : "Hari ujian sudah lewat"} · {formatExamDate(form.examDate)}
              {form.examLabel.trim() ? ` · ${form.examLabel.trim()}` : ""}
            </span>
          )}
        </div>
      </section>

      <section className="settings-card" aria-labelledby="admin-pass">
        <h3 id="admin-pass" className="settings-card-title"><Target size={17} aria-hidden="true" /> Nilai lulus</h3>
        <label className="settings-field">
          <span className="settings-field-label">Skor minimal (%)</span>
          <span className="settings-number-row">
            <input
              className="settings-input settings-number"
              type="number"
              inputMode="numeric"
              min={PASS_THRESHOLD_MIN}
              max={PASS_THRESHOLD_MAX}
              step={1}
              value={form.passThreshold}
              onChange={(e) => update("passThreshold", e.target.value)}
            />
            <input
              className="settings-range"
              type="range"
              aria-label="Skor minimal (geser)"
              min={PASS_THRESHOLD_MIN}
              max={PASS_THRESHOLD_MAX}
              step={1}
              value={Number(form.passThreshold) || PASS_THRESHOLD_MIN}
              onChange={(e) => update("passThreshold", e.target.value)}
            />
          </span>
        </label>
        <p className="settings-field-hint">
          Dipakai untuk status Tuntas di Kursus, syarat membuka Latihan Campuran, Penguasaan Unit di Dashboard,
          dan warna skor. Progres lama dinilai ulang dari skor terbaik yang tersimpan; tidak ada data yang diubah.
        </p>
      </section>

      <section className="settings-card" aria-labelledby="admin-categories">
        <h3 id="admin-categories" className="settings-card-title"><LayoutGrid size={17} aria-hidden="true" /> Kategori aktif</h3>
        <div className="settings-check-row">
          {STUDY_CATEGORIES.map((category) => (
            <label key={category} className="settings-toggle">
              <input
                type="checkbox"
                checked={form.enabledCategories.includes(category)}
                onChange={(e) => update("enabledCategories", STUDY_CATEGORIES.filter((c) =>
                  c === category ? e.target.checked : form.enabledCategories.includes(c)))}
              />
              <span>{CATEGORY_LABELS[category]}</span>
            </label>
          ))}
        </div>
        <p className="settings-field-hint">
          Kategori yang tidak dicentang disembunyikan dari Kursus, Dashboard, dan Cari. Datanya tetap tersimpan
          dan muncul lagi saat dicentang kembali.
        </p>
      </section>

      {validationError && <p className="settings-field-error" role="alert">{validationError}</p>}

      <div className="settings-actions">
        <button type="submit" className="btn-primary" disabled={!dirty || !!validationError || state.status === "saving"}>
          {state.status === "saving" ? "Menyimpan..." : "Simpan Pengaturan"}
        </button>
        {state.message && (
          <span className={`settings-save-note ${state.status === "error" ? "is-error" : ""}`} role={state.status === "error" ? "alert" : "status"}>
            {state.message}
          </span>
        )}
      </div>

      <Link href="/health" className="settings-card settings-admin-link">
        <Activity size={18} aria-hidden="true" />
        <span><strong>Kesehatan database</strong><span>Cek jumlah baris tabel Supabase.</span></span>
        <span aria-hidden="true">→</span>
      </Link>
    </form>
  );
}
