import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarDays, Lock, Plus } from 'lucide-react';
import { supabase, errorMessage } from '../../lib/supabase';
import type { EventRow } from '../../lib/types';
import EventForm from '../../components/EventForm';
import { Badge, ErrorBanner, Spinner } from '../../components/ui';

export default function EventsPage() {
  const navigate = useNavigate();
  const [events, setEvents] = useState<EventRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [tab, setTab] = useState<'current' | 'history'>('current');

  const load = useCallback(async () => {
    const { data, error: err } = await supabase
      .from('events')
      .select('id,event_name,description,event_date,status,access_code_required,collect_details,created_at')
      .order('event_date', { ascending: false, nullsFirst: true })
      .order('created_at', { ascending: false });
    if (err) setError(errorMessage(err));
    else setEvents(data as EventRow[]);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const shown = (events ?? []).filter((e) => (tab === 'history' ? e.status === 'archived' || e.status === 'closed' : e.status === 'draft' || e.status === 'live'));

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Events</h1>
        <button className="btn-primary" onClick={() => setCreating(true)}>
          <Plus className="h-4 w-4" /> New event
        </button>
      </div>

      <div className="mt-4 inline-flex rounded-xl border border-glow/40 bg-navy-950/40 p-1 text-sm font-semibold">
        {(['current', 'history'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`rounded-lg px-4 py-1.5 capitalize transition ${tab === t ? 'bg-gold-500 text-navy-900 shadow' : 'text-sky-100 hover:bg-white/10'}`}>
            {t === 'current' ? 'Draft & live' : 'History'}
          </button>
        ))}
      </div>

      <div className="mt-4 space-y-3">
        <ErrorBanner message={error} />
        {!events && !error && <Spinner className="h-6 w-6 text-gold-400" />}
        {events && shown.length === 0 && (
          <div className="card p-8 text-center text-sm text-slate-500">
            {tab === 'history' ? 'No closed or archived events yet.' : 'No events yet. Create your first event to get started.'}
          </div>
        )}
        {shown.map((e) => (
          <Link key={e.id} to={`/admin/events/${e.id}`} className="card flex items-center justify-between gap-3 p-4 transition hover:border-gold-500 hover:shadow-[0_0_18px_rgba(247,179,43,0.35)]">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate font-semibold">{e.event_name}</h2>
                <Badge status={e.status} />
                {e.access_code_required && <Lock className="h-3.5 w-3.5 text-slate-400" aria-label="Access code required" />}
              </div>
              {e.description && <p className="mt-1 truncate text-sm text-slate-500">{e.description}</p>}
            </div>
            {e.event_date && (
              <span className="flex shrink-0 items-center gap-1 text-sm text-slate-500">
                <CalendarDays className="h-4 w-4" /> {e.event_date}
              </span>
            )}
          </Link>
        ))}
      </div>

      {creating && (
        <EventForm
          onClose={() => setCreating(false)}
          onSaved={(id) => {
            setCreating(false);
            navigate(`/admin/events/${id}`);
          }}
        />
      )}
    </div>
  );
}
