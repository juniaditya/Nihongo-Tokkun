"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useAppSettings } from "@/components/AppSettingsProvider";
import { LEGACY_LEVEL } from "@/lib/levels";
import { Search, ChevronDown, ChevronUp } from "lucide-react";
import type { SearchCard } from "@/lib/types";

type Filter = 'all' | 'kotoba' | 'bunpou';

export function SearchClient({ cards }: { cards: SearchCard[] }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>('all');
  const [openKey, setOpenKey] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { studyLevel, settings } = useAppSettings();
  const enabled = settings.enabledCategories as string[];
  const filters = ([['all', 'Semua'], ['kotoba', 'Kotoba'], ['bunpou', 'Bunpou']] as Array<[Filter, string]>)
    .filter(([key]) => key === 'all' || enabled.includes(key));

  useEffect(() => {
    // Autofocus only where there is a hardware keyboard; on touch devices it would pop up the keyboard.
    if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) inputRef.current?.focus();
  }, []);

  const results = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('ja-JP');
    // Only cards of the user's study level (legacy rows without a level belong to N2).
    let list = cards.filter((x) => enabled.includes(x.category) && (x.level ?? LEGACY_LEVEL) === studyLevel);
    if (filter !== 'all' && enabled.includes(filter)) list = list.filter((x) => x.category === filter);
    if (q) {
      list = list.filter((item) => {
        const haystack = [item.front, ...item.fields.map((f) => f.value)].join('\n').toLocaleLowerCase('ja-JP');
        return haystack.includes(q);
      });
    }
    return list.slice().sort((a, b) => {
      if (q) {
        const aExact = a.front.toLocaleLowerCase('ja-JP') === q ? 0 : 1;
        const bExact = b.front.toLocaleLowerCase('ja-JP') === q ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
      }
      return a.front.localeCompare(b.front, 'ja');
    });
  }, [cards, query, filter, studyLevel, enabled]);

  const shown = results.slice(0, 200);

  return (
    <div className="panel fade-in">
      <h2 className="panel-title"><Search size={22} aria-hidden="true" /> Cari Kotoba / Bunpou</h2>
      <div className="search-view-bar search-input-wrap">
        <Search size={18} aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          aria-label="Cari kotoba atau bunpou"
          enterKeyHint="search"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setOpenKey(null); }}
          placeholder="Cari kata (mis. 頑張る), arti, atau pola…"
        />
      </div>
      {filters.length > 2 && <div className="search-filter-row" role="group" aria-label="Filter kategori">
        {filters.map(([key, label]) => (
          <button key={key} type="button" className={`search-filter-chip ${filter === key ? 'active' : ''}`} aria-pressed={filter === key} onClick={() => { setFilter(key); setOpenKey(null); }}>{label}</button>
        ))}
      </div>}

      {results.length === 0 ? (
        <div className="search-empty" role="status">{query ? `Tidak ada kartu ${studyLevel} yang cocok dengan “${query}”.` : `Belum ada kartu ${studyLevel} yang dapat dicari.`}</div>
      ) : (
        <>
          <p className="search-result-count" role="status">{results.length} kartu {studyLevel} ditemukan{results.length > shown.length ? ' (menampilkan 200 pertama)' : ''}.</p>
          <div className="search-results">
            {shown.map((item) => {
              const key = `${item.level ?? ''}|${item.category}|${item.lessonNumber}|${item.cardId}`;
              const open = openKey === key;
              return (
                <div className="search-card" key={key}>
                  <button type="button" className="search-card-head" aria-expanded={open} aria-controls={`search-detail-${item.cardId}-${item.lessonNumber}`} onClick={() => setOpenKey(open ? null : key)}>
                    <span className="search-card-word" lang="ja">{item.front}</span>
                    <span className="search-card-meta"><span className="search-card-loc">{item.level ? `${item.level} · ` : ''}{item.category === 'kotoba' ? 'Kotoba' : 'Bunpou'} {item.lessonNumber}</span></span>
                    <span className="search-card-chev" aria-hidden="true">{open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</span>
                  </button>
                  <div id={`search-detail-${item.cardId}-${item.lessonNumber}`} className={`search-card-detail${open ? ' open' : ''}`} hidden={!open}>
                    <div className={`search-card-fields ${item.fields.length > 4 ? 'cols-6' : 'cols-4'}`}>
                      <Field label="Depan" value={item.front} />
                      {item.fields.map((field) => <Field key={field.label} label={field.label} value={field.value} />)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="search-field-col">
      <span className="search-field-label">{label}</span>
      <div className={`search-field-value${value ? '' : ' empty'}`}>{value || '(belum diisi)'}</div>
    </div>
  );
}
