import { FlashcardShell } from '@/features/flashcards/FlashcardShell';
import { getUserBunpouStudySession } from '@/server/supabase/flashcards';
import { isCategoryEnabled } from '@/server/supabase/settings';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function BunpouTambahanPage() {
  if (!(await isCategoryEnabled('bunpou'))) redirect('/courses');
  const session = await getUserBunpouStudySession();
  return <FlashcardShell session={session} />;
}
