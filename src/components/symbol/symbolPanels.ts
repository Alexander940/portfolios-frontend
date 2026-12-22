/**
 * Catálogo declarativo de los ocho paneles de indicadores del modal de ticker
 * (portfolios-backend#370). Agregar un indicador = agregar una línea a su panel.
 *
 * Este módulo es SOLO datos: no importa nada en tiempo de ejecución (el único
 * import es de tipos), así el spec e2e lo recorre tal cual. Quien pinta es
 * `SymbolIndicatorPanels.tsx`; los textos salen de `symbolFormat.ts`.
 *
 * UNIDADES (medidas en producción — es el riesgo principal de este catálogo):
 * - `percentFromFraction`: el campo se guarda como FRACCIÓN (0.37 = 37 %) y se
 *   multiplica por 100 al pintar. Tabla `fundamentals` (yields, crecimientos,
 *   márgenes, ROE), `trend.retracement` y `last_eps_surprise_pct`.
 * - `percent`: el campo YA viene en porcentaje (−7.8 = −7.8 %) y no se toca.
 *   Retornos y volatilidades de `symbol_performance`, `cycle_retracement_pct` y
 *   `off_high_52w_pct` de `ade`.
 * Confundirlas pinta un margen de 0.37 % o un retorno de −780 %.
 */
import type { SymbolSnapshot } from '@/services/symbolService';

export type SnapshotField = keyof SymbolSnapshot;

export type RowFormat =
  /** `RatingBadge` (−3..+3, sin 0). */
  | 'rating'
  /** Entero con separador de miles: "1,234". */
  | 'integer'
  /** Número sin unidad con `decimals` decimales (por defecto 2). */
  | 'decimal'
  /** Ya en porcentaje: −7.8 → "-7.80%". */
  | 'percent'
  /** Fracción: 0.37 → "37.00%". */
  | 'percentFromFraction'
  /** Diferencia `field − also[0]` de dos fracciones, en puntos: "+16.0 pp". */
  | 'pointsDiffFromFraction'
  /** Múltiplo: "32.50x". */
  | 'multiple'
  /** USD por acción: "$152.89" (en la moneda de cotización si no es USD, #408). */
  | 'money'
  /**
   * Cifra de estados financieros por acción (EPS, FCF por acción): "$4.43" en
   * un símbolo en dólares; fuera del dólar, número sin símbolo ("0.31"),
   * porque va en la moneda del REPORTE del emisor y la API no la envía (#408).
   */
  | 'reportMoney'
  /** USD absolutos abreviados + categoría (`also[0]`): "$3.50T · Mega Cap". */
  | 'marketCap'
  /** "Sí" / "No". */
  | 'boolean'
  /** `YYYY-MM-DD` → "Nov 19, 2026". */
  | 'date'
  /** `in_trade` + `trade_dir` (`also[0]`): "Long" / "Short" / "No". */
  | 'trade'
  /** Valor de lista cerrada, traducido con el mapa `enum`. */
  | 'enum'
  /** `NewsLevelBadge` (nivel + score en `also[0]`). */
  | 'newsLevel'
  /** Score de noticias, entero con signo: "+42". */
  | 'newsScore'
  /** Etiquetas de eventos de los últimos 7 días. */
  | 'newsEvents'
  /** Título de la nota principal enlazado a `also[0]` (pestaña nueva). */
  | 'newsLink'
  /** `DealBadge` si hay deal pendiente (detalle en `also`), si no "No". */
  | 'deal';

/** `sign`: verde si el valor es positivo, rojo si es negativo. */
export type RowTone = 'neutral' | 'sign';

export type EnumName = 'pfVerdict' | 'cycleClass';

export interface PanelRow {
  /** Identificador estable de la fila; por defecto, `field`. */
  id?: string;
  label: string;
  /** Campo principal del snapshot. */
  field: SnapshotField;
  /** Campos auxiliares que el formato consume además de `field`. */
  also?: readonly SnapshotField[];
  format: RowFormat;
  /** Decimales de `decimal` (por defecto 2). */
  decimals?: number;
  /** Por defecto `neutral`. */
  tone?: RowTone;
  /** Mapa de etiquetas de un formato `enum`. */
  enum?: EnumName;
}

export interface Panel {
  id: string;
  title: string;
  rows: readonly PanelRow[];
}

/* ------------------------------------------------------------------ *
 * Enumeraciones sin mapa previo en el front. `FilterModal` del screener tiene
 * las mismas listas, pero privadas del componente y en inglés; aquí van las
 * etiquetas en español. Un valor que no esté en el mapa se muestra crudo.
 * ------------------------------------------------------------------ */

/** `symbol_pf_stats.verdict` (Capa 2 del Profit Factor). */
export const PF_VERDICT_LABELS: Record<string, string> = {
  approved: 'Aprobado',
  promoted: 'Promovido',
  degraded: 'Degradado',
  conditional: 'Condicional',
  rejected: 'Rechazado',
  no_trades: 'Sin trades',
};

