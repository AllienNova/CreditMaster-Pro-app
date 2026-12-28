"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * One wizard step's saved answers.
 *
 * `useOnboardingProgress` files answers under whatever step it last saw rather
 * than the page's own step, reports a failed load as an empty wizard, and does
 * not say whether completing a step was saved. Pages built on it therefore lost
 * answers on Back and moved on after a failed save. This hook pins the step,
 * waits for the load, and returns the outcome of every save.
 */

const PROGRESS_ENDPOINT = "/api/onboarding/progress";
const DRAFT_DELAY_MS = 1000;
const LAST_STEP = 5;

export type StepData = Record<string, unknown>;

export interface WizardProgress {
  current_step: number;
  completed_steps: number[];
  form_data: Record<string, StepData>;
}

export type LoadStatus = "loading" | "ready" | "error";

/**
 * Writes run one after another, across pages. A draft still in flight when the
 * next page loads would otherwise be missed by its read and then overwritten.
 */
let pendingWrites: Promise<unknown> = Promise.resolve();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Older versions of the profile step stored an SSN nothing used. Never re-save it. */
function withoutSsn(step: StepData): StepData {
  const { ssn: _ssn, ...rest } = step;
  return rest;
}

export function parseProgress(raw: unknown): WizardProgress {
  const source = isRecord(raw) ? raw : {};
  const formData: Record<string, StepData> = {};
  if (isRecord(source.form_data)) {
    for (const [key, value] of Object.entries(source.form_data)) {
      if (isRecord(value)) formData[key] = withoutSsn(value);
    }
  }
  return {
    current_step:
      typeof source.current_step === "number" ? source.current_step : 1,
    completed_steps: Array.isArray(source.completed_steps)
      ? source.completed_steps.filter((s): s is number => typeof s === "number")
      : [],
    form_data: formData,
  };
}

async function postProgress(progress: WizardProgress): Promise<boolean> {
  try {
    const response = await fetch(PROGRESS_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(progress),
    });
    return response.ok;
  } catch {
    return false;
  }
}

function queueWrite(progress: WizardProgress): Promise<boolean> {
  const write = pendingWrites.then(() => postProgress(progress));
  pendingWrites = write;
  return write;
}

export function useOnboardingStep(step: number) {
  const [status, setStatus] = useState<LoadStatus>("loading");
  const [progress, setProgress] = useState<WizardProgress | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const progressRef = useRef<WizardProgress | null>(null);
  const submittingRef = useRef(false);
  const draftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      await pendingWrites;
      const response = await fetch(PROGRESS_ENDPOINT);
      if (!response.ok) throw new Error(`Progress load: ${response.status}`);
      const loaded = parseProgress(await response.json());
      progressRef.current = loaded;
      setProgress(loaded);
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const flushDraft = useCallback(() => {
    if (!draftTimerRef.current || !progressRef.current) return;
    clearTimeout(draftTimerRef.current);
    draftTimerRef.current = null;
    void queueWrite(progressRef.current);
  }, []);

  // Leaving the page (Back, or a link) must not drop the last second of typing.
  useEffect(() => flushDraft, [flushDraft]);

  /** Keep what has been typed so far. Best effort: `completeStep` is the save that counts. */
  const saveDraft = useCallback(
    (data: StepData) => {
      const current = progressRef.current;
      if (!current) return;
      progressRef.current = {
        ...current,
        form_data: { ...current.form_data, [`step_${step}`]: data },
      };
      if (draftTimerRef.current) clearTimeout(draftTimerRef.current);
      draftTimerRef.current = setTimeout(flushDraft, DRAFT_DELAY_MS);
    },
    [step, flushDraft],
  );

  /**
   * Save this step as done. Resolves false when nothing was saved, including
   * when a save is already running, so a double click cannot submit twice.
   * `alsoSave` runs first; its rejection message is shown to the user.
   */
  const completeStep = useCallback(
    async (
      data: StepData,
      alsoSave?: () => Promise<void>,
    ): Promise<boolean> => {
      const current = progressRef.current;
      if (!current || submittingRef.current) return false;
      submittingRef.current = true;
      if (draftTimerRef.current) clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
      setSaving(true);
      setSaveError(null);

      try {
        await alsoSave?.();
        const next: WizardProgress = {
          current_step: Math.max(
            current.current_step,
            Math.min(step + 1, LAST_STEP),
          ),
          completed_steps: Array.from(
            new Set([...current.completed_steps, step]),
          ),
          form_data: { ...current.form_data, [`step_${step}`]: data },
        };
        progressRef.current = next;
        if (await queueWrite(next)) return true;
        setSaveError(
          "We couldn't save your answers. They're still on this page. Try again.",
        );
        return false;
      } catch (error) {
        setSaveError(
          error instanceof Error ? error.message : "Something went wrong.",
        );
        return false;
      } finally {
        submittingRef.current = false;
        setSaving(false);
      }
    },
    [step],
  );

  return {
    status,
    saved: progress?.form_data[`step_${step}`] ?? {},
    formData: progress?.form_data ?? {},
    retry: load,
    saveDraft,
    completeStep,
    saving,
    saveError,
  };
}
