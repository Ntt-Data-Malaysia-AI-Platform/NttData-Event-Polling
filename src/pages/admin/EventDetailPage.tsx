import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Archive, ArrowLeft, BarChart3, Copy, Download, Eye, EyeOff, MonitorPlay, Pencil, Play, Plus, QrCode,
  RotateCcw, Square, Trash2, Users, Lock, Check, FileSpreadsheet, Radio, User, Mail, Phone,
} from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import { Bar, BarChart, Cell, ResponsiveContainer, XAxis, YAxis, Tooltip } from 'recharts';
import { supabase, errorMessage } from '../../lib/supabase';
import { audienceUrl, formatClock, useCountdown, useLiveResults, useServerSkew } from '../../lib/hooks';
import { downloadCsv, safeFilename } from '../../lib/csv';
import { MAX_QUESTIONS, type EventRow, type QuestionWithOptions, type Results } from '../../lib/types';
import EventForm from '../../components/EventForm';
import ExportExcelDialog from '../../components/ExportExcelDialog';
import OverallSummary from '../../components/OverallSummary';
import { optionColor } from '../../lib/palette';
import QuestionForm from '../../components/QuestionForm';
import { ResultBars } from '../../components/ResultBars';
import LiveControl from '../../components/LiveControl';
import { Badge, ConfirmDialog, ErrorBanner, Spinner } from '../../components/ui';

type Tab = 'questions' | 'live' | 'share' | 'results';
type Pending =
  | { kind: 'reset' | 'archive' | 'delete'; q: QuestionWithOptions }
  | { kind: 'archive-event' };

