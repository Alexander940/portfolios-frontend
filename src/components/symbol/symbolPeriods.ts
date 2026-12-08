/** Periodos del gráfico del modal de ticker (`GET /symbols/{id}/prices?period=`). */
export const PERIODS = ['1m', '3m', '6m', '1y', '5y', 'max'] as const;

export type Period = (typeof PERIODS)[number];

export const DEFAULT_PERIOD: Period = '1y';

export const PERIOD_LABELS: Record<Period, string> = {
  '1m': '1M',
  '3m': '3M',
  '6m': '6M',
  '1y': '1Y',
  '5y': '5Y',
  max: 'Max',
};
