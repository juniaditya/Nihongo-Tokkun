"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Settings, ShieldCheck, LogOut, LayoutDashboard, BookOpen, Search, SlidersHorizontal } from "lucide-react";
import { AppSettingsProvider, useAppSettings } from "./AppSettingsProvider";
import { LevelPicker, ThemePicker } from "./SettingsControls";
import { useTheme } from "./useTheme";
import type { AppSettings } from "@/lib/settings";
import type { JlptLevel } from "@/lib/levels";

type ShellProps = {
  children: React.ReactNode;
  displayName?: string;
  username?: string;
  role?: "admin" | "user" | null;
  settings: AppSettings;
  studyLevel: JlptLevel;
  availableLevels: string[];
};

export function AppShell(props: ShellProps) {
  return (
    <AppSettingsProvider
      settings={props.settings}
      studyLevel={props.studyLevel}
      availableLevels={props.availableLevels}
      isAdmin={props.role === "admin"}
    >
      <ShellFrame {...props} />
    </AppSettingsProvider>
  );
}

function ShellFrame({ children, displayName = "User", username = "", role = null }: ShellProps) {
  const pathname = usePathname();
  const { studyLevel } = useAppSettings();

  if (pathname === "/login" || pathname.startsWith("/login/")) {
    return <>{children}</>;
  }

  const navItems = [
    { name: "Dashboard", href: "/", icon: LayoutDashboard, active: pathname === "/" },
    { name: "Kursus", href: "/courses", icon: BookOpen, active: pathname.startsWith("/courses") || pathname.startsWith("/lessons") || pathname.startsWith("/quiz") || pathname.startsWith("/flashcards") || pathname.startsWith("/review") },
    { name: "Cari Kotoba", href: "/search", icon: Search, active: pathname.startsWith("/search") },
  ];
  const currentPage = pathname.startsWith("/settings")
    ? "Pengaturan"
    : navItems.find((item) => item.active)?.name ?? "日本語特訓";
  const roleLabel = role === "admin" ? "Admin" : username || "Pelajar";

  return (
    <div className="app" id="appRoot">
      <aside className="sidebar" id="sidebar" aria-label="Navigasi utama">
        <div className="sidebar-head">
          <h1>日本語特訓<span>JLPT {studyLevel}</span></h1>
        </div>

        <nav className="home-nav" id="sidebarNav">
          {navItems.map((item) => (
            <Link key={item.href} href={item.href} className={`nav-btn-item ${item.active ? "active" : ""}`} aria-current={item.active ? "page" : undefined}>
              <item.icon size={18} aria-hidden="true" /> {item.name}
            </Link>
          ))}
        </nav>

        <div className="sidebar-foot">
          <div className="sidebar-profile">
            <span className="profile-avatar" aria-hidden="true">{displayName.slice(0, 1).toUpperCase()}</span>
            <span className="profile-copy">
              <span className="profile-username">{displayName}</span>
              <span className="profile-role">{roleLabel}</span>
            </span>
          </div>
        </div>
      </aside>

      <div className="main-shell">
        <header className="top-header">
          <div className="top-header-title">
            <span className="top-header-brand" aria-hidden="true">日本語特訓</span>
            <span className="top-header-page">{currentPage}</span>
          </div>
          <SettingsMenu displayName={displayName} roleLabel={roleLabel} isAdmin={role === "admin"} pathname={pathname} />
        </header>
        <main className="content" id="content">{children}</main>
      </div>

      <nav className="mobile-bottom-nav" id="mobileBottomNav" aria-label="Navigasi utama">
        <div className="mob-nav-inner">
          {navItems.map((item) => (
            <Link key={item.href} href={item.href} className={`mob-nav-btn ${item.active ? "active" : ""}`} aria-current={item.active ? "page" : undefined}>
              <item.icon size={22} aria-hidden="true" /><span>{item.name}</span>
            </Link>
          ))}
        </div>
      </nav>
    </div>
  );
}

function SettingsMenu({ displayName, roleLabel, isAdmin, pathname }: { displayName: string; roleLabel: string; isAdmin: boolean; pathname: string }) {
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const { preference, setPreference } = useTheme();
  const { studyLevel } = useAppSettings();
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") { setOpen(false); triggerRef.current?.focus(); }
    }
    function onPointer(e: PointerEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/auth/signout", { method: "POST" });
    } finally {
      window.location.replace("/login");
    }
  }

  return (
    <div className="settings-menu-wrap" ref={wrapRef}>
      <button
        ref={triggerRef}
        type="button"
        className="header-action settings-menu-trigger"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="settingsMenu"
        aria-label={`Pengaturan (level ${studyLevel})`}
      >
        <span className="settings-trigger-desktop"><Settings size={16} aria-hidden="true" /> Pengaturan <span className="settings-level-badge">{studyLevel}</span></span>
        <span className="settings-trigger-mobile"><Menu size={20} aria-hidden="true" /></span>
      </button>
      {open && (
        <div className="settings-menu" id="settingsMenu">
          <div className="mobile-profile settings-menu-profile">
            <span className="profile-avatar" aria-hidden="true">{displayName.slice(0, 1).toUpperCase()}</span>
            <span className="profile-copy"><span className="profile-username">{displayName}</span><span className="profile-role">{roleLabel}</span></span>
          </div>
          <ThemePicker compact value={preference} onChange={setPreference} />
          <LevelPicker compact />
          <div className="settings-menu-links">
            <Link className="settings-menu-link" href="/settings"><SlidersHorizontal size={16} aria-hidden="true" /> Pengaturan lengkap</Link>
            {isAdmin && <Link className="settings-menu-link" href="/settings/admin"><ShieldCheck size={16} aria-hidden="true" /> Pengaturan Admin</Link>}
            <button type="button" className="settings-menu-link is-danger" onClick={handleLogout} disabled={loggingOut}>
              <LogOut size={16} aria-hidden="true" /> {loggingOut ? "Keluar..." : "Keluar Akun"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
