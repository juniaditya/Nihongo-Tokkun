'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { QuizSessionData, QuizQuestion, QuizOption } from '@/lib/quizTypes';
import type { QuizAnswerSubmission, QuizAttemptSubmission, WrongReasonKey } from '@/lib/runtimeDtos';
import { QuizHeader } from './QuizHeader';
import { QuizProgress } from './QuizProgress';
import { PassageDisplay } from './PassageDisplay';
import { QuestionPrompt } from './QuestionPrompt';
import { AnswerOption } from './AnswerOption';
import { AnswerFeedback } from './AnswerFeedback';
import { ExitQuizDialog } from './ExitQuizDialog';
import { ReportIssueButton } from '@/components/ReportIssueButton';
import { QuizResult } from './QuizResult';
import { SectionPicker } from './SectionPicker';
import { DokkaiSession } from './DokkaiSession';
import { TtsButton } from '@/components/TtsButton';
import { NewMaterialPanel } from '@/components/NewMaterialPanel';

type Phase = 'section_pick' | 'quiz_active' | 'exit_confirm' | 'quiz_done';
type SaveState = 'idle' | 'saving' | 'saved' | 'error';

interface QuizShellProps { session: QuizSessionData; }

const CATEGORY_LABELS: Record<QuizSessionData['lesson']['category'], string> = {
  kotoba: '言葉 Kotoba',
  bunpou: '文法 Bunpou',
  dokkai: '読解 Dokkai',
};

const CATEGORY_ACCENT: Record<QuizSessionData['lesson']['category'], string> = {
  kotoba: 'accent-kotoba',
  bunpou: 'accent-bunpou',
  dokkai: 'accent-dokkai',
};

