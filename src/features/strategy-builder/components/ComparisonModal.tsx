// Modal to create / edit one comparison (#388, HU6 of #382):
// `<field> <op> <number | another field>`. Same shell as SelectionFilterModal
// (`Modal`: focus trap, Escape, focus returned to the opener on close).
//
// What «Another field» offers comes from the backend catalog
// (`GET /strategies/comparison-fields`): only the fields of the left field's
// unit group. A field without a group (number-only) or a catalog that couldn't
// load leaves only «Number» — the reason is shown under the choice.
import { useCallback, useId, useRef, useState } from 'react';

import { Button, Modal } from '@/components/ui';

import type { ComparisonFieldsState } from '../hooks/useComparisonFields';
import {
  COMPARISON_OPERATORS,
  comparableFields,
  comparisonFieldDef,
  comparisonLeftFields,
  fieldHiddenInMarket,
  FILTER_CATEGORIES,
  formatComparison,
  newComparisonId,
  SCREENER_FILTERS,
  sectionAllows,
  type FilterSection,
  type ScreenerFilterDef,
} from '../mapping';
import type { ComparisonOp, ComparisonRule, Market } from '../types';

/** Accessible name of each operator (the visible text is the symbol). */
const COMPARISON_OP_NAMES: Record<ComparisonOp, string> = {
  gt: 'Greater than',
  gte: 'Greater than or equal to',
  lt: 'Less than',
  lte: 'Less than or equal to',
};

/** Why «Another field» is off for a field without a unit group (design text). */
const NUMBER_ONLY_WHY = 'This field can only be compared with a number';
const CATALOG_DOWN_WHY =
  "The list of comparable fields couldn't be loaded, so for now a comparison can only be against a number.";
const CATALOG_LOADING_WHY = 'Loading the fields it can be compared with…';

type Mode = 'value' | 'field';

interface Props {
  /** The comparison being edited (null = a new one). */
  initial: ComparisonRule | null;
  /** Builder section — limits the field list like the filter picker does. */
  section: FilterSection;
  /** The backend comparison catalog (`useComparisonFields`). */
  catalog: ComparisonFieldsState;
  onApply: (next: ComparisonRule) => void;
  onClose: () => void;
  /** #428 — the strategy's market: fields without history there (the news
   *  fields in Colombia) are not offered on either side. Default: US. */
  market?: Market;
}

/** Fields the left side can take. With the catalog: the local numeric fields
 *  the backend lists. Without it (loading / unavailable): every local numeric
 *  range field — all of them are in the backend catalog, so a comparison
 *  against a number with any of them is valid. */
function leftOptions(state: ComparisonFieldsState, section: FilterSection, market: Market): ScreenerFilterDef[] {
  const base =
    state.status === 'ready' && state.catalog
      ? comparisonLeftFields(state.catalog)
      : SCREENER_FILTERS.filter((d) => !!comparisonFieldDef(d.key));
  return base.filter((d) => sectionAllows(d, section) && !fieldHiddenInMarket(d.key, market));
}

