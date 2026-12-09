import Link from "next/link";
import { redirect } from "next/navigation";
import { QuizShell } from "@/features/quiz/QuizShell";
import { getStudyLevel, isCategoryEnabled } from "@/server/supabase/settings";
import { getMiniTestSession } from "@/server/supabase/kotobaStats";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mini-test 文字・語彙 — 日本語特訓" };

export default async function MiniTestPage() {
  if (!(await isCategoryEnabled("kotoba"))) redirect("/courses");
  const session = await getMiniTestSession(await getStudyLevel());
  if (!session.questions.length) {
    return (
      <div className="panel fade-in empty-state">
        <h2 className="panel-title">Mini-test 文字・語彙</h2>
        <p className="muted">Belum ada soal Kotoba untuk level ini.</p>
        <Link className="btn-primary" href="/">← Kembali ke Dashboard</Link>
      </div>
    );
  }
  return <QuizShell session={session} />;
}
