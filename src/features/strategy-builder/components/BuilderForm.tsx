import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { Button, Modal } from '@/components/ui';

import { useBaskets } from '../hooks/useBaskets';
import { useComparisonFields } from '../hooks/useComparisonFields';
import { useBasketResolveError } from '../hooks/useResolveSectors';
import { Icon } from '../icons';
import {
  applyMarket,
  buildUniverse,
  CADENCE_OPTIONS,
  holdComparisonDiffIds,
  holdFilterDiffKeys,
  holdRulesFromUniverse,
  LAYER3_OPTIONS,
  type LintErrorSlot,
  MARKET_CAP_BUCKETS,
  MARKET_OPTIONS,
  currencyFor,
  type MarketConflict,
  marketConflicts,
  PERFORMANCE_METRICS,
  REBALANCE_ON_OPTIONS,
  ruleListError,
  MAX_THEN_BY,
  SORT_FIELDS,
  sortHiddenInMarket,
  thenByOptions,
  withSortBy,
} from '../mapping';
import type { BuilderConfig, Market, RuleSectionKey, ThenByKey } from '../types';
import { ExclusionPicker } from './ExclusionPicker';
import { FundamentalFilterGroup } from './FundamentalFilterGroup';
import { NumField, Section, ToggleRow, Tip } from './formBits';
import { SectorWeighting } from './SectorWeighting';

interface Props {
  initialCfg: BuilderConfig;
  busy?: boolean;
  /** Universe filters the strategy carries that this form does NOT expose
   *  (live-only: dividend_yield, vol caps…). Shown read-only; they are
   *  preserved on save via the spec merge (issue #59, #34 gap). */
  preservedFilters?: string[];
  onCancel: () => void;
  /** «Save draft» (local). Omitted → the button is not rendered (a strategy
   *  the caller does not own must never get a local copy under its id, #349). */
  onSave?: (cfg: BuilderConfig) => void;
  onSaveBacktest: (cfg: BuilderConfig) => void;
  /** Viewer of a shared strategy (#349): every control is disabled (one
   *  `<fieldset disabled>` covers the subcomponents too) and the only action
   *  is «Run backtest» — no save, no PUT. */
  readOnly?: boolean;
  /** Run the backtest as saved (read-only mode). */
  onRun?: (cfg: BuilderConfig) => void;
  /** Saved strategy being edited — sent as `strategy_id` to resolve-universe. */
  strategyId?: string | null;
  /** A save the backend rejected with 422 (#388), by the rule section it
   *  points at (`form` = no section could be told). Each message shows next
   *  to its section until that section is edited. */
  serverErrors?: Partial<Record<RuleSectionKey | 'form', string>>;
  /** A backtest the linter rejected for fields with no history in the
   *  strategy's market (#428, `[market_history]`), by the form slot each
   *  message belongs next to. Cleared slot by slot as the user edits it. */
  lintErrors?: Partial<Record<LintErrorSlot, string>>;
}

