import type { Results } from '../lib/types';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Animated horizontal bars. Percentages come straight from the server aggregate. */
export function ResultBars({ results, size = 'md', dark = false }: { results: Results; size?: 'md' | 'xl'; dark?: boolean }) {
  const max = Math.max(0, ...results.options.map((o) => o.votes));
  const xl = size === 'xl';
  return (
    <ul className={xl ? 'space-y-5' : 'space-y-3'}>
      {results.options.map((o, i) => {
        const leader = max > 0 && o.votes === max;
        return (
          <li key={o.option_id}>
            <div className={`mb-1 flex items-baseline justify-between gap-3 ${xl ? 'text-3xl' : 'text-sm'}`}>
              <span className={`font-semibold ${dark ? 'text-white' : 'text-slate-800'}`}>
                <span className={dark ? 'text-brand-100/70' : 'text-slate-400'}>{LETTERS[i]}.</span> {o.option_text}
              </span>
              <span className={`shrink-0 tabular-nums ${dark ? 'text-slate-200' : 'text-slate-600'}`}>
                <strong className={leader ? (dark ? 'text-gold-300' : 'text-gold-700') : ''}>{o.percent}%</strong>
                <span className={`ml-2 ${xl ? 'text-xl' : 'text-xs'} ${dark ? 'text-slate-400' : 'text-slate-400'}`}>
                  {o.votes} {o.votes === 1 ? 'vote' : 'votes'}
                </span>
              </span>
            </div>
            <div className={`overflow-hidden rounded-full ${dark ? 'bg-white/10' : 'bg-slate-100'} ${xl ? 'h-10' : 'h-3'}`}>
              <div
                className={`h-full rounded-full transition-[width] duration-700 ease-out ${
                  leader
                    ? 'bg-gradient-to-r from-gold-500 to-gold-300 shadow-[0_0_14px_rgba(247,179,43,0.55)]'
                    : dark
                      ? 'bg-gradient-to-r from-brand-600 to-glow'
                      : 'bg-gradient-to-r from-brand-600 to-brand-500'
                }`}
                style={{ width: `${Math.min(100, o.percent)}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
