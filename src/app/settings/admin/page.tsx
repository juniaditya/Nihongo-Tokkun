import Link from "next/link";
import { BookText, Flag } from "lucide-react";
import { requireAdminPage } from "@/server/adminPage";
import { getAppSettings } from "@/server/supabase/settings";
import { countOpenReports } from "@/server/supabase/contentAdmin";
import { AdminSettingsForm } from "./AdminSettingsForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pengaturan Admin — 日本語特訓" };

export default async function AdminSettingsPage() {
  // Non-admins get a plain 404 rather than learning the page exists.
  await requireAdminPage();
  const [settings, openReports] = await Promise.all([getAppSettings(), countOpenReports()]);

  return (
    <div className="panel fade-in settings-page">
      <nav className="crumbs" aria-label="Breadcrumb"><Link href="/settings">Pengaturan</Link><span aria-hidden="true">›</span><span aria-current="page">Admin</span></nav>
      <div className="admin-tools">
        <Link href="/settings/admin/reports" className="settings-card settings-admin-link">
          <Flag size={18} aria-hidden="true" />
          <span><strong>Laporan kesalahan</strong><span>{openReports ? `${openReports} laporan terbuka dari tombol 🚩` : "Tidak ada laporan terbuka"}</span></span>
          {openReports ? <span className="admin-badge">{openReports}</span> : <span aria-hidden="true">→</span>}
        </Link>
        <Link href="/settings/admin/kotoba" className="settings-card settings-admin-link">
          <BookText size={18} aria-hidden="true" />
          <span><strong>Editor Kotoba</strong><span>Perbaiki kata, arti, cara baca, dan soal.</span></span>
          <span aria-hidden="true">→</span>
        </Link>
      </div>
      <AdminSettingsForm initial={settings} />
    </div>
  );
}
