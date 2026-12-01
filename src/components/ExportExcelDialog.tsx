import { useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import type { EventRow, QuestionWithOptions, Results } from '../lib/types';
import { COLUMN_DEFS, DEFAULT_COLUMNS, exportResultsXlsx, type ColumnKey, type Layout } from '../lib/excel';
import { fetchAttendees, fetchVotes } from '../lib/attendees';
import { ErrorBanner, Modal, Spinner } from './ui';

export default function ExportExcelDialog({
  event,
  questions,
  results,
  onClose,
}: {
  event: EventRow;
  questions: QuestionWithOptions[];
  results: Record<string, Results>;
  onClose: () => void;
}) {
  const [selectedQ, setSelectedQ] = useState<string[]>(questions.filter((q) => q.status !== 'archived').map((q) => q.id));
  const [columns, setColumns] = useState<ColumnKey[]>(DEFAULT_COLUMNS);
  const [layout, setLayout] = useState<Layout>('rows');
  const [withSubmissions, setWithSubmissions] = useState(event.collect_details);
  const [withAttendees, setWithAttendees] = useState(event.collect_details);
  const [withAnswers, setWithAnswers] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  async function download() {
    if (selectedQ.length === 0) return setError('Select at least one question.');
    if (columns.length === 0) return setError('Select at least one column.');
    setBusy(true);
    setError(null);
    try {
      const wantPeople = withSubmissions || withAttendees;
      const people = wantPeople
        ? {
            list: await fetchAttendees(event.id),
            votes: withSubmissions || withAnswers ? await fetchVotes(event.id) : [],
            attendeesSheet: withAttendees,
            answerColumns: withAttendees && withAnswers,
            submissionsSheet: withSubmissions,
          }
        : undefined;
      await exportResultsXlsx({ event, questions, results, selectedQuestionIds: selectedQ, columns, layout, people });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Export failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Export to Excel" onClose={onClose} wide>
      <div className="space-y-5">
        <ErrorBanner message={error} />

        <section>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Questions to include</h3>
            <div className="flex gap-2 text-xs">
              <button className="text-brand-600 hover:underline" onClick={() => setSelectedQ(questions.map((q) => q.id))}>All</button>
              <button className="text-brand-600 hover:underline" onClick={() => setSelectedQ([])}>None</button>
            </div>
          </div>
          <ul className="max-h-44 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
            {questions.map((q, i) => (
              <li key={q.id}>
                <label className="flex cursor-pointer items-start gap-2 rounded px-2 py-1 text-sm hover:bg-slate-50">
                  <input type="checkbox" className="mt-1" checked={selectedQ.includes(q.id)} onChange={() => setSelectedQ((p) => toggle(p, q.id))} />
                  <span><span className="text-slate-400">Q{i + 1}</span> {q.question_text}{q.status === 'archived' && <span className="ml-1 text-xs text-slate-400">(archived)</span>}</span>
                </label>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h3 className="mb-2 text-sm font-semibold">Layout</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {([
              ['rows', 'One row per answer option', 'Best for filtering and charts'],
              ['matrix', 'One row per question', 'Options spread across columns'],
            ] as const).map(([v, title, sub]) => (
              <label key={v} className={`cursor-pointer rounded-lg border p-3 text-sm ${layout === v ? 'border-brand-600 bg-brand-50' : 'border-slate-200'}`}>
                <input type="radio" name="layout" className="mr-2" checked={layout === v} onChange={() => setLayout(v)} />
                <span className="font-semibold">{title}</span>
                <span className="block pl-5 text-xs text-slate-500">{sub}</span>
              </label>
            ))}
          </div>
        </section>

        <section>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Columns to include</h3>
            <div className="flex gap-2 text-xs">
              <button className="text-brand-600 hover:underline" onClick={() => setColumns(COLUMN_DEFS.map((c) => c.key))}>All</button>
              <button className="text-brand-600 hover:underline" onClick={() => setColumns(DEFAULT_COLUMNS)}>Default</button>
            </div>
          </div>
          <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
            {COLUMN_DEFS.map((c) => {
              const disabled = layout === 'matrix' && (c.key === 'letter' || c.key === 'rank');
              return (
                <label key={c.key} className={`flex items-center gap-2 text-sm ${disabled ? 'opacity-40' : 'cursor-pointer'}`}>
                  <input type="checkbox" disabled={disabled} checked={columns.includes(c.key)} onChange={() => setColumns((p) => toggle(p, c.key))} />
                  {c.label}
                  {c.hint && <span className="text-xs text-slate-400">({c.hint})</span>}
                </label>
              );
            })}
          </div>
        </section>

        <section className="rounded-xl border border-gold-400/60 bg-white p-3">
          <h3 className="mb-2 text-sm font-semibold">Who submitted</h3>
          <label className="flex cursor-pointer items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={withSubmissions} onChange={(e) => setWithSubmissions(e.target.checked)} />
            <span>Add a <strong>Submissions</strong> sheet <span className="text-slate-500">(one row per person per question: name, email, phone, the question, their answer and when they submitted)</span></span>
          </label>
          <label className="mt-2 flex cursor-pointer items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={withAttendees} onChange={(e) => { setWithAttendees(e.target.checked); if (!e.target.checked) setWithAnswers(false); }} />
            <span>Add an <strong>Attendees</strong> sheet <span className="text-slate-500">(one row per person: name, email, phone, joined at, questions answered)</span></span>
          </label>
          <label className={`mt-2 flex items-start gap-2 pl-6 text-sm ${withAttendees ? 'cursor-pointer' : 'opacity-40'}`}>
            <input type="checkbox" className="mt-1" disabled={!withAttendees} checked={withAnswers} onChange={(e) => setWithAnswers(e.target.checked)} />
            <span>Include each attendee's answers <span className="text-slate-500">(shows how every person voted)</span></span>
          </label>
          {!event.collect_details && <p className="mt-2 pl-6 text-xs text-slate-500">This event is anonymous, so name, email and phone columns will be empty.</p>}
        </section>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={() => void download()} disabled={busy}>
            {busy ? <Spinner className="h-4 w-4" /> : <FileSpreadsheet className="h-4 w-4" />} Download .xlsx
          </button>
        </div>
      </div>
    </Modal>
  );
}
