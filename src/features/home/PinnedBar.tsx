import { Plus } from 'lucide-react';
import { pinKey, pinToTarget, type HomePin } from './types';

interface PinnedBarProps {
  pins: HomePin[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
  onManage: () => void;
}

/** Fila de fijados: un botón por elemento y el acceso al selector. */
export function PinnedBar({ pins, selectedKey, onSelect, onManage }: PinnedBarProps) {
  return (
    <div className="home-pins-wrap">
      <div className="home-eyebrow">Pinned to home</div>
      <div
        className="home-pins"
        role="group"
        aria-label="Pinned portfolios and trackers"
        data-testid="home-pins"
      >
        {pins.map((pin) => {
          const key = pinKey(pinToTarget(pin));
          const on = key === selectedKey;
          return (
            <button
              key={key}
              type="button"
              className={`home-pin ${on ? 'on' : ''}`}
              aria-pressed={on}
              data-testid="home-pin"
              data-kind={pin.kind}
              onClick={() => onSelect(key)}
            >
              <span className="home-pin-kind">
                {pin.kind === 'portfolio' ? 'Portfolio' : 'Tracker'}
              </span>
              <span className="home-pin-name">{pin.name}</span>
            </button>
          );
        })}
        <button
          type="button"
          className="home-pin add"
          data-testid="home-pin-add"
          onClick={onManage}
        >
          <Plus size={14} aria-hidden="true" />
          Pin another
        </button>
      </div>
    </div>
  );
}
