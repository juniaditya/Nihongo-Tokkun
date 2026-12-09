import Link from 'next/link';
import { useAppSettings } from '@/components/AppSettingsProvider';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

interface QuizResultProps {
  lessonId: string;
  lessonLabel: string;
  correct: number;
  total: number;
  onRetry: () => void;
  saveState: SaveState;
  saveMessage: string;
  onRetrySave: () => void;
  serverScore?: number | null;
  /** Wrong answers in this round; > 0 shows "Ulangi yang salah". */
  wrongCount?: number;
  onRetryWrong?: () => void;
  /** Practice round: nothing saved, no pass/fail grade against the lesson. */
  practice?: boolean;
  /** Where "Kembali" goes for practice sessions outside a lesson. */
  backHref?: string;
  breakdown?: Array<{ label: string; correct: number; total: number }>;
  note?: string;
  durationMs?: number;
}

export function QuizResult({
  lessonId,
  lessonLabel,
  correct,
  total,
  onRetry,
  saveState,
  saveMessage,
  onRetrySave,
  serverScore,
  wrongCount = 0,
  onRetryWrong,
  practice = false,
  backHref,
  breakdown,
  note,
  durationMs = 0,
}: QuizResultProps) {
  const localPct = total > 0 ? Math.round((correct / total) * 100) : 0;
  const pct = serverScore ?? localPct;
  const pass = useAppSettings().settings.passThreshold;
  const grade =
    pct >= pass
      ? { label: pct === 100 ? 'Sempurna!' : 'Lulus!', tone: 'success' }
      : pct >= 70
      ? { label: 'Bagus!', tone: 'good' }
      : pct >= 50
      ? { label: 'Cukup', tone: 'warn' }
      : { label: 'Perlu Latihan', tone: 'danger' };

  return (
    <div className="result-panel-inner">
      <div className={`result-score-ring result-tone-${grade.tone}`}>
        <span className="result-score-value">{pct}%</span>
        <span className="result-score-count">{correct} / {total}</span>
      </div>
      <p className={`result-grade result-tone-${grade.tone}`}>{practice ? (pct === 100 ? 'Semua benar!' : 'Latihan selesai') : grade.label}</p>
      <p className="result-sub">{lessonLabel}</p>

      {breakdown && breakdown.length > 0 && (
        <ul className="result-breakdown" aria-label="Skor per bagian">
          {breakdown.map((part) => {
            const partPct = part.total ? Math.round((part.correct / part.total) * 100) : 0;
            return (
              <li key={part.label}>
                <span lang="ja">{part.label}</span>
                <span className="result-breakdown-track" aria-hidden="true"><i style={{ width: `${partPct}%` }} /></span>
                <strong>{part.correct}/{part.total}</strong>
              </li>
            );
          })}
        </ul>
      )}
      {practice && durationMs > 0 && (
        <p className="result-sub">Waktu {Math.floor(durationMs / 60000)}m {Math.round((durationMs % 60000) / 1000)}s{note ? ` · ${note}` : ''}</p>
      )}

      <p className={`save-note ${saveState === 'error' ? 'err' : ''}`}>
        {saveMessage || (saveState === 'saving' ? 'Menyimpan progress ke Supabase...' : 'Menyiapkan hasil...')}
      </p>
      {saveState === 'error' && (
        <button className="btn-primary" type="button" onClick={onRetrySave}>Coba Simpan Lagi</button>
      )}

      <div className="action-row">
        {wrongCount > 0 && onRetryWrong && (
          <button id="quiz-result-retry-wrong" type="button" onClick={onRetryWrong} className="btn-primary">
            ↻ Ulangi yang salah ({wrongCount})
          </button>
        )}
        <button id="quiz-result-retry" type="button" onClick={onRetry} className={wrongCount > 0 ? 'btn-ghost' : 'btn-primary'}>
          {backHref ? '↻ Latihan lagi' : '↻ Ulangi Latihan'}
        </button>
        {backHref ? (
          <Link id="quiz-result-back" href={backHref} className="btn-ghost">← Kembali</Link>
        ) : (
          <>
            <Link id="quiz-result-back" href="/courses" className="btn-ghost">← Kembali ke Kursus</Link>
            <Link href={`/lessons/${lessonId}`} className="btn-ghost">Lihat Pelajaran</Link>
          </>
        )}
      </div>
    </div>
  );
}
