import Link from "next/link";
import { BookText, Lock, Search } from "lucide-react";
import { requireAdminPage } from "@/server/adminPage";
import { listLockedKotoba, searchKotoba, type KotobaListItem } from "@/server/supabase/contentAdmin";
import { UnlockButton } from "./UnlockButton";

export const dynamic = "force-dynamic";
export const metadata = { title: "Editor Kotoba — 日本語特訓" };

function KotobaRow({ k, showUnlock = false }: { k: KotobaListItem; showUnlock?: boolean }) {
  return (
    <li className="kotoba-row">
      <Link href={`/settings/admin/kotoba/${encodeURIComponent(k.id)}`} className="kotoba-row-link">
        <span className="kotoba-row-word" lang="ja">{k.word}<span>（{k.reading}）</span></span>
        <span className="kotoba-row-meaning">{k.meaning}</span>
        <span className="kotoba-row-meta">
          {k.level ?? "—"} · Lesson {k.lessonNumber ?? "—"}
          {!k.isActive && " · nonaktif"}
          {k.webEditedAt && <> · <Lock size={12} aria-hidden="true" /> diedit di web</>}
        </span>
      </Link>
      {showUnlock && <UnlockButton id={k.id} word={k.word} />}
    </li>
  );
}

export default async function KotobaEditorIndex({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireAdminPage();
  const { q = "" } = await searchParams;
  const [results, locked] = await Promise.all([searchKotoba(q), listLockedKotoba()]);

  return (
    <div className="panel fade-in settings-page settings-page-wide">
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link href="/settings">Pengaturan</Link><span aria-hidden="true">›</span>
        <Link href="/settings/admin">Admin</Link><span aria-hidden="true">›</span>
        <span aria-current="page">Editor Kotoba</span>
      </nav>
      <h2 className="panel-title"><BookText size={22} aria-hidden="true" /> Editor Kotoba</h2>

      <form className="settings-card kotoba-search" role="search" action="/settings/admin/kotoba">
        <label className="settings-field">
          <span className="settings-field-label">Cari kotoba</span>
          <span className="kotoba-search-row">
            <input className="settings-input" type="search" name="q" defaultValue={q} placeholder="Kata, cara baca, arti, atau ID" />
            <button type="submit" className="btn-primary"><Search size={16} aria-hidden="true" /> Cari</button>
          </span>
        </label>
        {q && (
          results.length
            ? <ul className="kotoba-list">{results.map((k) => <KotobaRow key={k.id} k={k} />)}</ul>
            : <p className="settings-field-hint">Tidak ada kotoba yang cocok dengan “{q}”.</p>
        )}
      </form>

      <section className="settings-card" aria-labelledby="locked-title">
        <h3 id="locked-title" className="settings-card-title"><Lock size={17} aria-hidden="true" /> Diedit di web ({locked.length})</h3>
        <p className="settings-field-hint">
          Baris ini tidak ditimpa oleh <strong>Push Semua</strong> dari spreadsheet. Samakan isinya di sheet Kotoba Master,
          lalu tekan <strong>Lepas kunci</strong> supaya sheet kembali menjadi sumbernya.
        </p>
        {locked.length
          ? <ul className="kotoba-list">{locked.map((k) => <KotobaRow key={k.id} k={k} showUnlock />)}</ul>
          : <p className="settings-field-hint">Belum ada kotoba yang diedit dari web.</p>}
      </section>
    </div>
  );
}
