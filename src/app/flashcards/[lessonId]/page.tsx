import { notFound, redirect } from 'next/navigation';
import { isCategoryEnabled } from '@/server/supabase/settings';
import { getFlashcardSessionForLesson } from '@/server/supabase/flashcards';
import { FlashcardShell } from '@/features/flashcards/FlashcardShell';

export const dynamic = 'force-dynamic';

export default async function FlashcardLessonPage({ params }: { params: Promise<{ lessonId: string }> }) {
  const { lessonId } = await params;
  const session = await getFlashcardSessionForLesson(lessonId);
  if (!session) notFound();
  if (!(await isCategoryEnabled(session.lesson.category))) redirect('/courses');
  return <FlashcardShell session={session} />;
}