export function ComparisonModal({ initial, section, catalog, onApply, onClose, market = 'US' }: Props) {
  const ready = catalog.status === 'ready' && catalog.catalog !== null;
  const [left, setLeft] = useState<string>(initial?.left ?? '');
  const [op, setOp] = useState<ComparisonOp>(initial?.op ?? 'gt');
  const [mode, setMode] = useState<Mode>(initial && 'field' in initial.right ? 'field' : 'value');
  const [value, setValue] = useState<string>(
    initial && 'value' in initial.right && initial.right.value !== '' ? String(initial.right.value) : '',
  );
  const [rightField, setRightField] = useState<string>(
    initial && 'field' in initial.right ? initial.right.field : '',
  );
  const uid = useId();
  const ids = {
    field: `${uid}-field`,
    condition: `${uid}-condition`,
    compare: `${uid}-compare`,
    why: `${uid}-why`,
    value: `${uid}-value`,
    right: `${uid}-right`,
  };

  // Initial focus on «Field». `Modal` renders its content one render after
  // mounting, so focus when the select itself mounts — one frame later, after
  // the focus trap's own first-element focus (the close button).
  const focusedOnce = useRef(false);
  const fieldRef = useCallback((el: HTMLSelectElement | null) => {
    if (!el || focusedOnce.current) return;
    focusedOnce.current = true;
    requestAnimationFrame(() => requestAnimationFrame(() => el.focus()));
  }, []);

  const lefts = leftOptions(catalog, section, market);
  const shown = (fields: string[]) => fields.filter((f) => !fieldHiddenInMarket(f, market));
  // A stored left field the list doesn't offer (e.g. not listed by the
  // catalog) is still shown so the select reflects the comparison.
  const leftDef = comparisonFieldDef(left);
  const leftList = leftDef && !lefts.some((d) => d.key === left) ? [leftDef, ...lefts] : lefts;

  // Fields the right side can take: the left's unit group (catalog), or — the
  // catalog being down — only the stored right field of the comparison being
  // edited, so editing it doesn't force a change.
  const initialRight = initial && 'field' in initial.right ? initial.right.field : '';
  const comparable: string[] =
    ready && catalog.catalog
      ? left
        ? shown(comparableFields(catalog.catalog, left))
        : []
      : initialRight && left === initial?.left
        ? [initialRight]
        : [];
  const fieldWhy: string | null = !ready
    ? catalog.status === 'loading'
      ? CATALOG_LOADING_WHY
      : CATALOG_DOWN_WHY
    : left && comparable.length === 0
      ? NUMBER_ONLY_WHY
      : null;
  const fieldDisabled = comparable.length === 0 && (!ready || !!left);

  const changeLeft = (next: string) => {
    setLeft(next);
    const nextComparable =
      ready && catalog.catalog ? shown(comparableFields(catalog.catalog, next)) : next === initial?.left && initialRight ? [initialRight] : [];
    // (d) keep the right field while it stays in the group; otherwise clear it.
    if (rightField && !nextComparable.includes(rightField)) setRightField('');
    if (mode === 'field' && nextComparable.length === 0) setMode('value');
  };

  const num = value.trim() === '' ? Number.NaN : Number(value);
  const complete =
    !!comparisonFieldDef(left) &&
    (mode === 'value' ? Number.isFinite(num) : !!rightField && rightField !== left && comparable.includes(rightField));

  const draft: ComparisonRule = {
    kind: 'comparison',
    id: initial?.id ?? '',
    left,
    op,
    right: mode === 'value' ? { value: Number.isFinite(num) ? num : '' } : { field: rightField },
  };
  const preview = left
    ? formatComparison(mode === 'field' && !rightField ? { ...draft, right: { value: '' } } : draft)
    : 'Choose a field';

  const apply = () => {
    if (!complete) return;
    onApply({ ...draft, id: initial?.id ?? newComparisonId() });
  };

  const unit = leftDef?.kind === 'usd' ? 'USD' : leftDef?.unit;

  return (
    <Modal isOpen onClose={onClose} title="Comparison" size="md">
      <form
        className="sb-cmp"
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          apply();
        }}
      >
        <div className="sb-cmp-row">
          <label className="sb-cmp-label" htmlFor={ids.field}>
            Field
          </label>
          <div className="sb-cmp-control">
            <select
              id={ids.field}
              ref={fieldRef}
              className="sb-cmp-select"
              value={left}
              onChange={(e) => changeLeft(e.target.value)}
            >
              <option value="">Choose a field…</option>
              {FILTER_CATEGORIES.map((cat) => {
                const opts = leftList.filter((d) => d.category === cat);
                return opts.length === 0 ? null : (
                  <optgroup key={cat} label={cat}>
                    {opts.map((d) => (
                      <option key={d.key} value={d.key}>
                        {d.label}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
          </div>
        </div>

        <div className="sb-cmp-row">
          <span className="sb-cmp-label" id={ids.condition}>
            Condition
          </span>
          <div className="sb-cmp-control sb-cmp-ops" role="radiogroup" aria-labelledby={ids.condition}>
            {COMPARISON_OPERATORS.map((o) => (
              <label key={o.key} className={`sb-cmp-op${op === o.key ? ' on' : ''}`} title={COMPARISON_OP_NAMES[o.key]}>
                <input
                  type="radio"
                  name={`${uid}-op`}
                  value={o.key}
                  checked={op === o.key}
                  onChange={() => setOp(o.key)}
                  aria-label={COMPARISON_OP_NAMES[o.key]}
                />
                <span aria-hidden>{o.symbol}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="sb-cmp-row">
          <span className="sb-cmp-label" id={ids.compare}>
            Compare with
          </span>
          <div className="sb-cmp-control">
            <div className="sb-cmp-modes" role="radiogroup" aria-labelledby={ids.compare}>
              <label className="sb-cmp-mode">
                <input
                  type="radio"
                  name={`${uid}-mode`}
                  checked={mode === 'value'}
                  onChange={() => setMode('value')}
                />
                Number
              </label>
              <label className={`sb-cmp-mode${fieldDisabled ? ' off' : ''}`}>
                <input
                  type="radio"
                  name={`${uid}-mode`}
                  checked={mode === 'field'}
                  disabled={fieldDisabled}
                  aria-describedby={fieldWhy ? ids.why : undefined}
                  onChange={() => setMode('field')}
                />
                Another field
              </label>
            </div>
            {fieldWhy && (
              <p className="sb-cmp-why" id={ids.why} data-testid="sb-cmp-field-why">
                {fieldWhy}
              </p>
            )}
            {mode === 'value' ? (
              <div className="sb-cmp-value">
                <input
                  id={ids.value}
                  type="number"
                  step="any"
                  className="sb-cmp-input"
                  aria-label={unit ? `Value (${unit})` : 'Value'}
                  placeholder="Value"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                />
                {unit && <span className="sb-cmp-unit">{unit}</span>}
              </div>
            ) : (
              <select
                id={ids.right}
                className="sb-cmp-select"
                aria-label="Field to compare with"
                value={rightField}
                onChange={(e) => setRightField(e.target.value)}
              >
                <option value="">Choose a field…</option>
                {comparable.map((k) => (
                  <option key={k} value={k}>
                    {comparisonFieldDef(k)?.label ?? k}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <p className="sb-cmp-preview" data-testid="sb-cmp-preview" aria-live="polite">
          {preview}
        </p>

        <div className="sb-cmp-actions">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={!complete}>
            Apply
          </Button>
        </div>
      </form>
    </Modal>
  );
}
