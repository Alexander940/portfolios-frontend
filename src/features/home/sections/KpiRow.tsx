export interface Kpi {
  id: string;
  label: string;
  value: string;
  sub?: string;
  /** Signo del valor: colorea y antepone una flecha (el signo va también en el texto). */
  tone?: 'pos' | 'neg';
}

export function KpiRow({ items }: { items: Kpi[] }) {
  return (
    <section className="home-kpis" aria-label="Key figures" data-testid="home-kpis">
      {items.map((k) => (
        <div key={k.id} className="stat-card" data-testid={`home-kpi-${k.id}`}>
          <div className="stat-label">{k.label}</div>
          <div className={`stat-value ${k.tone ?? ''}`}>
            {k.tone === 'pos' && <span aria-hidden="true">▲ </span>}
            {k.tone === 'neg' && <span aria-hidden="true">▼ </span>}
            {k.value}
          </div>
          {k.sub && <div className="stat-delta">{k.sub}</div>}
        </div>
      ))}
    </section>
  );
}
