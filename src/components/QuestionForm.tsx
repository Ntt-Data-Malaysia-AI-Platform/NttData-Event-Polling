import { useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { supabase, errorMessage } from '../lib/supabase';
import type { QuestionStatus, QuestionType, QuestionWithOptions } from '../lib/types';
import { ErrorBanner, Modal, Spinner } from './ui';

interface OptDraft {
  id: string | null;
  text: string;
  key: number;
}

let keySeq = 0;

export default function QuestionForm({
  eventId,
  question,
  onClose,
  onSaved,
}: {
  eventId: string;
  question?: QuestionWithOptions;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [text, setText] = useState(question?.question_text ?? '');
  const [description, setDescription] = useState(question?.description ?? '');
  const [type, setType] = useState<QuestionType>(question?.question_type ?? 'single');
  const [max, setMax] = useState(question?.max_selections && question.max_selections > 1 ? question.max_selections : 2);
  const [duration, setDuration] = useState<string>(question ? (question.voting_duration_seconds ? String(question.voting_duration_seconds) : '') : '30');
  const [status, setStatus] = useState<QuestionStatus>(question?.status ?? 'ready');
  const [options, setOptions] = useState<OptDraft[]>(
    question
      ? [...question.answer_options]
          .sort((a, b) => a.display_order - b.display_order)
          .map((o) => ({ id: o.id, text: o.option_text, key: keySeq++ }))
      : [0, 1, 2, 3].map(() => ({ id: null, text: '', key: keySeq++ })),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filled = options.filter((o) => o.text.trim());

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (filled.length < 2) return setError('Add at least two answer options.');
    if (type === 'multiple' && (max < 2 || max > filled.length)) {
      return setError('Maximum selections must be between 2 and the number of options.');
    }
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.rpc('admin_save_question', {
      p_id: question?.id ?? null,
      p_event_id: eventId,
      p_text: text,
      p_description: description.trim() || null,
      p_type: type,
      p_max: type === 'single' ? 1 : max,
      p_duration: duration ? Number(duration) : null,
      p_status: status,
      p_options: filled.map((o) => ({ id: o.id, text: o.text })),
    });
    setBusy(false);
    if (err) setError(errorMessage(err));
    else onSaved();
  }

  return (
    <Modal title={question ? 'Edit question' : 'Add question'} onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-4">
        <ErrorBanner message={error} />
        <div>
          <label className="label" htmlFor="q-text">Question title</label>
          <input id="q-text" className="input" required maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="q-desc">Description (optional)</label>
          <textarea id="q-desc" className="input" rows={2} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>

        <div>
          <span className="label">Answer options</span>
          <div className="space-y-2">
            {options.map((o, i) => (
              <div key={o.key} className="flex items-center gap-2">
                <span className="w-6 text-center text-sm font-semibold text-slate-400">{String.fromCharCode(65 + i)}</span>
                <input
                  className="input"
                  placeholder={`Option ${i + 1}`}
                  maxLength={300}
                  value={o.text}
                  aria-label={`Option ${i + 1}`}
                  onChange={(e) => setOptions((prev) => prev.map((p) => (p.key === o.key ? { ...p, text: e.target.value } : p)))}
                />
                <button
                  type="button"
                  className="btn-ghost btn-sm"
                  aria-label={`Remove option ${i + 1}`}
                  disabled={options.length <= 2}
                  onClick={() => setOptions((prev) => prev.filter((p) => p.key !== o.key))}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
          {options.length < 10 && (
            <button type="button" className="btn-ghost btn-sm mt-2" onClick={() => setOptions((p) => [...p, { id: null, text: '', key: keySeq++ }])}>
              <Plus className="h-4 w-4" /> Add option
            </button>
          )}
          {question && <p className="mt-1 text-xs text-amber-700">Removing an option also deletes the votes cast for it.</p>}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="q-type">Voting type</label>
            <select id="q-type" className="input" value={type} onChange={(e) => setType(e.target.value as QuestionType)}>
              <option value="single">Single choice</option>
              <option value="multiple">Multiple choice</option>
            </select>
          </div>
          {type === 'multiple' && (
            <div>
              <label className="label" htmlFor="q-max">Maximum selections</label>
              <input id="q-max" type="number" className="input" min={2} max={Math.max(2, filled.length)} value={max} onChange={(e) => setMax(Number(e.target.value))} />
            </div>
          )}
          <div>
            <label className="label" htmlFor="q-dur">Voting duration (seconds)</label>
            <input id="q-dur" type="number" className="input" min={5} max={86400} placeholder="30 (default)" value={duration} onChange={(e) => setDuration(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="q-status">Question status</label>
            <select id="q-status" className="input" value={status} onChange={(e) => setStatus(e.target.value as QuestionStatus)}>
              <option value="draft">Draft</option>
              <option value="ready">Ready</option>
              <option value="archived">Archived</option>
            </select>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy}>
            {busy && <Spinner className="h-4 w-4" />} {question ? 'Save question' : 'Add question'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
