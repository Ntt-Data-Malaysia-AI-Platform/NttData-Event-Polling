import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';
import type { Results } from './types';

/**
 * Loads results for a question and keeps them fresh via Supabase Realtime
 * (admin-only; RLS applies) with a polling fallback.
 */
export function useLiveResults(questionId: string | null, pollMs = 8000) {
  const [results, setResults] = useState<Results | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const load = useCallback(async () => {
    if (!questionId) {
      setResults(null);
      return;
    }
    const { data, error: err } = await supabase.rpc('get_question_results', { p_question_id: questionId });
    if (err) setError(err.message);
    else {
      setError(null);
      setResults(data as Results);
    }
  }, [questionId]);

  const schedule = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void load(), 250);
  }, [load]);

  useEffect(() => {
    setResults(null);
    void load();
    if (!questionId) return;
    const channel = supabase
      .channel(`results-${questionId}-${Math.random().toString(36).slice(2, 8)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'votes', filter: `question_id=eq.${questionId}` }, schedule)
      .subscribe();
    const poll = window.setInterval(() => void load(), pollMs);
    return () => {
      window.clearTimeout(timer.current);
      window.clearInterval(poll);
      void supabase.removeChannel(channel);
    };
  }, [questionId, load, schedule, pollMs]);

  return { results, error, reload: load };
}

let cachedSkew: number | null = null;

/**
 * Milliseconds to add to Date.now() to get the database server's clock. Countdowns
 * use server timestamps (voting_ends_at), so a wrong laptop clock must not skew them.
 */
export function useServerSkew(): number {
  const [skew, setSkew] = useState(cachedSkew ?? 0);
  useEffect(() => {
    if (cachedSkew !== null) return;
    let cancelled = false;
    (async () => {
      const t0 = Date.now();
      const { data, error } = await supabase.rpc('server_time');
      const t1 = Date.now();
      if (cancelled || error || !data) return;
      cachedSkew = new Date(data as string).getTime() - (t0 + t1) / 2;
      setSkew(cachedSkew);
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return skew;
}

/** Seconds remaining until an ISO timestamp, adjusted for client/server clock skew. */
export function useCountdown(endsAt: string | null | undefined, skewMs = 0) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!endsAt) {
      setLeft(null);
      return;
    }
    const tick = () => setLeft(Math.max(0, Math.ceil((new Date(endsAt).getTime() - (Date.now() + skewMs)) / 1000)));
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [endsAt, skewMs]);
  return left;
}

export function formatClock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function audienceUrl(eventId: string): string {
  return `${window.location.href.split('#')[0]}#/e/${eventId}`;
}
