/**
 * Textos de los motivos que emite el backend del Strategy Tracker
 * (`strategy_tracker_service.py`: los caminos de skip de `rebalance_portfolio`,
 * `_exit_reasons` y `apply_stop_losses`). Un solo mapa para el historial de
 * eventos y la sección «Rebalanceos». Un código que no esté aquí se muestra
 * tal cual: un motivo nuevo del backend nunca rompe la vista.
 */

export const SKIP_REASON_TEXT: Record<string, string> = {
  empty_universe: 'El universo resolvió vacío',
  low_coverage: 'Cobertura de datos insuficiente',
  non_positive_value: 'Valor del portafolio no positivo',
  within_band: 'Ningún peso se salió de la banda',
  unreconciled_split: 'Split sin reconciliar en el libro',
};

export const EXIT_REASON_TEXT: Record<string, string> = {
  fell_out_of_top_n: 'Quedó fuera del ranking',
  left_filters: 'Dejó de cumplir los filtros',
  left_hold_filters: 'Dejó de cumplir los filtros de permanencia',
  left_universe: 'Salió del universo',
  pending_deal: 'Adquisición anunciada',
  stale_price_feed: 'Sin precio reciente',
  stop_loss: 'Stop loss',
  trailing_stop_atr: 'Trailing stop',
};

export const REBALANCE_REASON_TEXT: Record<string, string> = {
  cadence: 'por calendario',
  version_rebase: 'cambio de versión',
  initial_materialization: 'materialización inicial',
};

function lookup(map: Record<string, string>, code: string | null | undefined): string | null {
  if (!code) return null;
  return map[code] ?? code;
}

export const skipReasonText = (code: string | null | undefined) => lookup(SKIP_REASON_TEXT, code);
export const exitReasonText = (code: string | null | undefined) => lookup(EXIT_REASON_TEXT, code);
export const rebalanceReasonText = (code: string | null | undefined) =>
  lookup(REBALANCE_REASON_TEXT, code);
