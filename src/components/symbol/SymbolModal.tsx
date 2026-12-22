import { useEffect, useState } from 'react';
import { Modal } from '@/components/ui';
import {
  getPriceHistory,
  getSymbolSnapshot,
  type PriceHistoryResponse,
  type SymbolSnapshot,
} from '@/services/symbolService';
import { SymbolHeader } from './SymbolHeader';
import { SymbolIndicatorPanels } from './SymbolIndicatorPanels';
import { SymbolKeyTiles, type SnapshotStatus } from './SymbolKeyTiles';
import { SymbolPriceChart } from './SymbolPriceChart';
import { DEFAULT_PERIOD, type Period } from './symbolPeriods';

interface SymbolModalProps {
  isOpen: boolean;
  onClose: () => void;
  symbolId: string;
  ticker: string;
  /** Nombre de la compañía. Quien no lo tiene (la campana) pasa el ticker. */
  name: string;
  exchange?: string | null;
  sector?: string | null;
}

/** Resultado de una petición, etiquetado con la petición que lo produjo. */
interface Loaded<T> {
  /** Clave de la petición (`null` = todavía no hay ninguna respondida). */
  key: string | null;
  data: T | null;
  failed: boolean;
}

const EMPTY = { key: null, data: null, failed: false } as const;

/** El primero que sea un texto no vacío. */
function firstText(...candidates: (string | null | undefined)[]): string | null {
  for (const c of candidates) {
    if (c && c.trim() !== '') return c;
  }
  return null;
}

/**
 * Modal de ticker — tablero (portfolios-backend#369, #370): cabecera con precio
 * y cambio del día, gráfico compacto, las seis tarjetas clave y, debajo, los
 * ocho paneles con todos los indicadores.
 *
 * Dos peticiones independientes, en paralelo al abrir:
 * - `GET /symbols/{id}/snapshot` alimenta la cabecera, las tarjetas y los
 *   paneles; se repide solo con «Reintentar».
 * - `GET /symbols/{id}/prices?period=` alimenta el gráfico; se repide al
 *   cambiar de periodo, sin tocar el snapshot.
 *
 * Cada respuesta se guarda con la clave de su petición: «cargando» es
 * «la clave guardada no es la vigente», así una respuesta tardía de otro
 * símbolo o periodo nunca se pinta.
 */
export function SymbolModal({
  isOpen,
  onClose,
  symbolId,
  ticker,
  name,
  exchange,
  sector,
}: SymbolModalProps) {
  const [period, setPeriod] = useState<Period>(DEFAULT_PERIOD);
  const [snapshotAttempt, setSnapshotAttempt] = useState(0);
  const [prices, setPrices] = useState<Loaded<PriceHistoryResponse>>(EMPTY);
  const [snapshot, setSnapshot] = useState<Loaded<SymbolSnapshot>>(EMPTY);

  // Cada apertura es una sesión nueva: vuelve al periodo por defecto y descarta
  // lo que hubiera de la anterior (ajuste de estado durante el render).
  const [session, setSession] = useState(0);
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setSession((n) => n + 1);
      setPeriod(DEFAULT_PERIOD);
    }
  }

  const symbolKey = `${session}:${symbolId}`;
  const pricesKey = `${symbolKey}:${period}`;
  const snapshotKey = `${symbolKey}:${snapshotAttempt}`;

  useEffect(() => {
    if (!isOpen || !symbolId) return;
    const controller = new AbortController();
    getPriceHistory(symbolId, period, controller.signal)
      .then((data) => setPrices({ key: pricesKey, data, failed: false }))
      .catch(() => {
        if (!controller.signal.aborted) setPrices({ key: pricesKey, data: null, failed: true });
      });
    return () => controller.abort();
  }, [isOpen, symbolId, period, pricesKey]);

  useEffect(() => {
    if (!isOpen || !symbolId) return;
    const controller = new AbortController();
    getSymbolSnapshot(symbolId, controller.signal)
      .then((data) => setSnapshot({ key: snapshotKey, data, failed: false }))
      .catch(() => {
        if (!controller.signal.aborted) setSnapshot({ key: snapshotKey, data: null, failed: true });
      });
    return () => controller.abort();
  }, [isOpen, symbolId, snapshotKey]);

  // Precios: mientras llega otro periodo del mismo símbolo se conservan las
  // barras anteriores para la fila de la última barra (el gráfico muestra el
  // spinner); las de otro símbolo o de otra apertura se descartan.
  const pricesLoading = prices.key !== pricesKey;
  const sameSymbol = prices.key !== null && prices.key.startsWith(`${symbolKey}:`);
  const priceData = sameSymbol ? prices.data : null;
  const bars = priceData?.prices ?? [];
  const lastBar = bars.length > 0 ? bars[bars.length - 1] : null;

  const snapshotStatus: SnapshotStatus =
    snapshot.key !== snapshotKey ? 'loading' : snapshot.failed ? 'error' : 'ready';
  const snap = snapshotStatus === 'ready' ? snapshot.data : null;

  // Identidad: gana lo que venga por props; lo que falte sale del snapshot (o,
  // si este falló, de la respuesta de precios). La campana pasa el ticker como
  // nombre: eso no cuenta como nombre.
  const displayName = firstText(name !== ticker ? name : null, snap?.name, priceData?.name);
  const displayExchange = firstText(exchange, snap?.exchange, priceData?.exchange);
  const displaySector = firstText(sector, snap?.sector, priceData?.sector);

  // Precio: el cierre del snapshot; sin snapshot (o sin fila de precio en él),
  // el cierre de la última barra del gráfico.
  const close = snap?.close ?? lastBar?.close ?? null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={ticker}
      size="board"
      bodyClassName="p-4 sm:p-5 bg-[var(--c-bg-soft)] rounded-b-2xl"
      header={
        <SymbolHeader
          ticker={ticker}
          name={displayName}
          exchange={displayExchange}
          sector={displaySector}
          close={close}
          prevClose={snap?.prev_close}
          isLoading={snapshotStatus === 'loading'}
          currency={snap?.currency}
        />
      }
    >
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_468px]">
        <SymbolPriceChart
          period={period}
          onPeriodChange={setPeriod}
          prices={bars}
          isLoading={pricesLoading}
          hasError={!pricesLoading && prices.failed}
          currency={snap?.currency}
        />
        <SymbolKeyTiles
          status={snapshotStatus}
          snapshot={snap}
          onRetry={() => setSnapshotAttempt((n) => n + 1)}
        />
      </div>
      <div className="mt-4 empty:hidden">
        <SymbolIndicatorPanels status={snapshotStatus} snapshot={snap} />
      </div>
    </Modal>
  );
}
