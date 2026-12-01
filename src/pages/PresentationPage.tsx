import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { ArrowLeft, ArrowRight, BarChart3, FileSpreadsheet, Flag, ListChecks, Maximize2, Minimize2, PartyPopper, Play, RotateCcw, Trophy, Users } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { audienceUrl } from '../lib/hooks';
import { DEFAULT_SECONDS, usePollRunner } from '../lib/runner';
import { useAuth } from '../lib/auth';
import type { EventRow, QuestionWithOptions as QuestionRow, Results } from '../lib/types';
import { ResultBars } from '../components/ResultBars';
import OverallSummary from '../components/OverallSummary';
import { ON_OPTION, optionColor } from '../lib/palette';
import { BrandBadge, ErrorBanner, FullPageSpinner, Spinner } from '../components/ui';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Circular countdown: green, then amber, then red as time runs out. */
function CountdownRing({ left, total, open }: { left: number | null; total: number; open: boolean }) {
  const size = 320;
  const r = 140;
  const c = 2 * Math.PI * r;
  const frac = left === null ? 1 : Math.max(0, Math.min(1, left / total));
  const color = !open || left === 0 ? '#94a3b8' : left !== null && left <= 5 ? '#f87171' : left !== null && left <= 10 ? '#f9bd3b' : '#58b0ff';
  return (
    <div className="relative mx-auto" style={{ width: size, height: size, maxWidth: '100%' }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="h-full w-full -rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="18" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="18"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - frac)}
          style={{ transition: 'stroke-dashoffset 0.5s linear, stroke 0.3s' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-8xl font-extrabold tabular-nums" style={{ color }}>
          {left === null ? '–' : left}
        </span>
        <span className="mt-1 text-xl text-slate-300">{left === 0 || !open ? "Time's up" : 'seconds left'}</span>
      </div>
    </div>
  );
}

function Donut({ results, multiple }: { results: Results; multiple: boolean }) {
  const data = results.options.map((o, i) => ({
    name: `${LETTERS[i]}. ${o.option_text}`,
    letter: LETTERS[i],
    value: o.votes,
    percent: o.percent,
    color: optionColor(i),
  }));
  const empty = data.every((d) => d.value === 0);
  return (
    <div>
      <div className="relative mx-auto h-72 w-72 lg:h-80 lg:w-80">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={empty ? [{ name: 'No votes', value: 1, color: '#334155' }] : data}
              dataKey="value"
              innerRadius="62%"
              outerRadius="96%"
              paddingAngle={empty ? 0 : 2}
              stroke="none"
              startAngle={90}
              endAngle={-270}
              animationDuration={900}
            >
              {(empty ? [{ color: '#334155' }] : data).map((d, i) => (
                <Cell key={i} fill={d.color} />
              ))}
            </Pie>
            {!empty && (
              <Tooltip
                formatter={(v: number, _n: string, p: { payload?: { percent?: number } }) => [`${v} votes (${p.payload?.percent ?? 0}% of voters)`, '']}
                contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8, color: '#fff' }}
              />
            )}
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-6xl font-extrabold tabular-nums">{results.respondents}</span>
          <span className="text-lg text-slate-300">{results.respondents === 1 ? 'voter' : 'voters'}</span>
        </div>
      </div>
      <ul className="mt-5 grid grid-cols-2 gap-x-6 gap-y-2 text-lg">
        {data.map((d) => (
          <li key={d.letter} className="flex items-center gap-2">
            <span className="h-3.5 w-3.5 shrink-0 rounded-full" style={{ background: d.color }} />
            <span className="font-semibold">{d.letter}</span>
            <span className="tabular-nums text-slate-300">{d.value} · {d.percent}%</span>
          </li>
        ))}
      </ul>
      {multiple && <p className="mt-3 text-center text-sm text-slate-400">Ring shows share of all selections; bars show % of voters.</p>}
    </div>
  );
}

export default function PresentationPage() {
  const { eventId = '' } = useParams();
  const { session, isAdmin, loading } = useAuth();
  const [event, setEvent] = useState<EventRow | null>(null);
  const [questions, setQuestions] = useState<QuestionRow[]>([]);
  const [fullscreen, setFullscreen] = useState(false);
  const [notFound, setNotFound] = useState(false);
  // "Finished" is remembered for this browser tab so a reload keeps showing the overall status.
  const finishedKey = `livepulse.finished.${eventId}`;
  const [finished, setFinishedState] = useState(() => {
    try { return sessionStorage.getItem(finishedKey) === '1'; } catch { return false; }
  });
  const setFinished = (v: boolean) => {
    setFinishedState(v);
    try { if (v) sessionStorage.setItem(finishedKey, '1'); else sessionStorage.removeItem(finishedKey); } catch { /* storage unavailable */ }
  };
  const [showSummary, setShowSummary] = useState(false);
  const [allResults, setAllResults] = useState<Record<string, Results>>({});
  const root = useRef<HTMLDivElement>(null);

  const loadEvent = useCallback(async () => {
    const { data } = await supabase
      .from('events')
      .select('id,event_name,description,event_date,status,access_code_required,collect_details,created_at')
      .eq('id', eventId)
      .maybeSingle();
    if (!data) setNotFound(true);
    else setEvent(data as EventRow);
  }, [eventId]);

  const loadQuestions = useCallback(async () => {
    const { data } = await supabase.from('questions').select('*, answer_options(*)').eq('event_id', eventId).order('position').order('created_at');
    if (data) setQuestions(data as QuestionRow[]);
  }, [eventId]);

  useEffect(() => {
    if (!isAdmin) return;
    void loadEvent();
    void loadQuestions();
    const ch = supabase
      .channel(`present-${eventId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'questions', filter: `event_id=eq.${eventId}` }, () => void loadQuestions())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'events', filter: `id=eq.${eventId}` }, () => void loadEvent())
      .subscribe();
    const poll = window.setInterval(() => void loadQuestions(), 10000);
    return () => {
      window.clearInterval(poll);
      void supabase.removeChannel(ch);
    };
  }, [eventId, isAdmin, loadEvent, loadQuestions]);

  const { runnable, active, number, nextQuestion, phase, results, left, total, timeUp, busy, error, start, reveal, stop } = usePollRunner(questions, loadQuestions);

  // Results for every question, used by the overall status screen (loaded whenever no question is active).
  const runnableKey = runnable.map((q) => q.id).join(',');
  useEffect(() => {
    if (!isAdmin || phase !== 'idle' || runnable.length === 0) return;
    let cancelled = false;
    (async () => {
      const entries = await Promise.all(
        runnable.map(async (q) => {
          const { data } = await supabase.rpc('get_question_results', { p_question_id: q.id });
          return [q.id, data as Results | null] as const;
        }),
      );
      if (!cancelled) setAllResults(Object.fromEntries(entries.filter((e): e is readonly [string, Results] => e[1] !== null)));
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, phase, runnableKey, finished, showSummary]);
  const hasAnyVotes = Object.values(allResults).some((r) => r.respondents > 0);

  const finish = async (q: QuestionRow) => {
    await stop(q);
    setFinished(true);
  };

  // Primary action for the current phase (also bound to Space / Right arrow).
  const primary = (): (() => void) | null => {
    if (busy) return null;
    if (phase === 'idle') return nextQuestion && !finished ? () => void start(nextQuestion) : null;
    if (!active) return null;
    if (phase === 'voting') return () => void reveal(active);
    return nextQuestion ? () => void start(nextQuestion) : () => void finish(active);
  };
  const primaryRef = useRef(primary);
  primaryRef.current = primary;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== ' ' && e.key !== 'ArrowRight') return;
      if ((e.target as HTMLElement)?.closest('input,textarea,select,button,a')) return;
      e.preventDefault();
      primaryRef.current()?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void root.current?.requestFullscreen?.();
  }

  if (loading) return <FullPageSpinner />;
  if (!session || !isAdmin) return <Navigate to="/admin/login" replace />;
  if (notFound) return <div className="flex min-h-screen items-center justify-center bg-slate-950 text-xl text-slate-300">Event not found.</div>;
  if (!event) return <FullPageSpinner />;

  const max = results ? Math.max(0, ...results.options.map((o) => o.votes)) : 0;
  const leaders = results && max > 0 ? results.options.filter((o) => o.votes === max) : [];
  const turnout = results && results.participants > 0 ? Math.round((results.respondents / results.participants) * 100) : 0;
  const go = primary();

  let primaryLabel = '';
  let PrimaryIcon = Play;
  if (phase === 'idle') {
    primaryLabel = finished ? 'Poll complete' : nextQuestion ? `Start question ${questions.findIndex((q) => q.id === nextQuestion.id) + 1}` : 'No questions to run';
    if (finished) PrimaryIcon = Flag;
  } else if (phase === 'voting') {
    primaryLabel = 'Show results';
    PrimaryIcon = BarChart3;
  } else if (nextQuestion) {
    primaryLabel = `Next question (${questions.findIndex((q) => q.id === nextQuestion.id) + 1})`;
    PrimaryIcon = ArrowRight;
  } else {
    primaryLabel = 'Finish poll';
    PrimaryIcon = Flag;
  }

  return (
    <div
      ref={root}
      className="relative min-h-screen overflow-y-auto overflow-x-hidden bg-[#041437] bg-[radial-gradient(ellipse_at_top_right,#1b55c4_0%,#0b2a6b_40%,#041437_88%)] text-white"
    >
      {/* Slow floating glow orbs behind the content. */}
      <div aria-hidden className="pointer-events-none absolute -left-40 top-1/4 h-[420px] w-[420px] animate-float-slow rounded-full bg-glow/20 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -right-32 bottom-10 h-[380px] w-[380px] animate-float-slow rounded-full bg-gold-500/15 blur-3xl [animation-delay:-6s]" />
      <div className="relative mx-auto flex min-h-screen max-w-[1800px] flex-col px-6 py-6 sm:px-10 lg:px-16 lg:py-8">
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {!fullscreen && (
              <Link to={`/admin/events/${eventId}`} className="rounded-lg p-2 text-slate-300 hover:bg-white/10" aria-label="Back to admin">
                <ArrowLeft className="h-5 w-5" />
              </Link>
            )}
            <BrandBadge className="h-9 lg:h-12" />
            <span className="hidden h-8 w-px bg-white/25 sm:block" />
            <h1 className="text-2xl font-bold text-white sm:text-3xl lg:text-4xl">{event.event_name}</h1>
          </div>
          <button onClick={toggleFullscreen} className="rounded-lg p-2 text-slate-300 hover:bg-white/10" aria-label="Toggle full screen">
            {fullscreen ? <Minimize2 className="h-6 w-6" /> : <Maximize2 className="h-6 w-6" />}
          </button>
        </header>

        <main key={`${active?.id ?? 'idle'}-${phase}-${finished}-${showSummary}`} className="flex flex-1 animate-fade-up flex-col justify-center py-6">
          {phase === 'idle' && !finished && !showSummary && (
            <div className="flex flex-col items-center gap-6 text-center">
              <div className="rounded-2xl bg-white p-4 shadow-[0_0_44px_rgba(88,176,255,0.55)] ring-2 ring-glow/70">
                <QRCodeSVG value={audienceUrl(eventId)} size={260} marginSize={1} />
              </div>
              <p className="text-4xl font-bold">Scan to <span className="text-gold-gradient italic">join</span></p>
              <p className="text-xl text-sky-100">
                {event.status !== 'live'
                  ? 'This event is not live yet. Set it to Live in the admin page.'
                  : runnable.length === 0
                    ? 'Add a question in the admin page to begin.'
                    : `${runnable.length} question${runnable.length === 1 ? '' : 's'} ready · each runs for ${DEFAULT_SECONDS} seconds`}
              </p>
              {hasAnyVotes && (
                <button onClick={() => setShowSummary(true)} className="inline-flex items-center gap-2 rounded-xl border border-glow/50 bg-white/5 px-5 py-2.5 text-base font-semibold text-sky-100 transition hover:bg-white/10">
                  <ListChecks className="h-5 w-5" /> View overall status
                </button>
              )}
            </div>
          )}

          {phase === 'idle' && (finished || showSummary) && (
            <div className="space-y-8">
              <div className="flex flex-col items-center gap-3 text-center">
                {finished && <PartyPopper className="h-14 w-14 text-gold-400" />}
                <h2 className="text-4xl font-extrabold lg:text-6xl">
                  {finished ? <>Poll complete — <span className="text-gold-gradient italic">thank you!</span></> : <>Overall <span className="text-gold-gradient italic">status</span></>}
                </h2>
                <p className="text-lg text-sky-100">{event.event_name} · results across all questions</p>
              </div>

              <OverallSummary questions={questions} results={allResults} variant="dark" />

              <div className="flex flex-wrap items-center justify-center gap-3 pb-2">
                <Link to={`/admin/events/${eventId}`} className="btn-primary px-6 py-3 text-base">
                  <FileSpreadsheet className="h-5 w-5" /> Open results &amp; export to Excel
                </Link>
                <button
                  onClick={() => { setFinished(false); setShowSummary(false); }}
                  className="inline-flex items-center gap-2 rounded-xl border border-glow/50 bg-white/5 px-6 py-3 text-base font-semibold text-sky-100 transition hover:bg-white/10"
                >
                  <RotateCcw className="h-4 w-4" /> {finished ? 'Start over' : 'Back'}
                </button>
              </div>
            </div>
          )}

          {active && phase === 'voting' && (
            <div className="grid items-center gap-10 lg:grid-cols-[1fr_auto] lg:gap-16">
              <section>
                <p className="mb-3 text-xl font-bold uppercase tracking-widest text-gold-300 lg:text-2xl">Question {number}</p>
                <h2 className={`${active.description ? 'mb-3' : 'mb-10'} text-4xl font-extrabold leading-tight lg:text-6xl`}>{active.question_text}</h2>
                {active.description && <p className="mb-9 text-xl text-sky-100 lg:text-2xl">{active.description}</p>}
                <ul className="grid gap-4 sm:grid-cols-2">
                  {[...active.answer_options].sort((a, b) => a.display_order - b.display_order).map((o, i) => (
                    <li key={o.id} className="flex items-center gap-4 rounded-2xl border-2 border-gold-400/70 bg-cream-100 px-5 py-4 text-2xl font-bold text-navy-900 shadow-lg shadow-black/25 lg:text-3xl">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xl font-extrabold shadow-md" style={{ background: optionColor(i), color: ON_OPTION }}>{LETTERS[i]}</span>
                      {o.option_text}
                    </li>
                  ))}
                </ul>
                {active.question_type === 'multiple' && <p className="mt-5 text-lg text-sky-100">Choose up to {active.max_selections} answers</p>}
              </section>
              <aside className="text-center">
                <CountdownRing left={left} total={total} open={!timeUp} />
                <p className="mt-6 flex items-center justify-center gap-3 text-3xl font-bold">
                  <Users className="h-8 w-8 text-gold-300" />
                  <span className="tabular-nums">{results?.respondents ?? 0}</span>
                  <span className="text-xl font-medium text-slate-300">votes in</span>
                </p>
              </aside>
            </div>
          )}

          {active && phase === 'results' && results && (
            <div>
              <p className="mb-2 text-xl font-bold uppercase tracking-widest text-gold-300 lg:text-2xl">Question {number} · Results</p>
              <h2 className={`${active.description ? 'mb-2' : 'mb-8'} text-3xl font-extrabold leading-tight lg:text-5xl`}>{active.question_text}</h2>
              {active.description && <p className="mb-7 text-lg text-sky-100 lg:text-xl">{active.description}</p>}
              <div className="grid items-center gap-10 lg:grid-cols-[1.4fr_1fr] lg:gap-16">
                <section>
                  <ResultBars results={results} size="xl" dark />
                  {leaders.length > 0 && (
                    <p className="mt-8 flex items-center gap-3 text-2xl font-bold text-gold-300 lg:text-3xl">
                      <Trophy className="h-8 w-8" /> {leaders.length > 1 ? 'Tied: ' : 'Winner: '}
                      {leaders.map((l) => l.option_text).join(' & ')}
                    </p>
                  )}
                </section>
                <aside className="space-y-6">
                  <Donut results={results} multiple={active.question_type === 'multiple'} />
                  <div className="grid grid-cols-3 gap-3 text-center">
                    <div className="rounded-2xl border border-glow/50 bg-white/5 p-4 shadow-[0_0_16px_rgba(88,176,255,0.22)]">
                      <div className="text-4xl font-extrabold tabular-nums">{results.respondents}</div>
                      <div className="text-sm text-slate-300">total votes</div>
                    </div>
                    <div className="rounded-2xl border border-glow/50 bg-white/5 p-4 shadow-[0_0_16px_rgba(88,176,255,0.22)]">
                      <div className="text-4xl font-extrabold tabular-nums">{results.participants}</div>
                      <div className="text-sm text-slate-300">joined</div>
                    </div>
                    <div className="rounded-2xl border border-glow/50 bg-white/5 p-4 shadow-[0_0_16px_rgba(88,176,255,0.22)]">
                      <div className="text-4xl font-extrabold tabular-nums">{turnout}%</div>
                      <div className="text-sm text-slate-300">turnout</div>
                    </div>
                  </div>
                </aside>
              </div>
            </div>
          )}
          {active && phase === 'results' && !results && <div className="flex justify-center text-gold-400"><Spinner className="h-10 w-10" /></div>}
        </main>

        <footer className="sticky bottom-4 mx-auto mt-2 flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-glow/50 bg-navy-950/75 px-4 py-3 shadow-[0_0_24px_rgba(56,140,255,0.3)] backdrop-blur">
          <div className="min-w-0 text-sm text-slate-300">
            {error ? <ErrorBanner message={error} /> : phase === 'voting' ? (timeUp ? "Time's up — show the results when ready" : 'Voting in progress') : phase === 'results' ? 'Results are visible to the audience too' : 'Ready'}
            <span className="ml-3 hidden text-slate-500 sm:inline">Space / → to continue</span>
          </div>
          <button
            className="inline-flex items-center gap-2 rounded-xl bg-gold-500 px-6 py-3 text-lg font-extrabold text-navy-900 shadow-[0_0_20px_rgba(247,179,43,0.45)] transition hover:bg-gold-400 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
            disabled={!go}
            onClick={() => go?.()}
          >
            {busy ? <Spinner className="h-5 w-5" /> : <PrimaryIcon className="h-5 w-5" />} {primaryLabel}
          </button>
        </footer>
      </div>
    </div>
  );
}
