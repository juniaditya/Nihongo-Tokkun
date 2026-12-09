"use client";

import { useEffect, useRef } from "react";

interface ExitQuizDialogProps {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ExitQuizDialog({ open, onCancel, onConfirm }: ExitQuizDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  // Focus "Batal" (safe default) when dialog opens
  useEffect(() => {
    if (open) {
      cancelRef.current?.focus();
    }
  }, [open]);

  // Escape key = Batal
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    /* Backdrop */
    <div
      className="app-dialog-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="exit-dialog-title"
      aria-describedby="exit-dialog-desc"
      onClick={(e) => {
        // Close on backdrop click (= Batal)
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="app-dialog">
        <h2
          id="exit-dialog-title"
          className="app-dialog-title"
        >
          Keluar dari latihan?
        </h2>
        <p
          id="exit-dialog-desc"
          className="app-dialog-desc"
        >
          Latihan ini belum selesai. Progres yang belum disimpan akan hilang
          jika Anda keluar sekarang.
        </p>

        <div className="app-dialog-actions">
          <button
            ref={cancelRef}
            id="exit-dialog-cancel"
            type="button"
            onClick={onCancel}
            className="btn-ghost"
          >
            Batal
          </button>
          <button
            id="exit-dialog-confirm"
            type="button"
            onClick={onConfirm}
            className="btn-danger"
          >
            Keluar
          </button>
        </div>
      </div>
    </div>
  );
}
