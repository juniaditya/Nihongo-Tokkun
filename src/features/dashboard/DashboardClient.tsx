"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Award, BookOpenCheck, CalendarDays, ChevronLeft, ChevronRight, Clock3, History, Layers3, LayoutDashboard, Repeat, Sparkles, Target, Zap, X } from "lucide-react";
import { groupWrongReasons } from "@/lib/wrongReasons";
import { daysUntilExam, formatExamDate } from "@/lib/settings";
import { useAppSettings } from "@/components/AppSettingsProvider";
import type { DashboardSummary, DailyActivity, KotobaDashboardStats, LearningCategory } from "@/lib/types";

const MONTHS = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];


const CATEGORY_META: Record<LearningCategory, { icon: string; label: string }> = {
  kotoba: { icon: "語", label: "言葉 Kotoba" },
  bunpou: { icon: "法", label: "文法 Bunpou" },
  dokkai: { icon: "読", label: "読解 Dokkai" },
};

function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const totalMinutes = Math.round(totalSeconds / 60);
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return m ? `${h}j ${m}m` : `${h}j`;
}

function isoLocalDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function DashboardClient({ summary }: { summary: DashboardSummary }) {
  const now = new Date();
  const [calendarCursor, setCalendarCursor] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const [selectedDay, setSelectedDay] = useState<DailyActivity | null>(null);

  const calendarCells = useMemo(() => {
    const year = calendarCursor.getFullYear();
    const month = calendarCursor.getMonth();
    const first = new Date(year, month, 1).getDay();
    const count = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ day: number | null; key?: string; activity?: DailyActivity }> = [];
    for (let i = 0; i < first; i += 1) cells.push({ day: null });
    for (let d = 1; d <= count; d += 1) {
      const key = isoLocalDate(new Date(year, month, d));
      cells.push({ day: d, key, activity: summary.dailyActivity[key] });
    }
    return cells;
  }, [calendarCursor, summary.dailyActivity]);

  const { settings } = useAppSettings();
  const hardQuestions = summary.hardQuestions.filter((hq) => (settings.enabledCategories as string[]).includes(hq.kategori));
  const kotobaOn = (settings.enabledCategories as string[]).includes("kotoba");
  const daysLeft = daysUntilExam(settings.examDate, now);
  const examSub = [`Ujian JLPT ${settings.examLevel} — ${formatExamDate(settings.examDate)}`, settings.examLabel.trim()].filter(Boolean).join(" · ");

  return (
    <div className="panel fade-in dashboard-page">
      <h2 className="panel-title"><LayoutDashboard size={22} aria-hidden="true" /> Dashboard</h2>

      <div className="countdown-card">
        <div className="countdown-title"><Target size={15} aria-hidden="true" /> Target JLPT {settings.examLevel}</div>
        {daysLeft > 0 ? (
          <div className="countdown-days">
            {daysLeft} <span className="countdown-unit">hari lagi</span>
          </div>
        ) : daysLeft === 0 ? (
          <div className="countdown-days countdown-days-done">Hari ini ujian!</div>
        ) : (
          <div className="countdown-days countdown-days-done">Hari ujian sudah lewat</div>
        )}
        <div className="countdown-sub">{examSub}</div>
      </div>

      {kotobaOn && summary.kotobaStats && <TodayCard stats={summary.kotobaStats} />}

      <div className="metrics-grid dashboard-metrics">
        <Metric label="Streak" value={`${summary.overview.currentStreak} Hari`} icon={<Zap size={18} />} />
        <Metric label="Waktu Belajar" value={formatDuration(summary.overview.totalStudyDurationMs)} icon={<Clock3 size={18} />} />
        <Metric label="Akurasi" value={`${summary.overview.overallAccuracy}%`} icon={<Award size={18} />} />
        <Metric label="Kartu Di-review" value={summary.overview.totalFlashcardReviews.toLocaleString("id-ID")} icon={<Layers3 size={18} />} />
      </div>

      <section className="activity-calendar-card dashboard-section">
        <div className="calendar-header">
          <h3 className="dashboard-section-title"><CalendarDays size={17} aria-hidden="true" /> Kalender Aktivitas</h3>
          <div className="cal-month-nav">
            <button type="button" className="btn-ghost icon-only" aria-label="Bulan sebelumnya" onClick={() => setCalendarCursor((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))}><ChevronLeft size={18} aria-hidden="true" /></button>
            <span className="calendar-month-label" aria-live="polite">{MONTHS[calendarCursor.getMonth()]} {calendarCursor.getFullYear()}</span>
            <button type="button" className="btn-ghost icon-only" aria-label="Bulan berikutnya" onClick={() => setCalendarCursor((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))}><ChevronRight size={18} aria-hidden="true" /></button>
          </div>
        </div>
        <div className="calendar-grid">
          {['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'].map((x) => <div className="cal-day-head" key={x}>{x}</div>)}
          {calendarCells.map((cell, index) => {
            if (cell.day == null) return <div className="cal-day-cell empty" key={`empty-${index}`} />;
            const ops = (cell.activity?.questionsAnswered ?? 0) + (cell.activity?.flashcardReviews ?? 0);
            const level = ops > 20 ? "cal-level-3" : ops > 5 ? "cal-level-2" : ops > 0 ? "cal-level-1" : "";
            return (
              <button
                type="button"
                key={cell.key}
                className={`cal-day-cell ${level}`}
                disabled={!cell.activity}
                onClick={() => cell.activity && setSelectedDay(cell.activity)}
                aria-label={cell.activity ? `${cell.day} ${MONTHS[calendarCursor.getMonth()]}: ${ops} soal/kartu, ${formatDuration(cell.activity.studyTimeMs)}` : undefined}
              >
                <span className="cal-date-num">{cell.day}</span>
                {cell.activity && <span className="cal-time">{formatDuration(cell.activity.studyTimeMs)}</span>}
                {ops > 0 && <span className="cal-badge">{ops} Q</span>}
              </button>
            );
          })}
        </div>
        <div className="cal-legend" aria-hidden="true">
          <span>Sedikit</span><i className="cal-level-1" /><i className="cal-level-2" /><i className="cal-level-3" /><span>Banyak</span>
        </div>
      </section>

      <section className="chart-card dashboard-section">
        <h3 className="dashboard-section-title"><Award size={17} aria-hidden="true" /> Penguasaan Unit per Kategori <span className="dashboard-section-hint">skor ≥ {settings.passThreshold}%</span></h3>
        <div className="mastery-list">
          {(Object.keys(CATEGORY_META) as LearningCategory[]).filter((cat) => (settings.enabledCategories as string[]).includes(cat)).map((cat) => {
            const m = summary.categoryMastery[cat];
            return (
              <div key={cat}>
                <div className="mastery-head">
                  <span><strong>{CATEGORY_META[cat].icon} {CATEGORY_META[cat].label}</strong> — {m.mastered} / {m.total} unit tuntas</span>
                  <span className="mastery-pct">{m.percent}%</span>
                </div>
                <div className="mastery-track" role="progressbar" aria-label={CATEGORY_META[cat].label} aria-valuenow={m.percent} aria-valuemin={0} aria-valuemax={100}><div className="mastery-fill" style={{ width: `${m.percent}%` }} /></div>
              </div>
            );
          })}
        </div>
      </section>

      {kotobaOn && summary.kotobaStats && <VocabProgress stats={summary.kotobaStats} />}

      <section className="chart-card dashboard-performance-card dashboard-section">
        <h3 className="dashboard-section-title"><Zap size={17} aria-hidden="true" /> Performa Belajar</h3>
        <div className="stat-row">
          <div className="stat"><span className="stat-icon"><Clock3 size={18} aria-hidden="true" /></span><div><span className="stat-num">{formatDuration(summary.overview.avgResponseTimeMs)}</span><span className="stat-label">Rata-rata respon soal</span></div></div>
          <div className="stat"><span className="stat-icon"><Layers3 size={18} aria-hidden="true" /></span><div><span className="stat-num">{summary.overview.flashcardGoodRate}%</span><span className="stat-label">Flashcard &ldquo;Good&rdquo;</span></div></div>
          <div className="stat"><span className="stat-icon"><CalendarDays size={18} aria-hidden="true" /></span><div><span className="stat-num">{summary.overview.totalActiveDays}</span><span className="stat-label">Hari aktif</span></div></div>
        </div>
        {summary.wrongReasons.length > 0 && (
          <div className="wrong-reason-wrap">
            <h4>Alasan jawaban salah</h4>
            <div className="wrong-reason-chips">
              {groupWrongReasons(summary.wrongReasons).map((wr) => (
                <span className="wrong-reason-chip" key={wr.label}>
                  <strong>{wr.label}</strong>: {wr.count}x ({wr.percentage}%)
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {kotobaOn && summary.kotobaStats && <WeakWords words={summary.kotobaStats.weak} />}

      <section className="chart-card dashboard-section">
        <h3 className="dashboard-section-title"><AlertTriangle size={17} aria-hidden="true" /> Soal yang Sering Salah</h3>
        {hardQuestions.length ? (
          <div className="hard-list">
            {hardQuestions.slice(0, 10).map((hq) => (
              <div className="hard-row" key={hq.questionId}>
                <span className="hard-pct dashboard-hard-red">{100 - hq.accuracy}% salah</span>
                <div className="hard-info">
                  <p className="hard-q" lang="ja">{hq.questionText}</p>
                  <span className="hard-meta">{hq.level ? `${hq.level} · ` : ''}{hq.kategori} {hq.nomor} · {hq.bagian} · {hq.attempts}x dicoba · Akurasi {hq.accuracy}% · {formatDuration(hq.avgResponseTimeMs)}/soal</span>
                </div>
              </div>
            ))}
          </div>
        ) : <p className="muted">Belum ada soal yang memenuhi kriteria sulit (minimal 2 percobaan).</p>}
      </section>

      <section className="chart-card dashboard-section">
        <h3 className="dashboard-section-title"><Layers3 size={17} aria-hidden="true" /> Kata Flashcard Susah Dihafal</h3>
        {summary.hardFlashcards.length ? (
          <div className="hard-list">
            {summary.hardFlashcards.slice(0, 10).map((hc) => (
              <div className="hard-row" key={hc.cardId}>
                <span className="hard-pct dashboard-hard-amber">{100 - hc.goodRate}% again</span>
                <div className="hard-info">
                  <p className="hard-q" lang="ja">{hc.front}{hc.reading ? <span className="hard-reading"> ({hc.reading})</span> : null}</p>
                  {hc.meaning ? <p className="hard-meaning">{hc.meaning}</p> : null}
                  <span className="hard-meta">{hc.level ? `${hc.level} · ` : ''}{hc.kategori} {hc.nomor} · Good {hc.goodRate}% · {hc.again}x Again dari {hc.reviews}x review</span>
                </div>
              </div>
            ))}
          </div>
        ) : <p className="muted">Belum ada kata flashcard yang memenuhi kriteria susah dihafal.</p>}
      </section>

      <section className="chart-card dashboard-section">
        <h3 className="dashboard-section-title"><History size={17} aria-hidden="true" /> Aktivitas Terbaru</h3>
        <div className="history-table">
          {summary.recentAttempts.length ? summary.recentAttempts.map((h) => (
            <div className="hist-row" key={`${h.type}-${h.attemptId}`}>
              <span className="hist-date">{String(h.completedAt ?? '').slice(0, 10)}</span>
              <span className="hist-day">{h.level ? `${h.level} · ` : ''}{h.kategori} {h.nomor}</span>
              <span className="hist-bagian">{h.type === 'flashcard' ? 'Latihan Flashcard' : h.bagian} · {formatDuration(h.durationMs)}</span>
              <span className="hist-score">{h.score}%</span>
            </div>
          )) : <p className="muted">Belum ada riwayat aktivitas.</p>}
        </div>
      </section>

      {selectedDay && <ActivityDialog day={selectedDay} onClose={() => setSelectedDay(null)} />}
    </div>
  );
}

function ActivityDialog({ day: selectedDay, onClose }: { day: DailyActivity; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    function onKey(e: KeyboardEvent) { if (e.key === "Escape") onCloseRef.current(); }
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); previous?.focus?.(); };
  }, []);

  return (
        <div className="modal-overlay fade-in" onClick={onClose}>
          <div className="modal-card panel activity-modal" role="dialog" aria-modal="true" aria-labelledby="activity-modal-title" onClick={(e) => e.stopPropagation()}>
            <div className="activity-modal-head">
              <h3 id="activity-modal-title"><CalendarDays size={17} aria-hidden="true" /> Detail Aktivitas — {selectedDay.date}</h3>
              <button ref={closeRef} type="button" className="btn-ghost icon-only" onClick={onClose} aria-label="Tutup"><X size={17} aria-hidden="true" /></button>
            </div>
            <div className="activity-modal-grid">
              <MiniStat label="Waktu Belajar" value={formatDuration(selectedDay.studyTimeMs)} icon={<Clock3 size={16} />} />
              <MiniStat label="Quiz" value={`${selectedDay.quizAttempts} sesi`} />
              <MiniStat label="Soal" value={`${selectedDay.questionsAnswered}`} />
              <MiniStat label="Benar / Salah" value={`${selectedDay.correctAnswers} / ${selectedDay.wrongAnswers}`} />
              <MiniStat label="Flashcard" value={`${selectedDay.flashcardAttempts} sesi`} />
              <MiniStat label="Review Kartu" value={`${selectedDay.flashcardReviews}`} />
            </div>
          </div>
        </div>
  );
}

function TodayCard({ stats }: { stats: KotobaDashboardStats }) {
  const { dueNow, cardsToday, answersToday } = stats.today;
  const doneToday = cardsToday + answersToday;
  return (
    <section className="today-card" aria-labelledby="today-title">
      <div className="today-main">
        <h3 id="today-title" className="today-title"><Sparkles size={16} aria-hidden="true" /> Hari ini</h3>
        {dueNow > 0 ? (
          <p className="today-due"><strong>{dueNow.toLocaleString("id-ID")}</strong> kartu kotoba siap di-review</p>
        ) : (
          <p className="today-due">Tidak ada kartu jatuh tempo. Saatnya belajar kata baru!</p>
        )}
        <p className="today-sub">
          {doneToday > 0
            ? `Sudah ${cardsToday.toLocaleString("id-ID")} kartu dan ${answersToday.toLocaleString("id-ID")} soal hari ini.`
            : "Belum ada latihan hari ini."}
        </p>
      </div>
      <div className="today-actions">
        {dueNow > 0
          ? <Link className="btn-primary" href="/review"><Repeat size={16} aria-hidden="true" /> Mulai Review</Link>
          : <Link className="btn-primary" href="/courses"><BookOpenCheck size={16} aria-hidden="true" /> Buka Kursus</Link>}
        <Link className="btn-ghost" href="/review/mini-test" title="20 soal gaya JLPT: 漢字読み, 文脈規定, 言い換え類義, 用法">
          <Target size={16} aria-hidden="true" /> Mini-test <span lang="ja">文字・語彙</span>
        </Link>
      </div>
    </section>
  );
}

function VocabProgress({ stats }: { stats: KotobaDashboardStats }) {
  const { total, mastered, learning } = stats.vocab;
  const fresh = Math.max(0, total - mastered - learning);
  const pct = (n: number) => (total ? (n / total) * 100 : 0);
  return (
    <section className="chart-card dashboard-section" aria-labelledby="vocab-title">
      <h3 id="vocab-title" className="dashboard-section-title">
        <BookOpenCheck size={17} aria-hidden="true" /> Progres Kosakata
        <span className="dashboard-section-hint">dikuasai = stabil ≥ 21 hari</span>
      </h3>
      <p className="vocab-headline">
        <strong>{mastered.toLocaleString("id-ID")}</strong> / {total.toLocaleString("id-ID")} kata dikuasai
        <span className="mastery-pct">{total ? Math.round(pct(mastered)) : 0}%</span>
      </p>
      <div
        className="vocab-bar"
        role="img"
        aria-label={`${mastered} dikuasai, ${learning} sedang dipelajari, ${fresh} belum dipelajari dari ${total} kata`}
      >
        <span className="vocab-seg is-mastered" style={{ width: `${pct(mastered)}%` }} />
        <span className="vocab-seg is-learning" style={{ width: `${pct(learning)}%` }} />
      </div>
      <ul className="vocab-legend">
        <li><i className="is-mastered" aria-hidden="true" /> Dikuasai {mastered.toLocaleString("id-ID")}</li>
        <li><i className="is-learning" aria-hidden="true" /> Sedang dipelajari {learning.toLocaleString("id-ID")}</li>
        <li><i aria-hidden="true" /> Belum {fresh.toLocaleString("id-ID")}</li>
      </ul>
    </section>
  );
}

function WeakWords({ words }: { words: KotobaDashboardStats["weak"] }) {
  return (
    <section className="chart-card dashboard-section" aria-labelledby="weak-title">
      <h3 id="weak-title" className="dashboard-section-title">
        <AlertTriangle size={17} aria-hidden="true" /> Kata Lemah
        <span className="dashboard-section-hint">dari kuis + flashcard</span>
      </h3>
      {words.length ? (
        <ul className="weak-list">
          {words.map((w) => (
            <li key={w.id}>
              <Link className="weak-row" href={`/lessons/${w.lessonId}`}>
                <span className="weak-word" lang="ja">{w.word}{w.reading && w.reading !== w.word ? <span>（{w.reading}）</span> : null}</span>
                <span className="weak-meaning">{w.meaning}</span>
                <span className="weak-stat">{w.wrong}× salah dari {w.total} · Lesson {w.lessonNumber}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="muted">Belum ada kata yang salah 2 kali atau lebih. Mantap!</p>}
      {words.length > 0 && (
        <div className="weak-actions">
          <Link className="btn-primary" href="/review/kata-lemah"><Repeat size={16} aria-hidden="true" /> Latihan kata lemah</Link>
          <span className="settings-field-hint">Latihan ulang tidak mengubah skor pelajaran.</span>
        </div>
      )}
    </section>
  );
}

function Metric({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
  return (
    <div className="metric dashboard-metric-card">
      <div className="dashboard-metric-icon">{icon}</div>
      <div><div className="metric-label">{label}</div><div className="metric-value">{value}</div></div>
    </div>
  );
}

function MiniStat({ label, value, icon }: { label: string; value: string; icon?: React.ReactNode }) {
  return <div className="activity-mini-stat"><span>{icon}{label}</span><strong>{value}</strong></div>;
}
