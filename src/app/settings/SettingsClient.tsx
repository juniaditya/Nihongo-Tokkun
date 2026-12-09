"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldCheck, SlidersHorizontal, Volume2 } from "lucide-react";
import { LevelPicker, ThemePicker } from "@/components/SettingsControls";
import { useAppSettings } from "@/components/AppSettingsProvider";
import { useTheme } from "@/components/useTheme";
import { TTS_AUTOPLAY_KEY, TTS_MUTED_KEY, TTS_RATES, TTS_RATE_KEY, TTS_VOICE_KEY, readTtsAutoPlay, readTtsRate } from "@/lib/ttsPrefs";

export function SettingsClient() {
  const { isAdmin } = useAppSettings();
  const { preference, setPreference } = useTheme();

  return (
    <div className="panel fade-in settings-page">
      <h2 className="panel-title"><SlidersHorizontal size={22} aria-hidden="true" /> Pengaturan</h2>

      <section className="settings-card" aria-labelledby="settings-learning">
        <h3 id="settings-learning" className="settings-card-title">Belajar</h3>
        <LevelPicker />
      </section>

      <section className="settings-card" aria-labelledby="settings-display">
        <h3 id="settings-display" className="settings-card-title">Tampilan</h3>
        <ThemePicker value={preference} onChange={setPreference} />
      </section>

      <TtsSettings />

      {isAdmin && (
        <Link href="/settings/admin" className="settings-card settings-admin-link">
          <ShieldCheck size={18} aria-hidden="true" />
          <span><strong>Pengaturan Admin</strong><span>Countdown JLPT dan nilai lulus untuk semua user.</span></span>
          <span aria-hidden="true">→</span>
        </Link>
      )}
    </div>
  );
}

function TtsSettings() {
  const [ready, setReady] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voice, setVoice] = useState("");
  const [rate, setRate] = useState(0.9);
  const [enabled, setEnabled] = useState(true);
  const [autoPlay, setAutoPlay] = useState(true);

  useEffect(() => {
    // Preferences live in localStorage (per device), so read them after mount.
    /* eslint-disable react-hooks/set-state-in-effect */
    setVoice(window.localStorage.getItem(TTS_VOICE_KEY) || "");
    setRate(readTtsRate());
    setEnabled(window.localStorage.getItem(TTS_MUTED_KEY) !== "true");
    setAutoPlay(readTtsAutoPlay());
    setReady(true);
    /* eslint-enable react-hooks/set-state-in-effect */
    if (!("speechSynthesis" in window)) return;
    const load = () => setVoices(window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("ja")));
    load();
    window.speechSynthesis.addEventListener("voiceschanged", load);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", load);
  }, []);

  function save(key: string, value: string) {
    try { window.localStorage.setItem(key, value); } catch { /* storage unavailable */ }
  }

  function preview() {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance("日本語の勉強を頑張りましょう。");
    utterance.lang = "ja-JP";
    utterance.rate = rate;
    const chosen = voices.find((v) => v.voiceURI === voice);
    if (chosen) utterance.voice = chosen;
    window.speechSynthesis.speak(utterance);
  }

  return (
    <section className="settings-card" aria-labelledby="settings-tts">
      <h3 id="settings-tts" className="settings-card-title">Suara (TTS)</h3>
      <p className="settings-card-note">Disimpan di perangkat ini.</p>

      <label className="settings-field">
        <span className="settings-field-label">Suara Jepang</span>
        <select
          className="settings-select"
          value={voice}
          disabled={!ready}
          onChange={(e) => { setVoice(e.target.value); save(TTS_VOICE_KEY, e.target.value); }}
        >
          <option value="">Default Jepang</option>
          {voices.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name}</option>)}
        </select>
      </label>

      <div className="settings-field">
        <span className="settings-field-label" id="tts-rate-label">Kecepatan</span>
        <div className="level-switch-group settings-segment" role="group" aria-labelledby="tts-rate-label">
          {TTS_RATES.map((r) => (
            <button key={r.value} type="button" className="level-switch-btn" aria-pressed={rate === r.value}
              onClick={() => { setRate(r.value); save(TTS_RATE_KEY, String(r.value)); }}>
              {r.label}
            </button>
          ))}
        </div>
      </div>

      <label className="settings-toggle">
        <input
          type="checkbox"
          checked={enabled}
          disabled={!ready}
          onChange={(e) => { setEnabled(e.target.checked); save(TTS_MUTED_KEY, String(!e.target.checked)); }}
        />
        <span>Suara TTS aktif (sama dengan tombol Mute di latihan)</span>
      </label>

      <label className="settings-toggle">
        <input
          type="checkbox"
          checked={autoPlay}
          disabled={!ready || !enabled}
          onChange={(e) => { setAutoPlay(e.target.checked); save(TTS_AUTOPLAY_KEY, String(e.target.checked)); }}
        />
        <span>Putar suara otomatis setelah menjawab / membalik kartu</span>
      </label>

      <button type="button" className="btn-ghost settings-preview-btn" onClick={preview} disabled={!enabled}>
        <Volume2 size={16} aria-hidden="true" /> Coba suara
      </button>
    </section>
  );
}