export default function EventDetailPage() {
  const { eventId = '' } = useParams();
  const navigate = useNavigate();
  const [event, setEvent] = useState<EventRow | null>(null);
  const [questions, setQuestions] = useState<QuestionWithOptions[]>([]);
  const [tab, setTab] = useState<Tab>('questions');
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [editingEvent, setEditingEvent] = useState(false);
  const [editingQ, setEditingQ] = useState<QuestionWithOptions | 'new' | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [ev, qs] = await Promise.all([
      supabase.from('events').select('id,event_name,description,event_date,status,access_code_required,collect_details,created_at').eq('id', eventId).maybeSingle(),
      supabase.from('questions').select('*, answer_options(*)').eq('event_id', eventId).order('position').order('created_at'),
    ]);
    if (ev.error || qs.error) setError(errorMessage(ev.error ?? qs.error));
    else if (!ev.data) setError('Event not found.');
    else {
      setError(null);
      setEvent(ev.data as EventRow);
      setQuestions(qs.data as QuestionWithOptions[]);
    }
    setLoaded(true);
  }, [eventId]);

  useEffect(() => {
    void load();
    const ch = supabase
      .channel(`event-questions-${eventId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'questions', filter: `event_id=eq.${eventId}` }, () => void load())
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [eventId, load]);

  async function run(fn: () => PromiseLike<{ error: unknown }>) {
    setError(null);
    const { error: err } = await fn();
    if (err) setError(errorMessage(err));
    await load();
  }

  async function confirmPending() {
    if (!pending) return;
    setBusy(true);
    if (pending.kind === 'archive-event') {
      await run(() => supabase.rpc('admin_save_event', {
        p_id: eventId, p_name: event!.event_name, p_description: event!.description,
        p_date: event!.event_date, p_status: 'archived', p_access_code: null, p_clear_access_code: false,
      }));
    } else if (pending.kind === 'reset') {
      await run(() => supabase.from('votes').delete().eq('question_id', pending.q.id));
    } else if (pending.kind === 'archive') {
      await run(() => supabase.rpc('admin_save_question', {
        p_id: pending.q.id, p_event_id: eventId, p_text: pending.q.question_text, p_description: pending.q.description,
        p_type: pending.q.question_type, p_max: pending.q.max_selections, p_duration: pending.q.voting_duration_seconds,
        p_status: 'archived',
        p_options: pending.q.answer_options.sort((a, b) => a.display_order - b.display_order).map((o) => ({ id: o.id, text: o.option_text })),
      }));
    } else {
      await run(() => supabase.from('questions').delete().eq('id', pending.q.id));
    }
    setBusy(false);
    setPending(null);
  }

  if (!loaded) return <Spinner className="h-6 w-6 text-gold-400" />;
  if (!event) {
    return (
      <div className="space-y-3">
        <ErrorBanner message={error ?? 'Event not found.'} />
        <Link to="/admin" className="btn-secondary">Back to events</Link>
      </div>
    );
  }

  const live = event.status === 'live';
  const confirmText: Record<string, { title: string; message: string; label: string }> = {
    reset: { title: 'Reset votes?', message: 'This permanently deletes every vote cast for this question. This cannot be undone.', label: 'Reset votes' },
    archive: { title: 'Archive question?', message: 'The question will be deactivated and hidden from the audience. Its results stay available in the Results tab.', label: 'Archive' },
    delete: { title: 'Delete question?', message: 'The question, its options and all of its votes will be permanently deleted.', label: 'Delete' },
    'archive-event': { title: 'Archive event?', message: 'The audience will no longer be able to join. Results remain available under History.', label: 'Archive event' },
  };

  return (
    <div className="space-y-5">
      <Link to="/admin" className="inline-flex items-center gap-1 text-sm text-sky-200 hover:text-white">
        <ArrowLeft className="h-4 w-4" /> All events
      </Link>

      <div className="card flex flex-wrap items-start justify-between gap-4 p-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold">{event.event_name}</h1>
            <Badge status={event.status} />
            {event.access_code_required && <Lock className="h-4 w-4 text-slate-400" aria-label="Access code required" />}
          </div>
          {event.description && <p className="mt-1 text-sm text-slate-600">{event.description}</p>}
          {event.event_date && <p className="mt-1 text-sm text-slate-400">{event.event_date}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-secondary btn-sm" onClick={() => setEditingEvent(true)}><Pencil className="h-4 w-4" /> Edit</button>
          {event.status !== 'live' && event.status !== 'archived' && (
            <button className="btn-secondary btn-sm" onClick={() => void run(() => supabase.rpc('admin_save_event', { p_id: eventId, p_name: event.event_name, p_description: event.description, p_date: event.event_date, p_status: 'live', p_access_code: null, p_clear_access_code: false }))}>
              <Play className="h-4 w-4" /> Go live
            </button>
          )}
          {live && (
            <button className="btn-secondary btn-sm" onClick={() => void run(() => supabase.rpc('admin_save_event', { p_id: eventId, p_name: event.event_name, p_description: event.description, p_date: event.event_date, p_status: 'closed', p_access_code: null, p_clear_access_code: false }))}>
              <Square className="h-4 w-4" /> Close event
            </button>
          )}
          {event.status !== 'archived' && (
            <button className="btn-secondary btn-sm" onClick={() => setPending({ kind: 'archive-event' })}><Archive className="h-4 w-4" /> Archive</button>
          )}
          <a className="btn-primary btn-sm" href={`#/present/${eventId}`} target="_blank" rel="noreferrer">
            <MonitorPlay className="h-4 w-4" /> Presentation
          </a>
        </div>
      </div>

      <ErrorBanner message={error} />

      <div className="flex gap-1 overflow-x-auto border-b border-glow/30 text-sm font-semibold">
        {([['questions', 'Questions', BarChart3], ['live', 'Live control', Radio], ['share', 'QR & share', QrCode], ['results', 'Results', Users]] as const).map(([id, label, Icon]) => (
          <button key={id} onClick={() => setTab(id)} className={`-mb-px flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 ${tab === id ? 'border-gold-500 text-gold-300' : 'border-transparent text-sky-200 hover:text-white'}`}>
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>

      {tab === 'questions' && (
        <div className="space-y-4">
          {!live && <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">The event is {event.status}. Set it to <strong>Live</strong> so the audience can join and vote.</div>}
          <AttendeeFieldsCard
            event={event}
            busy={busy}
            onToggle={() => void run(() => supabase.rpc('admin_save_event', {
              p_id: eventId, p_name: event.event_name, p_description: event.description, p_date: event.event_date,
              p_status: event.status, p_access_code: null, p_clear_access_code: false, p_collect_details: !event.collect_details,
            }))}
          />
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn-primary" disabled={questions.length >= MAX_QUESTIONS} onClick={() => setEditingQ('new')}><Plus className="h-4 w-4" /> Add question</button>
            <span className={`rounded-full border px-3 py-1 text-sm font-bold ${questions.length >= MAX_QUESTIONS ? 'border-gold-400 bg-gold-500/20 text-gold-300' : 'border-glow/40 text-sky-200'}`}>
              {questions.length}/{MAX_QUESTIONS} questions
            </span>
            {questions.length >= MAX_QUESTIONS && <span className="text-sm text-sky-200">Maximum reached. Delete a question to add another.</span>}
          </div>
          {questions.length === 0 && <div className="card p-8 text-center text-sm text-slate-500">No questions yet.</div>}
          {questions.map((q, i) => (
            <QuestionCard
              key={q.id}
              q={q}
              number={i + 1}
              onEdit={() => setEditingQ(q)}
              onAction={(p) => setPending({ kind: p, q })}
              onRun={run}
            />
          ))}
        </div>
      )}

      {tab === 'live' && <LiveControl event={event} questions={questions} reload={load} onOpenResults={() => setTab('results')} />}
      {tab === 'share' && <SharePanel event={event} />}
      {tab === 'results' && <ResultsPanel event={event} questions={questions} />}

      {editingEvent && <EventForm event={event} onClose={() => setEditingEvent(false)} onSaved={() => { setEditingEvent(false); void load(); }} />}
      {editingQ && (
        <QuestionForm
          eventId={eventId}
          question={editingQ === 'new' ? undefined : editingQ}
          onClose={() => setEditingQ(null)}
          onSaved={() => { setEditingQ(null); void load(); }}
        />
      )}
      {pending && (
        <ConfirmDialog
          title={confirmText[pending.kind].title}
          message={confirmText[pending.kind].message}
          confirmLabel={confirmText[pending.kind].label}
          danger={pending.kind !== 'archive' && pending.kind !== 'archive-event'}
          busy={busy}
          onConfirm={() => void confirmPending().then(() => pending.kind === 'archive-event' && navigate('/admin'))}
          onCancel={() => setPending(null)}
        />
      )}
    </div>
  );
}

/** The default details every attendee gives before the first question. */
function AttendeeFieldsCard({ event, busy, onToggle }: { event: EventRow; busy: boolean; onToggle: () => void }) {
  const on = event.collect_details;
  const fields = [
    { icon: User, label: 'Name', hint: 'Full name', required: true },
    { icon: Mail, label: 'Email address', hint: 'One registration per email', required: true },
    { icon: Phone, label: 'Phone number', hint: 'Attendees may leave this blank', required: false },
  ];
  return (
    <section className="card p-4" aria-label="Default attendee details">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-extrabold">Default attendee details</h2>
          <p className="text-sm text-navy-800/80">
            {on ? 'Asked once, before Q1, for every attendee.' : 'Turned off: attendees vote anonymously.'}
          </p>
        </div>
        <button
          role="switch"
          aria-checked={on}
          aria-label="Ask attendees for their details"
          disabled={busy}
          onClick={onToggle}
          className={`relative h-7 w-12 shrink-0 rounded-full border-2 transition ${on ? 'border-gold-500 bg-gold-500' : 'border-navy-800/30 bg-slate-200'} disabled:opacity-60`}
        >
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} />
        </button>
      </div>
      <ol className={`mt-3 grid gap-2 sm:grid-cols-3 ${on ? '' : 'opacity-45'}`}>
        {fields.map((f, i) => (
          <li key={f.label} className="flex items-center gap-3 rounded-xl border border-gold-400/50 bg-white px-3 py-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gold-500 text-navy-900">
              <f.icon className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="flex items-center gap-2 text-sm font-bold">
                <span className="text-navy-800/50">{i + 1}.</span> {f.label}
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${f.required ? 'bg-navy-900 text-white' : 'bg-slate-200 text-slate-600'}`}>
                  {f.required ? 'Required' : 'Optional'}
                </span>
              </span>
              <span className="block truncate text-xs text-navy-800/70">{f.hint}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function QuestionCard({
  q, number, onEdit, onAction, onRun,
}: {
  q: QuestionWithOptions;
  number: number;
  onEdit: () => void;
  onAction: (kind: 'reset' | 'archive' | 'delete') => void;
  onRun: (fn: () => PromiseLike<{ error: unknown }>) => Promise<void>;
}) {
  const archived = q.status === 'archived';
  const { results } = useLiveResults(q.is_active ? q.id : null);
  const skew = useServerSkew();
  const left = useCountdown(q.voting_open ? q.voting_ends_at : null, skew);

  return (
    <div className={`card p-5 ${q.is_active ? 'ring-2 ring-glow shadow-[0_0_22px_rgba(88,176,255,0.45)]' : ''} ${archived ? 'opacity-70' : ''}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-slate-400">Q{number}</span>
            {q.is_active && <Badge status="active">Active</Badge>}
            {q.voting_open ? <Badge status="live">Voting open{left !== null ? ` · ${formatClock(left)}` : ''}</Badge> : q.is_active && <Badge status="closed">Voting closed</Badge>}
            <Badge status={q.status} />
            <span className="text-xs text-slate-400">{q.question_type === 'single' ? 'Single choice' : `Up to ${q.max_selections} choices`}</span>
          </div>
          <h3 className="mt-1 text-lg font-semibold">{q.question_text}</h3>
          {q.description && <p className="text-sm text-slate-500">{q.description}</p>}
          <ol className="mt-2 list-inside list-[upper-alpha] text-sm text-slate-600">
            {[...q.answer_options].sort((a, b) => a.display_order - b.display_order).map((o) => <li key={o.id}>{o.option_text}</li>)}
          </ol>
        </div>
        <div className="flex flex-wrap gap-2">
          {!archived && (
            <>
              {q.voting_open ? (
                <button className="btn-secondary btn-sm" onClick={() => void onRun(() => supabase.rpc('admin_set_voting', { p_question_id: q.id, p_open: false }))}><Square className="h-4 w-4" /> Close voting</button>
              ) : (
                <button className="btn-primary btn-sm" onClick={() => void onRun(() => supabase.rpc('admin_start_question', { p_question_id: q.id, p_seconds: 30 }))}><Play className="h-4 w-4" /> Open voting</button>
              )}
              {q.is_active ? (
                <button className="btn-secondary btn-sm" onClick={() => void onRun(() => supabase.rpc('admin_set_active', { p_question_id: q.id, p_active: false }))}>Deactivate</button>
              ) : (
                <button className="btn-secondary btn-sm" onClick={() => void onRun(() => supabase.rpc('admin_set_active', { p_question_id: q.id, p_active: true }))}>Activate</button>
              )}
              <button className="btn-secondary btn-sm" onClick={() => void onRun(() => supabase.from('questions').update({ results_visible: !q.results_visible }).eq('id', q.id))}>
                {q.results_visible ? <><EyeOff className="h-4 w-4" /> Hide results</> : <><Eye className="h-4 w-4" /> Show results to audience</>}
              </button>
            </>
          )}
        </div>
      </div>

      {q.is_active && results && <LiveStats results={results} />}

      <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
        <button className="btn-ghost btn-sm" onClick={onEdit}><Pencil className="h-4 w-4" /> Edit</button>
        <button className="btn-ghost btn-sm" onClick={() => onAction('reset')}><RotateCcw className="h-4 w-4" /> Reset votes</button>
        {!archived && <button className="btn-ghost btn-sm" onClick={() => onAction('archive')}><Archive className="h-4 w-4" /> Archive</button>}
        <button className="btn-ghost btn-sm text-red-600" onClick={() => onAction('delete')}><Trash2 className="h-4 w-4" /> Delete</button>
      </div>
    </div>
  );
}

function LiveStats({ results }: { results: Results }) {
  const data = results.options.map((o, i) => ({ name: String.fromCharCode(65 + i), label: o.option_text, votes: o.votes, percent: o.percent }));
  return (
    <div className="mt-4 rounded-lg bg-slate-50 p-4">
      <div className="mb-2 flex flex-wrap gap-x-5 text-sm text-slate-600">
        <span><strong className="text-slate-900">{results.respondents}</strong> voters</span>
        <span><strong className="text-slate-900">{results.participants}</strong> joined</span>
        <span className="flex items-center gap-1 text-emerald-600"><span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" /> Live</span>
      </div>
      <div className="h-40">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ left: 0, right: 16 }}>
            <XAxis type="number" hide allowDecimals={false} />
            <YAxis type="category" dataKey="name" width={24} tickLine={false} axisLine={false} />
            <Tooltip formatter={(v: number, _n, p) => [`${v} votes (${(p.payload as { percent: number }).percent}%)`, (p.payload as { label: string }).label]} />
            <Bar dataKey="votes" radius={[0, 6, 6, 0]} isAnimationActive>
              {data.map((d, i) => <Cell key={d.name} fill={optionColor(i)} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function SharePanel({ event }: { event: EventRow }) {
  const url = audienceUrl(event.id);
  const wrap = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);

  function download() {
    const canvas = wrap.current?.querySelector('canvas');
    if (!canvas) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `${safeFilename(event.event_name)}-qr.png`;
    a.click();
  }

  return (
    <div className="card grid gap-6 p-6 sm:grid-cols-[auto_1fr]">
      <div ref={wrap} className="mx-auto rounded-xl border border-slate-200 bg-white p-4">
        <QRCodeCanvas value={url} size={240} level="M" marginSize={1} />
      </div>
      <div className="space-y-3">
        <h2 className="text-lg font-semibold">Audience link</h2>
        <p className="text-sm text-slate-600">Display this QR code on screen. Attendees scan it to open the voting page on their phones.</p>
        <div className="flex items-center gap-2">
          <input readOnly className="input font-mono text-xs" value={url} onFocus={(e) => e.currentTarget.select()} aria-label="Audience URL" />
          <button
            className="btn-secondary shrink-0"
            onClick={() => { void navigator.clipboard.writeText(url).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1500); }); }}
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" onClick={download}><Download className="h-4 w-4" /> Download QR (PNG)</button>
          <a className="btn-secondary" href={url} target="_blank" rel="noreferrer">Open audience page</a>
        </div>
        <p className="text-xs text-slate-500">
          {event.access_code_required ? 'This event requires an access code — share it separately with attendees.' : 'No access code is set; anyone with the link can vote once per question.'}
        </p>
      </div>
    </div>
  );
}

function ResultsPanel({ event, questions }: { event: EventRow; questions: QuestionWithOptions[] }) {
  const [data, setData] = useState<Record<string, Results>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      const entries = await Promise.all(
        questions.map(async (q) => {
          const { data: r, error: err } = await supabase.rpc('get_question_results', { p_question_id: q.id });
          if (err) setError(errorMessage(err));
          return [q.id, r as Results] as const;
        }),
      );
      if (!cancelled) {
        setData(Object.fromEntries(entries.filter(([, r]) => r)));
        setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [questions]);

  function exportCsv() {
    const rows: (string | number)[][] = [['Event', 'Event date', 'Question #', 'Question', 'Type', 'Status', 'Option', 'Votes', 'Percent of voters', 'Voters on question']];
    questions.forEach((q, i) => {
      const r = data[q.id];
      [...q.answer_options].sort((a, b) => a.display_order - b.display_order).forEach((o) => {
        const ro = r?.options.find((x) => x.option_id === o.id);
        rows.push([event.event_name, event.event_date ?? '', i + 1, q.question_text, q.question_type, q.status, o.option_text, ro?.votes ?? 0, ro?.percent ?? 0, r?.respondents ?? 0]);
      });
    });
    downloadCsv(`${safeFilename(event.event_name)}-results.csv`, rows);
  }

  if (loading && Object.keys(data).length === 0) return <Spinner className="h-6 w-6 text-gold-400" />;

  return (
    <div className="space-y-4">
      <ErrorBanner message={error} />
      {questions.length > 0 && (
        <div>
          <h2 className="mb-2 text-sm font-bold uppercase tracking-widest text-gold-300">Overall status</h2>
          <OverallSummary questions={questions} results={data} variant="light" showQuestions={false} />
        </div>
      )}
      <div className="flex items-center justify-between">
        <p className="text-sm text-sky-200">Percentages are the share of voters on each question who picked an option.</p>
        <div className="flex gap-2">
          <button className="btn-secondary btn-sm" onClick={exportCsv} disabled={questions.length === 0}><Download className="h-4 w-4" /> CSV</button>
          <button className="btn-primary btn-sm" onClick={() => setExporting(true)} disabled={questions.length === 0 || loading}><FileSpreadsheet className="h-4 w-4" /> Export to Excel</button>
        </div>
      </div>
      {exporting && <ExportExcelDialog event={event} questions={questions} results={data} onClose={() => setExporting(false)} />}
      {questions.length === 0 && <div className="card p-8 text-center text-sm text-slate-500">No questions in this event.</div>}
      {questions.map((q, i) => {
        const r = data[q.id];
        return (
          <div key={q.id} className="card p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold"><span className="text-slate-400">Q{i + 1}</span> {q.question_text}</h3>
              {r && <span className="text-sm text-slate-500"><strong className="text-slate-900">{r.respondents}</strong> voters · {r.total_selections} selections</span>}
            </div>
            {r ? <ResultBars results={r} /> : <p className="text-sm text-slate-400">No data.</p>}
          </div>
        );
      })}
    </div>
  );
}
