import { supabase } from './supabase';

export interface Attendee {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  joinedAt: string;
}

/** participant id -> question id -> chosen option ids */
export type AnswerMap = Record<string, Record<string, string[]>>;

/** Reads every page of a query (the API returns at most 1000 rows per request). */
async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const size = 1000;
  const out: T[] = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < size) break;
  }
  return out;
}

export async function fetchAttendees(eventId: string): Promise<Attendee[]> {
  const rows = await fetchAll<{ id: string; full_name: string | null; email: string | null; phone: string | null; created_at: string }>((a, b) =>
    supabase.from('participants').select('id,full_name,email,phone,created_at').eq('event_id', eventId).order('created_at').order('id').range(a, b),
  );
  return rows.map((r) => ({ id: r.id, name: r.full_name, email: r.email, phone: r.phone, joinedAt: r.created_at }));
}

export async function fetchAnswers(eventId: string): Promise<AnswerMap> {
  const rows = await fetchAll<{ participant_id: string; question_id: string; option_id: string }>((a, b) =>
    supabase.from('votes').select('participant_id,question_id,option_id').eq('event_id', eventId).order('id').range(a, b),
  );
  const map: AnswerMap = {};
  for (const r of rows) ((map[r.participant_id] ??= {})[r.question_id] ??= []).push(r.option_id);
  return map;
}
