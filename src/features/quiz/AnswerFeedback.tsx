import type { QuizOption } from '@/lib/quizTypes';
import type { WrongReasonKey } from '@/lib/runtimeDtos';

const WRONG_REASONS: Array<{ key: WrongReasonKey; label: string }> = [
  { key: 'lupa_arti', label: 'Lupa artinya' },
  { key: 'tidak_ngerti', label: 'Tidak mengerti soal/bacaan' },
  { key: 'buru_buru', label: 'Terburu-buru / salah klik' },
  { key: 'terkecoh', label: 'Terkecoh pilihan lain' },
  { key: 'salah_baca', label: 'Salah baca soal' },
  { key: 'lainnya', label: 'Lainnya' },
];

interface AnswerFeedbackProps {
  selectedOption: QuizOption;
  correctOption: QuizOption | null;
  onNext: () => void;
  isLast: boolean;
  wrongReason: WrongReasonKey | '';
  wrongReasonOther: string;
  onWrongReasonChange: (value: WrongReasonKey | '') => void;
  onWrongReasonOtherChange: (value: string) => void;
  /** False in practice rounds, where nothing is saved. */
  askReason?: boolean;
}

export function AnswerFeedback({
  selectedOption,
  correctOption,
  onNext,
  isLast,
  wrongReason,
  wrongReasonOther,
  onWrongReasonChange,
  onWrongReasonOtherChange,
  askReason = true,
}: AnswerFeedbackProps) {
  const isCorrect = selectedOption.isCorrect;
  const reasonReady = isCorrect || !askReason || (wrongReason !== '' && (wrongReason !== 'lainnya' || wrongReasonOther.trim() !== ''));

  return (
    <div
      role="alert"
      aria-live="assertive"
      className={`quiz-feedback ${isCorrect ? 'quiz-feedback-correct' : 'quiz-feedback-wrong'}`}
    >
      <p className="quiz-feedback-title">{isCorrect ? '✓ Benar!' : '✗ Salah'}</p>

      {correctOption?.explanation && (
        <div className="answer-explanation answer-explanation-correct">
          <strong>✓ Kenapa “{correctOption.text}” benar</strong>
          <p lang="ja">{correctOption.explanation}</p>
        </div>
      )}

      {!isCorrect && selectedOption.explanation && (
        <div className="answer-explanation answer-explanation-wrong">
          <strong>✗ Kenapa “{selectedOption.text}” salah</strong>
          <p lang="ja">{selectedOption.explanation}</p>
        </div>
      )}

      {!isCorrect && askReason && (
        <div className="wrong-reason-panel">
          <p className="wrong-reason-title">Kenapa jawabanmu salah?</p>
          <div className="wrong-reason-options">
            {WRONG_REASONS.map((reason) => (
              <button
                key={reason.key}
                type="button"
                className={`wrong-reason-btn ${wrongReason === reason.key ? 'active' : ''}`}
                aria-pressed={wrongReason === reason.key}
                onClick={() => onWrongReasonChange(reason.key)}
              >
                {reason.label}
              </button>
            ))}
          </div>
          {wrongReason === 'lainnya' && (
            <textarea
              className="wrong-reason-other"
              aria-label="Alasan lainnya"
              rows={2}
              placeholder="Tuliskan alasan singkat..."
              value={wrongReasonOther}
              onChange={(event) => onWrongReasonOtherChange(event.target.value)}
            />
          )}
        </div>
      )}

      <button
        id="quiz-next-btn"
        type="button"
        onClick={onNext}
        disabled={!reasonReady}
        className="btn-primary quiz-next-btn"
      >
        {isLast ? 'Lihat Hasil →' : 'Lanjut →'}
      </button>
    </div>
  );
}
