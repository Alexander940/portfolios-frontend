import { useState } from 'react';

import { X } from 'lucide-react';

import { useScreenerOptions } from '@/features/screener';

import {
  FILTER_CATEGORIES,
  formatComparison,
  formatFilterValue,
  formatRange,
  isEmptyFilter,
  newGroupId,
  SCREENER_FILTERS,
  SECTORS_LIST,
  sectionAllows,
  type FilterSection,
  type ScreenerFilterDef,
} from '../mapping';
import { isCatalogFilter, isComparisonRule, isFilterGroup, isOpaqueEntry } from '../types';
import type {
  ComparisonRule,
  FilterGroup,
  FilterOption,
  FundamentalFilter,
  OpaqueEntry,
  RuleEntry,
  ScreenerFieldKey,
} from '../types';
import { FilterChip, SelectionFilterModal } from './SelectionFilterModal';

interface Props {
  /** The active rules for this group — loose filters and OR groups (#173). */
  rules: RuleEntry[];
  /** Called with the next rules whenever the user adds/edits/removes/groups one. */
  onChange: (rules: RuleEntry[]) => void;
  /** Which builder section this group renders — filters the catalog (e.g. `sector`
   *  is selection-only) and is passed through to the write-back. */
  section: FilterSection;
  /** Hint shown next to the add-selector when the group is empty. */
  emptyHint?: string;
  /** Loose rule keys to highlight as differing from a reference screen — the
   *  hold conditions mark what differs from the universe (#310). Every loose
   *  chip of an instance that passes this gets `data-differs="true|false"`. */
  differs?: ReadonlySet<ScreenerFieldKey>;
}

/** Which single field the modal is editing/adding. `loose` is a top-level
 *  rule (pre-#173 behavior, unchanged); `option` is ONE FIELD of one
 *  alternative of an OR group (#386: `field` is its position inside the
 *  alternative, so editing `A & B` touches only the field clicked) —
 *  `index === -1` means "append a new alternative". */
type EditTarget =
  | { kind: 'loose'; key: ScreenerFieldKey }
  | { kind: 'option'; groupId: string; index: number; field: number; key: ScreenerFieldKey }
  | { kind: 'draft'; index: number; key: ScreenerFieldKey };

/** Why a group can't be dissolved (#386 d): an alternative that would become
 *  loose rows holds a condition this form only shows read-only — a loose rule
 *  can't carry it, so dissolving would silently drop it from the strategy. */
const DISSOLVE_BLOCKED =
  "Can't ungroup: an alternative has a read-only condition that would be lost as a loose rule. Remove that alternative first, or keep the group.";

/** Whether an alternative carries any read-only (opaque) entry. */
const hasOpaque = (opt: FilterOption): boolean => opt.some(isOpaqueEntry);
/** The entries of alternatives that passed `hasOpaque` = false, as loose rows
 *  (a comparison — #387 — is a valid loose rule too). */
const asLoose = (opts: FilterOption[]): (FundamentalFilter | ComparisonRule)[] =>
  opts.flat().filter((e): e is FundamentalFilter | ComparisonRule => !isOpaqueEntry(e));

/** Un grupo OR a medio construir. Vive SOLO en el estado del componente, nunca
 *  en `rules`: un `FilterGroup` con menos de 2 alternativas es irrepresentable
 *  en el estado del formulario por construcción (ver `removeOption`), y esa
 *  invariante es lo que garantiza que `cfgToSpec` no pueda emitir un `any_of`
 *  que el backend rechace con 422. El borrador se promueve a `FilterGroup` real
 *  en cuanto sus dos huecos están llenos, y hasta entonces no existe para el
 *  spec, para `ruleListError` ni para el guardado. */
type DraftGroup = (FundamentalFilter | null)[];

/** A self-contained group of range / boolean / multiselect / daterange filters:
 *  active chips, an "add a filter" selector (the SCREENER_FILTERS catalog grouped by
 *  category, scoped to this section), the edit/remove modal, and — since issue #173
 *  — grouping loose rows into an OR alternative set (and back). Reused for both the
 *  universe "Additional rules" and the post-universe "Selection rules" — each
 *  instance owns its own open-modal/selection state, so the same catalog drives two
 *  independent rule lists. */
