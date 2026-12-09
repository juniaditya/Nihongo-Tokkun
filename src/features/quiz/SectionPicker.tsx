import { BookOpen } from "lucide-react";

interface SectionPickerProps {
  lessonLabel: string;
  sections: string[];
  totalQuestions: number;
  onSelectSection: (section: string | null) => void;
}

/** Maps raw DB section keys to readable labels */
function formatSection(section: string): string {
  const map: Record<string, string> = {
    arti: "Arti",
    cara_baca: "Cara Baca",
    penggunaan: "Penggunaan dalam Kalimat",
    yohou: "用法",
    ruigigo: "類義語・使い分け",
    arti_fungsi: "Arti & Fungsi",
    bentuk_koneksi: "Bentuk Koneksi",
    perbedaan_grammar: "Perbedaan Grammar",
    penggunaan_kalimat: "Penggunaan Kalimat",
    tanbun: "Tanbun (短文)",
    chuubun: "Chuubun (中文)",
    tougou: "Tougou (統合)",
    chobun: "Chobun (長文)",
    jouhou: "Jouhou (情報)",
    latihan: "Latihan",
  };
  return map[section] ?? section;
}

export function SectionPicker({
  lessonLabel,
  sections,
  totalQuestions,
  onSelectSection,
}: SectionPickerProps) {
  return (
    <div className="section-picker">
      <p className="section-picker-eyebrow">Pilih bagian untuk dilatih</p>
      <h2 className="section-picker-title">{lessonLabel}</h2>

      <div className="section-picker-list">
        <button
          id="section-all"
          type="button"
          onClick={() => onSelectSection(null)}
          className="section-picker-btn section-picker-btn-all"
        >
          <BookOpen size={16} aria-hidden="true" />
          <span>Semua Bagian</span>
          <span className="section-picker-count">{totalQuestions} soal</span>
        </button>

        {sections.map((sec) => (
          <button
            key={sec}
            id={`section-${sec}`}
            type="button"
            onClick={() => onSelectSection(sec)}
            className="section-picker-btn"
          >
            <span lang="ja">{formatSection(sec)}</span>
          </button>
        ))}
      </div>

      <p className="section-picker-hint">
        Pilih bagian tertentu untuk berlatih secara terfokus,
        atau pilih semua bagian untuk latihan lengkap.
      </p>
    </div>
  );
}
