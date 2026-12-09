/** Red flag (content error reports). Client-safe. */
export const REPORT_REASONS = [
  { value: 'arti', label: 'Arti salah' },
  { value: 'cara_baca', label: 'Cara baca salah' },
  { value: 'pilihan', label: 'Pilihan jawaban salah / ambigu' },
  { value: 'penjelasan', label: 'Penjelasan salah' },
  { value: 'typo', label: 'Salah ketik' },
  { value: 'lainnya', label: 'Lainnya' },
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number]['value'];
export type ReportContext = 'quiz' | 'flashcard' | 'review';
export const REPORT_NOTE_MAX = 500;

export function isReportReason(value: unknown): value is ReportReason {
  return REPORT_REASONS.some((r) => r.value === value);
}

export function reportReasonLabel(value: string): string {
  return REPORT_REASONS.find((r) => r.value === value)?.label ?? value;
}

/**
 * Kotoba Master id behind a question/card source id:
 * "Kotoba_晴れる_はれる:arti" / "Kotoba_晴れる_はれる:card" → "Kotoba_晴れる_はれる".
 * Other sources (legacy, bunpou, dokkai, personal cards) → null.
 */
export function kotobaIdFromSource(sourceId: string): string | null {
  const match = /^(Kotoba_[^:]+):[a-z_]+$/.exec(String(sourceId ?? '').trim());
  return match ? match[1] : null;
}

/** Kotoba sections in display order (matches kotoba_questions.section). */
export const KOTOBA_SECTIONS = [
  { key: 'arti', label: 'Arti' },
  { key: 'cara_baca', label: 'Cara Baca' },
  { key: 'penggunaan', label: 'Penggunaan dalam Kalimat' },
  { key: 'yohou', label: '用法' },
  { key: 'ruigigo', label: '類義語・使い分け' },
] as const;
export type KotobaSection = (typeof KOTOBA_SECTIONS)[number]['key'];
