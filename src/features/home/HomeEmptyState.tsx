import { Pin } from 'lucide-react';
import { Button } from '@/components/ui';

export function HomeEmptyState({ onChoose }: { onChoose: () => void }) {
  return (
    <div className="card home-empty" data-testid="home-empty">
      <div className="home-empty-icon" aria-hidden="true">
        <Pin size={20} />
      </div>
      <h2 className="home-empty-title">Pin a portfolio or tracker</h2>
      <p className="home-empty-text">
        Home shows one portfolio or tracker at a time. Pin the ones you follow and
        switch between them here.
      </p>
      <Button onClick={onChoose} data-testid="home-empty-choose">
        Choose what to pin
      </Button>
    </div>
  );
}
