// Sector "orphans" of the Layer-2 table (portfolios-backend#377): a tilt
// (`sectorDeltas`) or cap (`sectorCaps`) on a sector that is NOT among the rows
// `POST /strategies/resolve-universe` returned. The table only renders resolved
// rows, so such a value is invisible yet still saved — the form surfaces it and
// lets the user clear it. Nothing here mutates state on its own: clearing only
// happens when the user asks for it.

export interface SectorOrphan {
  sector: string;
  delta?: number; // % relative tilt, as in `sectorDeltas`
  cap?: number; // max weight in %, as in `sectorCaps`
}

/** Sectors with a tilt or a cap that are not in `resolved`, alphabetically.
 *  `resolved === null` means "no resolution to compare against" (loading,
 *  error, no data yet) and never yields orphans — otherwise every tilt would
 *  flash as orphaned while the universe resolves. An empty `[]` is a resolved,
 *  empty universe: everything with a value is orphaned. */
export function findSectorOrphans(
  resolved: string[] | null,
  deltas: Record<string, number>,
  caps: Record<string, number>,
): SectorOrphan[] {
  if (resolved === null) return [];
  const known = new Set(resolved);
  const bySector = new Map<string, SectorOrphan>();
  const entry = (sector: string) => {
    let o = bySector.get(sector);
    if (!o) {
      o = { sector };
      bySector.set(sector, o);
    }
    return o;
  };
  for (const [sector, delta] of Object.entries(deltas)) {
    if (!known.has(sector)) entry(sector).delta = delta;
  }
  for (const [sector, cap] of Object.entries(caps)) {
    if (!known.has(sector)) entry(sector).cap = cap;
  }
  return [...bySector.values()].sort((a, b) => a.sector.localeCompare(b.sector));
}

/** `sectorDeltas`/`sectorCaps` without the orphaned keys (new objects; the
 *  inputs are not mutated). With `resolved === null` both come back unchanged. */
export function clearSectorOrphans(
  resolved: string[] | null,
  deltas: Record<string, number>,
  caps: Record<string, number>,
): { sectorDeltas: Record<string, number>; sectorCaps: Record<string, number> } {
  if (resolved === null) return { sectorDeltas: { ...deltas }, sectorCaps: { ...caps } };
  const known = new Set(resolved);
  const keep = (rec: Record<string, number>) =>
    Object.fromEntries(Object.entries(rec).filter(([sector]) => known.has(sector)));
  return { sectorDeltas: keep(deltas), sectorCaps: keep(caps) };
}

/** "Energy +20%" / "Utilities cap 15%" / "Energy -10% cap 30%" — the notice text. */
export function formatSectorOrphan(o: SectorOrphan): string {
  const fmt = (n: number) => `${Math.round(n * 100) / 100}`;
  const parts: string[] = [];
  if (o.delta != null) parts.push(`${o.delta > 0 ? '+' : ''}${fmt(o.delta)}%`);
  if (o.cap != null) parts.push(`cap ${fmt(o.cap)}%`);
  return `${o.sector} ${parts.join(' ')}`;
}
