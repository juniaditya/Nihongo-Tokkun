/** localStorage keys + defaults for text-to-speech preferences (shared by TtsButton and /settings). */
export const TTS_MUTED_KEY = 'nihongo-tokkun-tts-muted';
export const TTS_VOICE_KEY = 'nihongo-tokkun-tts-voice';
export const TTS_RATE_KEY = 'nihongo-tokkun-tts-rate';
/** 'false' turns off automatic playback after answering / flipping; manual play still works. */
export const TTS_AUTOPLAY_KEY = 'nihongo-tokkun-tts-autoplay';

export const TTS_RATES = [
  { value: 0.7, label: 'Lambat' },
  { value: 0.9, label: 'Normal' },
  { value: 1.1, label: 'Cepat' },
] as const;
export const TTS_DEFAULT_RATE = 0.9;

export function readTtsRate(): number {
  if (typeof window === 'undefined') return TTS_DEFAULT_RATE;
  const value = Number(window.localStorage.getItem(TTS_RATE_KEY));
  return TTS_RATES.some((r) => r.value === value) ? value : TTS_DEFAULT_RATE;
}

export function readTtsAutoPlay(): boolean {
  if (typeof window === 'undefined') return true;
  return window.localStorage.getItem(TTS_AUTOPLAY_KEY) !== 'false';
}
