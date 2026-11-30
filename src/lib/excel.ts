import type { EventRow, QuestionWithOptions, Results } from './types';
import { safeFilename } from './csv';
import type { AnswerMap, Attendee } from './attendees';

export type ColumnKey =
  | 'event' | 'date' | 'number' | 'question' | 'type' | 'letter' | 'option'
  | 'votes' | 'percent' | 'rank' | 'voters' | 'joined';

export type Layout = 'rows' | 'matrix';

export const COLUMN_DEFS: { key: ColumnKey; label: string; hint?: string }[] = [
  { key: 'event', label: 'Event name' },
  { key: 'date', label: 'Event date' },
  { key: 'number', label: 'Question #' },
  { key: 'question', label: 'Question' },
  { key: 'type', label: 'Voting type' },
  { key: 'letter', label: 'Option letter', hint: 'rows layout only' },
  { key: 'option', label: 'Answer option' },
  { key: 'votes', label: 'Votes' },
  { key: 'percent', label: 'Percent of voters' },
  { key: 'rank', label: 'Rank', hint: 'rows layout only' },
  { key: 'voters', label: 'Voters on question' },
  { key: 'joined', label: 'Participants joined' },
];

export const DEFAULT_COLUMNS: ColumnKey[] = ['number', 'question', 'letter', 'option', 'votes', 'percent', 'voters'];

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const INDIGO = 'FF0B2A6B'; // deep navy header
const WIN_FILL = 'FFFDE6A8'; // soft gold for the winning option

interface Options {
  event: EventRow;
  questions: QuestionWithOptions[];
  results: Record<string, Results>;
  selectedQuestionIds: string[];
  columns: ColumnKey[];
  layout: Layout;
  /** When given, an "Attendees" sheet (name, email, phone, ...) is added. */
  attendees?: { list: Attendee[]; answers?: AnswerMap };
}

type Cell = string | number | null;

function sortedOptions(q: QuestionWithOptions) {
  return [...q.answer_options].sort((a, b) => a.display_order - b.display_order);
}

