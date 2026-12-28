import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Modal } from '@/components/ui';
import { getErrorMessage } from '@/lib/apiErrors';
import { listPortfolios, listSharedWithMe } from '@/services/portfolioService';
import { getTrackers } from '@/features/tracker/service';
import { putPins } from './service';
import {
  pinKey,
  pinToTarget,
  type HomePin,
  type HomePinList,
  type HomePinTarget,
} from './types';

interface Candidate extends HomePinTarget {
  name: string;
  note: string | null;
}

interface PinPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  pins: HomePin[];
  maxPins: number;
  /** La lista ya guardada en el servidor, tras fijar o desfijar. */
  onChange: (list: HomePinList) => void;
}

/**
 * Selector de fijados: lista los portafolios (propios y compartidos) y los
 * trackers activos, y deja fijar o desfijar. Cada cambio envía la lista
 * completa por PUT /home/pins.
 */
export function PinPickerModal({
  isOpen,
  onClose,
  pins,
  maxPins,
  onChange,
}: PinPickerModalProps) {
  const [portfolios, setPortfolios] = useState<Candidate[]>([]);
  const [trackers, setTrackers] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const ctrl = new AbortController();
    setLoading(true);
    setLoadError(null);
    setSaveError(null);
    Promise.all([
      listPortfolios(200, 0, ctrl.signal),
      listSharedWithMe(200, 0, ctrl.signal),
      getTrackers(ctrl.signal),
    ])
      .then(([own, shared, trk]) => {
        setPortfolios([
          ...own.items.map((p) => ({
            kind: 'portfolio' as const,
            id: p.portfolio_id,
            name: p.name,
            note: null,
          })),
          ...shared.items.map((p) => ({
            kind: 'portfolio' as const,
            id: p.portfolio_id,
            name: p.name,
            note: p.owner_email ? `Shared by ${p.owner_email}` : 'Shared with you',
          })),
        ]);
        setTrackers(
          trk.items
            .filter((t) => t.tracked !== false && t.tracker_id)
            .map((t) => ({
              kind: 'tracker' as const,
              id: t.strategy_id,
              name: t.strategy_name,
              note: null,
            })),
        );
      })
      .catch((err) => {
        if (ctrl.signal.aborted) return;
        setLoadError(getErrorMessage(err));
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [isOpen]);

  const pinnedKeys = new Set(pins.map((p) => pinKey(pinToTarget(p))));
  const full = pins.length >= maxPins;

  async function toggle(candidate: Candidate) {
    const key = pinKey(candidate);
    const current = pins.map(pinToTarget);
    const next = pinnedKeys.has(key)
      ? current.filter((t) => pinKey(t) !== key)
      : [...current, { kind: candidate.kind, id: candidate.id }];
    setSaving(key);
    setSaveError(null);
    try {
      onChange(await putPins(next));
    } catch (err) {
      setSaveError(getErrorMessage(err));
    } finally {
      setSaving(null);
    }
  }

  function group(title: string, items: Candidate[], emptyText: string) {
    return (
      <section className="home-picker-group" aria-label={title}>
        <h3 className="home-picker-title">{title}</h3>
        {items.length === 0 ? (
          <p className="home-picker-empty">{emptyText}</p>
        ) : (
          <ul className="home-picker-list">
            {items.map((c) => {
              const key = pinKey(c);
              const pinned = pinnedKeys.has(key);
              const blocked = !pinned && full;
              return (
                <li key={key} className="home-picker-row" data-testid="home-picker-row">
                  <span className="home-picker-name">
                    {c.name}
                    {c.note && <span className="home-picker-note">{c.note}</span>}
                  </span>
                  <button
                    type="button"
                    className={`home-picker-btn ${pinned ? 'on' : ''}`}
                    aria-pressed={pinned}
                    aria-label={`${pinned ? 'Unpin' : 'Pin'} ${c.name}`}
                    disabled={blocked || saving !== null}
                    onClick={() => toggle(c)}
                  >
                    {saving === key ? (
                      <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                    ) : pinned ? (
                      'Unpin'
                    ) : (
                      'Pin'
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    );
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Pin to home"
      description="Home shows one pinned portfolio or tracker at a time."
      size="lg"
    >
      <div data-testid="home-picker">
        <p className="home-picker-count" data-testid="home-picker-count">
          {pins.length} of {maxPins} pinned
          {full && <span> · Unpin one to add another.</span>}
        </p>
        {saveError && (
          <p className="home-error-text" role="alert">
            {saveError}
          </p>
        )}
        {loading ? (
          <div className="home-loading">
            <Loader2 size={18} className="animate-spin" aria-hidden="true" />
            Loading your portfolios and trackers…
          </div>
        ) : loadError ? (
          <p className="home-error-text" role="alert">
            {loadError}
          </p>
        ) : (
          <>
            {group('Portfolios', portfolios, 'You have no portfolios yet.')}
            {group('Trackers', trackers, 'You have no active trackers yet.')}
          </>
        )}
      </div>
    </Modal>
  );
}
