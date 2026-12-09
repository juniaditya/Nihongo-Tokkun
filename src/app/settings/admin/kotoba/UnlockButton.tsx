"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Unlock } from "lucide-react";

export function UnlockButton({ id, word }: { id: string; word: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function unlock() {
    if (!window.confirm(`Lepas kunci ${word}? Push berikutnya dari sheet akan menimpa isi web untuk kotoba ini.`)) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/kotoba", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "unlock", id }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body?.ok) throw new Error(body?.error || `HTTP ${response.status}`);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <span className="kotoba-row-actions">
      <button type="button" className="btn-ghost" onClick={unlock} disabled={busy}>
        <Unlock size={15} aria-hidden="true" /> {busy ? "Melepas..." : "Lepas kunci"}
      </button>
      {error && <span className="settings-field-error" role="alert">{error}</span>}
    </span>
  );
}
