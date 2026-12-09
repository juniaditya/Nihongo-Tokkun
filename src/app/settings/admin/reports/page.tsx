import Link from "next/link";
import { requireAdminPage } from "@/server/adminPage";
import { listOpenReports } from "@/server/supabase/contentAdmin";
import { ReportsClient } from "./ReportsClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "Laporan kesalahan — 日本語特訓" };

export default async function ReportsPage() {
  await requireAdminPage();
  const groups = await listOpenReports();
  return (
    <div className="panel fade-in settings-page settings-page-wide">
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link href="/settings">Pengaturan</Link><span aria-hidden="true">›</span>
        <Link href="/settings/admin">Admin</Link><span aria-hidden="true">›</span>
        <span aria-current="page">Laporan kesalahan</span>
      </nav>
      <ReportsClient groups={groups} />
    </div>
  );
}
