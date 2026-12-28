import { Loader2 } from 'lucide-react';

/** Cuerpo de una tarjeta mientras carga. */
export function SectionLoading({ label }: { label: string }) {
  return (
    <div className="home-section-state" data-testid="home-section-loading">
      <Loader2 size={16} className="animate-spin" aria-hidden="true" />
      {label}
    </div>
  );
}

/** Cuerpo de una tarjeta cuya petición falló: aviso y reintento, sin tumbar las demás. */
export function SectionError({
  what,
  onRetry,
}: {
  what: string;
  onRetry: () => void;
}) {
  return (
    <div className="home-section-state error" role="alert" data-testid="home-section-error">
      <span>Couldn&apos;t load {what}.</span>
      <button type="button" className="home-link-btn" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}
