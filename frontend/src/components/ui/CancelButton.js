'use client';

import { useEffect, useRef, useState } from 'react';
import Button from '@/components/ui/Button';

/**
 * A Cancel button for work that is already running. Cancelling can't be undone, so by
 * default it first asks "are you sure?" in place; `confirm={false}` skips that for cheap,
 * quick things. The question's safe default is "Keep going" (it gets the focus, and
 * Escape picks it), so a stray Enter or click never cancels by accident.
 *
 * `onCancel` does the actual cancelling (an API call). If it throws, the message is shown
 * under the button and the work carries on; on success the parent decides what to show next.
 */
export default function CancelButton({
  onCancel,
  label = 'Cancel',
  question = 'Cancel this? It can’t be undone.',
  confirmLabel = 'Yes, cancel',
  keepLabel = 'Keep going',
  confirm = true,
  size = 'sm',
  className = '',
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const keepRef = useRef(null);

  useEffect(() => {
    if (asking) keepRef.current?.focus();
  }, [asking]);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      await onCancel();
      setAsking(false);
    } catch (err) {
      setError(err?.message || 'Could not cancel. Please try again.');
      setAsking(false);
    } finally {
      setBusy(false);
    }
  }

  if (asking) {
    return (
      <div
        role="group"
        aria-label="Confirm cancel"
        onKeyDown={(e) => {
          if (e.key === 'Escape') setAsking(false);
        }}
        className={`flex w-full max-w-xs flex-col items-end gap-2 rounded-lg border border-mist bg-white p-3 text-right shadow-sm ${className}`}
      >
        <p className="text-[13px] leading-snug text-graphite">{question}</p>
        <div className="flex gap-2">
          <Button ref={keepRef} variant="secondary" size="sm" onClick={() => setAsking(false)} disabled={busy}>
            {keepLabel}
          </Button>
          <Button variant="danger" size="sm" onClick={run} loading={busy}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className={`flex flex-col items-end gap-1 ${className}`}>
      <Button variant="ghost" size={size} onClick={confirm ? () => setAsking(true) : run} loading={busy}>
        {label}
      </Button>
      {error && (
        <p role="alert" className="max-w-xs text-right text-[12px] leading-snug text-tally">
          {error}
        </p>
      )}
    </div>
  );
}