/** `cycle_class` (Capa 1: % de ciclos cortos). */
export const CYCLE_CLASS_LABELS: Record<string, string> = {
  long: 'Long',
  mixed: 'Mixta',
  short: 'Short',
  no_trades: 'Sin trades',
};

export const ENUM_LABELS: Record<EnumName, Record<string, string>> = {
  pfVerdict: PF_VERDICT_LABELS,
  cycleClass: CYCLE_CLASS_LABELS,
};

/** Etiqueta legible de un valor de lista cerrada; el valor crudo si no se conoce. */
export function enumLabel(name: EnumName, value: string): string {
  return ENUM_LABELS[name][value] ?? value;
}

/* ------------------------------------------------------------------ *
 * Los ocho paneles
 * ------------------------------------------------------------------ */

export const SYMBOL_PANELS: readonly Panel[] = [
  {
    id: 'trend',
    title: 'Tendencia ADE',
    rows: [
      { label: 'Rating', field: 'rating', format: 'rating' },
      { label: 'Días desde el rating', field: 'days_since_rating', format: 'integer' },
      { label: 'Smart Momentum', field: 'smart_momentum', format: 'decimal' },
      { label: 'Trend Strength', field: 'trend_strength', format: 'decimal' },
      { label: 'FSS', field: 'fss', format: 'decimal' },
      // trend.retracement: fracción (−0.21 = −21 %)
      { label: 'Retracement', field: 'retracement', format: 'percentFromFraction' },
      // No es booleano: es el precio extremo de la racha actual del rating
      { label: 'Nivel de nuevo máx./mín.', field: 'new_high_low', format: 'money' },
    ],
  },
  {
    id: 'runway',
    title: 'Runway y ciclo',
    rows: [
      // 0–1; `null` cuando el rating es negativo
      { label: 'Price Runway', field: 'price_runway', format: 'decimal' },
      { label: 'Time Runway', field: 'time_runway', format: 'decimal' },
      { label: 'Trend Runway', field: 'trend_runway', format: 'decimal', decimals: 3 },
      { label: 'En ciclo alcista', field: 'in_bull_cycle', format: 'boolean' },
      { label: 'Días en el ciclo', field: 'days_in_cycle', format: 'integer' },
      // ade: ya en porcentaje
      { label: 'Retroceso del ciclo', field: 'cycle_retracement_pct', format: 'percent' },
      { label: 'Distancia al máx. 52 s', field: 'off_high_52w_pct', format: 'percent' },
    ],
  },
  {
    id: 'trade',
    title: 'Trade y Profit Factor',
    rows: [
      { label: 'En trade', field: 'in_trade', also: ['trade_dir'], format: 'trade' },
      { label: 'Precio de entrada', field: 'entry_price', format: 'money' },
      { label: 'Rating de entrada', field: 'entry_rating', format: 'rating' },
      { label: 'PF histórico', field: 'pf_hist', format: 'decimal' },
      { label: 'PF últimos 5', field: 'pf_last_5', format: 'decimal' },
      { label: 'PF ponderado', field: 'pf_weighted', format: 'decimal' },
      { label: 'N.º de trades', field: 'n_trades', format: 'integer' },
      { label: 'Veredicto', field: 'pf_verdict', format: 'enum', enum: 'pfVerdict' },
      { label: 'Clase de ciclo', field: 'cycle_class', format: 'enum', enum: 'cycleClass' },
    ],
  },
  {
    id: 'news',
    title: 'Noticias y eventos',
    rows: [
      { label: 'Nivel', field: 'news_level', also: ['news_score'], format: 'newsLevel' },
      { label: 'Score', field: 'news_score', also: ['news_level'], format: 'newsScore', tone: 'sign' },
      { label: 'Evidencia', field: 'news_evidence', format: 'decimal' },
      { label: 'Notas en 30 días', field: 'news_n_notes_30d', format: 'integer' },
      { label: 'Eventos de 7 días', field: 'news_events_7d', format: 'newsEvents' },
      { label: 'Nota principal', field: 'news_top_title', also: ['news_top_url'], format: 'newsLink' },
      {
        label: 'Deal de M&A',
        field: 'pending_deal',
        also: [
          'deal_status',
          'deal_acquirer',
          'deal_payment_type',
          'deal_price',
          'deal_exchange_ratio',
          'deal_announced_date',
        ],
        format: 'deal',
      },
      // earnings_surprises: fracción (0.04 = 4 %)
      {
        label: 'Sorpresa de EPS',
        field: 'last_eps_surprise_pct',
        format: 'percentFromFraction',
        tone: 'sign',
      },
      { label: 'Últimos resultados', field: 'last_earnings_date', format: 'date' },
    ],
  },
  {
    id: 'technicals',
    title: 'Técnicos',
    rows: [
      { label: 'ADX', field: 'adx', format: 'decimal' },
      { label: 'ADXR', field: 'adxr', format: 'decimal' },
      { label: 'Aroon', field: 'aroon_oscillator', format: 'decimal' },
      { label: 'MFI 14', field: 'mfi_14', format: 'decimal' },
      { label: 'RVI', field: 'rvi', format: 'decimal' },
      { label: 'ATR', field: 'atr', format: 'decimal' },
      { label: 'ATR spike', field: 'atr_spike', format: 'boolean' },
      { label: 'VMC z-score', field: 'vmc_z_score', format: 'decimal' },
      { label: 'KAMA ER', field: 'kama_er', format: 'decimal' },
      // Slopes: valor crudo con 4 decimales, como en el screener
      { label: 'Slope Clenow 90 d', field: 'slope_clenow_90d', format: 'decimal', decimals: 4 },
      { label: 'Slope R² 90 d', field: 'slope_r2_90d', format: 'decimal', decimals: 4 },
      { label: 'Slope log-reg 90 d', field: 'slope_logreg_90d', format: 'decimal', decimals: 4 },
      { label: 'Slope TEMA 90 d', field: 'slope_tema_90d', format: 'decimal', decimals: 4 },
    ],
  },
  {
    id: 'returns',
    title: 'Retornos y riesgo',
    rows: [
      // symbol_performance: ya en porcentaje
      { label: 'Retorno 1 s', field: 'return_1w', format: 'percent', tone: 'sign' },
      { label: 'Retorno 1 m', field: 'return_1m', format: 'percent', tone: 'sign' },
      { label: 'Retorno 3 m', field: 'return_3m', format: 'percent', tone: 'sign' },
      { label: 'Retorno 6 m', field: 'return_6m', format: 'percent', tone: 'sign' },
      { label: 'Retorno 12 m', field: 'return_12m', format: 'percent', tone: 'sign' },
      { label: 'Retorno YTD', field: 'return_ytd', format: 'percent', tone: 'sign' },
      { label: 'Sharpe 6 m', field: 'sharpe_6m', format: 'decimal' },
      { label: 'Sharpe 12 m', field: 'sharpe_12m', format: 'decimal' },
      { label: 'Volatilidad 252 d', field: 'volatility_252d', format: 'percent' },
      { label: 'Volatilidad implícita', field: 'implied_vol', format: 'percent' },
      // Millones de USD por día (media de 20 sesiones)
      { label: 'Liquidez (USD M)', field: 'liquidity_usd_m', format: 'decimal', decimals: 1 },
    ],
  },
  {
    id: 'valuation',
    title: 'Valoración',
    rows: [
      { label: 'Market cap', field: 'market_cap', also: ['market_cap_category'], format: 'marketCap' },
      { label: 'P/E', field: 'pe_ratio', format: 'multiple' },
      { label: 'PEG trailing', field: 'peg_ratio_trailing', format: 'decimal' },
      { label: 'PEG forward', field: 'peg_ratio_forward', format: 'decimal' },
      { label: 'P/S', field: 'ps_ratio', format: 'multiple' },
      { label: 'P/B', field: 'pb_ratio', format: 'multiple' },
      { label: 'P/CF', field: 'pcf_ratio', format: 'multiple' },
      // fundamentals: fracciones
      { label: 'Dividend yield', field: 'dividend_yield', format: 'percentFromFraction' },
      { label: 'EPS trailing', field: 'eps_trailing', format: 'reportMoney' },
      { label: 'FCF por acción', field: 'free_cash_flow_per_share', format: 'reportMoney' },
      { label: 'FCF yield', field: 'free_cash_flow_yield_ttm', format: 'percentFromFraction' },
    ],
  },
  {
    id: 'growth',
    title: 'Crecimiento y rentabilidad',
    rows: [
      // fundamentals: fracciones
      { label: 'Ingresos 3 m', field: 'revenue_growth_3m', format: 'percentFromFraction', tone: 'sign' },
      { label: 'Ingresos 12 m', field: 'revenue_growth_12m', format: 'percentFromFraction', tone: 'sign' },
      { label: 'EPS 3 m', field: 'earnings_growth_3m', format: 'percentFromFraction', tone: 'sign' },
      { label: 'EPS 12 m', field: 'earnings_growth_12m', format: 'percentFromFraction', tone: 'sign' },
      // Derivado: no viene en el snapshot. «—» si falta cualquiera de los dos.
      {
        id: 'eps_minus_revenue_12m',
        label: 'EPS − ingresos 12 m',
        field: 'earnings_growth_12m',
        also: ['revenue_growth_12m'],
        format: 'pointsDiffFromFraction',
        tone: 'sign',
      },
      { label: 'Margen bruto', field: 'gross_margin', format: 'percentFromFraction' },
      { label: 'Margen operativo', field: 'operating_margin', format: 'percentFromFraction' },
      { label: 'ROE', field: 'roe', format: 'percentFromFraction' },
    ],
  },
];

/** Identificador estable de una fila (`data-row` en el DOM). */
export function rowId(row: PanelRow): string {
  return row.id ?? row.field;
}

/** Todos los campos del snapshot que consume una fila. */
export function rowFields(row: PanelRow): SnapshotField[] {
  return [row.field, ...(row.also ?? [])];
}
