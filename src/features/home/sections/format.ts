/** Number from an API field (Pydantic Decimals arrive as strings); NaN → null. */
export function num(n: number | string | null | undefined): number | null {
  if (n === null || n === undefined || n === '') return null;
  const v = typeof n === 'number' ? n : Number(n);
  return Number.isFinite(v) ? v : null;
}

/** "+1.23%" / "−1.23%" (U+2212 minus, so the sign reads without colour); "—" for null. */
export function signedPct(n: number | null, decimals = 2): string {
  if (n === null) return '—';
  const sign = n > 0 ? '+' : n < 0 ? '−' : '';
  return `${sign}${Math.abs(n).toFixed(decimals)}%`;
}

/** "+$1,234.56" / "−$1,234.56"; "—" for null. */
export function signedMoney(n: number | null): string {
  if (n === null) return '—';
  const sign = n > 0 ? '+' : n < 0 ? '−' : '';
  return `${sign}$${Math.abs(n).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function tone(n: number | null): 'pos' | 'neg' | undefined {
  if (n === null || n === 0) return undefined;
  return n > 0 ? 'pos' : 'neg';
}

/** "+4.3 pts ahead" / "1.5 pts behind" / "level with". */
export function vsBenchmark(diff: number | null, benchmark: string): string {
  if (diff === null) return `${benchmark} not available`;
  if (Math.abs(diff) < 0.05) return `Level with ${benchmark}`;
  return `${Math.abs(diff).toFixed(1)} pts ${diff > 0 ? 'ahead of' : 'behind'} ${benchmark}`;
}