export function BuilderForm({
  initialCfg,
  busy,
  preservedFilters,
  onCancel,
  onSave,
  onSaveBacktest,
  readOnly = false,
  onRun,
  strategyId = null,
  serverErrors,
  lintErrors,
}: Props) {
  const [cfg, setCfg] = useState<BuilderConfig>(initialCfg);
  // Backtest lint errors of the last run (#428): cleared slot by slot as the
  // user edits what they point at (all of them on a market or window change).
  const [lintErr, setLintErr] = useState(lintErrors ?? {});
  const clearLint = (...slots: LintErrorSlot[]) =>
    setLintErr((r) => {
      if (!slots.some((k) => r[k])) return r;
      const next = { ...r };
      for (const k of slots) delete next[k];
      return next;
    });
  // Backend 422s of the last save (#388): cleared section by section as the
  // user edits the rules they point at.
  const [rejected, setRejected] = useState(serverErrors ?? {});
  const editRules = (key: RuleSectionKey, rules: BuilderConfig[RuleSectionKey]) => {
    setCfg((c) => ({ ...c, [key]: rules }));
    clearLint(key);
    if (rejected[key]) {
      setRejected((r) => {
        const next = { ...r };
        delete next[key];
        return next;
      });
    }
  };
  // The backend comparison catalog (#387/#388): lets `ruleListError` check
  // units before a save instead of a 422.
  const { catalog: comparisonCatalog } = useComparisonFields();
  const [open, setOpen] = useState<Record<number, boolean>>({
    1: true,
    2: true,
    3: true,
    4: true,
    5: true,
    6: true,
    7: true,
    8: true,
  });
  const set = (patch: Partial<BuilderConfig>) => setCfg((c) => ({ ...c, ...patch }));
  // #296 — basket universe. The list is fetched only once «Basket» is chosen,
  // so a filters-only form never calls `/baskets`.
  const isBasket = cfg.universeSource === 'basket';
  const { baskets, loading: basketsLoading, error: basketsError } = useBaskets(isBasket);
  const selectedBasket = baskets.find((b) => b.basket_id === cfg.basketId) ?? null;
  const resolveNotFound = useBasketResolveError((st) => st.notFound);
  const basketNotFound = isBasket && !!cfg.basketId && resolveNotFound === cfg.basketId;
  const indexWeight = isBasket && cfg.weight === 'basket_weight';
  // Inline notice after «Filters» knocked the «Index weight» method back to equal.
  const [weightReset, setWeightReset] = useState(false);
  const setUniverseSource = (src: BuilderConfig['universeSource']) => {
    if (src === cfg.universeSource) return;
    if (src === 'filters' && cfg.weight === 'basket_weight') {
      set({ universeSource: src, weight: 'equal' });
      setWeightReset(true);
    } else {
      set({ universeSource: src });
    }
  };
  // #428 — the market. A switch that would lose filters (no history in
  // Colombia, a country/exchange of the other market) asks first.
  const isCo = cfg.market === 'CO';
  const marketOpt = MARKET_OPTIONS.find((o) => o.k === cfg.market) ?? MARKET_OPTIONS[0];
  const [pendingMarket, setPendingMarket] = useState<{ target: Market; conflicts: MarketConflict[] } | null>(null);
  const switchMarket = (target: Market) => {
    if (target === cfg.market) return;
    const conflicts = marketConflicts(cfg, target);
    if (conflicts.length) {
      setPendingMarket({ target, conflicts });
      return;
    }
    setCfg((c) => applyMarket(c, target));
    setLintErr({});
  };
  const confirmMarket = () => {
    if (!pendingMarket) return;
    const { target } = pendingMarket;
    setCfg((c) => applyMarket(c, target));
    setLintErr({});
    setPendingMarket(null);
  };
  // «Rank by» options: the market's ones, plus the current value if a loaded
  // strategy uses a hidden one (the select must show what is saved).
  const sortOptions = SORT_FIELDS.filter((f) => !sortHiddenInMarket(f.k, cfg.market) || f.k === cfg.sortBy);
  // «Then by» rows (#447). Adding or removing a row shifts the indexes the
  // lint errors point at, so those clear every row's error; editing a row
  // clears its own.
  const clearThenByLint = () =>
    setLintErr((r) => {
      const stale = Object.keys(r).filter((k) => k.startsWith('thenBy.'));
      if (stale.length === 0) return r;
      const next = { ...r };
      for (const k of stale) delete next[k as LintErrorSlot];
      return next;
    });
  const setThenByRow = (i: number, patch: Partial<ThenByKey>) => {
    setCfg((c) => ({ ...c, thenBy: c.thenBy.map((t, j) => (j === i ? { ...t, ...patch } : t)) }));
    clearLint(`thenBy.${i}`);
  };
  const removeThenBy = (i: number) => {
    setCfg((c) => ({ ...c, thenBy: c.thenBy.filter((_, j) => j !== i) }));
    clearThenByLint();
  };
  const addThenBy = () => {
    setCfg((c) => {
      const field = thenByOptions(c, c.thenBy.length)[0]?.k;
      if (!field || c.thenBy.length >= MAX_THEN_BY) return c;
      return { ...c, thenBy: [...c.thenBy, { field, order: 'desc' }] };
    });
    clearThenByLint();
  };
  const canAddThenBy =
    cfg.thenBy.length < MAX_THEN_BY && thenByOptions(cfg, cfg.thenBy.length).length > 0;
  const toggleSection = (n: number) => setOpen((o) => ({ ...o, [n]: !o[n] }));
  // #310 — «Hold conditions» subpanel: collapsed unless the strategy already
  // carries some, so a form without them looks exactly as before.
  const [holdOpen, setHoldOpen] = useState(initialCfg.holdFilters.length > 0);
  const holdDiffers = useMemo(() => holdFilterDiffKeys(cfg), [cfg]);
  const holdCmpDiffers = useMemo(() => holdComparisonDiffIds(cfg), [cfg]);

  const errors = useMemo(() => {
    const e: Record<string, string> = {};
    if (!cfg.name.trim()) e.name = 'Name is required';
    if (cfg.topN < 1) e.topN = 'Must select at least 1';
    if (new Date(cfg.endDate) <= new Date(cfg.startDate)) e.endDate = 'End must be after start';
    if (cfg.oosSplit < 0 || cfg.oosSplit > 50) e.oosSplit = 'Must be 0–50%';
    if (cfg.minTrades < 1) e.minTrades = 'Must be ≥ 1';
    // Mirrors the backend validation for min_position_weight: fraction in
    // (0, 1) and strictly below the max when both are set (422 otherwise).
    if (cfg.minPositionWeight !== '') {
      if (cfg.minPositionWeight <= 0 || cfg.minPositionWeight >= 100) {
        e.minPositionWeight = 'Must be between 0 and 100';
      } else if (
        cfg.maxPositionWeight !== '' &&
        cfg.minPositionWeight >= cfg.maxPositionWeight
      ) {
        e.minPositionWeight = 'Must be below the max weight';
      }
    }
    // Reglas de rebalanceo (épica #154) — se validan aquí con los MISMOS rangos
    // que los validators de Pydantic, para que el usuario vea el error en el
    // formulario en vez de comerse un 422 al guardar.
    const pctRule = (v: number | '', key: string, maxInclusive = false) => {
      if (v === '') return;
      const overMax = maxInclusive ? v > 100 : v >= 100;
      if (v <= 0 || overMax) e[key] = maxInclusive ? 'Must be between 0 and 100' : 'Must be above 0 and below 100';
    };
    if (cfg.holdRankBuffer !== '' && cfg.holdRankBuffer <= 1) {
      e.holdRankBuffer = 'Must be above 1 (1.0 = no buffer — leave empty instead)';
    }
    if (cfg.minHoldingDays !== '' && cfg.minHoldingDays < 1) e.minHoldingDays = 'Must be at least 1 day';
    if (cfg.maxEntriesPerRebalance !== '' && cfg.maxEntriesPerRebalance < 1) {
      e.maxEntriesPerRebalance = 'Must be at least 1';
    }
    if (cfg.exitOnStalePriceDays !== '' && cfg.exitOnStalePriceDays < 0) {
      e.exitOnStalePriceDays = 'Cannot be negative';
    }
    if (cfg.trailingStopAtr !== '' && cfg.trailingStopAtr <= 0) e.trailingStopAtr = 'Must be above 0';
    pctRule(cfg.maxTurnoverPct, 'maxTurnoverPct', true); // (0, 100] en el backend
    pctRule(cfg.cashBufferPct, 'cashBufferPct');
    pctRule(cfg.minTradePct, 'minTradePct');
    pctRule(cfg.driftBandPct, 'driftBandPct');
    pctRule(cfg.stopLossPct, 'stopLossPct');
    // OR groups (issue #173) — mirror the backend's own restrictions in the
    // form so a bad rule list shows an error on the field instead of a 422 at
    // save time (see `ruleListError`'s doc for why only 2 of the 6 `any_of`
    // decisions need a runtime check at all).
    const additionalRulesError = ruleListError(cfg.additionalRules, comparisonCatalog);
    if (additionalRulesError) e.additionalRules = additionalRulesError;
    const selectionFiltersError = ruleListError(cfg.selectionFilters, comparisonCatalog);
    if (selectionFiltersError) e.selectionFilters = selectionFiltersError;
    const holdFiltersError = ruleListError(cfg.holdFilters, comparisonCatalog);
    if (holdFiltersError) e.holdFilters = holdFiltersError;
    if (cfg.universeSource === 'basket' && !cfg.basketId) e.basketId = 'Choose a basket';
    return e;
  }, [cfg, comparisonCatalog]);

  const hasErrors = Object.keys(errors).length > 0;
  const canBacktest = !hasErrors && !busy;

  const checks = [
    { ok: !errors.name, label: 'Strategy name set' },
    { ok: !errors.endDate, label: 'Valid date range' },
    { ok: !errors.topN, label: 'At least 1 holding' },
    { ok: !errors.oosSplit, label: 'Out-of-sample split valid' },
    // Only with a basket source — a filters form keeps exactly the four checks.
    ...(isBasket ? [{ ok: !errors.basketId, label: 'Basket chosen' }] : []),
  ];

  const layer3Label = LAYER3_OPTIONS.find((o) => o.k === cfg.layer3Method)?.n ?? 'Equal weight';
  const hasTilts = Object.keys(cfg.sectorDeltas ?? {}).length > 0;
  const weightLabel = indexWeight
    ? 'Index weight'
    : `Sector → ${layer3Label}${hasTilts ? ' (tilted)' : ''}`;
  const systemBaskets = baskets.filter((b) => b.is_system);
  const ownBaskets = baskets.filter((b) => !b.is_system);
  const metricLabel =
    PERFORMANCE_METRICS.find((m) => m.k === cfg.performanceMetric)?.label ?? cfg.performanceMetric;
  const rankLabel = SORT_FIELDS.find((f) => f.k === cfg.sortBy)?.label ?? cfg.sortBy;
  const cadenceLabel = CADENCE_OPTIONS.find((o) => o.k === cfg.rebalance)?.label ?? cfg.rebalance;

  return (
    <div className="sb-build-grid">
      {/* A disabled <fieldset> disables every native control inside it —
          including SectorWeighting / ExclusionPicker / FundamentalFilterGroup
          and the buttons that open SelectionFilterModal — without threading a
          prop through each one (#349). */}
      <fieldset className="sb-form" disabled={readOnly} data-testid="sb-form">
        <ServerError text={rejected.form} />
        {Object.keys(lintErr).length > 0 && (
          <div className="sb-field-error sb-server-error" role="alert" data-testid="sb-lint-banner">
            <Icon name="warn" size={11} />{' '}
            {Object.keys(lintErr).every((k) => k.startsWith('thenBy.')) ? (
              // Only «Then by» keys (#447): they can fail for other reasons
              // than the market's history.
              <>The backtest was rejected: a “Then by” key can't be used in this backtest. The reason is shown next to its row.</>
            ) : (
              <>
                The backtest was rejected: some fields have no history in the {isCo ? 'Colombian' : 'US'} market
                for this window. Each reason is shown next to its field.
              </>
            )}
          </div>
        )}
        <LintError slot="form" text={lintErr.form} />
        {preservedFilters && preservedFilters.length > 0 && (
          <div className="sb-preserved-note">
            <Icon name="warn" size={13} />
            <span>
              This strategy carries {preservedFilters.length} live-only filter
              {preservedFilters.length > 1 ? 's' : ''} this form does not show (
              {preservedFilters.join(', ')}). They are preserved when you save or
              backtest — only the fields below are editable here.
            </span>
          </div>
        )}
        {/* 1. General parameters */}
        <Section
          num="1"
          title="General parameters"
          sub="Currency, performance, benchmark"
          open={open[1]}
          onToggle={() => toggleSection(1)}
        >
          <div className="sb-grid-3" style={{ marginTop: 14 }}>
            <div className="sb-field" style={{ marginTop: 0 }}>
              <div className="sb-field-label">
                Currency{' '}
                <Tip text="Set by the market: US strategies are simulated in dollars, Colombian ones in pesos (BVC shares only, no exchange rate applied)." />
              </div>
              <div className="sb-select-wrap">
                <select
                  className="sb-select"
                  value={currencyFor(cfg.market)}
                  disabled
                  data-testid="sb-currency"
                >
                  <option value={currencyFor(cfg.market)}>{currencyFor(cfg.market)}</option>
                </select>
              </div>
            </div>
            <div className="sb-field" style={{ marginTop: 0 }}>
              <div className="sb-field-label">
                Performance <Tip text="The metric the strategy is compared to the benchmark on." />
              </div>
              <div className="sb-select-wrap">
                <select
                  className="sb-select"
                  value={cfg.performanceMetric}
                  onChange={(e) =>
                    set({ performanceMetric: e.target.value as BuilderConfig['performanceMetric'] })
                  }
                >
                  {PERFORMANCE_METRICS.map((m) => (
                    <option key={m.k} value={m.k}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="sb-field" style={{ marginTop: 0 }} data-testid="sb-benchmark">
              <div className="sb-field-label">
                Benchmark{' '}
                <Tip text="Set by the market (Section 2): the S&P 500 (SPY) for the US, the MSCI COLCAP (ICOLCAP) for Colombia." />
              </div>
              <div className="sb-select-wrap">
                <select className="sb-select" value={marketOpt.benchmark} disabled data-testid="sb-benchmark-select">
                  <option value={marketOpt.benchmark}>{marketOpt.benchmark === 'SPY' ? 'S&P 500' : marketOpt.benchmarkLabel}</option>
                </select>
              </div>
            </div>
          </div>
        </Section>

        {/* 2. Investment universe */}
        <Section
          num="2"
          title="Investment universe"
          sub={
            isBasket
              ? 'Basket, sector, exclusions, additional rules'
              : isCo
                ? 'Instrument, country, sector, exclusions, additional rules'
                : 'Instrument, country, size, sector, exclusions, additional rules'
          }
          open={open[2]}
          onToggle={() => toggleSection(2)}
        >
          <div className="sb-field sb-source-field" style={{ marginTop: 14 }} data-testid="sb-market-field">
            <div className="sb-field-label">
              Market{' '}
              <Tip text="A strategy invests in one market: the US or Colombia. The market sets the universe's country and the benchmark. Colombia has no company-size or news history, so those filters are not offered there." />
            </div>
            <div className="sb-source-radios" role="radiogroup" aria-label="Market">
              {MARKET_OPTIONS.map((o) => (
                <label key={o.k} className={`sb-source-opt ${cfg.market === o.k ? 'active' : ''}`}>
                  <input
                    type="radio"
                    name="sb-market"
                    value={o.k}
                    checked={cfg.market === o.k}
                    onChange={() => switchMarket(o.k)}
                    data-testid={`sb-market-${o.k}`}
                  />
                  {o.label}
                </label>
              ))}
            </div>
            {isBasket && (
              <div className="sb-basket-note" data-testid="sb-market-basket-note">
                <Icon name="info" size={13} />
                <span>
                  With a basket only the benchmark follows the market — pick a basket of{' '}
                  {isCo ? 'Colombian' : 'US'} stocks.
                </span>
              </div>
            )}
          </div>
          <div className="sb-field sb-source-field">
            <div className="sb-field-label">
              Universe source{' '}
              <Tip text="Filters: the US universe narrowed by company size and rules (as before). Basket: a saved list or an index defines the base universe; exclusions and additional rules still apply on top." />
            </div>
            <div className="sb-source-radios" role="radiogroup" aria-label="Universe source">
              {(['filters', 'basket'] as const).map((src) => (
                <label key={src} className={`sb-source-opt ${cfg.universeSource === src ? 'active' : ''}`}>
                  <input
                    type="radio"
                    name="sb-universe-source"
                    value={src}
                    checked={cfg.universeSource === src}
                    onChange={() => setUniverseSource(src)}
                    data-testid={`sb-universe-source-${src}`}
                  />
                  {src === 'filters' ? 'Filters' : 'Basket'}
                </label>
              ))}
            </div>
          </div>
          {isBasket ? (
            <div className="sb-field" data-testid="sb-basket-field">
              <div className="sb-field-label">
                Basket{' '}
                <Tip text="The basket replaces country, instrument and company size: its members are the base universe." />
                <Link to="/dashboard/baskets" className="sb-link sb-basket-manage">
                  Manage baskets
                </Link>
              </div>
              <div className="sb-select-wrap">
                <select
                  className={`sb-select ${errors.basketId || basketNotFound ? 'error' : ''}`}
                  data-testid="sb-basket-select"
                  value={cfg.basketId ?? ''}
                  disabled={basketsLoading}
                  onChange={(e) => set({ basketId: e.target.value || null })}
                >
                  <option value="">{basketsLoading ? 'Loading baskets…' : 'Choose a basket…'}</option>
                  {systemBaskets.length > 0 && (
                    <optgroup label="System">
                      {systemBaskets.map((b) => (
                        <option key={b.basket_id} value={b.basket_id}>
                          {b.name} · {b.member_count.toLocaleString()} names
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {ownBaskets.length > 0 && (
                    <optgroup label="My baskets">
                      {ownBaskets.map((b) => (
                        <option key={b.basket_id} value={b.basket_id}>
                          {b.name} · {b.member_count.toLocaleString()} names
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {/* A saved strategy whose basket is no longer listed keeps its id visible. */}
                  {cfg.basketId && !basketsLoading && !selectedBasket && (
                    <option value={cfg.basketId}>Unknown basket ({cfg.basketId.slice(0, 8)}…)</option>
                  )}
                </select>
              </div>
              {basketNotFound ? (
                <div className="sb-field-error" data-testid="sb-basket-error">
                  <Icon name="warn" size={11} /> Basket not found — it was deleted or is not visible to you. Pick another basket.
                </div>
              ) : basketsError ? (
                <div className="sb-field-error" data-testid="sb-basket-error">
                  <Icon name="warn" size={11} /> Could not load baskets: {basketsError}
                </div>
              ) : errors.basketId && !basketsLoading ? (
                <div className="sb-field-error">
                  <Icon name="warn" size={11} /> {errors.basketId}
                </div>
              ) : null}
              {selectedBasket && (
                <div className="sb-basket-note" data-testid="sb-basket-semantics">
                  <Icon name="info" size={13} />
                  {selectedBasket.kind === 'index' ? (
                    <span>
                      <b>Index basket</b> — the backtest uses the index's{' '}
                      <b>historical membership at every rebalance</b> (point-in-time, no survivorship bias).
                    </span>
                  ) : (
                    <span>
                      <b>Your basket</b> — <b>today's list applied to the whole period</b>:{' '}
                      survivorship bias, the backtest will warn.
                    </span>
                  )}
                </div>
              )}
            </div>
          ) : (
          <>
          <div className="sb-grid-2" style={{ marginTop: 14 }}>
            <div className="sb-field" style={{ marginTop: 0 }}>
              <div className="sb-field-label">
                Instrument type <Tip text="Locked to stocks — the engine trades single-name US equities." />
              </div>
              <div className="sb-select-wrap">
                <select className="sb-select" value="stocks" disabled>
                  <option value="stocks">Stocks</option>
                </select>
              </div>
            </div>
            <div className="sb-field" style={{ marginTop: 0 }} data-testid="sb-country-locked">
              <div className="sb-field-label">
                Country <Tip text="Set by the market above." />
              </div>
              <div className="sb-select-wrap">
                <select className="sb-select" value={marketOpt.k} disabled>
                  <option value={marketOpt.k}>{marketOpt.country}</option>
                </select>
              </div>
            </div>
          </div>
          {!isCo && (
          <div className="sb-field" data-testid="sb-company-size">
            <div className="sb-field-label">
              Company size <Tip text="Filter by market-cap bucket (point-in-time). Leave all off for any size." />
            </div>
            <div className="sb-size-grid">
              {MARKET_CAP_BUCKETS.map((b) => {
                const on = cfg.companySizes.includes(b.k);
                return (
                  <button
                    key={b.k}
                    type="button"
                    className={`sb-size-pill ${on ? 'active' : ''}`}
                    onClick={() =>
                      set({
                        companySizes: on
                          ? cfg.companySizes.filter((x) => x !== b.k)
                          : [...cfg.companySizes, b.k],
                      })
                    }
                  >
                    <span className="pn">{b.label}</span>
                    <span className="ph">{b.hint}</span>
                  </button>
                );
              })}
            </div>
          </div>
          )}
          </>
          )}
          <div style={{ marginTop: 14 }}>
            <ExclusionPicker value={cfg.excluded} onChange={(v) => set({ excluded: v })} />
          </div>
          <div className="sb-field">
            <div className="sb-field-label">
              Additional rules{' '}
              <Tip text="Fundamental / performance filters that CONSTRAIN the universe — they shape which names are eligible and the sector weighting base. Filter by sector here too (Add a filter → Sector), alone or inside an OR group. Evaluated point-in-time at each rebalance." />
            </div>
            <FundamentalFilterGroup
              section="universe"
              market={cfg.market}
              rules={cfg.additionalRules}
              onChange={(v) => editRules('additionalRules', v)}
              emptyHint="No universe filters yet — pick a field to add one."
            />
            {errors.additionalRules && (
              <div className="sb-field-error">
                <Icon name="warn" size={11} /> {errors.additionalRules}
              </div>
            )}
            <ServerError text={rejected.additionalRules} />
            <LintError slot="additionalRules" text={lintErr.additionalRules} />
          </div>
        </Section>

        {/* 3. Selection rules */}
        <Section
          num="3"
          title="Selection rules"
          sub="Post-universe filters — narrow the picks, not the universe"
          open={open[3]}
          onToggle={() => toggleSection(3)}
        >
          <div className="sb-universe-result">
            <Icon name="check" size={15} />
            <span>
              Applied <b>after</b> the universe is resolved — a later phase that
              narrows which names are ranked and picked. Unlike <b>Additional rules</b>,
              these do <b>not</b> change the universe or the sector weighting base. Same
              fields, evaluated point-in-time at each rebalance; leave a bound blank for
              one-sided.
            </span>
          </div>
          <FundamentalFilterGroup
            section="selection"
            market={cfg.market}
            rules={cfg.selectionFilters}
            onChange={(v) => editRules('selectionFilters', v)}
            emptyHint="No selection filters yet — pick a field to add one."
          />
          {errors.selectionFilters && (
            <div className="sb-field-error">
              <Icon name="warn" size={11} /> {errors.selectionFilters}
            </div>
          )}
          <ServerError text={rejected.selectionFilters} />
          <LintError slot="selectionFilters" text={lintErr.selectionFilters} />
        </Section>

        {/* 4. Ranking */}
        <Section
          num="4"
          title="Ranking"
          sub="Order the filtered universe, then keep the top N"
          open={open[4]}
          onToggle={() => toggleSection(4)}
        >
          <div className="sb-universe-result">
            <Icon name="check" size={15} />
            <span>
              After the filters, the universe is ranked by your chosen field{' '}
              <b>as-of each rebalance</b> and cut to the number of holdings.{' '}
              <b>Market Cap</b> and <b>Alpha</b> are point-in-time from 2015 onward;
              the technical fields go deeper.
            </span>
          </div>
          <div className="sb-grid-3" style={{ marginTop: 14 }}>
            <div className="sb-field" style={{ marginTop: 0 }}>
              <div className="sb-field-label">
                Rank by{' '}
                <Tip text="The parameter the filtered universe is ordered by before taking the top N." />
              </div>
              <div className="sb-select-wrap">
                <select
                  className="sb-select"
                  value={cfg.sortBy}
                  data-testid="sb-rank-by"
                  onChange={(e) => {
                    const sortBy = e.target.value;
                    // A «Then by» row on the new field goes away (#447).
                    if (cfg.thenBy.some((t) => t.field === sortBy)) clearThenByLint();
                    setCfg((c) => withSortBy(c, sortBy));
                    clearLint('sortBy');
                  }}
                >
                  {sortOptions.map((f) => (
                    <option key={f.k} value={f.k}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
              <LintError slot="sortBy" text={lintErr.sortBy} />
            </div>
            <div className="sb-field" style={{ marginTop: 0 }}>
              <div className="sb-field-label">
                Direction{' '}
                <Tip text="Highest first keeps the top scorers (e.g. largest market cap, highest alpha)." />
              </div>
              <div className="sb-segment full" style={{ marginTop: 2 }}>
                {(['desc', 'asc'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={`sb-seg-btn ${cfg.sortOrder === k ? 'active' : ''}`}
                    onClick={() => set({ sortOrder: k })}
                  >
                    {k === 'desc' ? 'Highest first' : 'Lowest first'}
                  </button>
                ))}
              </div>
            </div>
            <NumField
              label="Number of holdings"
              tip="How many names the strategy holds at once (the top N after ranking)."
              value={cfg.topN}
              onChange={(v) => set({ topN: typeof v === 'number' ? v : 1 })}
              min={1}
              error={errors.topN}
            />
          </div>
          {/* «Then by» (#447): up to 3 tiebreak keys → selection.then_by. */}
          <div className="sb-field" data-testid="sb-then-by">
            <div className="sb-field-label">
              Then by{' '}
              <Tip text="Tiebreak keys: names tied on “Rank by” are ordered by the first key, names still tied by the next one. Up to 3." />
            </div>
            {cfg.thenBy.map((t, i) => (
              <div key={i} data-testid={`sb-then-by-row-${i}`} style={{ marginTop: i === 0 ? 2 : 8 }}>
                <div className="sb-grid-3" style={{ alignItems: 'center' }}>
                  <div className="sb-select-wrap">
                    <select
                      className="sb-select"
                      aria-label={`Then by field ${i + 1}`}
                      data-testid={`sb-then-by-field-${i}`}
                      value={t.field}
                      onChange={(e) => setThenByRow(i, { field: e.target.value })}
                    >
                      {thenByOptions(cfg, i).map((f) => (
                        <option key={f.k} value={f.k}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sb-select-wrap">
                    <select
                      className="sb-select"
                      aria-label={`Then by direction ${i + 1}`}
                      data-testid={`sb-then-by-order-${i}`}
                      value={t.order}
                      onChange={(e) => setThenByRow(i, { order: e.target.value === 'asc' ? 'asc' : 'desc' })}
                    >
                      <option value="desc">Highest first</option>
                      <option value="asc">Lowest first</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    className="sb-icon-btn"
                    title="Remove"
                    aria-label={`Remove then by ${i + 1}`}
                    data-testid={`sb-then-by-remove-${i}`}
                    onClick={() => removeThenBy(i)}
                  >
                    <Icon name="x" size={14} />
                  </button>
                </div>
                <LintError slot={`thenBy.${i}`} text={lintErr[`thenBy.${i}`]} />
              </div>
            ))}
            {canAddThenBy && (
              <div style={{ marginTop: cfg.thenBy.length ? 8 : 2 }}>
                <button
                  type="button"
                  className="sb-or-new sb-cmp-new"
                  data-testid="sb-then-by-add"
                  title="Add a tiebreak key"
                  onClick={addThenBy}
                >
                  {/* «Then by», not «Add»: the filter modal's e2e specs find
                      their button by /Apply|Add/ across the whole page. */}
                  <Icon name="plus" size={12} /> Then by
                </button>
              </div>
            )}
            <div className="sb-field-hint" data-testid="sb-then-by-hint">
              Ties are finally broken by ticker (A→Z)
            </div>
          </div>
        </Section>

        {/* 5. Weighting — layered: sector base → alpha tilt → intra-sector method */}
        <Section
          num="5"
          title="Weighting"
          sub="Sector base → alpha tilt → stock weighting"
          open={open[5]}
          onToggle={() => toggleSection(5)}
        >
          <div className="sb-field" style={{ maxWidth: 420 }}>
            <div className="sb-field-label">
              Weighting method{' '}
              <Tip text="Layered: sector base → sector tilt → stock weighting (below). Index weight: each holding gets its weight in the basket's index (renormalized over the holdings); needs a basket universe." />
            </div>
            <div className="sb-select-wrap">
              <select
                className="sb-select"
                data-testid="sb-weight-method"
                value={indexWeight ? 'basket_weight' : 'layered'}
                onChange={(e) => {
                  setWeightReset(false);
                  clearLint('weighting');
                  set({ weight: e.target.value === 'basket_weight' ? 'basket_weight' : 'equal' });
                }}
              >
                <option value="layered">Layered — sector base → tilt → stock weighting</option>
                <option
                  value="basket_weight"
                  disabled={!isBasket}
                  title={isBasket ? "The index's own weights" : 'needs a basket universe'}
                >
                  Index weight{isBasket ? '' : ' (needs a basket universe)'}
                </option>
              </select>
            </div>
            {weightReset && !indexWeight && (
              <div className="sb-basket-note warn" data-testid="sb-weight-reset-notice">
                <Icon name="warn" size={13} />
                <span>
                  <b>Index weight</b> needs a basket universe — the weighting method was reset to
                  equal (layered).
                </span>
              </div>
            )}
            <LintError slot="weighting" text={lintErr.weighting} />
          </div>
          {indexWeight ? (
            <div className="sb-universe-result" data-testid="sb-index-weight-note">
              <Icon name="check" size={15} />
              <span>
                Each holding is weighted by its <b>index weight</b> (the latest snapshot before each
                rebalance), renormalized over the holdings. A name without a weight gets the smallest
                one present; with no snapshot at all the engine falls back to <b>market cap</b> and the
                backtest says so in its warnings.
              </span>
            </div>
          ) : (
            <SectorWeighting
              universe={buildUniverse(cfg)}
              // A basket source without a basket chosen has no universe yet.
              enabled={!!open[5] && !(isBasket && !cfg.basketId)}
              layer1Method={cfg.layer1Method}
              layer1TopN={cfg.layer1TopN}
              layer3Method={cfg.layer3Method}
              layer3Gamma={cfg.layer3Gamma}
              sectorDeltas={cfg.sectorDeltas}
              sectorCaps={cfg.sectorCaps}
              onChange={(patch) => {
                clearLint('weighting');
                set(patch);
              }}
              strategyId={strategyId}
            />
          )}
          <div style={{ marginTop: 18, display: 'flex', gap: 16, flexWrap: 'wrap' }}>
            <div style={{ width: 240 }}>
              <NumField
                label="Max weight per stock"
                tip="No single position may exceed this share of the portfolio. The excess is redistributed to the other names; if the cap is too small to fill the book (e.g. 5 names at 10%) the remainder stays in cash. Leave empty for no per-stock limit."
                value={cfg.maxPositionWeight}
                onChange={(v) => set({ maxPositionWeight: v })}
                min={0}
                max={100}
                step={0.5}
                suffix="%"
                hint="Empty = uncapped"
              />
            </div>
            <div style={{ width: 240 }}>
              <NumField
                label="Min weight per stock"
                tip="Positions that do not reach this share of the portfolio are dropped and their weight is redistributed among the remaining names — the book may end up with fewer positions than the top-N. Must be below the max weight. Leave empty for no minimum."
                value={cfg.minPositionWeight}
                onChange={(v) => set({ minPositionWeight: v })}
                min={0}
                max={100}
                step={0.5}
                suffix="%"
                hint="Empty = no minimum"
                error={errors.minPositionWeight}
              />
            </div>
          </div>
        </Section>

        {/* 6. Costs */}
        <Section num="6" title="Costs" sub="Trading frictions applied to every fill" open={open[6]} onToggle={() => toggleSection(6)}>
          <div className="sb-grid-2" style={{ marginTop: 14, maxWidth: 420 }}>
            <NumField
              label="Commission"
              tip="Per-trade commission in basis points (1 bp = 0.01%)."
              value={cfg.commission}
              onChange={(v) => set({ commission: typeof v === 'number' ? v : 0 })}
              min={0}
              suffix="bps"
            />
            <NumField
              label="Slippage"
              tip="Assumed execution slippage in basis points."
              value={cfg.slippage}
              onChange={(v) => set({ slippage: typeof v === 'number' ? v : 0 })}
              min={0}
              suffix="bps"
            />
          </div>
        </Section>

        {/* 7. Validation */}
        <Section num="7" title="Validation window" sub="Backtest period and robustness checks" open={open[7]} onToggle={() => toggleSection(7)}>
          <div className="sb-grid-2" style={{ marginTop: 14 }}>
            <div className="sb-field" style={{ marginTop: 0 }}>
              <div className="sb-field-label">Start date</div>
              <input
                type="date"
                className="sb-input mono"
                value={cfg.startDate}
                onChange={(e) => {
                  set({ startDate: e.target.value });
                  setLintErr({});
                }}
              />
            </div>
            <div className="sb-field" style={{ marginTop: 0 }}>
              <div className="sb-field-label">End date</div>
              <input
                type="date"
                className={`sb-input mono ${errors.endDate ? 'error' : ''}`}
                value={cfg.endDate}
                onChange={(e) => set({ endDate: e.target.value })}
              />
              {errors.endDate && (
                <div className="sb-field-error">
                  <Icon name="warn" size={11} /> {errors.endDate}
                </div>
              )}
            </div>
            <NumField
              label="Out-of-sample split"
              tip="Reserve this % of the window (most recent) for out-of-sample testing."
              value={cfg.oosSplit}
              onChange={(v) => set({ oosSplit: typeof v === 'number' ? v : 0 })}
              min={0}
              max={50}
              suffix="%"
              error={errors.oosSplit}
              hint="reserved for OOS test"
            />
            <NumField
              label="Min. trades threshold"
              tip="If the backtest produces fewer trades than this, results are flagged as low-confidence."
              value={cfg.minTrades}
              onChange={(v) => set({ minTrades: typeof v === 'number' ? v : 1 })}
              min={1}
              error={errors.minTrades}
              hint="below this = low confidence"
            />
          </div>
        </Section>

        {/* 8. Rebalancing */}
        <Section
          num="8"
          title="Rebalancing"
          sub="How the book moves between rebalances"
          open={open[8]}
          onToggle={() => toggleSection(8)}
        >
          <div className="sb-field" style={{ marginTop: 14 }}>
            <div className="sb-field-label">
              Cadence <Tip text="How often the book is re-priced and re-sized. Longer cadences trade less often, cutting turnover and cost drag at the expense of reacting slower to new signals." />
            </div>
            <div className="sb-segment full" style={{ marginTop: 2 }} data-testid="sb-rebalance-cadence">
              {CADENCE_OPTIONS.map((o) => (
                <button
                  key={o.k}
                  type="button"
                  data-testid={`sb-cadence-${o.k}`}
                  className={`sb-seg-btn ${cfg.rebalance === o.k ? 'active' : ''}`}
                  onClick={() => set({ rebalance: o.k })}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>
          <div className="sb-field">
            <div className="sb-field-label">
              Fires on <Tip text="Which trading day of the period the rebalance is stamped on: the first session of the period, or the last. Start of period reproduces the engine's original behavior." />
            </div>
            <div className="sb-segment full" style={{ marginTop: 2 }} data-testid="sb-rebalance-on">
              {REBALANCE_ON_OPTIONS.map((o) => (
                <button
                  key={o.k}
                  type="button"
                  data-testid={`sb-rebalance-on-${o.k}`}
                  className={`sb-seg-btn ${cfg.rebalanceOn === o.k ? 'active' : ''}`}
                  onClick={() => set({ rebalanceOn: o.k })}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>

          {/* --- Permanencia en cartera ------------------------------------ */}
          <div className="sb-subhead" style={{ marginTop: 18 }}>
            Holding rules
            <Tip text="Which names survive a rebalance. Without these, a name that slips one place in the ranking is sold and often re-bought the next month — pure churn, and the bulk of a strategy's turnover." />
          </div>
          <div className="sb-grid-2" style={{ marginTop: 10 }}>
            <NumField
              label="Rank buffer for held names"
              tip="A name you already hold is only sold once its rank falls beyond top-N × this multiplier. With top-N 30 and a buffer of 1.5, a holding survives down to rank 45. It keeps occupying a top-N slot, so the book never grows. Leave empty for the plain cutoff."
              value={cfg.holdRankBuffer}
              onChange={(v) => set({ holdRankBuffer: v })}
              min={1}
              step={0.1}
              suffix="×"
              hint="Empty = plain top-N cutoff"
              error={errors.holdRankBuffer}
            />
            <NumField
              label="Max new entries per rebalance"
              tip="Hard cap on how many NEW names may enter in a single rebalance, taken in ranking order. BACKTEST ONLY: live trackers ignore it (it needs per-position entry dates that only the backtest engine keeps)."
              value={cfg.maxEntriesPerRebalance}
              onChange={(v) => set({ maxEntriesPerRebalance: v })}
              min={1}
              step={1}
              hint="Backtest only · empty = no cap"
              error={errors.maxEntriesPerRebalance}
            />
            <NumField
              label="Minimum holding period"
              tip="A position cannot be sold before this many days. It still exits if it stops matching the universe filters, or on a stop. BACKTEST ONLY: live trackers ignore it."
              value={cfg.minHoldingDays}
              onChange={(v) => set({ minHoldingDays: v })}
              min={1}
              step={1}
              suffix="days"
              hint="Backtest only · empty = no lockup"
              error={errors.minHoldingDays}
            />
          </div>
          <div style={{ marginTop: 8 }}>
            <ToggleRow
              name="Prioritise current holdings"
              desc="Names you already hold and that still pass the filters enter the target unconditionally; new candidates compete for the slots left over."
              tip="Stronger than the rank buffer: there is no rank cutoff at all for a holding. If the holdings alone already fill top-N, no new name enters and the book may exceed top-N. A holding that stops matching the filters is still sold."
              on={cfg.prioritizeHeld}
              onToggle={() => set({ prioritizeHeld: !cfg.prioritizeHeld })}
            />
          </div>

          {/* --- Condiciones de permanencia (hold_filters, #310) ------------- */}
          <div className="sb-hold" data-testid="sb-hold-filters">
            <button
              type="button"
              className="sb-hold-toggle"
              data-testid="sb-hold-filters-toggle"
              aria-expanded={holdOpen}
              onClick={() => setHoldOpen((o) => !o)}
            >
              <span className={`sb-hold-chevron ${holdOpen ? 'open' : ''}`}>
                <Icon name="chevron" size={13} />
              </span>
              Hold conditions
              {!holdOpen && (
                <span className="sb-hold-count">
                  {cfg.holdFilters.length ? `${cfg.holdFilters.length} defined` : 'none'}
                </span>
              )}
            </button>
            <Tip text="Most useful together with the rank buffer or «Prioritise current holdings»: without either, a held name kept by these conditions can still be cut by the ranking. The backtest shows a warning in that case." />
            {holdOpen && (
              <div className="sb-hold-body">
                <div className="sb-universe-result">
                  <Icon name="check" size={15} />
                  <span>
                    A name already in the book stays while it passes the universe filters{' '}
                    <b>OR</b> these conditions. They widen the exit, never restrict it.
                  </span>
                </div>
                <div className="sb-hold-actions">
                  <button
                    type="button"
                    className="sb-hold-copy"
                    data-testid="sb-hold-copy-universe"
                    onClick={() => editRules('holdFilters', holdRulesFromUniverse(cfg))}
                    title="Replace the hold conditions with the current universe filters"
                  >
                    Copy from universe
                  </button>
                  {holdDiffers.size + holdCmpDiffers.size > 0 && (
                    <span className="sb-fund-add-hint">
                      <span className="sb-hold-differs-swatch" /> differs from the universe
                    </span>
                  )}
                </div>
                <FundamentalFilterGroup
                  section="hold"
                  market={cfg.market}
                  rules={cfg.holdFilters}
                  onChange={(v) => editRules('holdFilters', v)}
                  differs={holdDiffers}
                  differsComparisons={holdCmpDiffers}
                  emptyHint="No hold conditions — held names follow the universe filters."
                />
                {errors.holdFilters && (
                  <div className="sb-field-error">
                    <Icon name="warn" size={11} /> {errors.holdFilters}
                  </div>
                )}
                <ServerError text={rejected.holdFilters} />
                <LintError slot="holdFilters" text={lintErr.holdFilters} />
              </div>
            )}
          </div>

          {/* --- Ejecución -------------------------------------------------- */}
          <div className="sb-subhead" style={{ marginTop: 18 }}>
            Execution limits
            <Tip text="How much the book is allowed to move once the new target is known. Unspent budget stays in the current names or in cash — it is never redistributed." />
          </div>
          <div className="sb-grid-2" style={{ marginTop: 10 }}>
            <NumField
              label="Max turnover per rebalance"
              tip="Ceiling on how much of the book may trade in one rebalance. Forced exits (a name that left the filters) always execute; then new entries fill in target-weight order until the budget runs out; resizes go last."
              value={cfg.maxTurnoverPct}
              onChange={(v) => set({ maxTurnoverPct: v })}
              min={0}
              max={100}
              step={1}
              suffix="%"
              hint="Empty = unlimited"
              error={errors.maxTurnoverPct}
            />
            <NumField
              label="Skip rebalance within drift band"
              tip="If no holding has drifted more than this many percentage points from its target weight, the whole rebalance is skipped — no new target, no trades. The very first rebalance always runs."
              value={cfg.driftBandPct}
              onChange={(v) => set({ driftBandPct: v })}
              min={0}
              max={100}
              step={0.5}
              suffix="pp"
              hint="Empty = always rebalance"
              error={errors.driftBandPct}
            />
            <NumField
              label="Cash buffer"
              tip="Share of the portfolio deliberately left uninvested. Applied after the per-name floor and cap; the cash is not reinvested until the next rebalance."
              value={cfg.cashBufferPct}
              onChange={(v) => set({ cashBufferPct: v })}
              min={0}
              max={100}
              step={0.5}
              suffix="%"
              hint="Empty = fully invested"
              error={errors.cashBufferPct}
            />
            <NumField
              label="Minimum trade size"
              tip="Differences smaller than this share of the portfolio are not traded — the position is left as it is. A full exit always executes, however small."
              value={cfg.minTradePct}
              onChange={(v) => set({ minTradePct: v })}
              min={0}
              max={100}
              step={0.1}
              suffix="%"
              hint="Evita re-operar cada posición a su peso exacto en cada rebalanceo (12 % de los fills en prod son < 1 % del libro). Vacío = el motor opera todo"
              error={errors.minTradePct}
            />
          </div>

          {/* --- Salidas fuera de calendario -------------------------------- */}
          <div className="sb-subhead" style={{ marginTop: 18 }}>
            Off-calendar exits
            <Tip text="Without these a strategy can only sell on a rebalance date, whatever happens in between." />
          </div>
          <div className="sb-grid-2" style={{ marginTop: 10 }}>
            <NumField
              label="Stop loss"
              tip="Sell a position on any day once it has fallen this much from its average cost. Checked daily at the close and filled at the next open, net of costs; the cash waits for the next rebalance."
              value={cfg.stopLossPct}
              onChange={(v) => set({ stopLossPct: v })}
              min={0}
              max={100}
              step={1}
              suffix="%"
              hint="Empty = no stop"
              error={errors.stopLossPct}
            />
            <NumField
              label="Trailing stop (ATR)"
              tip="A stop that follows the price up and never comes back down: it sits this many ATRs below the highest close since entry. The ATR is read as of the simulated date, never a later one."
              value={cfg.trailingStopAtr}
              onChange={(v) => {
                set({ trailingStopAtr: v });
                clearLint('trailingStopAtr');
              }}
              min={0}
              step={0.5}
              suffix="× ATR"
              hint="Empty = no trailing stop"
              error={errors.trailingStopAtr}
            />
            <LintError slot="trailingStopAtr" text={lintErr.trailingStopAtr} />
            <NumField
              label="Exit on dead price feed"
              tip="Sell a holding whose price feed has not moved for this many days — a renamed ticker, a delisting not yet flagged, a frozen provider. Applies to live trackers; a backtest keeps delisted names on purpose, otherwise it would be measuring only today's survivors."
              value={cfg.exitOnStalePriceDays}
              onChange={(v) => set({ exitOnStalePriceDays: v })}
              min={0}
              step={1}
              suffix="days"
              hint="Live tracker only · empty = off"
              error={errors.exitOnStalePriceDays}
            />
          </div>
        </Section>
      </fieldset>

      {pendingMarket && (
        <Modal
          isOpen
          onClose={() => setPendingMarket(null)}
          title={`Switch to ${MARKET_OPTIONS.find((o) => o.k === pendingMarket.target)?.label ?? pendingMarket.target}?`}
          description="These settings don't apply in that market and will be removed:"
          size="md"
        >
          <div data-testid="sb-market-dialog">
            <ul className="sb-warnings-list" data-testid="sb-market-conflicts">
              {pendingMarket.conflicts.map((c, i) => (
                <li key={i} data-testid="sb-market-conflict">
                  {c.label}
                </li>
              ))}
            </ul>
            <div className="sb-cmp-actions">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setPendingMarket(null)}
                data-testid="sb-market-cancel"
              >
                Cancel
              </Button>
              <Button type="button" onClick={confirmMarket} data-testid="sb-market-confirm">
                Remove and switch
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* SUMMARY */}
      <div className="sb-summary">
        <div className="sb-summary-card">
          <div className="sb-summary-title">Strategy</div>
          <input
            className="sb-name-input"
            value={cfg.name}
            disabled={readOnly}
            onChange={(e) => set({ name: e.target.value })}
            placeholder="Strategy name"
          />
          {isBasket && (
            <div className="sb-summary-row">
              <span className="k">Universe</span>
              <span className="v">{selectedBasket ? `Basket · ${selectedBasket.name}` : 'Basket'}</span>
            </div>
          )}
          <div className="sb-summary-row">
            <span className="k">Filters</span>
            <span className="v">
              {cfg.additionalRules.length + cfg.selectionFilters.length || 'none'}
            </span>
          </div>
          <div className="sb-summary-row">
            <span className="k">Holds</span>
            <span className="v">Top {cfg.topN}</span>
          </div>
          <div className="sb-summary-row">
            <span className="k">Ranked by</span>
            <span className="v">
              {rankLabel} {cfg.sortOrder === 'asc' ? '↑' : '↓'}
            </span>
          </div>
          <div className="sb-summary-row">
            <span className="k">Weighting</span>
            <span className="v">{weightLabel}</span>
          </div>
          <div className="sb-summary-row">
            <span className="k">Rebalance</span>
            <span className="v">{cadenceLabel}</span>
          </div>
          <div className="sb-summary-row">
            <span className="k">Performance</span>
            <span className="v">{metricLabel}</span>
          </div>
          <div className="sb-summary-row">
            <span className="k">Costs</span>
            <span className="v">{cfg.commission + cfg.slippage} bps</span>
          </div>
        </div>

        <div className="sb-summary-card">
          <div className="sb-summary-title">Pre-flight checks</div>
          <div className="sb-validation-list">
            {checks.map((c, i) => (
              <div key={i} className={`sb-validation-item ${c.ok ? 'ok' : 'err'}`}>
                <span className="vi-ic">
                  <Icon name={c.ok ? 'check' : 'x'} size={14} />
                </span>
                {c.label}
              </div>
            ))}
          </div>
        </div>

        <div className="sb-cta-col">
          {readOnly ? (
            <button
              type="button"
              className="sb-btn accent"
              disabled={!canBacktest || !onRun}
              onClick={() => onRun?.(cfg)}
            >
              <Icon name="play" size={14} /> {busy ? 'Running…' : 'Run backtest'}
            </button>
          ) : (
            <>
              <button type="button" className="sb-btn accent" disabled={!canBacktest} onClick={() => onSaveBacktest(cfg)}>
                <Icon name="play" size={14} /> {busy ? 'Running…' : 'Save & backtest'}
              </button>
              {onSave && (
                <button type="button" className="sb-btn" disabled={busy} onClick={() => onSave(cfg)}>
                  Save draft
                </button>
              )}
            </>
          )}
          <button type="button" className="sb-btn" onClick={onCancel} style={{ border: 0, background: 'none' }}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

/** A backtest lint error shown next to the field it points at (#428). The
 *  backend's reasons are shown as they come, one per line. */
function LintError({ slot, text }: { slot: LintErrorSlot; text?: string }) {
  if (!text) return null;
  return (
    <div
      className="sb-field-error sb-server-error"
      role="alert"
      data-testid={`sb-lint-error-${slot}`}
      style={{ whiteSpace: 'pre-line', alignItems: 'flex-start' }}
    >
      <Icon name="warn" size={11} /> <span>{text}</span>
    </div>
  );
}

/** A backend 422 shown next to the section it points at (#388). */
function ServerError({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <div className="sb-field-error sb-server-error" role="alert" data-testid="sb-server-error">
      <Icon name="warn" size={11} /> The server rejected these rules: {text}
    </div>
  );
}
