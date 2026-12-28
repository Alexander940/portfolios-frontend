export const RANGES = ['1M', '3M', 'YTD', '1Y'] as const;
export type RangeId = (typeof RANGES)[number];

function iso(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Fecha de inicio (`YYYY-MM-DD`, día local) del rango, contada desde `today`. */
export function rangeStart(range: RangeId, today: Date = new Date()): string {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (range === 'YTD') return iso(new Date(d.getFullYear(), 0, 1));
  if (range === '1Y') d.setFullYear(d.getFullYear() - 1);
  else d.setMonth(d.getMonth() - (range === '1M' ? 1 : 3));
  return iso(d);
}
