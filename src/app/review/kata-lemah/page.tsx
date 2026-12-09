import Link from "next/link";
import { redirect } from "next/navigation";
import { QuizShell } from "@/features/quiz/QuizShell";
import { getStudyLevel, isCategoryEnabled } from "@/server/supabase/settings";
import { getWeakWordsQuizSession } from "@/server/supabase/kotobaStats";

export const dynamic = "force-dynamic";
export const metadata = { title: "Latihan Kata Lemah — 日本語特訓" };

export default async function WeakWordsPracticePage() {
  if (!(await isCategoryEnabled("kotoba"))) redirect("/courses");
  const session = await getWeakWordsQuizSession(await getStudyLevel());
  if (!session.questions.length) {
    return (
      <div className="panel fade-in empty-state">
        <h2 className="panel-title">Latihan Kata Lemah</h2>
        <p className="muted">Belum ada kata yang salah 2 kali atau lebih. Mantap!</p>
        <Link className="btn-primary" href="/">← Kembali ke Dashboard</Link>
      </div>
    );
  }
  return <QuizShell session={session} />;
}
