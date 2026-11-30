import { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Heart, ShieldCheck } from 'lucide-react';
import type { RecapItem, Results } from '../lib/types';
import { ON_OPTION, OPTION_COLORS, optionColor } from '../lib/palette';
import { ResultBars } from './ResultBars';

/**
 * Shown on the attendee's phone once the last question has been answered.
 * Celebrates, thanks them by name and recaps their own answers.
 */
export default function CompletionScreen({
  eventName,
  name,
  total,
  recap,
  results,
  celebrate,
}: {
  eventName: string;
  name: string | null;
  total: number;
  recap: RecapItem[];
  /** Live results of the last question, when the organizer has made them visible. */
  results: Results | null;
  /** Play the confetti (only right after submitting, not on every reload). */
  celebrate: boolean;
}) {
  const first = name?.trim().split(/\s+/)[0] ?? '';
  const count = total || recap.length;

  // Pre-computed so the pieces don't jump around on every poll refresh.
  const pieces = useMemo(
    () =>
      Array.from({ length: 34 }, (_, i) => ({
        left: `${(i * 97) % 100}%`,
        color: OPTION_COLORS[i % OPTION_COLORS.length],
        delay: `${((i * 53) % 90) / 100}s`,
        dur: `${3 + ((i * 37) % 20) / 10}s`,
        dx: `${((i * 41) % 120) - 60}px`,
        rot: `${360 + ((i * 71) % 540)}deg`,
        round: i % 3 === 0,
      })),
    [],
  );

  return (
    <div className="relative animate-fade-up">
      {celebrate &&
        createPortal(
          <div aria-hidden className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
            {pieces.map((p, i) => (
              <span
                key={i}
                className="confetti-piece"
                style={{
                  left: p.left,
                  background: p.color,
                  borderRadius: p.round ? '50%' : undefined,
                  ['--delay' as string]: p.delay,
                  ['--dur' as string]: p.dur,
                  ['--dx' as string]: p.dx,
                  ['--rot' as string]: p.rot,
                }}
              />
            ))}
          </div>,
          document.body,
        )}

      <div className="flex flex-col items-center pt-2 text-center">
        <div className="animate-glow-pulse flex h-28 w-28 items-center justify-center rounded-full bg-gradient-to-b from-gold-300/20 to-gold-500/10">
          <svg viewBox="0 0 100 100" className="h-24 w-24" fill="none" aria-hidden>
            <circle className="draw-ring" cx="50" cy="50" r="46" stroke="#f9bd3b" strokeWidth="5" strokeLinecap="round" transform="rotate(-90 50 50)" />
            <path className="draw-check" d="M30 52 l14 14 l27 -30" stroke="#ffe29a" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>

        <p className="mt-5 text-xs font-bold uppercase tracking-[0.25em] text-gold-300">All questions completed</p>
        <h1 className="mt-2 text-3xl font-extrabold leading-tight">
          You're all done{first ? <>, <span className="text-gold-gradient italic">{first}</span></> : ''}!
        </h1>
        <p className="mt-3 max-w-xs text-base text-sky-100">
          Thank you for taking part in <strong className="text-white">{eventName}</strong>. You answered all{' '}
          <strong className="text-white">{count}</strong> {count === 1 ? 'question' : 'questions'} and your responses have been recorded.
        </p>
      </div>

      {recap.length > 0 && (
        <section className="card mt-6 p-4 text-left" aria-label="Your responses">
          <h2 className="mb-3 text-xs font-bold uppercase tracking-widest text-navy-800/70">Your responses</h2>
          <ol className="space-y-3">
            {recap.map((r) => (
              <li key={r.number} className="flex gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gold-500 text-xs font-extrabold text-navy-900">Q{r.number}</span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold leading-snug">{r.question_text}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {r.answers.map((a) => (
                      <span
                        key={a.idx}
                        className="rounded-full px-2.5 py-0.5 text-xs font-bold"
                        style={{ background: optionColor(a.idx), color: ON_OPTION }}
                      >
                        {a.option_text}
                      </span>
                    ))}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {results && (
        <section className="card mt-4 p-4" aria-label="How everyone voted">
          <h2 className="mb-3 text-xs font-bold uppercase tracking-widest text-navy-800/70">How everyone voted · {results.respondents} votes</h2>
          <ResultBars results={results} />
        </section>
      )}

      <div className="mt-6 flex flex-col items-center gap-2 text-center text-sm text-sky-100">
        <p className="flex items-center gap-1.5 font-semibold">
          <Heart className="h-4 w-4 text-gold-400" /> Thanks for being part of it
        </p>
        <p className="text-sky-200">The organizers will share the overall results. You can safely close this page.</p>
        <p className="mt-1 flex items-center gap-1.5 text-xs text-sky-300/80">
          <ShieldCheck className="h-3.5 w-3.5" /> Your details are shared only with the event organizers.
        </p>
      </div>
    </div>
  );
}
