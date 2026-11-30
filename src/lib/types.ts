export type EventStatus = 'draft' | 'live' | 'closed' | 'archived';
export type QuestionType = 'single' | 'multiple';
export type QuestionStatus = 'draft' | 'ready' | 'archived';

export interface EventRow {
  id: string;
  event_name: string;
  description: string | null;
  event_date: string | null;
  status: EventStatus;
  access_code_required: boolean;
  /** Attendees must give a name and email (phone optional) before voting. */
  collect_details: boolean;
  created_at: string;
}

export const MAX_QUESTIONS = 10;

export interface QuestionRow {
  id: string;
  event_id: string;
  question_text: string;
  description: string | null;
  question_type: QuestionType;
  max_selections: number;
  position: number;
  status: QuestionStatus;
  is_active: boolean;
  voting_open: boolean;
  results_visible: boolean;
  voting_duration_seconds: number | null;
  voting_ends_at: string | null;
  created_at: string;
}

export interface OptionRow {
  id: string;
  question_id: string;
  option_text: string;
  display_order: number;
}

export interface QuestionWithOptions extends QuestionRow {
  answer_options: OptionRow[];
}

export interface ResultOption {
  option_id: string;
  option_text: string;
  votes: number;
  percent: number;
}

export interface Results {
  question_id: string;
  respondents: number;
  total_selections: number;
  participants: number;
  options: ResultOption[];
}

export interface AudienceQuestion {
  id: string;
  number: number;
  question_text: string;
  description: string | null;
  question_type: QuestionType;
  max_selections: number;
  voting_open: boolean;
  voting_ends_at: string | null;
  options: { id: string; option_text: string }[];
  my_option_ids: string[];
  has_voted: boolean;
  results_visible: boolean;
  results: Results | null;
  /** This is the last (non-archived) question of the event. */
  is_last?: boolean;
  total_questions?: number;
}

export interface RecapItem {
  number: number;
  question_text: string;
  answers: { option_text: string; idx: number }[];
}

export interface AudienceState {
  event: { id: string; event_name: string; description: string | null; status: EventStatus };
  server_time: string;
  question: AudienceQuestion | null;
  /** The attendee, when the event collects details (name is null for anonymous events). */
  me?: { name: string | null } | null;
  /** True once the attendee has answered the last question. */
  completed?: boolean;
  total_questions?: number;
  /** The attendee's own answers; only present once completed. */
  recap?: RecapItem[] | null;
}
