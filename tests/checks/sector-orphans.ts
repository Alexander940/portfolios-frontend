/**
 * Verificación ejecutable del helper de sectores huérfanos (portfolios-backend#377).
 *
 *     npx vite-node tests/checks/sector-orphans.ts
 *
 * Un tilt (`sectorDeltas`) o un tope (`sectorCaps`) sobre un sector que ya no
 * está entre las filas que devuelve `POST /strategies/resolve-universe` no se
 * pinta en la tabla de la capa 2, pero se guarda. El helper puro decide cuáles
 * son huérfanos y cómo limpiarlos; lo que se protege aquí:
 *
 *   - U1: los huérfanos son exactamente los sectores con tilt o tope fuera de
 *     las filas resueltas, en orden alfabético;
 *   - U2: `resolved === null` (cargando, error, sin datos) NUNCA marca nada —
 *     si no, todos los tilts parpadearían como huérfanos mientras carga;
 *   - U3: un universo vacío YA resuelto (`[]`) sí deja huérfano todo;
 *   - U4: `clearSectorOrphans` quita solo las claves huérfanas;
 *   - U5: tilt + tope en el mismo sector → una sola entrada con los dos;
 *   - U6: «Unclassified» resuelto es una fila más, no un huérfano.
 */
import {
  clearSectorOrphans,
  findSectorOrphans,
} from '../../src/features/strategy-builder/sectorOrphans';

let fail = 0;
let pass = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g !== w) {
    console.log(`FAIL ${name}\n  got:  ${g}\n  want: ${w}`);
    fail++;
  } else {
    console.log(`ok   ${name}`);
    pass++;
  }
};

// U1
{
  const deltas = { Energy: 20, Technology: 10 };
  const caps = { Utilities: 15 };
  eq('U1 huérfanos Energy (delta) y Utilities (cap), orden alfabético', findSectorOrphans(['Technology'], deltas, caps), [
    { sector: 'Energy', delta: 20 },
    { sector: 'Utilities', cap: 15 },
  ]);
  eq('U1 no muta las entradas', [deltas, caps], [{ Energy: 20, Technology: 10 }, { Utilities: 15 }]);
}

// U2
eq('U2 resolved=null → []', findSectorOrphans(null, { Energy: 20 }, { Utilities: 15 }), []);
eq(
  'U2 clear con resolved=null no toca nada',
  clearSectorOrphans(null, { Energy: 20 }, { Utilities: 15 }),
  { sectorDeltas: { Energy: 20 }, sectorCaps: { Utilities: 15 } },
);

// U3
eq('U3 resolved=[] → todos huérfanos', findSectorOrphans([], { Technology: 10, Energy: 20 }, { Utilities: 15 }), [
  { sector: 'Energy', delta: 20 },
  { sector: 'Technology', delta: 10 },
  { sector: 'Utilities', cap: 15 },
]);

// U4
{
  const deltas = { Energy: 20, Technology: 10 };
  const caps = { Utilities: 15 };
  eq('U4 clear quita solo los huérfanos', clearSectorOrphans(['Technology'], deltas, caps), {
    sectorDeltas: { Technology: 10 },
    sectorCaps: {},
  });
  eq('U4 clear no muta las entradas', [deltas, caps], [{ Energy: 20, Technology: 10 }, { Utilities: 15 }]);
}

// U5
eq(
  'U5 tilt + tope en el mismo sector → una entrada con ambos',
  findSectorOrphans(['Technology'], { Energy: -10 }, { Energy: 30 }),
  [{ sector: 'Energy', delta: -10, cap: 30 }],
);

// U6
eq(
  'U6 «Unclassified» resuelto no es huérfano',
  findSectorOrphans(['Unclassified', 'Technology'], { Unclassified: 5 }, { Unclassified: 20 }),
  [],
);

console.log(`\n${pass} ok, ${fail} fail`);
if (fail > 0) process.exit(1);
