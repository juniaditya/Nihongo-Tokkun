import type { Metadata } from "next";
import { Inter, Noto_Sans_JP } from "next/font/google";
import { AppShell } from "@/components/AppShell";
import { getOptionalRuntimeProfile } from "@/server/runtimeUser";
import { getAppSettings, getAvailableLevels } from "@/server/supabase/settings";
import { DEFAULT_APP_SETTINGS, resolveStudyLevel } from "@/lib/settings";
import { THEME_BOOTSTRAP_SCRIPT } from "@/lib/theme";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
const notoSansJp = Noto_Sans_JP({ variable: "--font-jp", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "日本語特訓 — JLPT Study Workspace",
  description: "Learn JLPT Japanese with Kotoba, Bunpou, Dokkai, quiz history, and spaced repetition.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  let profile: Awaited<ReturnType<typeof getOptionalRuntimeProfile>> = null;
  try {
    profile = await getOptionalRuntimeProfile();
  } catch {
    // Login page should still render even when auth/profile configuration is incomplete.
  }

  let settings = DEFAULT_APP_SETTINGS;
  let availableLevels: string[] = [];
  if (profile) {
    try {
      [settings, availableLevels] = await Promise.all([getAppSettings(), getAvailableLevels()]);
    } catch {
      // Pages surface their own data errors; the shell keeps working with defaults.
    }
  }
  const studyLevel = resolveStudyLevel(profile?.studyLevel, availableLevels);

  return (
    <html lang="id" data-theme="dark" className={`${inter.variable} ${notoSansJp.variable}`} suppressHydrationWarning>
      <head>
        {/* Apply the saved theme before first paint so light-mode users never see a dark flash. */}
        <script
          // Executed only from the server HTML; marked inert on the client so React does not warn.
          type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: THEME_BOOTSTRAP_SCRIPT,
          }}
        />
      </head>
      <body suppressHydrationWarning>
        <AppShell
          username={profile?.username ?? ""}
          displayName={profile?.displayName ?? "User"}
          role={profile?.role ?? null}
          settings={settings}
          studyLevel={studyLevel}
          availableLevels={availableLevels.length ? availableLevels : [studyLevel]}
        >
          {children}
        </AppShell>
      </body>
    </html>
  );
}