export function FundamentalFilterGroup({ rules, onChange, section, emptyHint, differs }: Props) {
  // Which alternative the modal is editing (null = closed). Local to this group.
  const [editing, setEditing] = useState<EditTarget | null>(null);
  // Loose (ungrouped) rule keys checked to be combined into a new OR group.
  const [selected, setSelected] = useState<ReadonlySet<ScreenerFieldKey>>(new Set());
  // Grupo OR a medio construir (null = ninguno). Dos huecos al nacer: el mínimo
  // que el backend exige, dicho por la forma en vez de por un error posterior.
  const [draft, setDraft] = useState<DraftGroup | null>(null);
  // Aviso de una acción bloqueada sobre un grupo (#386 d), pintado en ese grupo.
  const [notice, setNotice] = useState<{ groupId: string; text: string } | null>(null);
  // Cached option lists for multiselect fields (countries/exchanges/sectors).
  const { options } = useScreenerOptions();

  const looseRules = rules.filter(isCatalogFilter);
  const looseKeys = new Set(looseRules.map((f) => f.key));
  // Only LOOSE keys collide (they write into the same flat screen object) — a
  // key already used inside a group's own alternative is a different,
  // independent mini-screen, so it stays offered here (see
  // `findDuplicateRuleKeys` in mapping.ts for the full reasoning).
  const available = SCREENER_FILTERS.filter(
    (f) => !looseKeys.has(f.key) && sectionAllows(f, section),
  );
  // Every catalog field for this section — offered when adding an alternative
  // to an existing OR group, unrestricted by what's already used (a group MAY
  // reuse a field across its own alternatives, e.g. "PE < 10 OR PE > 50").
  const allForSection = SCREENER_FILTERS.filter((f) => sectionAllows(f, section));

  const setEntryAt = (index: number, next: RuleEntry | null) => {
    const copy = rules.slice();
    if (next === null) copy.splice(index, 1);
    else copy[index] = next;
    onChange(copy);
  };
  const groupIndex = (groupId: string) =>
    rules.findIndex((r) => isFilterGroup(r) && r.id === groupId);

  const removeLoose = (key: ScreenerFieldKey) => {
    onChange(rules.filter((r) => !isCatalogFilter(r) || r.key !== key));
    setSelected((s) => {
      if (!s.has(key)) return s;
      const next = new Set(s);
      next.delete(key);
      return next;
    });
  };

  // Add-or-update a LOOSE filter from the modal (pre-#173 behavior): an
  // effectively-empty value → not stored (removed); an existing key keeps its
  // position; a new key is appended.
  const upsertLoose = (next: FundamentalFilter) => {
    const def = SCREENER_FILTERS.find((f) => f.key === next.key);
    if (def && isEmptyFilter(next, def)) {
      removeLoose(next.key);
      return;
    }
    if (looseKeys.has(next.key)) {
      onChange(rules.map((r) => (isCatalogFilter(r) && r.key === next.key ? next : r)));
    } else {
      onChange([...rules, next]);
    }
  };

  const toggleSelect = (key: ScreenerFieldKey) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  /** Combine every checked loose rule into one new OR group (>= 2 required —
   *  the "Group" action only renders once 2+ are checked, so this is never
   *  called with fewer). Position doesn't matter (AND is commutative), so the
   *  group is appended rather than spliced back into the original slot. */
  const groupSelected = () => {
    if (selected.size < 2) return;
    const toGroup = looseRules.filter((f) => selected.has(f.key));
    const rest = rules.filter((r) => !isCatalogFilter(r) || !selected.has(r.key));
    const group: FilterGroup = { id: newGroupId(), options: toGroup.map((f) => [f]) };
    onChange([...rest, group]);
    setSelected(new Set());
  };

  /** Dissolve a group back into its loose alternatives (inverse of Group).
   *  A multi-field alternative flattens into that many loose rows. */
  const ungroup = (group: FilterGroup) => {
    const idx = groupIndex(group.id);
    if (idx < 0) return;
    if (group.options.some(hasOpaque)) {
      setNotice({ groupId: group.id, text: DISSOLVE_BLOCKED });
      return;
    }
    const rest = rules.filter((_, i) => i !== idx);
    setNotice(null);
    onChange([...rest, ...asLoose(group.options)]);
  };

  /** Remove one alternative from a group. Shrinking to < 2 options would
   *  violate the backend's own "any_of group needs >= 2 options" rule, so
   *  instead of allowing an invalid group to exist even transiently, removing
   *  the second-to-last alternative auto-dissolves the group — the ONE
   *  remaining alternative survives as loose row(s), same as an explicit
   *  Ungroup. This makes a group with < 2 options unrepresentable in form
   *  state by construction (mirrors the backend's own restriction #1). */
  const removeOption = (groupId: string, index: number) => {
    const idx = groupIndex(groupId);
    if (idx < 0) return;
    const group = rules[idx] as FilterGroup;
    if (group.options.length <= 2) {
      const remaining = group.options.filter((_, i) => i !== index);
      // #386 d: the survivor would become loose rows — not if it holds a
      // read-only condition (it would be lost). Block with a notice instead.
      if (remaining.some(hasOpaque)) {
        setNotice({ groupId, text: DISSOLVE_BLOCKED });
        return;
      }
      const rest = rules.filter((_, i) => i !== idx);
      setNotice(null);
      onChange([...rest, ...asLoose(remaining)]);
      return;
    }
    setNotice(null);
    setEntryAt(idx, { ...group, options: group.options.filter((_, i) => i !== index) });
  };

  /** Remove ONE field of an alternative (#386): the other fields stay. An
   *  alternative left with no entry at all goes away through `removeOption`
   *  (and its auto-dissolve guard). */
  const removeField = (groupId: string, index: number, field: number) => {
    const idx = groupIndex(groupId);
    if (idx < 0) return;
    const group = rules[idx] as FilterGroup;
    const opt = group.options[index];
    if (!opt) return;
    const rest = opt.filter((_, i) => i !== field);
    if (rest.length === 0) {
      removeOption(groupId, index);
      return;
    }
    setNotice(null);
    setEntryAt(idx, { ...group, options: group.options.map((o, i) => (i === index ? rest : o)) });
  };

  /** Add-or-update ONE FIELD of a group's alternative from the modal (#386:
   *  only `options[index][field]` changes; the alternative's other fields —
   *  editable or read-only — stay as they were). `index === -1` appends a new
   *  single-field alternative; an empty applied value removes just that field
   *  (same "empty apply == remove" idiom as `upsertLoose`), via `removeField`. */
  const applyOption = (groupId: string, index: number, field: number, next: FundamentalFilter) => {
    const idx = groupIndex(groupId);
    if (idx < 0) return;
    const group = rules[idx] as FilterGroup;
    const def = SCREENER_FILTERS.find((f) => f.key === next.key);
    const empty = !def || isEmptyFilter(next, def);
    if (index < 0) {
      if (empty) return; // nothing to add
      setEntryAt(idx, { ...group, options: [...group.options, [next]] });
      return;
    }
    if (empty) {
      removeField(groupId, index, field);
      return;
    }
    const opt = group.options[index];
    if (!opt) return;
    const options = group.options.slice();
    options[index] = opt.map((e, i) => (i === field ? next : e));
    setNotice(null);
    setEntryAt(idx, { ...group, options });
  };

  /** Empieza un grupo vacío con dos huecos. */
  const startDraft = () => {
    setSelected(new Set());
    setDraft([null, null]);
  };

  /** Rellena un hueco del borrador. Cuando los dos quedan llenos, el borrador se
   *  PROMUEVE a un `FilterGroup` real en `rules` y desaparece — a partir de ahí
   *  lo gobierna `OrGroupBox` como cualquier otro grupo. Un valor vacío limpia
   *  el hueco en vez de promover. */
  const applyDraft = (index: number, next: FundamentalFilter) => {
    if (!draft) return;
    const def = SCREENER_FILTERS.find((f) => f.key === next.key);
    const slots = draft.slice();
    slots[index] = !def || isEmptyFilter(next, def) ? null : next;
    const filled = slots.filter((s): s is FundamentalFilter => s !== null);
    if (filled.length >= 2) {
      onChange([...rules, { id: newGroupId(), options: filled.map((f) => [f]) }]);
      setDraft(null);
      return;
    }
    setDraft(slots);
  };

  // ---- modal wiring: resolve what's being edited across BOTH loose + option ----
  const editingDef: ScreenerFilterDef | null = editing
    ? (SCREENER_FILTERS.find((f) => f.key === editing.key) ?? null)
    : null;
  const editingFilter: FundamentalFilter | null = (() => {
    if (!editing) return null;
    if (editing.kind === 'loose') return looseRules.find((f) => f.key === editing.key) ?? null;
    if (editing.kind === 'draft') return draft?.[editing.index] ?? null;
    const group = rules.find((r): r is FilterGroup => isFilterGroup(r) && r.id === editing.groupId);
    const entry = group?.options[editing.index]?.[editing.field];
    return entry && isCatalogFilter(entry) ? entry : null;
  })();
  const editingExists = editing
    ? editing.kind === 'loose'
      ? looseKeys.has(editing.key)
      : editing.kind === 'draft'
        ? draft?.[editing.index] != null
        : editing.index >= 0
    : false;
  const modalOptions = editingDef?.staticOptions
    ? [...editingDef.staticOptions]
    : editingDef?.optionsKey
      ? (options?.[editingDef.optionsKey] ?? (editingDef.optionsKey === 'sectors' ? SECTORS_LIST : []))
      : undefined;

  return (
    <>
      {rules.length > 0 && (
        <div className="sb-chips" style={{ marginTop: 14 }}>
          {rules.map((rule) =>
            isFilterGroup(rule) ? (
              <OrGroupBox
                key={rule.id}
                group={rule}
                available={allForSection}
                notice={notice?.groupId === rule.id ? notice.text : null}
                onEditOption={(index, field, key) =>
                  setEditing({ kind: 'option', groupId: rule.id, index, field, key })
                }
                onAddOption={(key) =>
                  setEditing({ kind: 'option', groupId: rule.id, index: -1, field: -1, key })
                }
                onRemoveOption={(index) => removeOption(rule.id, index)}
                onRemoveField={(index, field) => removeField(rule.id, index, field)}
                onUngroup={() => ungroup(rule)}
              />
            ) : isComparisonRule(rule) ? (
              // #387: shown read-only until the comparison editor (#388).
              <ComparisonChip
                key={rule.id}
                rule={rule}
                onRemove={() => onChange(rules.filter((r) => r !== rule))}
              />
            ) : (
              <SelectableFilterChip
                key={rule.key}
                def={SCREENER_FILTERS.find((f) => f.key === rule.key)}
                filter={rule}
                selectable={looseRules.length >= 2}
                differs={differs ? differs.has(rule.key) : undefined}
                checked={selected.has(rule.key)}
                onToggle={() => toggleSelect(rule.key)}
                onClick={() => setEditing({ kind: 'loose', key: rule.key })}
                onRemove={() => removeLoose(rule.key)}
              />
            ),
          )}
        </div>
      )}

      {draft && (
        <div className="sb-or-draft" data-testid="sb-or-draft" style={{ marginTop: 10 }}>
          {draft.map((slot, i) => {
            const def = slot ? SCREENER_FILTERS.find((d) => d.key === slot.key) : undefined;
            return (
              <span className="sb-or-alt-wrap" key={i}>
                {i > 0 && <span className="sb-or-sep">OR</span>}
                {slot && def ? (
                  <span className="sb-or-alt">
                    <button
                      type="button"
                      className="sb-or-alt-field"
                      onClick={() => setEditing({ kind: 'draft', index: i, key: slot.key })}
                      title="Edit alternative"
                    >
                      <b>{def.label}:</b> {formatFilterValue(slot, def)}
                    </button>
                  </span>
                ) : (
                  <span className="sb-select-wrap sb-or-add">
                    <select
                      className="sb-select sb-or-add-select"
                      value=""
                      aria-label={`Choose alternative ${i + 1} of the OR group`}
                      data-testid={`sb-or-draft-slot-${i}`}
                      onChange={(e) => {
                        if (e.target.value)
                          setEditing({ kind: 'draft', index: i, key: e.target.value as ScreenerFieldKey });
                      }}
                    >
                      <option value="">choose a filter…</option>
                      {allForSection.map((f) => (
                        <option key={f.key} value={f.key}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </span>
                )}
              </span>
            );
          })}
          <button type="button" className="sb-or-ungroup" onClick={() => setDraft(null)}>
            Cancel
          </button>
        </div>
      )}

      {selected.size >= 2 && (
        <div className="sb-group-cta">
          <button type="button" className="sb-group-btn" onClick={groupSelected}>
            Group {selected.size} as OR
          </button>
          <button type="button" className="sb-group-cancel" onClick={() => setSelected(new Set())}>
            Cancel
          </button>
        </div>
      )}

      {available.length > 0 ? (
        <div className="sb-fund-add">
          <div className="sb-select-wrap">
            <select
              className="sb-select"
              value=""
              onChange={(e) => {
                if (e.target.value) setEditing({ kind: 'loose', key: e.target.value as ScreenerFieldKey });
              }}
            >
              <option value="">+ Add a filter…</option>
              {FILTER_CATEGORIES.map((cat) => {
                const opts = available.filter((f) => f.category === cat);
                return opts.length === 0 ? null : (
                  <optgroup key={cat} label={cat}>
                    {opts.map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.label}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
          </div>
          <button
            type="button"
            className="sb-or-new"
            data-testid="sb-or-new"
            onClick={startDraft}
            disabled={draft !== null}
            title="Combine two filters as alternatives — the name matches if EITHER holds"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
              <path d="M12 5v14M5 12h14" />
            </svg>
            OR group
          </button>
          {rules.length === 0 && emptyHint && <span className="sb-fund-add-hint">{emptyHint}</span>}
          {/* Antes aquí vivía "Check 2+ filters above to combine them with OR" — la
              ÚNICA pista de que los grupos existían, y solo con 2+ reglas sueltas.
              Ahora el botón lleva el descubrimiento, así que este texto explica lo
              que un grupo SIGNIFICA (lo que sigue siendo útil sabiéndolo ya) en vez
              de cómo crear uno por el otro camino. Las casillas de los chips siguen
              ahí como atajo para quien ya tiene reglas sueltas. */}
          <span className="sb-fund-add-hint">
            A group matches if <b>any</b> of its alternatives matches.
          </span>
        </div>
      ) : (
        <div className="sb-fund-add-hint" style={{ marginTop: 12 }}>
          All available fields added.
        </div>
      )}

      {editing && editingDef && (
        <SelectionFilterModal
          key={`${editing.kind}-${
            editing.kind === 'option'
              ? `${editing.groupId}-${editing.index}-${editing.field}-`
              : editing.kind === 'draft'
                ? `${editing.index}-`
                : ''
          }${editing.key}`}
          def={editingDef}
          initial={editingFilter}
          options={modalOptions}
          exists={editingExists}
          onApply={(next) => {
            if (editing.kind === 'loose') upsertLoose(next);
            else if (editing.kind === 'draft') applyDraft(editing.index, next);
            else applyOption(editing.groupId, editing.index, editing.field, next);
            setEditing(null);
          }}
          onRemove={() => {
            if (editing.kind === 'loose') removeLoose(editing.key);
            else if (editing.kind === 'draft')
              setDraft((d) => (d ? d.map((s, i) => (i === editing.index ? null : s)) : d));
            else removeField(editing.groupId, editing.index, editing.field);
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

/** A loose-rule chip with an optional leading checkbox (shown only once there
 *  are >= 2 loose rules to pick from) for selecting it into a new OR group. */
function SelectableFilterChip({
  def,
  filter,
  selectable,
  differs,
  checked,
  onToggle,
  onClick,
  onRemove,
}: {
  def: ScreenerFilterDef | undefined;
  filter: FundamentalFilter;
  selectable: boolean;
  /** undefined = this group doesn't compare against anything. */
  differs?: boolean;
  checked: boolean;
  onToggle: () => void;
  onClick: () => void;
  onRemove: () => void;
}) {
  if (!def) return null;
  return (
    <span
      className={`sb-chip-select-wrap${differs ? ' sb-hold-differs' : ''}`}
      data-filter-key={filter.key}
      data-differs={differs === undefined ? undefined : String(differs)}
      title={differs ? 'Differs from the universe value for this field' : undefined}
    >
      {selectable && (
        <input
          type="checkbox"
          className="sb-chip-select"
          checked={checked}
          onChange={onToggle}
          aria-label={`Select ${def.label} to combine with OR`}
        />
      )}
      <FilterChip
        label={def.label}
        value={formatFilterValue(filter, def)}
        onClick={onClick}
        onRemove={onRemove}
      />
    </span>
  );
}

/** Numeric bound as the backend may send it: a number, or a Decimal
 *  serialized as text ("1000000000", "0.02"). Display only — `raw` is never
 *  converted. */
function numericBound(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return null;
}
const ISO_DATE = /^\d{4}-\d{2}-\d{2}/;

/** Display value of a read-only entry: lists joined, `{min,max}` as a range
 *  (numbers or numeric text, or ISO dates), booleans as Yes/No, anything else
 *  as compact JSON. */
function formatOpaqueValue(raw: unknown): string {
  if (Array.isArray(raw)) return raw.map(String).join(', ');
  if (typeof raw === 'boolean') return raw ? 'Yes' : 'No';
  if (raw && typeof raw === 'object') {
    const r = raw as Record<string, unknown>;
    const keys = Object.keys(r).filter((k) => r[k] != null);
    if (keys.length > 0 && keys.every((k) => k === 'min' || k === 'max')) {
      if (keys.every((k) => numericBound(r[k]) !== null)) {
        const b = (v: unknown): number | '' => numericBound(v) ?? '';
        return formatRange(b(r.min), b(r.max));
      }
      if (keys.every((k) => typeof r[k] === 'string' && ISO_DATE.test(r[k] as string))) {
        const lo = typeof r.min === 'string' ? r.min : '';
        const hi = typeof r.max === 'string' ? r.max : '';
        if (lo && hi) return `${lo} – ${hi}`;
        return lo ? `≥ ${lo}` : `≤ ${hi}`;
      }
    }
    return JSON.stringify(raw);
  }
  return String(raw);
}

/** One read-only entry of an alternative (#386 c): its name and value, no
 *  edit affordance, and the reason in the tooltip. */
function OpaqueField({ entry, first }: { entry: OpaqueEntry; first: boolean }) {
  const def = SCREENER_FILTERS.find((d) => d.key === entry.key);
  return (
    <span
      className="sb-or-alt-field sb-or-alt-opaque"
      data-testid="sb-or-opaque"
      data-opaque-key={entry.key}
      title={`Read-only (${entry.key}): this condition can't be edited in this section of the form. It is kept unchanged when you save.`}
      style={{ cursor: 'default', opacity: 0.85, fontStyle: 'italic' }}
    >
      {!first && <span className="sb-or-and">&amp;</span>}
      <b>{def?.label ?? entry.key}:</b> {formatOpaqueValue(entry.raw)}{' '}
      <span style={{ fontSize: '0.85em' }}>(read-only)</span>
    </span>
  );
}

/** A comparison (#387), read-only: its text and a remove button. Editing comes
 *  with #388. */
function ComparisonChip({ rule, onRemove }: { rule: ComparisonRule; onRemove: () => void }) {
  return (
    <span
      className="sb-comparison-chip"
      data-testid="sb-comparison"
      data-comparison-left={rule.left}
      title="Comparison: read-only here. It is kept unchanged when you save."
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        padding: '3px 4px 3px 10px',
        border: '1px dashed var(--c-accent)',
        borderRadius: 100,
        fontSize: 12,
      }}
    >
      <span>{formatComparison(rule)}</span>
      <button
        type="button"
        aria-label={`Remove comparison ${formatComparison(rule)}`}
        onClick={onRemove}
        style={{ padding: 4, border: 0, background: 'none', cursor: 'pointer', color: 'inherit' }}
      >
        <X size={11} />
      </button>
    </span>
  );
}

/** Renders one OR group: its alternatives (each a small AND'd set of entries;
 *  the builder only creates single-field ones, but a stored multi-field one
 *  shows every field — #386 — editable or read-only) separated by an "OR"
 *  pill, a picker to add another alternative, and an Ungroup control. */
function OrGroupBox({
  group,
  available,
  notice,
  onEditOption,
  onAddOption,
  onRemoveOption,
  onRemoveField,
  onUngroup,
}: {
  group: FilterGroup;
  available: ScreenerFilterDef[];
  /** Why the last action on this group was blocked (null = nothing to say). */
  notice: string | null;
  onEditOption: (index: number, field: number, key: ScreenerFieldKey) => void;
  onAddOption: (key: ScreenerFieldKey) => void;
  onRemoveOption: (index: number) => void;
  /** Remove one entry of an alternative (used by the read-only comparisons). */
  onRemoveField: (index: number, field: number) => void;
  onUngroup: () => void;
}) {
  const anyOpaque = group.options.some(hasOpaque);
  return (
    <div className="sb-or-group" data-testid="sb-or-group">
      {group.options.map((opt, i) => (
        <span className="sb-or-alt-wrap" key={i}>
          {i > 0 && <span className="sb-or-sep">OR</span>}
          <span className="sb-or-alt">
            {opt.map((f, fi) => {
              if (isOpaqueEntry(f)) {
                return <OpaqueField key={`${f.key}-${fi}`} entry={f} first={fi === 0} />;
              }
              if (isComparisonRule(f)) {
                // #387: read-only until the comparison editor (#388).
                return (
                  <span
                    key={f.id}
                    className="sb-or-alt-field"
                    data-testid="sb-or-comparison"
                    title="Comparison: read-only here. It is kept unchanged when you save."
                    style={{ cursor: 'default' }}
                  >
                    {fi > 0 && <span className="sb-or-and">&amp;</span>}
                    {formatComparison(f)}
                    <button
                      type="button"
                      aria-label={`Remove comparison ${formatComparison(f)}`}
                      onClick={() => onRemoveField(i, fi)}
                      style={{ padding: 2, border: 0, background: 'none', cursor: 'pointer', color: 'inherit' }}
                    >
                      <X size={10} />
                    </button>
                  </span>
                );
              }
              const def = SCREENER_FILTERS.find((d) => d.key === f.key);
              if (!def) return null;
              return (
                <button
                  key={`${f.key}-${fi}`}
                  type="button"
                  className="sb-or-alt-field"
                  onClick={() => onEditOption(i, fi, f.key)}
                  title="Edit alternative"
                >
                  {fi > 0 && <span className="sb-or-and">&amp;</span>}
                  <b>{def.label}:</b> {formatFilterValue(f, def)}
                </button>
              );
            })}
            <button
              type="button"
              className="sb-or-alt-remove"
              aria-label="Remove alternative"
              onClick={() => onRemoveOption(i)}
            >
              <X size={11} />
            </button>
          </span>
        </span>
      ))}
      <span className="sb-select-wrap sb-or-add">
        <select
          className="sb-select sb-or-add-select"
          value=""
          aria-label="Add alternative to OR group"
          onChange={(e) => {
            if (e.target.value) onAddOption(e.target.value as ScreenerFieldKey);
          }}
        >
          <option value="">+ OR…</option>
          {available.map((f) => (
            <option key={f.key} value={f.key}>
              {f.label}
            </option>
          ))}
        </select>
      </span>
      <button type="button" className="sb-or-ungroup" onClick={onUngroup}>
        Ungroup
      </button>
      {anyOpaque && (
        <div className="sb-fund-add-hint" data-testid="sb-or-opaque-hint" style={{ flexBasis: '100%', width: '100%' }}>
          Conditions marked read-only can't be edited in this section of the form; they are kept
          unchanged when you save.
        </div>
      )}
      {notice && (
        <div
          role="alert"
          className="sb-fund-add-hint"
          data-testid="sb-or-notice"
          style={{ flexBasis: '100%', width: '100%', color: '#b45309' }}
        >
          {notice}
        </div>
      )}
    </div>
  );
}
