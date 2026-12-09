interface QuizProgressProps {
  current: number;  // 1-based
  total: number;
  correct: number;
}

export function QuizProgress({ current, total, correct }: QuizProgressProps) {
  const pct = total > 0 ? Math.round(((current - 1) / total) * 100) : 0;

  return (
    <div className="quiz-progress" role="status" aria-label={`Soal ${current} dari ${total}, ${correct} benar`}>
      <div className="quiz-progress-meta">
        <span>
          Soal <strong className="quiz-progress-num">{current}</strong> / {total}
        </span>
        <span>
          Benar: <strong className="quiz-progress-correct">{correct}</strong>
        </span>
      </div>
      <div className="quiz-progress-track">
        <div className="quiz-progress-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
