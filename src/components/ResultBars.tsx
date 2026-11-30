import type { Results } from '../lib/types';
import { ON_OPTION, optionColor, optionGradient } from '../lib/palette';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/**
 * Animated horizontal bars. Percentages come straight from the server aggregate.
 * Every option has its own colour (same colour in every chart); the leading option is
 * marked with a glow, a light sweep and a bold percentage.
 */
export function ResultBars({ results, size = 'md', dark = false }: { results: Results; size?: 'md' | 'xl'; dark?: boolean }) {
  const max = Math.max(0, ...results.options.map((o) => o.votes));
  const xl = size === 'xl';
  return (
    <ul className={xl ? 'space-y-5' : 'space-y-3'}>
      {results.options.map((o, i) => {
        const leader = max > 0 && o.votes === max;
        const color = optionColor(i);
        return (
          <li key={o.option_id}>
            <div className={`mb-1 flex items-baseline justify-between gap-3 ${xl ? 'text-3xl' : 'text-sm'}`}>
              <span className={`flex items-center gap-2 font-semibold ${dark ? 'text-white' : 'text-slate-800'}`}>
                <span
                  className={`inline-flex shrink-0 items-center justify-center rounded-md font-extrabold ${xl ? 'h-9 w-9 text-xl' : 'h-5 w-5 text-[11px]'}`}
                  style={{ background: color, color: ON_OPTION }}
                >
                  {LETTERS[i]}
                </span>
                {o.option_text}
              </span>
              <span className={`shrink-0 tabular-nums ${dark ? 'text-slate-200' : 'text-slate-600'}`}>
                <strong className={`${leader ? (dark ? 'text-white' : 'text-navy-900') : ''} ${leader && xl ? 'text-4xl' : ''}`}>{o.percent}%</strong>
                <span className={`ml-2 ${xl ? 'text-xl' : 'text-xs'} text-slate-400`}>
                  {o.votes} {o.votes === 1 ? 'vote' : 'votes'}
                </span>
              </span>
            </div>
            <div className={`overflow-hidden rounded-full ${dark ? 'bg-white/10 shadow-inner' : 'bg-slate-200/80'} ${xl ? 'h-10' : 'h-3'}`}>
              <div
                className={`relative h-full overflow-hidden rounded-full transition-[width] duration-700 ease-out ${leader ? 'shimmer' : ''}`}
                style={{
                  width: `${Math.min(100, o.percent)}%`,
                  background: optionGradient(i),
                  boxShadow: leader ? `0 0 ${xl ? 22 : 12}px ${color}aa` : undefined,
                }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