/** Builds and downloads an .xlsx file. exceljs is loaded on demand to keep the main bundle small. */
export async function exportResultsXlsx(opts: Options): Promise<void> {
  const mod = (await import('exceljs')) as unknown as { Workbook?: typeof import('exceljs').Workbook; default?: { Workbook: typeof import('exceljs').Workbook } };
  const Workbook = mod.Workbook ?? mod.default!.Workbook;
  const wb = new Workbook();
  wb.creator = 'LivePulse';
  wb.created = new Date();

  const { event, questions, results, columns, layout } = opts;
  const chosen = questions
    .map((q, i) => ({ q, n: i + 1 }))
    .filter(({ q }) => opts.selectedQuestionIds.includes(q.id));
  const has = (k: ColumnKey) => columns.includes(k);
  const label = (k: ColumnKey) => COLUMN_DEFS.find((c) => c.key === k)!.label;

  const header: string[] = [];
  const rows: Cell[][] = [];
  const winnerRows = new Set<number>();
  const percentCols = new Set<number>();
  const intCols = new Set<number>();

  const meta: ColumnKey[] = (['event', 'date', 'number', 'question', 'type'] as ColumnKey[]).filter(has);
  const tail: ColumnKey[] = (['voters', 'joined'] as ColumnKey[]).filter(has);
  const metaValue = (k: ColumnKey, q: QuestionWithOptions, n: number, r?: Results): Cell => {
    switch (k) {
      case 'event': return event.event_name;
      case 'date': return event.event_date ?? '';
      case 'number': return n;
      case 'question': return q.question_text;
      case 'type': return q.question_type === 'single' ? 'Single choice' : `Multiple choice (max ${q.max_selections})`;
      case 'voters': return r?.respondents ?? 0;
      case 'joined': return r?.participants ?? 0;
      default: return null;
    }
  };

  if (layout === 'rows') {
    const order = COLUMN_DEFS.map((c) => c.key).filter(has);
    order.forEach((k, i) => {
      header.push(label(k));
      if (k === 'percent') percentCols.add(i + 1);
      if (['votes', 'rank', 'voters', 'joined', 'number'].includes(k)) intCols.add(i + 1);
    });
    for (const { q, n } of chosen) {
      const r = results[q.id];
      const max = r ? Math.max(0, ...r.options.map((o) => o.votes)) : 0;
      sortedOptions(q).forEach((o, idx) => {
        const ro = r?.options.find((x) => x.option_id === o.id);
        const votes = ro?.votes ?? 0;
        const rank = 1 + (r?.options.filter((x) => x.votes > votes).length ?? 0);
        const row = order.map((k): Cell => {
          switch (k) {
            case 'letter': return LETTERS[idx] ?? String(idx + 1);
            case 'option': return o.option_text;
            case 'votes': return votes;
            case 'percent': return (ro?.percent ?? 0) / 100;
            case 'rank': return rank;
            default: return metaValue(k, q, n, r);
          }
        });
        rows.push(row);
        if (max > 0 && votes === max) winnerRows.add(rows.length);
      });
    }
  } else {
    meta.forEach((k, i) => {
      header.push(label(k));
      if (k === 'number') intCols.add(i + 1);
    });
    const maxOpts = Math.max(0, ...chosen.map(({ q }) => q.answer_options.length));
    for (let i = 0; i < maxOpts; i++) {
      const L = LETTERS[i] ?? String(i + 1);
      if (has('option')) header.push(`Option ${L}`);
      if (has('votes')) { header.push(`${L} votes`); intCols.add(header.length); }
      if (has('percent')) { header.push(`${L} %`); percentCols.add(header.length); }
    }
    tail.forEach((k) => { header.push(label(k)); intCols.add(header.length); });
    for (const { q, n } of chosen) {
      const r = results[q.id];
      const opts2 = sortedOptions(q);
      const row: Cell[] = meta.map((k) => metaValue(k, q, n, r));
      for (let i = 0; i < maxOpts; i++) {
        const o = opts2[i];
        const ro = o ? r?.options.find((x) => x.option_id === o.id) : undefined;
        if (has('option')) row.push(o?.option_text ?? '');
        if (has('votes')) row.push(o ? ro?.votes ?? 0 : null);
        if (has('percent')) row.push(o ? (ro?.percent ?? 0) / 100 : null);
      }
      tail.forEach((k) => row.push(metaValue(k, q, n, r)));
      rows.push(row);
    }
  }

  // ---- Results sheet ----
  const ws = wb.addWorksheet('Results', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.addRow(header);
  rows.forEach((r) => ws.addRow(r));
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.alignment = { vertical: 'middle', wrapText: true };
  head.height = 22;
  head.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: INDIGO } }; });
  header.forEach((h, i) => {
    const col = ws.getColumn(i + 1);
    const longest = Math.max(h.length, ...rows.map((r) => String(r[i] ?? '').length));
    col.width = Math.min(60, Math.max(10, longest + 3));
    if (percentCols.has(i + 1)) col.numFmt = '0.0%';
    if (intCols.has(i + 1)) col.alignment = { horizontal: 'center' };
  });
  if (layout === 'rows') {
    winnerRows.forEach((rowIdx) => {
      ws.getRow(rowIdx + 1).eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: WIN_FILL } }; });
    });
  }
  if (rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: rows.length + 1, column: header.length } };

  // ---- Summary sheet ----
  const sum = wb.addWorksheet('Summary');
  const joined = Math.max(0, ...chosen.map(({ q }) => results[q.id]?.participants ?? 0));
  const info: [string, Cell][] = [
    ['Event', event.event_name],
    ['Event date', event.event_date ?? ''],
    ['Status', event.status],
    ['Participants joined', joined],
    ['Attendee details sheet', opts.attendees ? `Included (${opts.attendees.list.length} attendees)` : 'Not included'],
    ['Questions exported', chosen.length],
    ['Exported at', new Date().toLocaleString()],
    ['Note', 'Percent = votes ÷ voters on that question. For multiple-choice questions percentages can add up to more than 100%.'],
  ];
  info.forEach(([k, v]) => { const r = sum.addRow([k, v]); r.getCell(1).font = { bold: true }; });
  sum.getColumn(1).width = 22;
  sum.getColumn(2).width = 70;
  sum.getColumn(2).alignment = { wrapText: true, horizontal: 'left', vertical: 'top' };

  // ---- Attendees sheet (optional) ----
  if (opts.attendees) {
    const { list, answers } = opts.attendees;
    const att = wb.addWorksheet('Attendees', { views: [{ state: 'frozen', ySplit: 1 }] });
    const optionText = new Map<string, string>();
    questions.forEach((q) => q.answer_options.forEach((o) => optionText.set(o.id, o.option_text)));
    const head2 = ['#', 'Name', 'Email', 'Phone', 'Joined at', 'Questions answered'];
    if (answers) chosen.forEach(({ n }) => head2.push(`Q${n} answer`));
    att.addRow(head2);
    list.forEach((p, i) => {
      const mine = answers?.[p.id] ?? {};
      const answered = chosen.filter(({ q }) => (mine[q.id]?.length ?? 0) > 0).length;
      const row: Cell[] = [i + 1, p.name ?? '', p.email ?? '', p.phone ?? '', new Date(p.joinedAt).toLocaleString(), answered];
      if (answers) {
        chosen.forEach(({ q }) => {
          const picked = (mine[q.id] ?? []).map((id) => optionText.get(id) ?? '').filter(Boolean);
          const order = q.answer_options.map((o) => o.option_text);
          picked.sort((a, b) => order.indexOf(a) - order.indexOf(b));
          row.push(picked.join('; '));
        });
      }
      att.addRow(row);
    });
    const h2 = att.getRow(1);
    h2.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    h2.alignment = { vertical: 'middle', wrapText: true };
    h2.height = 22;
    h2.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: INDIGO } }; });
    head2.forEach((h, i) => {
      const longest = Math.max(h.length, ...list.slice(0, 500).map((p, idx) => String([idx + 1, p.name, p.email, p.phone][i] ?? '').length));
      att.getColumn(i + 1).width = Math.min(48, Math.max(10, longest + 3));
    });
    // Keep phone numbers as text so a leading "+" or zero is not lost.
    att.getColumn(4).numFmt = '@';
    if (list.length) att.autoFilter = { from: { row: 1, column: 1 }, to: { row: list.length + 1, column: head2.length } };
  }

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeFilename(event.event_name)}-results.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
