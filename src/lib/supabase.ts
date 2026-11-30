import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isConfigured = Boolean(url && anonKey);

export const supabase = createClient(url ?? 'http://localhost:54321', anonKey ?? 'missing-anon-key', {
  auth: { persistSession: true, autoRefreshToken: true },
  realtime: { params: { eventsPerSecond: 10 } },
});

const ERROR_MESSAGES: Record<string, string> = {
  event_not_found: 'This event could not be found.',
  event_not_live: 'This event is not live right now.',
  invalid_access_code: 'That access code is not correct.',
  invalid_token: 'Your session could not be verified. Please reload the page.',
  not_joined: 'Please reload the page to rejoin the event.',
  question_not_found: 'That question no longer exists.',
  question_not_active: 'This question is no longer active.',
  voting_closed: 'Voting has closed for this question.',
  invalid_selection: 'Please choose a valid number of answers.',
  invalid_option: 'One of the selected answers is not valid.',
  already_voted: 'You have already voted on this question.',
  max_selections_exceeded: 'You selected too many answers.',
  results_hidden: 'Results are not available yet.',
  forbidden: 'You do not have permission to do that.',
  question_has_votes: 'This question already has votes. Reset its votes before changing the voting type.',
  need_at_least_two_options: 'Add at least two answer options.',
  invalid_max_selections: 'Maximum selections must be between 2 and the number of options.',
  question_archived: 'Archived questions cannot be activated.',
  access_code_too_short: 'The access code must be at least 4 characters.',
  details_required: 'Please enter your name and email to join.',
  invalid_name: 'Please enter your full name (2–100 characters).',
  invalid_email: 'Please enter a valid email address.',
  invalid_phone: 'Phone number can only contain digits, spaces, + - ( ) and be 6–20 characters.',
  max_questions_reached: 'An event can have at most 10 questions. Delete one to add another.',
};

/** Turns a Supabase/Postgres error into a friendly message. */
export function errorMessage(err: unknown): string {
  const raw =
    err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : String(err);
  const code = Object.keys(ERROR_MESSAGES).find((k) => raw.includes(k));
  if (code) return ERROR_MESSAGES[code];
  if (/Failed to fetch|NetworkError/i.test(raw)) return 'Network problem. Please check your connection.';
  return raw || 'Something went wrong.';
}

export function errorCode(err: unknown): string {
  const raw =
    err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : String(err);
  return Object.keys(ERROR_MESSAGES).find((k) => raw.includes(k)) ?? '';
}
