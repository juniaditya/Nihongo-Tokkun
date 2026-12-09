export type ThemePreference = "light" | "dark" | "system";
export const THEME_STORAGE_KEY = "n2-theme";

/**
 * Inlined in app/layout.tsx so it runs before first paint: applies the saved theme
 * ("system" follows prefers-color-scheme; nothing saved = dark).
 */
export const THEME_BOOTSTRAP_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t==="system")t=window.matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";if(t!=="light")t="dark";document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;
