import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, Clock, KeyRound, Lock, Radio, ShieldCheck } from 'lucide-react';
import { errorCode, errorMessage, supabase } from '../lib/supabase';
import { getParticipantToken } from '../lib/token';
import { ON_OPTION, optionColor } from '../lib/palette';
import { formatClock, useCountdown } from '../lib/hooks';
import type { AudienceState } from '../lib/types';
import { ResultBars } from '../components/ResultBars';
import CompletionScreen from '../components/CompletionScreen';
import { BrandLockup, ErrorBanner, FullPageSpinner, Spinner } from '../components/ui';

type Phase = 'loading' | 'fatal' | 'join' | 'waiting' | 'ready';

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PHONE_RE = /^[-0-9+() ]{6,20}$/;

function Shell({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col px-4 pb-10 pt-5">
      <div className="mb-5 flex items-center">
        <BrandLockup />
      </div>
      <div className="glow-panel p-4 sm:p-5">
        {title && <h1 className="mb-1 text-xl font-bold text-white">{title}</h1>}
        {children}
      </div>
    </div>
  );
}

export default function VotePage() {
  const { eventId = '' } = useParams();
  const token = useRef(getParticipantToken(eventId)).current;
  const [phase, setPhase] = useState<Phase>('loading');
  const [eventName, setEventName] = useState('');
  const [fatal, setFatal] = useState('');
  const [state, setState] = useState<AudienceState | null>(null);
  const [pub, setPub] = useState<{ access_code_required: boolean; collect_details: boolean } | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [justVoted, setJustVoted] = useState(false);
  const [skew, setSkew] = useState(0);
  const lastQuestion = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    const { data, error } = await supabase.rpc('get_audience_state', { p_event_id: eventId, p_token: token });
    if (error) {
      if (errorCode(error) === 'not_joined') setPhase('join');
      return;
    }
    const s = data as AudienceState;
    setSkew(new Date(s.server_time).getTime() - Date.now());
    setState(s);
    setEventName(s.event.event_name);
    setPhase('ready');
  }, [eventId, token]);

  const join = useCallback(
    async (form?: { code: string; name: string; email: string; phone: string }) => {
      const { error } = await supabase.rpc('join_event', {
        p_event_id: eventId,
        p_token: token,
        p_access_code: form?.code || null,
        p_name: form?.name || null,
        p_email: form?.email || null,
        p_phone: form?.phone || null,
      });
      if (!error) {
        await refresh();
        return null;
      }
      const c = errorCode(error);
      if (c === 'details_required') {
        setPhase('join');
        return null;
      }
      if (c === 'invalid_access_code' || c === 'invalid_name' || c === 'invalid_email' || c === 'invalid_phone') {
        setPhase('join');
        // Only show a message once the person has actually submitted the form.
        return form ? errorMessage(error) : null;
      }
      if (c === 'event_not_live') {
        setPhase('waiting');
        return null;
      }
      setFatal(errorMessage(error));
      setPhase('fatal');
      return null;
    },
    [eventId, token, refresh],
  );

  // Initial load.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!/^[0-9a-f-]{36}$/i.test(eventId)) {
        setFatal('This event link is not valid.');
        return setPhase('fatal');
      }
      const { data, error } = await supabase.rpc('get_public_event', { p_event_id: eventId });
      if (cancelled) return;
      if (error) {
        setFatal(errorMessage(error));
        return setPhase('fatal');
      }
      const ev = data as { event_name: string; access_code_required: boolean; collect_details: boolean };
      setEventName(ev.event_name);
      setPub({ access_code_required: ev.access_code_required, collect_details: ev.collect_details });
      await join();
    })();
    return () => {
      cancelled = true;
    };
  }, [eventId, join]);

  // Keep fresh: poll while waiting or ready.
  useEffect(() => {
    if (phase !== 'ready' && phase !== 'waiting') return;
    const id = window.setInterval(() => {
      if (phase === 'waiting') void join();
      else void refresh();
    }, 3000);
    return () => window.clearInterval(id);
  }, [phase, refresh, join]);

  const q = state?.question ?? null;
  const left = useCountdown(q?.voting_open ? q.voting_ends_at : null, skew);

  // Finished: the attendee has answered the last question. If the organizer restarts the poll
  // (a non-last question becomes active) the normal question view takes over again.
  const completed = Boolean(state?.completed) && (q === null || q.is_last === true);
  const [celebrate, setCelebrate] = useState(false);
  useEffect(() => {
    if (!completed) setCelebrate(false);
    else if (justVoted) setCelebrate(true); // confetti only right after submitting, not on every reload
  }, [completed, justVoted]);

  // Reset selection when the question changes.
  useEffect(() => {
    if (q?.id !== lastQuestion.current) {
      lastQuestion.current = q?.id ?? null;
      setSelected([]);
      setSubmitError(null);
      setJustVoted(false);
    }
  }, [q?.id]);

  async function submitJoin(e: FormEvent) {
    e.preventDefault();
    setCodeError(null);
    const f = { code: code.trim(), name: name.trim(), email: email.trim(), phone: phone.trim() };
    if (pub?.collect_details) {
      if (f.name.length < 2) return setCodeError('Please enter your full name.');
      if (!EMAIL_RE.test(f.email)) return setCodeError('Please enter a valid email address.');
      if (f.phone && !PHONE_RE.test(f.phone)) return setCodeError('Phone number can only contain digits, spaces, + - ( ) and be 6–20 characters.');
    }
    if (pub?.access_code_required && !f.code) return setCodeError('Please enter the event access code.');
    setBusy(true);
    const msg = await join(f);
    setBusy(false);
    if (msg) setCodeError(msg);
  }

  function toggle(id: string) {
    if (!q) return;
    setSubmitError(null);
    if (q.question_type === 'single') return setSelected([id]);
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= q.max_selections) return prev;
      return [...prev, id];
    });
  }

  async function submit() {
    if (!q || selected.length === 0) return;
    setBusy(true);
    setSubmitError(null);
    const { error } = await supabase.rpc('submit_vote', {
      p_event_id: eventId, p_question_id: q.id, p_token: token, p_option_ids: selected,
    });
    setBusy(false);
    if (error && errorCode(error) !== 'already_voted') {
      setSubmitError(errorMessage(error));
      void refresh();
      return;
    }
    setJustVoted(true);
    await refresh();
  }

  if (phase === 'loading') return <FullPageSpinner />;

  if (phase === 'fatal') {
    return (
      <Shell>
        <div className="card p-6 text-center text-slate-600">{fatal}</div>
      </Shell>
    );
  }

  if (phase === 'join') {
    const askDetails = pub?.collect_details ?? false;
    const askCode = pub?.access_code_required ?? true;
    return (
      <Shell title={eventName}>
        <form onSubmit={submitJoin} className="card mt-4 space-y-4 p-5" noValidate>
          <div className="flex items-center gap-2 text-brand-700">
            <KeyRound className="h-5 w-5" />
            <span className="font-bold">{askDetails ? 'Tell us who you are to join' : 'Enter the event access code'}</span>
          </div>
          <ErrorBanner message={codeError} />

          {askDetails && (
            <>
              <div>
                <label className="label" htmlFor="j-name">Full name <span className="text-red-600">*</span></label>
                <input id="j-name" className="input py-3 text-base" autoComplete="name" autoFocus maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div>
                <label className="label" htmlFor="j-email">Email address <span className="text-red-600">*</span></label>
                <input id="j-email" type="email" inputMode="email" className="input py-3 text-base" autoComplete="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div>
                <label className="label" htmlFor="j-phone">Phone number <span className="font-normal text-slate-500">(optional)</span></label>
                <input id="j-phone" type="tel" inputMode="tel" className="input py-3 text-base" autoComplete="tel" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
            </>
          )}

          {askCode && (
            <div>
              {askDetails && <label className="label" htmlFor="j-code">Event access code <span className="text-red-600">*</span></label>}
              <input
                id="j-code"
                className="input py-3 text-center text-lg tracking-widest"
                autoFocus={!askDetails}
                autoComplete="off"
                autoCapitalize="characters"
                aria-label="Access code"
                placeholder={askDetails ? '' : 'Access code'}
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </div>
          )}

          <button className="btn-primary w-full py-3 text-base" disabled={busy}>
            {busy && <Spinner className="h-4 w-4" />} Join event
          </button>
          {askDetails && (
            <p className="flex items-start gap-2 text-xs text-navy-800/70">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
              Your details are shared only with the event organizers.
            </p>
          )}
        </form>
      </Shell>
    );
  }

  if (phase === 'waiting') {
    return (
      <Shell title={eventName}>
        <div className="card mt-4 p-8 text-center text-slate-600">
          <Clock className="mx-auto mb-3 h-8 w-8 text-slate-400" />
          This event isn't live yet. This page will update automatically once it starts.
        </div>
      </Shell>
    );
  }

  const ev = state!.event;
  if (ev.status !== 'live') {
    return (
      <Shell title={ev.event_name}>
        <div className="card mt-4 p-8 text-center text-slate-600">
          <Lock className="mx-auto mb-3 h-8 w-8 text-slate-400" />
          This event has ended. Thank you for participating!
        </div>
      </Shell>
    );
  }

  if (completed) {
    return (
      <Shell>
        <CompletionScreen
          eventName={ev.event_name}
          name={state?.me?.name ?? null}
          total={state?.total_questions ?? q?.total_questions ?? 0}
          recap={state?.recap ?? []}
          results={q?.results_visible ? q.results : null}
          celebrate={celebrate}
        />
      </Shell>
    );
  }

  if (!q) {
    return (
      <Shell title={ev.event_name}>
        <div className="card mt-4 p-8 text-center text-slate-600">
          <Radio className="mx-auto mb-3 h-8 w-8 animate-pulse text-brand-500" />
          Waiting for the next question… it will appear here automatically.
        </div>
      </Shell>
    );
  }

  const voted = q.has_voted;
  const open = q.voting_open && (left === null || left > 0);

  return (
    <Shell>
      <p className="text-sm font-bold text-gold-300">{ev.event_name}</p>
      <div className="mt-1 flex items-center justify-between text-xs text-sky-200">
        <span className="font-semibold uppercase tracking-wide">Question {q.number}</span>
        <span className={`flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold ${open ? 'border-2 border-gold-400 bg-cream-100 text-navy-900' : 'border-2 border-white/25 bg-white/10 text-sky-100'}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${open ? 'animate-pulse bg-emerald-500' : 'bg-slate-400'}`} />
          {open ? `Voting open${left !== null ? ` · ${formatClock(left)}` : ''}` : 'Voting closed'}
        </span>
      </div>
      <h1 className="mt-2 text-2xl font-bold leading-snug">{q.question_text}</h1>
      {q.description && <p className="mt-1 text-sky-100">{q.description}</p>}

      {voted ? (
        <div className="mt-6 space-y-4">
          <div className={`card flex flex-col items-center gap-2 border-emerald-200 bg-emerald-50 p-6 text-center ${justVoted ? 'animate-pop' : ''}`}>
            <CheckCircle2 className="h-12 w-12 text-emerald-500" />
            <p className="text-lg font-bold text-emerald-800">Thank you — your vote was recorded!</p>
            <p className="text-sm text-emerald-700">Your answers: {q.options.filter((o) => q.my_option_ids.includes(o.id)).map((o) => o.option_text).join(', ')}</p>
          </div>
          {q.results_visible && q.results ? (
            <div className="card p-5">
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Live results · {q.results.respondents} votes</h2>
              <ResultBars results={q.results} />
            </div>
          ) : (
            <p className="text-center text-sm text-sky-200">Results will be shown by the organizers.</p>
          )}
        </div>
      ) : (
        <div className="mt-5">
          {q.question_type === 'multiple' && (
            <p className="mb-2 text-sm text-sky-200">Select up to {q.max_selections} answers ({selected.length} chosen)</p>
          )}
          <div role={q.question_type === 'single' ? 'radiogroup' : 'group'} className="space-y-3">
            {q.options.map((o, i) => {
              const on = selected.includes(o.id);
              return (
                <button
                  key={o.id}
                  type="button"
                  role={q.question_type === 'single' ? 'radio' : 'checkbox'}
                  aria-checked={on}
                  disabled={!open || busy}
                  onClick={() => toggle(o.id)}
                  className={`flex w-full items-center gap-3 rounded-xl border-2 px-4 py-4 text-left text-lg font-medium transition active:scale-[0.99] disabled:opacity-60 ${
                    on
                      ? 'border-gold-500 bg-gold-300 text-navy-900 shadow-[0_0_18px_rgba(247,179,43,0.55)]'
                      : 'border-gold-400/60 bg-cream-100 text-navy-900 hover:border-gold-500'
                  }`}
                >
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-extrabold shadow-sm"
                    style={on ? { background: '#071c4a', color: optionColor(i) } : { background: optionColor(i), color: ON_OPTION }}
                  >
                    {String.fromCharCode(65 + i)}
                  </span>
                  <span className="flex-1">{o.option_text}</span>
                  {on && <CheckCircle2 className="h-6 w-6 text-navy-900" />}
                </button>
              );
            })}
          </div>
          <div className="mt-4 space-y-3">
            <ErrorBanner message={submitError} />
            <button className="btn-primary w-full py-4 text-lg" disabled={!open || busy || selected.length === 0} onClick={() => void submit()}>
              {busy && <Spinner className="h-5 w-5" />} {open ? 'Submit vote' : 'Voting is closed'}
            </button>
          </div>
        </div>
      )}
    </Shell>
  );
}
