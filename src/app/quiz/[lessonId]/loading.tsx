export default function QuizLoading() {
  return (
    <div className="quiz-loading" aria-busy="true" aria-label="Memuat latihan">
      <div className="loading-skeleton quiz-loading-line" />
      <div className="loading-skeleton quiz-loading-title" />
      <div className="loading-skeleton loading-skeleton-tall" />
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="loading-skeleton quiz-loading-option" />
      ))}
    </div>
  );
}
