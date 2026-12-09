'use client';

import { useEffect, useRef } from 'react';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

interface ReviewExitDialogProps {
  open: boolean;
  reviewed: number;
  total: number;
  saveState: SaveState;
  saveMessage: string;
  onCancel: () => void;
  onSaveAndExit: () => void;
}

export function ReviewExitDialog({
  open,
  reviewed,
  total,
  saveState,
  saveMessage,
  onCancel,
  onSaveAndExit,
}: ReviewExitDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) cancelRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && saveState !== 'saving') {
        event.preventDefault();
        onCancel();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onCancel, open, saveState]);

  if (!open) return null;

  return (
    <div
      className="app-dialog-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-exit-title"
      aria-describedby="review-exit-description"
      onClick={(event) => {
        if (event.target === event.currentTarget && saveState !== 'saving') onCancel();
      }}
    >
      <div className="app-dialog">
        <h2 id="review-exit-title" className="app-dialog-title">
          Keluar dari Review Kotoba?
        </h2>
        <p id="review-exit-description" className="app-dialog-desc">
          Kamu sudah mereview <strong>{reviewed}</strong> dari {total} kartu.
          Simpan kartu yang sudah dikerjakan sebelum keluar?
        </p>
        {saveMessage && (
          <p className={`app-dialog-note ${saveState === 'error' ? 'is-error' : ''}`} role={saveState === 'error' ? 'alert' : undefined}>
            {saveMessage}
          </p>
        )}
        
        <div className="app-dialog-actions">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            disabled={saveState === 'saving'}
            className="btn-ghost"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={onSaveAndExit}
            disabled={saveState === 'saving' || reviewed === 0}
            className="btn-primary"
          >
            {saveState === 'saving' ? 'Menyimpan…' : saveState === 'error' ? 'Coba Lagi' : 'Simpan & Keluar'}
          </button>
        </div>
      </div>
    </div>
  );
}
