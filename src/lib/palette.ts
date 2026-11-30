/**
 * One colour per answer option, used identically in bars, charts, legends and letter tiles so
 * "option B" is the same colour everywhere. Ten colours = the maximum number of options.
 * Chosen to stay vivid on navy and readable on cream.
 */
export const OPTION_COLORS = [
  '#3b9cff', // A blue
  '#f7b32b', // B gold
  '#2dd4bf', // C teal
  '#f472b6', // D pink
  '#a78bfa', // E violet
  '#fb923c', // F orange
  '#4ade80', // G green
  '#f87171', // H red
  '#22d3ee', // I cyan
  '#e879f9', // J magenta
] as const;

export const optionColor = (index: number): string => OPTION_COLORS[index % OPTION_COLORS.length];

/** Left-to-right gradient fill for a bar in the option's colour. */
export const optionGradient = (index: number): string => {
  const c = optionColor(index);
  return `linear-gradient(90deg, ${c} 0%, ${c}b8 100%)`;
};

/** Text colour that reads on top of an option colour. */
export const ON_OPTION = '#071c4a';
