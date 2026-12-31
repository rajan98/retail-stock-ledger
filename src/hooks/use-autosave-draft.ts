"use client";

// Debounced server autosave of a draft being edited. Deliberately nothing in browser storage: restricted drafts must
// never persist on the device (spec 11 §2.3).
import { useEffect, useEffectEvent, useState } from "react";

export type AutosaveStatus = "idle" | "pending" | "saving" | "saved" | "error";

export type AutosaveOptions<T> = {
  /** The draft as it would be saved; changes are detected by its JSON text. */
  value: T;
  /** Saves to the server; false when it failed (e.g. invalid input or a version conflict). */
  save: (value: T) => Promise<boolean>;
  /** Off while the draft cannot be saved yet, e.g. without lines. */
  enabled?: boolean;
  delayMs?: number;
};

/**
 * Saves `delayMs` after the last change; one save at a time, and changes made during a save are saved after it. The
 * value at mount counts as saved. A failed value is not retried until it changes.
 */
export function useAutosaveDraft<T>({ value, save, enabled = true, delayMs = 10_000 }: AutosaveOptions<T>) {
  const snapshot = JSON.stringify(value);
  const [sent, setSent] = useState(snapshot);
  const [saving, setSaving] = useState(false);
  const [outcome, setOutcome] = useState<"idle" | "saved" | "error">("idle");
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const dirty = enabled && snapshot !== sent;

  const run = useEffectEvent(async () => {
    setSaving(true);
    setSent(snapshot);
    let ok = false;
    try {
      ok = await save(value);
    } catch {
      ok = false;
    }
    setSaving(false);
    setOutcome(ok ? "saved" : "error");
    if (ok) setSavedAt(new Date());
  });

  useEffect(() => {
    if (!dirty || saving) return;
    const timer = setTimeout(() => void run(), delayMs);
    return () => clearTimeout(timer);
    // `snapshot` restarts the wait on every change.
  }, [snapshot, dirty, saving, delayMs]);

  /** Call after saving by other means (e.g. a Save button) so the value is not saved again. */
  const markSaved = () => {
    setSent(snapshot);
    setOutcome("saved");
    setSavedAt(new Date());
  };

  const status: AutosaveStatus = saving ? "saving" : dirty ? "pending" : outcome;
  return { status, savedAt, markSaved };
}
