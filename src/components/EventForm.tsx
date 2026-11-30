import { useState, type FormEvent } from 'react';
import { supabase, errorMessage } from '../lib/supabase';
import type { EventRow, EventStatus } from '../lib/types';
import { ErrorBanner, Modal, Spinner } from './ui';

export default function EventForm({
  event,
  onClose,
  onSaved,
}: {
  event?: EventRow;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const [name, setName] = useState(event?.event_name ?? '');
  const [description, setDescription] = useState(event?.description ?? '');
  const [date, setDate] = useState(event?.event_date ?? '');
  const [status, setStatus] = useState<EventStatus>(event?.status ?? 'draft');
  const [code, setCode] = useState('');
  const [clearCode, setClearCode] = useState(false);
  const [collectDetails, setCollectDetails] = useState(event?.collect_details ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { data, error: err } = await supabase.rpc('admin_save_event', {
      p_id: event?.id ?? null,
      p_name: name,
      p_description: description.trim() || null,
      p_date: date || null,
      p_status: status,
      p_access_code: code || null,
      p_clear_access_code: clearCode,
      p_collect_details: collectDetails,
    });
    setBusy(false);
    if (err) setError(errorMessage(err));
    else onSaved(data as string);
  }

  return (
    <Modal title={event ? 'Edit event' : 'Create event'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <ErrorBanner message={error} />
        <div>
          <label className="label" htmlFor="ev-name">Event name</label>
          <input id="ev-name" className="input" required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="ev-desc">Description</label>
          <textarea id="ev-desc" className="input" rows={3} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="ev-date">Event date</label>
            <input id="ev-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="ev-status">Status</label>
            <select id="ev-status" className="input" value={status} onChange={(e) => setStatus(e.target.value as EventStatus)}>
              <option value="draft">Draft (audience cannot join)</option>
              <option value="live">Live</option>
              <option value="closed">Closed</option>
              <option value="archived">Archived</option>
            </select>
          </div>
        </div>
        <div>
          <label className="label" htmlFor="ev-code">
            Access code {event?.access_code_required && <span className="font-normal text-slate-500">(currently set — leave blank to keep)</span>}
          </label>
          <input
            id="ev-code"
            className="input"
            placeholder="Optional, at least 4 characters"
            minLength={4}
            maxLength={64}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            disabled={clearCode}
            autoComplete="off"
          />
          <p className="mt-1 text-xs text-slate-500">Stored only as a hash — write it down, it cannot be shown again.</p>
          {event?.access_code_required && (
            <label className="mt-2 flex items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={clearCode} onChange={(e) => setClearCode(e.target.checked)} /> Remove access code
            </label>
          )}
        </div>
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-gold-400/60 bg-white p-3">
          <input type="checkbox" className="mt-1 h-4 w-4" checked={collectDetails} onChange={(e) => setCollectDetails(e.target.checked)} />
          <span className="text-sm">
            <span className="font-bold text-navy-900">Ask attendees for their details</span>
            <span className="block text-navy-800/80">Name and email are required, phone number is optional. Turn off for fully anonymous voting.</span>
          </span>
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy}>
            {busy && <Spinner className="h-4 w-4" />} {event ? 'Save changes' : 'Create event'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
