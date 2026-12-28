import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui';
import { getErrorMessage } from '@/lib/apiErrors';
import { HomeEmptyState } from './HomeEmptyState';
import { PinnedBar } from './PinnedBar';
import { PinPickerModal } from './PinPickerModal';
import { HomePortfolioView } from './portfolio/HomePortfolioView';
import { HomeTrackerView } from './tracker/HomeTrackerView';
import { getPins, readLastPin, writeLastPin } from './service';
import { pinKey, pinToTarget, type HomePin, type HomePinList } from './types';
import './home.css';

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; list: HomePinList };

/**
 * Home (`/dashboard`): un portafolio o un tracker a la vez, elegido entre los
 * fijados del usuario (portfolios-backend#430).
 */
export function HomePage() {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [chosenKey, setChosenKey] = useState<string | null>(() => readLastPin());
  const [pickerOpen, setPickerOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [badgeSlot, setBadgeSlot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState({ status: 'loading' });
    getPins(ctrl.signal)
      .then((list) => setState({ status: 'ready', list }))
      .catch((err) => {
        if (ctrl.signal.aborted) return;
        setState({ status: 'error', message: getErrorMessage(err) });
      });
    return () => ctrl.abort();
  }, [attempt]);

  const pins: HomePin[] = useMemo(
    () => (state.status === 'ready' ? state.list.pins : []),
    [state],
  );

  // El elegido es el último que se vio si sigue fijado; si no, el primero.
  const selected: HomePin | null = useMemo(() => {
    if (pins.length === 0) return null;
    return pins.find((p) => pinKey(pinToTarget(p)) === chosenKey) ?? pins[0];
  }, [pins, chosenKey]);
  const selectedKey = selected ? pinKey(pinToTarget(selected)) : null;

  const select = useCallback((key: string) => {
    setChosenKey(key);
    writeLastPin(key);
  }, []);

  if (state.status === 'loading') {
    return (
      <div className="home-page">
        <div className="home-loading" data-testid="home-loading">
          <Loader2 size={18} className="animate-spin" aria-hidden="true" />
          Loading your home…
        </div>
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="home-page">
        <h1 className="home-title">Home</h1>
        <div className="card home-error" role="alert" data-testid="home-error">
          <p className="home-error-text">
            Couldn&apos;t load your pinned items. {state.message}
          </p>
          <Button variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </Button>
        </div>
      </div>
    );
  }

  const { list } = state;
  const picker = (
    <PinPickerModal
      isOpen={pickerOpen}
      onClose={() => setPickerOpen(false)}
      pins={list.pins}
      maxPins={list.max_pins}
      onChange={(next) => setState({ status: 'ready', list: next })}
    />
  );

  if (!selected) {
    return (
      <div className="home-page">
        <h1 className="home-title">Home</h1>
        <HomeEmptyState onChoose={() => setPickerOpen(true)} />
        {picker}
      </div>
    );
  }

  return (
    <div className="home-page">
      <PinnedBar
        pins={list.pins}
        selectedKey={selectedKey}
        onSelect={select}
        onManage={() => setPickerOpen(true)}
      />
      {/* key: al cambiar de fijado el cuerpo se desmonta entero, sin restos del anterior. */}
      <section
        key={selectedKey}
        className="home-body"
        data-testid="home-body"
        data-kind={selected.kind}
        aria-labelledby="home-heading"
      >
        <div className="home-head">
          <div className="home-head-main">
            <h1 id="home-heading" className="home-title">
              {selected.name}
            </h1>
            {/* Lo llena la vista del tracker con su insignia de estado. */}
            <span ref={setBadgeSlot} className="home-head-badge" />
          </div>
          {selected.kind === 'portfolio' && selected.portfolio_id && (
            <Link
              to={`/dashboard/analysis/${selected.portfolio_id}`}
              className="home-btn-primary"
              data-testid="home-open"
            >
              Open portfolio
            </Link>
          )}
          {selected.kind === 'tracker' && selected.strategy_id && (
            <Link
              to={`/dashboard/strategy/${selected.strategy_id}`}
              className="home-btn-primary"
              data-testid="home-open"
            >
              Open tracker
            </Link>
          )}
        </div>
        {selected.kind === 'portfolio' && selected.portfolio_id && (
          <HomePortfolioView portfolioId={selected.portfolio_id} name={selected.name} />
        )}
        {selected.kind === 'tracker' && selected.strategy_id && selected.portfolio_id && (
          <HomeTrackerView
            strategyId={selected.strategy_id}
            portfolioId={selected.portfolio_id}
            name={selected.name}
            badgeSlot={badgeSlot}
          />
        )}
      </section>
      {picker}
    </div>
  );
}