function makeClientKey() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return `quiz-${crypto.randomUUID().replace(/-/g, '')}`;
  return `quiz-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function QuizShell({ session }: QuizShellProps) {
  if (session.lesson.category === 'dokkai') return <DokkaiSession session={session} />;
  return <StandardQuizSession session={session} />;
}

function StandardQuizSession({ session }: QuizShellProps) {
  const router = useRouter();
  const skipPicker = session.mode === 'mixed' || session.lesson.category === 'dokkai' || session.section != null || session.availableSections.length <= 1;
  const [phase, setPhase] = useState<Phase>(skipPicker ? 'quiz_active' : 'section_pick');
  const [activeQuestions, setActiveQuestions] = useState<QuizQuestion[]>(session.questions);
  const [selectedSection, setSelectedSection] = useState<string | null>(session.section);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<QuizOption | null>(null);
  const [correct, setCorrect] = useState(0);
  const [answers, setAnswers] = useState<QuizAnswerSubmission[]>([]);
  const [wrongReason, setWrongReason] = useState<WrongReasonKey | ''>('');
  const [wrongReasonOther, setWrongReasonOther] = useState('');
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [saveMessage, setSaveMessage] = useState('');
  const [serverScore, setServerScore] = useState<number | null>(null);
  // "Ulangi yang salah": a practice round over this session's wrong questions.
  const [practiceRound, setPracticeRound] = useState(false);
  const [wrongIds, setWrongIds] = useState<string[]>([]);
  const noSave = Boolean(session.practice) || practiceRound;

  const startedAtRef = useRef(new Date().toISOString());
  const startedAtMsRef = useRef(Date.now());
  const questionStartedAtMsRef = useRef(Date.now());
  const clientAttemptKeyRef = useRef(makeClientKey());
  const pendingAnswerRef = useRef<QuizAnswerSubmission | null>(null);
  const finalAnswersRef = useRef<QuizAnswerSubmission[]>([]);

  const currentQuestion = activeQuestions[questionIndex] ?? null;
  const isLast = questionIndex === activeQuestions.length - 1;
  const categoryLabel = CATEGORY_LABELS[session.lesson.category];
  const accentClass = CATEGORY_ACCENT[session.lesson.category];

  const resetAttemptClock = useCallback(() => {
    const now = Date.now();
    startedAtMsRef.current = now;
    startedAtRef.current = new Date(now).toISOString();
    questionStartedAtMsRef.current = now;
    clientAttemptKeyRef.current = makeClientKey();
  }, []);

  const handleSectionSelect = useCallback((sec: string | null) => {
    const filtered = sec == null ? session.questions : session.questions.filter((q) => q.section === sec);
    setSelectedSection(sec);
    setActiveQuestions(filtered);
    setPracticeRound(false);
    setWrongIds([]);
    setQuestionIndex(0);
    setSelectedOption(null);
    setCorrect(0);
    setAnswers([]);
    finalAnswersRef.current = [];
    pendingAnswerRef.current = null;
    setWrongReason('');
    setWrongReasonOther('');
    setSaveState('idle');
    setSaveMessage('');
    setServerScore(null);
    resetAttemptClock();
    setPhase('quiz_active');
  }, [resetAttemptClock, session.questions]);

  const handleSelect = useCallback((option: QuizOption) => {
    if (selectedOption != null || !currentQuestion) return;
    const answeredAt = new Date().toISOString();
    pendingAnswerRef.current = {
      questionSourceId: currentQuestion.sourceId,
      questionIndex,
      selectedAnswer: option.text,
      responseTimeMs: Math.max(0, Date.now() - questionStartedAtMsRef.current),
      answeredAt,
      wrongReason: '',
      wrongReasonOther: '',
    };
    setSelectedOption(option);
    if (option.isCorrect) setCorrect((value) => value + 1);
    else setWrongIds((ids) => (ids.includes(currentQuestion.id) ? ids : [...ids, currentQuestion.id]));
  }, [currentQuestion, questionIndex, selectedOption]);

  const buildPayload = useCallback((finalAnswers: QuizAnswerSubmission[]): QuizAttemptSubmission => {
    const completedAt = new Date().toISOString();
    const bagian = session.lesson.category === 'dokkai'
      ? 'sesi'
      : session.mode === 'mixed'
      ? 'mixed'
      : selectedSection ?? currentQuestion?.section ?? 'latihan';
    return {
      clientAttemptKey: clientAttemptKeyRef.current,
      startedAt: startedAtRef.current,
      completedAt,
      durationMs: Math.max(0, Date.now() - startedAtMsRef.current),
      kategori: session.lesson.category,
      lessonId: session.lesson.id,
      nomor: session.lesson.lessonNumber,
      bagian,
      answers: finalAnswers,
    };
  }, [currentQuestion?.section, selectedSection, session.lesson.category, session.lesson.id, session.lesson.lessonNumber, session.mode]);

  const saveAttempt = useCallback(async (finalAnswers: QuizAnswerSubmission[]) => {
    if (!finalAnswers.length || saveState === 'saving' || saveState === 'saved') return;
    setSaveState('saving');
    setSaveMessage('Menyimpan progress ke Supabase...');
    try {
      const response = await fetch('/api/quiz-attempt', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(buildPayload(finalAnswers)),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body?.ok) throw new Error(body?.message || body?.error || `HTTP ${response.status}`);
      setServerScore(Number(body.skor ?? 0));
      setSaveState('saved');
      setSaveMessage('Progress tersimpan ✓');
    } catch (error) {
      setSaveState('error');
      setSaveMessage(error instanceof Error ? error.message : String(error));
    }
  }, [buildPayload, saveState]);

  const handleNext = useCallback(() => {
    const pending = pendingAnswerRef.current;
    if (!pending || !selectedOption) return;
    if (!noSave && !selectedOption.isCorrect && !wrongReason) return;
    if (!noSave && !selectedOption.isCorrect && wrongReason === 'lainnya' && !wrongReasonOther.trim()) return;
    const completedAnswer: QuizAnswerSubmission = {
      ...pending,
      wrongReason: selectedOption.isCorrect ? '' : wrongReason,
      wrongReasonOther: selectedOption.isCorrect ? '' : wrongReasonOther.trim(),
    };
    const nextAnswers = [...answers, completedAnswer];
    setAnswers(nextAnswers);
    finalAnswersRef.current = nextAnswers;
    pendingAnswerRef.current = null;
    setWrongReason('');
    setWrongReasonOther('');

    if (isLast) {
      setPhase('quiz_done');
      if (noSave) {
        setSaveState('saved');
        setSaveMessage('Latihan bebas — tidak disimpan dan tidak mengubah skor pelajaran.');
      } else {
        void saveAttempt(nextAnswers);
      }
    } else {
      setQuestionIndex((value) => value + 1);
      setSelectedOption(null);
      questionStartedAtMsRef.current = Date.now();
    }
  }, [answers, isLast, noSave, saveAttempt, selectedOption, wrongReason, wrongReasonOther]);

  const handleExitRequest = useCallback(() => setPhase('exit_confirm'), []);
  const handleExitCancel = useCallback(() => setPhase('quiz_active'), []);
  const handleExitConfirm = useCallback(() => router.push('/courses'), [router]);

  const resetRound = useCallback(() => {
    setQuestionIndex(0);
    setSelectedOption(null);
    setCorrect(0);
    setAnswers([]);
    setWrongIds([]);
    finalAnswersRef.current = [];
    pendingAnswerRef.current = null;
    setWrongReason('');
    setWrongReasonOther('');
    setSaveState('idle');
    setSaveMessage('');
    setServerScore(null);
    resetAttemptClock();
  }, [resetAttemptClock]);

  const handleRetryWrong = useCallback(() => {
    const wrong = new Set(wrongIds);
    const questions = activeQuestions.filter((q) => wrong.has(q.id));
    if (!questions.length) return;
    // Fresh option order for the second try.
    setActiveQuestions(questions.map((q) => ({ ...q, options: [...q.options].sort(() => Math.random() - 0.5) })));
    resetRound();
    setPracticeRound(true);
    setPhase('quiz_active');
  }, [activeQuestions, resetRound, wrongIds]);

  const handleRetry = useCallback(() => {
    setPracticeRound(false);
    setActiveQuestions(selectedSection == null ? session.questions : session.questions.filter((q) => q.section === selectedSection));
    setWrongIds([]);
    setQuestionIndex(0);
    setSelectedOption(null);
    setCorrect(0);
    setAnswers([]);
    finalAnswersRef.current = [];
    pendingAnswerRef.current = null;
    setWrongReason('');
    setWrongReasonOther('');
    setSaveState('idle');
    setSaveMessage('');
    setServerScore(null);
    resetAttemptClock();
    setPhase(skipPicker ? 'quiz_active' : 'section_pick');
  }, [resetAttemptClock, selectedSection, session.questions, skipPicker]);

  // Per-part score for practice sessions that ask for it (Mini-test).
  const breakdown = useMemo(() => {
    const labels = session.practice?.breakdown;
    if (!labels || phase !== 'quiz_done') return undefined;
    const sectionOf = new Map(activeQuestions.map((q) => [q.sourceId, q.section]));
    const wrong = new Set(wrongIds);
    const wrongSources = new Set(activeQuestions.filter((q) => wrong.has(q.id)).map((q) => q.sourceId));
    return Object.entries(labels).map(([section, label]) => {
      const inPart = answers.filter((a) => sectionOf.get(a.questionSourceId) === section);
      return { label, total: inPart.length, correct: inPart.filter((a) => !wrongSources.has(a.questionSourceId)).length };
    }).filter((part) => part.total > 0);
  }, [activeQuestions, answers, phase, session.practice?.breakdown, wrongIds]);

  const currentPassage = currentQuestion?.passageSourceId != null ? session.passages[currentQuestion.passageSourceId] ?? null : null;
  const quizTtsReady = selectedOption != null;
  const correctOption = currentQuestion?.options.find((option) => option.isCorrect) ?? null;

  function getOptionState(opt: QuizOption): 'idle' | 'selected-correct' | 'selected-wrong' | 'revealed-correct' {
    if (selectedOption == null) return 'idle';
    if (opt.id === selectedOption.id) return opt.isCorrect ? 'selected-correct' : 'selected-wrong';
    if (opt.isCorrect) return 'revealed-correct';
    return 'idle';
  }

  return (
    <>
      <ExitQuizDialog open={phase === 'exit_confirm'} onCancel={handleExitCancel} onConfirm={handleExitConfirm} />
      <div className="quiz-page-shell">
        <QuizHeader
          categoryLabel={categoryLabel}
          lessonLabel={session.lesson.label}
          accentClass={accentClass}
          phase={phase === 'quiz_active' || phase === 'exit_confirm' ? 'active' : phase === 'quiz_done' ? 'done' : 'pre'}
          onExitRequest={handleExitRequest}
        />

        {phase === 'section_pick' && (
          <SectionPicker lessonLabel={session.lesson.label} sections={session.availableSections} totalQuestions={session.questions.length} onSelectSection={handleSectionSelect} />
        )}

        {(phase === 'quiz_active' || phase === 'exit_confirm') && currentQuestion != null && (
          <>
            <QuizProgress current={questionIndex + 1} total={activeQuestions.length} correct={correct} />
            {currentPassage && <PassageDisplay passage={currentPassage} />}
            <div className="quiz-tts-toolbar">
              <TtsButton
                text={currentQuestion.prompt}
                disabled={!quizTtsReady}
                label="Dengarkan soal"
                autoPlay={quizTtsReady}
                autoPlayKey={quizTtsReady ? `${currentQuestion.id}:${selectedOption?.id ?? 'answered'}` : null}
                showSettings
              />
              <ReportIssueButton sourceId={currentQuestion.sourceId} lessonId={session.practice ? null : session.lesson.id} context={noSave ? 'review' : 'quiz'} />
            </div>
            {session.mode === 'mixed' && <NewMaterialPanel />}
            <section className="quiz-question-card" aria-label={`Soal ${questionIndex + 1} dari ${activeQuestions.length}`}>
              <QuestionPrompt questionNumber={questionIndex + 1} total={activeQuestions.length} prompt={currentQuestion.prompt} section={currentQuestion.section} />
              <div className="quiz-option-list" role="group" aria-labelledby="question-prompt">
                {currentQuestion.options.map((opt) => (
                  <AnswerOption key={opt.id} option={opt} state={getOptionState(opt)} disabled={selectedOption != null} onSelect={handleSelect} />
                ))}
              </div>
              {selectedOption != null && (
                <AnswerFeedback
                  selectedOption={selectedOption}
                  correctOption={correctOption}
                  onNext={handleNext}
                  isLast={isLast}
                  wrongReason={wrongReason}
                  wrongReasonOther={wrongReasonOther}
                  onWrongReasonChange={setWrongReason}
                  onWrongReasonOtherChange={setWrongReasonOther}
                  askReason={!noSave}
                />
              )}
            </section>
          </>
        )}

        {phase === 'quiz_done' && (
          <QuizResult
            lessonId={session.lesson.id}
            lessonLabel={session.lesson.label}
            correct={correct}
            total={activeQuestions.length}
            onRetry={handleRetry}
            saveState={saveState}
            saveMessage={saveMessage}
            onRetrySave={() => void saveAttempt(finalAnswersRef.current)}
            serverScore={serverScore}
            wrongCount={wrongIds.length}
            onRetryWrong={handleRetryWrong}
            practice={noSave}
            backHref={session.practice?.backHref}
            breakdown={breakdown}
            note={practiceRound ? undefined : session.practice?.note}
            durationMs={answers.length ? Math.max(0, Date.parse(answers[answers.length - 1].answeredAt) - Date.parse(startedAtRef.current)) : 0}
          />
        )}
      </div>
    </>
  );
}
