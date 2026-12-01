import { useState } from 'react';
import { ArrowRight, BarChart3, Check, Flag, MonitorPlay, Play, RotateCcw, Timer, Users } from 'lucide-react';
import { usePollRunner } from '../lib/runner';
import type { EventRow, QuestionWithOptions } from '../lib/types';
import { ResultBars } from './ResultBars';
import { ErrorBanner, Spinner } from './ui';

/**
 * One-click run of the poll from the admin page.
 *   Start question  -> voting opens and the timer (30 s default) starts, audience screens switch over
 *   Show results    -> voting closes, everyone sees percentages
 *   Next question   -> straight into the next question's timer
 */
export default function LiveControl({
  event,
  questions,
  reload,
  onOpenResults,
}: {
  event: EventRow;
  questions: QuestionWithOptions[];
  reload: () => Promise<void>;
  onOpenResults: () => void;
}) {
  const run = usePollRunner(questions, reload);
  const { runnable, active, phase, results, left, total, timeUp, nextQuestion, busy, error, start, reveal, stop, numberOf, number } = run;
  const [finished, setFinished] = useState(false);

  const activeIdx = active ? runnable.findIndex((q) => q.id === active.id) : -1;
  const pct = left === null ? 100 : Math.max(0, Math.min(100, (left / total) * 100));
  const urgent = left !== null && left <= 5;
  const warn = left !== null && left <= 10;

  const notLive = event.status !== 'live';

  return (
    <div className="space-y-4">
      {/* Stepper */}
      <div className="card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-extrabold">Live control</h2>
            <p className="text-sm text-navy-800/80">One click starts a question with its timer. Move on when you are ready.</p>
          </div>
          <a className="btn-secondary btn-sm" href={`#/present/${event.id}`} target="_blank" rel="noreferrer">
            <MonitorPlay className="h-4 w-4" /> Open presentation
          </a>
        </div>
        <ol className="flex flex-wrap items-center gap-2">
          {runnable.map((q, i) => {
            const done = activeIdx > i || (finished && !active);
            const current = activeIdx === i;
            return (
              <li
                key={q.id}
                title={q.question_text}
                className={`flex h-9 min-w-9 items-center justify-center rounded-full border-2 px-3 text-sm font-extrabold transition ${
                  current ? 'border-gold-500 bg-gold-500 text-navy-900 shadow-[0_0_14px_rgba(247,179,43,0.6)]' : done ? 'border-navy-800 bg-navy-800 text-white' : 'border-navy-800/25 bg-white text-navy-800'
                }`}
              >
                {done ? <Check className="h-4 w-4" /> : `Q${numberOf(q)}`}
              </li>
            );
          })}
          {runnable.length === 0 && <li className="text-sm text-navy-800/70">No questions yet. Add some in the Questions tab.</li>}
        </ol>
      </div>

      <ErrorBanner message={error} />

      {notLive && (
        <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          The event is <strong>{event.status}</strong>. Set it to <strong>Live</strong> so attendees can join and vote.
        </div>
      )}

      {/* Idle / finished */}
      {phase === 'idle' && finished && (
        <div className="card flex flex-col items-center gap-3 p-8 text-center">
          <Flag className="h-10 w-10 text-gold-600" />
          <h3 className="text-2xl font-extrabold">Poll complete</h3>
          <p className="text-navy-800/80">Every question has been run. See the overall status and export to Excel.</p>
          <div className="mt-1 flex flex-wrap justify-center gap-2">
            <button className="btn-primary" onClick={onOpenResults}><BarChart3 className="h-4 w-4" /> View overall results</button>
            <button className="btn-secondary" onClick={() => setFinished(false)}><RotateCcw className="h-4 w-4" /> Start over</button>
          </div>
        </div>
      )}

      {phase === 'idle' && !finished && (
        <div className="card flex flex-col items-center gap-4 p-8 text-center">
          <Timer className="h-10 w-10 text-brand-600" />
          <div>
            <h3 className="text-2xl font-extrabold">Ready to start</h3>
            {nextQuestion ? (
              <p className="mt-1 text-navy-800/80">
                Next up: <strong>Q{numberOf(nextQuestion)}</strong> — {nextQuestion.question_text}
              </p>
            ) : (
              <p className="mt-1 text-navy-800/80">Add a question to begin.</p>
            )}
          </div>
          <button className="btn-primary px-8 py-4 text-lg" disabled={!nextQuestion || busy || notLive} onClick={() => nextQuestion && void start(nextQuestion)}>
            {busy ? <Spinner className="h-5 w-5" /> : <Play className="h-5 w-5" />}
            {nextQuestion ? `Start question ${numberOf(nextQuestion)}` : 'No questions'}
          </button>
          <p className="text-xs text-navy-800/60">Voting opens immediately and a timer of {nextQuestion?.voting_duration_seconds ?? 30} seconds starts.</p>
        </div>
      )}

      {/* Voting */}
      {active && phase === 'voting' && (
        <div className="card p-6">
          <p className="text-sm font-bold uppercase tracking-widest text-gold-700">Question {number} · voting</p>
          <h3 className="mt-1 text-2xl font-extrabold leading-snug">{active.question_text}</h3>
          {active.description && <p className="mt-1 text-sm text-navy-800/80">{active.description}</p>}

          <div className="mt-5 flex flex-wrap items-center gap-6">
            <div className="text-center">
              <div className={`text-7xl font-extrabold tabular-nums ${urgent ? 'text-red-600' : warn ? 'text-gold-600' : 'text-brand-600'}`}>{left === null ? '–' : left}</div>
              <div className="text-sm font-semibold text-navy-800/70">{timeUp ? "Time's up" : 'seconds left'}</div>
            </div>
            <div className="min-w-[200px] flex-1">
              <div className="h-4 overflow-hidden rounded-full bg-navy-900/10">
                <div
                  className={`h-full rounded-full transition-[width] duration-500 ease-linear ${urgent ? 'bg-red-500' : warn ? 'bg-gold-500' : 'bg-brand-500'}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <p className="mt-3 flex items-center gap-2 text-lg font-bold">
                <Users className="h-5 w-5 text-navy-800/70" /> <span className="tabular-nums">{results?.respondents ?? 0}</span>
                <span className="text-sm font-medium text-navy-800/70">votes in · {results?.participants ?? 0} joined</span>
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-2">
            <button className="btn-primary px-6 py-3 text-base" disabled={busy} onClick={() => void reveal(active)}>
              {busy ? <Spinner className="h-5 w-5" /> : <BarChart3 className="h-5 w-5" />} Show results
            </button>
            <button className="btn-secondary" disabled={busy} onClick={() => void start(active)}>
              <RotateCcw className="h-4 w-4" /> Restart timer
            </button>
          </div>
          {timeUp && <p className="mt-3 text-sm font-semibold text-gold-700">Time is up. Show the results when you are ready.</p>}
        </div>
      )}

      {/* Results */}
      {active && phase === 'results' && (
        <div className="card p-6">
          <p className="text-sm font-bold uppercase tracking-widest text-gold-700">Question {number} · results</p>
          <h3 className="mt-1 text-2xl font-extrabold leading-snug">{active.question_text}</h3>
          {active.description && <p className="mt-1 text-sm text-navy-800/80">{active.description}</p>}
          <div className="mb-4" />
          {results ? <ResultBars results={results} /> : <Spinner className="h-6 w-6 text-brand-600" />}
          {results && (
            <p className="mt-4 text-sm text-navy-800/80">
              <strong className="tabular-nums">{results.respondents}</strong> voters of <strong className="tabular-nums">{results.participants}</strong> joined · results are visible to the audience.
            </p>
          )}
          <div className="mt-5 flex flex-wrap gap-2">
            {nextQuestion ? (
              <button className="btn-primary px-6 py-3 text-base" disabled={busy} onClick={() => void start(nextQuestion)}>
                {busy ? <Spinner className="h-5 w-5" /> : <ArrowRight className="h-5 w-5" />} Next question ({numberOf(nextQuestion)})
              </button>
            ) : (
              <button
                className="btn-primary px-6 py-3 text-base"
                disabled={busy}
                onClick={() => void stop(active).then(() => setFinished(true))}
              >
                {busy ? <Spinner className="h-5 w-5" /> : <Flag className="h-5 w-5" />} Finish poll
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
