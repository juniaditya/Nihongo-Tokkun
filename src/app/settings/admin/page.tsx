import Link from "next/link";
import { notFound } from "next/navigation";
import { getRuntimeProfile } from "@/server/runtimeUser";
import { getAppSettings } from "@/server/supabase/settings";
import { AdminSettingsForm } from "./AdminSettingsForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pengaturan Admin — 日本語特訓" };

export default async function AdminSettingsPage() {
  const profile = await getRuntimeProfile();
  // Non-admins get a plain 404 rather than learning the page exists.
  if (profile.role !== "admin") notFound();
  const settings = await getAppSettings();

  return (
    <div className="panel fade-in settings-page">
      <nav className="crumbs" aria-label="Breadcrumb"><Link href="/settings">Pengaturan</Link><span aria-hidden="true">›</span><span aria-current="page">Admin</span></nav>
      <AdminSettingsForm initial={settings} />
    </div>
  );
}
