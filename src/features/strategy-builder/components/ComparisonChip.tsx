// Chips of a comparison (#388): the loose-rule chip (with the OR-group
// selection checkbox and the hold «differs» mark) and the entry of an OR
// alternative. The text is `formatComparison` — field names, operator and
// unit. A read-only comparison (a field the form can't edit, #387) doesn't
// open the editor: it says why and keeps its remove button.
import { X } from 'lucide-react';

import { formatComparison } from '../mapping';
import type { ComparisonRule } from '../types';

/** Why a read-only comparison can't be edited (tooltip + section hint). */
export const READONLY_COMPARISON_WHY =
  "Read-only: this comparison uses a field this form can't edit. It is kept unchanged when you save; remove it to drop it.";

interface LooseProps {
  rule: ComparisonRule;
  /** Show the «combine with OR» checkbox (2+ loose rules). */
  selectable: boolean;
  checked: boolean;
  onToggle: () => void;
  /** undefined = this group doesn't compare against a reference screen. */
  differs?: boolean;
  onEdit: () => void;
  onRemove: () => void;
}

/** A loose comparison chip. */
export function ComparisonChip({ rule, selectable, checked, onToggle, differs, onEdit, onRemove }: LooseProps) {
  const text = formatComparison(rule);
  return (
    <span
      className={`sb-chip-select-wrap${differs ? ' sb-hold-differs' : ''}`}
      data-testid="sb-comparison"
      data-comparison-left={rule.left}
      data-readonly={rule.readOnly ? 'true' : undefined}
      data-differs={differs === undefined ? undefined : String(differs)}
      title={differs ? 'Differs from the universe comparisons on this field' : undefined}
    >
      {selectable && (
        <input
          type="checkbox"
          className="sb-chip-select"
          checked={checked}
          onChange={onToggle}
          aria-label={`Select ${text} to combine with OR`}
        />
      )}
      <span className={`sb-cmp-chip${rule.readOnly ? ' readonly' : ''}`}>
        {rule.readOnly ? (
          <span className="sb-cmp-chip-text" title={READONLY_COMPARISON_WHY}>
            {text} <span className="sb-cmp-ro">(read-only)</span>
          </span>
        ) : (
          <button
            type="button"
            className="sb-cmp-chip-text"
            onClick={onEdit}
            aria-label={`Edit comparison ${text}`}
            title="Edit comparison"
          >
            {text}
          </button>
        )}
        <button
          type="button"
          className="sb-cmp-chip-x"
          aria-label={`Remove comparison ${text}`}
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
        >
          <X size={12} />
        </button>
      </span>
    </span>
  );
}

interface AltProps {
  rule: ComparisonRule;
  /** Not the first entry of its alternative → prefixed with «&». */
  first: boolean;
  onEdit: () => void;
  /** Remove just this entry — only offered when the alternative has others
   *  (a single-entry alternative is removed with its own ×). */
  onRemove?: () => void;
}

/** One comparison inside an OR alternative. */
export function ComparisonAltField({ rule, first, onEdit, onRemove }: AltProps) {
  const text = formatComparison(rule);
  return (
    <span className="sb-or-cmp" data-testid="sb-or-comparison" data-comparison-left={rule.left}>
      {!first && <span className="sb-or-and">&amp;</span>}
      {rule.readOnly ? (
        <span className="sb-or-alt-field sb-or-alt-opaque" title={READONLY_COMPARISON_WHY}>
          {text} <span className="sb-cmp-ro">(read-only)</span>
        </span>
      ) : (
        <button
          type="button"
          className="sb-or-alt-field"
          onClick={onEdit}
          aria-label={`Edit comparison ${text}`}
          title="Edit alternative"
        >
          {text}
        </button>
      )}
      {onRemove && (
        <button
          type="button"
          className="sb-or-alt-remove"
          aria-label={`Remove comparison ${text}`}
          onClick={onRemove}
        >
          <X size={10} />
        </button>
      )}
    </span>
  );
}
