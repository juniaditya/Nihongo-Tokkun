import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdminPage } from "@/server/adminPage";
import { getKotobaForEdit, listOpenReports } from "@/server/supabase/contentAdmin";
import { KotobaEditForm } from "./KotobaEditForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Edit Kotoba — 日本語特訓" };

export default async function KotobaEditPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();
  const { id: rawId } = await params;
  const id = decodeURIComponent(rawId);
  const [kotoba, reports] = await Promise.all([getKotobaForEdit(id), listOpenReports()]);
  if (!kotoba) notFound();

  return (
    <div className="panel fade-in settings-page settings-page-wide">
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link href="/settings/admin">Admin</Link><span aria-hidden="true">›</span>
        <Link href="/settings/admin/kotoba">Editor Kotoba</Link><span aria-hidden="true">›</span>
        <span aria-current="page" lang="ja">{kotoba.word}</span>
      </nav>
      <KotobaEditForm kotoba={kotoba} reports={reports.filter((r) => r.kotobaId === id)} />
    </div>
  );
}
