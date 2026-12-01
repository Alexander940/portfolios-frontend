import { useMemo } from 'react';
import { RebalancesView } from '@/features/strategy-builder/components/RebalancesView';
// Las vistas de rebalanceos son las del builder: sus clases `sb-*` viven aquí.
import '@/features/strategy-builder/builder.css';
import { trackerRebalancesSource } from '../service';
import { useTrackerStore } from '../store';

/**
 * Sección «Rebalanceos» del tracker (portfolios-backend#362): el mismo índice
 * y el mismo detalle que la pestaña del builder, sobre los rebalanceos reales
 * del libro — un límite de cadencia por fila, llenado al último cierre.
 */
export function RebalancesSection() {
  const strategyId = useTrackerStore((s) => s.tracker?.strategy_id);
  const source = useMemo(
    () => (strategyId ? trackerRebalancesSource(strategyId) : null),
    [strategyId],
  );
  if (!source) return null;
  return (
    <div className="card" style={{ marginBottom: 16 }} data-testid="tracker-rebalances">
      <div className="card-head">
        <div>
          <div className="card-title">Rebalanceos</div>
          <div className="card-sub">
            Qué tenía el libro antes y después de cada rebalanceo, y cómo le fue hasta el siguiente
          </div>
        </div>
      </div>
      <div style={{ padding: '0 16px 16px' }}>
        <RebalancesView source={source} />
      </div>
    </div>
  );
}
