import { Gauge, ListChecks, Trophy, Users, Vote } from 'lucide-react';
import type { QuestionWithOptions, Results } from '../lib/types';

import { optionColor } from '../lib/palette';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export interface OverallStats {
  participants: number;
  questionsRun: number;
  totalQuestions: number;
  totalVotes: number;
  avgTurnout: number;
}

/** Overall figures computed from the real per-question results. Archived questions are ignored. */
export function computeOverall(questions: QuestionWithOptions[], results: Record<string, Results>): OverallStats {
  const live = questions.filter((q) => q.status !== 'archived');
  const rs = live.map((q) => results[q.id]).filter((r): r is Results => Boolean(r));
  const ran = rs.filter((r) => r.respondents > 0);
  const turnouts = ran.filter((r) => r.participants > 0).map((r) => r.respondents / r.participants);
  return {
    participants: Math.max(0, ...rs.map((r) => r.participants)),
    questionsRun: ran.length,
    totalQuestions: live.length,
    totalVotes: ran.reduce((s, r) => s + r.respondents, 0),
    avgTurnout: turnouts.length ? Math.round((turnouts.reduce((s, t) => s + t, 0) / turnouts.length) * 100) : 0,
  };
}

function Tile({ icon: Icon, value, label, dark }: { icon: typeof Users; value: string | number; label: string; dark: boolean }) {
  return (
    <div className={dark ? 'glass-tile p-5 text-center' : 'card p-4 text-center'}>
      <Icon className={`mx-auto mb-2 ${dark ? 'h-7 w-7 text-gold-300' : 'h-5 w-5 text-brand-600'}`} />
      <div className={`font-extrabold tabular-nums ${dark ? 'text-5xl' : 'text-3xl'}`}>{value}</div>
      <div className={`mt-1 ${dark ? 'text-base text-sky-100' : 'text-xs font-semibold uppercase tracking-wide text-navy-800/70'}`}>{label}</div>
    </div>
  );
}

function QuestionCard({ q, n, r, dark }: { q: QuestionWithOptions; n: number; r?: Results; dark: boolean }) {
  const opts = [...q.answer_options].sort((a, b) => a.display_order - b.display_order);
  const max = r ? Math.max(0, ...r.options.map((o) => o.votes)) : 0;
  const winners = r && max > 0 ? r.options.filter((o) => o.votes === max) : [];
  const sel = r?.total_selections ?? 0;
  const turnout = r && r.participants > 0 ? Math.round((r.respondents / r.participants) * 100) : 0;
  return (
    <div className={`${dark ? 'glass-tile p-5' : 'card p-4'} animate-fade-up`} style={{ animationDelay: `${Math.min(n, 8) * 60}ms` }}>
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gold-500 text-base font-extrabold text-navy-900">Q{n}</span>
        <h3 className={`line-clamp-2 font-bold leading-snug ${dark ? 'text-xl' : 'text-base'}`}>{q.question_text}</h3>
      </div>

      {r && r.respondents > 0 ? (
        <>
          <p className={`mt-4 flex items-center gap-2 font-bold ${dark ? 'text-lg text-gold-300' : 'text-sm text-gold-700'}`}>
            <Trophy className="h-5 w-5 shrink-0" />
            <span className="truncate">{winners.length > 1 ? 'Tie: ' : ''}{winners.map((w) => w.option_text).join(' & ')}</span>
            <span className="ml-auto shrink-0 tabular-nums">{winners[0]?.percent}%</span>
          </p>
          <div className={`mt-3 flex h-4 overflow-hidden rounded-full ${dark ? 'bg-white/10' : 'bg-slate-200'}`} role="img" aria-label="Answer distribution">
            {opts.map((o, i) => {
              const ro = r.options.find((x) => x.option_id === o.id);
              const pct = sel ? ((ro?.votes ?? 0) / sel) * 100 : 0;
              return <div key={o.id} style={{ width: `${pct}%`, background: optionColor(i) }} className="h-full transition-[width] duration-700" title={`${o.option_text}: ${ro?.votes ?? 0}`} />;
            })}
          </div>
          <ul className={`mt-3 flex flex-wrap gap-x-4 gap-y-1 ${dark ? 'text-sm text-sky-100' : 'text-xs text-navy-800'}`}>
            {opts.map((o, i) => {
              const ro = r.options.find((x) => x.option_id === o.id);
              const isWin = max > 0 && ro?.votes === max;
              return (
                <li key={o.id} className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: optionColor(i) }} />
                  <span className={isWin ? 'font-extrabold' : 'font-semibold'}>{LETTERS[i]}</span>
                  <span className="tabular-nums opacity-80">{ro?.percent ?? 0}%</span>
                </li>
              );
            })}
          </ul>
          <p className={`mt-3 text-sm ${dark ? 'text-sky-200' : 'text-navy-800/70'}`}>
            <strong className="tabular-nums">{r.respondents}</strong> {r.respondents === 1 ? 'voter' : 'voters'} · {turnout}% turnout
          </p>
        </>
      ) : (
        <p className={`mt-4 text-sm ${dark ? 'text-sky-200' : 'text-navy-800/60'}`}>No votes recorded for this question.</p>
      )}
    </div>
  );
}

/**
 * Overall status of an event: headline totals plus a card per question.
 * `variant="dark"` is for the presentation screen, `"light"` for the admin page.
 */
export default function OverallSummary({
  questions,
  results,
  variant = 'dark',
  showQuestions = true,
}: {
  questions: QuestionWithOptions[];
  results: Record<string, Results>;
  variant?: 'dark' | 'light';
  showQuestions?: boolean;
}) {
  const dark = variant === 'dark';
  const stats = computeOverall(questions, results);
  const live = questions.filter((q) => q.status !== 'archived');
  return (
    <div className="space-y-5">
      <div className={`grid gap-3 ${dark ? 'grid-cols-2 lg:grid-cols-4' : 'grid-cols-2 md:grid-cols-4'}`}>
        <Tile dark={dark} icon={ListChecks} value={`${stats.questionsRun}/${stats.totalQuestions}`} label="questions answered" />
        <Tile dark={dark} icon={Users} value={stats.participants} label="participants joined" />
        <Tile dark={dark} icon={Vote} value={stats.totalVotes} label="total votes cast" />
        <Tile dark={dark} icon={Gauge} value={`${stats.avgTurnout}%`} label="average turnout" />
      </div>
      {showQuestions && (
        <div className={`grid gap-4 ${dark ? 'md:grid-cols-2 xl:grid-cols-3' : 'md:grid-cols-2'}`}>
          {live.map((q) => (
            <QuestionCard key={q.id} q={q} n={questions.findIndex((x) => x.id === q.id) + 1} r={results[q.id]} dark={dark} />
          ))}
        </div>
      )}
    </div>
  );
}
