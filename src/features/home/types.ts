/** Fijados de la home (portfolios-backend#431). */
export type HomePinKind = 'portfolio' | 'tracker';

export interface HomePin {
  pin_id: string;
  kind: HomePinKind;
  /** El portafolio fijado o, en un tracker, el portafolio materializado del tracker. */
  portfolio_id: string | null;
  /** Sólo en un tracker: la estrategia a la que pertenece (el destino del fijado). */
  strategy_id: string | null;
  name: string;
  position: number;
}

export interface HomePinList {
  pins: HomePin[];
  max_pins: number;
}

/** Lo que se envía en el PUT: `id` es el portfolio_id o, en un tracker, el strategy_id. */
export interface HomePinTarget {
  kind: HomePinKind;
  id: string;
}

export function pinTargetId(pin: HomePin): string {
  return (pin.kind === 'portfolio' ? pin.portfolio_id : pin.strategy_id) ?? '';
}

/** Clave estable de un fijado (la que se recuerda en el navegador). */
export function pinKey(target: HomePinTarget): string {
  return `${target.kind}:${target.id}`;
}

export function pinToTarget(pin: HomePin): HomePinTarget {
  return { kind: pin.kind, id: pinTargetId(pin) };
}
