/**
 * Display labels for stored wrong-reason keys. History contains several key
 * spellings for the same reason (legacy Apps Script vs. Next.js), so rows are
 * merged by label before display.
 */
export const WRONG_REASON_LABELS: Record<string, string> = {
  lupa_arti: 'Lupa artinya',
  tidak_ngerti: 'Tidak mengerti soal/bacaan',
  tidak_mengerti: 'Tidak mengerti soal/bacaan',
  tidak_mengerti_soal: 'Tidak mengerti soal/bacaan',
  buru_buru: 'Terburu-buru / salah klik',
  terburu_buru: 'Terburu-buru / salah klik',
  terkecoh: 'Terkecoh pilihan lain',
  terkecoh_pilihan: 'Terkecoh pilihan lain',
  salah_baca: 'Salah baca soal',
  lainnya: 'Lainnya',
};

export function wrongReasonLabel(reason: string): string {
  return WRONG_REASON_LABELS[reason] ?? reason.replace(/_/g, ' ');
}

export type WrongReasonCount = { reason: string; count: number };

/** Merge rows that share a label; percentages are recomputed from the merged counts. */
export function groupWrongReasons<T extends WrongReasonCount>(rows: readonly T[]): Array<{ label: string; count: number; percentage: number }> {
  const byLabel = new Map<string, number>();
  for (const row of rows) {
    const label = wrongReasonLabel(row.reason);
    byLabel.set(label, (byLabel.get(label) ?? 0) + (Number(row.count) || 0));
  }
  const total = [...byLabel.values()].reduce((sum, n) => sum + n, 0);
  return [...byLabel.entries()]
    .map(([label, count]) => ({ label, count, percentage: total ? Math.round((count / total) * 100) : 0 }))
    .sort((a, b) => b.count - a.count);
}
