import { useState } from 'react';
import { errorMessage, supabase } from './supabase';
import { useCountdown, useLiveResults, useServerSkew } from './hooks';
import type { QuestionWithOptions } from './types';

export const DEFAULT_SECONDS = 30;

export type RunPhase = 'idle' | 'voting' | 'results';

/**
 * The guided "run the poll" flow, shared by the presentation screen and the admin Live control tab.
 *
 *   idle    -> start(q)  : one click opens voting with the question's timer (30 s by default)
 *   voting  -> reveal(q) : closes voting and shows results to everyone
 *   results -> start(next) or stop(last)
 *
 * The phase is derived from the database row, so every screen (and reload) agrees.
 */
export function usePollRunner(questions: QuestionWithOptions[], reload: () => Promise<void> | void) {
  const skew = useServerSkew();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runnable = questions.filter((q) => q.status !== 'archived');
  const active = questions.find((q) => q.is_active && q.status !== 'archived') ?? null;
  const numberOf = (q: QuestionWithOptions) => questions.findIndex((x) => x.id === q.id) + 1;
  const number = active ? numberOf(active) : 0;
  const activeIdx = active ? runnable.findIndex((q) => q.id === active.id) : -1;
  const nextQuestion = activeIdx >= 0 ? runnable[activeIdx + 1] ?? null : runnable[0] ?? null;
  const phase: RunPhase = !active ? 'idle' : active.results_visible && !active.voting_open ? 'results' : 'voting';

  const { results } = useLiveResults(active?.id ?? null, 4000);
  const left = useCountdown(active?.voting_open ? active.voting_ends_at : null, skew);
  const total = active?.voting_duration_seconds ?? DEFAULT_SECONDS;
  const timeUp = phase === 'voting' && (left === 0 || active?.voting_open === false);

  async function act(fn: () => PromiseLike<{ error: unknown }>) {
    setBusy(true);
    setError(null);
    const { error: err } = await fn();
    if (err) setError(errorMessage(err));
    await reload();
    setBusy(false);
  }

  const start = (q: QuestionWithOptions) => act(() => supabase.rpc('admin_start_question', { p_question_id: q.id, p_seconds: DEFAULT_SECONDS }));
  const reveal = (q: QuestionWithOptions) => act(() => supabase.rpc('admin_reveal_results', { p_question_id: q.id }));
  const stop = (q: QuestionWithOptions) => act(() => supabase.rpc('admin_set_active', { p_question_id: q.id, p_active: false }));

  return { runnable, active, number, numberOf, nextQuestion, phase, results, left, total, timeUp, busy, error, start, reveal, stop };
}
