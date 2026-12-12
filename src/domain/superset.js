// Суперсерије и кружни тренинг; деload (лакша) седмица.
//
// Суперсерија: двије вјежбе једна за другом без паузе (A1 → A2), па пауза.
// Кружни тренинг: три или више вјежби у кругу (A1 → A2 → A3 …), па пауза.
// Чува се само ознака `linkNext: 1` на вјежби која је везана са СЉЕДЕЋОМ; групе се изводе
// из редослиједа, па помјерање или брисање вјежбе не оставља покварене групе.

/**
 * За листу вјежби (у редослиједу) враћа за сваку вјежбу: null или
 * { letter: 'A', pos: 1, size: 2, kind: 'superset' | 'circuit', last: bool }
 */
export function supersetGroups(items) {
  const out = items.map(() => null);
  let letter = 0, i = 0;
  while (i < items.length) {
    let j = i;
    while (j < items.length - 1 && items[j].linkNext) j++;
    if (j > i) {
      const size = j - i + 1, L = String.fromCharCode(65 + (letter++ % 26));
      for (let k = i; k <= j; k++) out[k] = { letter: L, pos: k - i + 1, size, kind: size === 2 ? 'superset' : 'circuit', last: k === j };
    }
    i = j + 1;
  }
  return out;
}

export const groupLabel = (g) => (g ? `${g.kind === 'superset' ? 'Суперсерија' : 'Кружни'} ${g.letter}${g.pos}` : '');

/* ---------------- деload ---------------- */
export const DELOAD = { sets: 0.5, kg: 0.9, time: 0.75 };
const roundKg = (kg) => Math.max(0, Math.round(kg / 1.25) * 1.25);

/**
 * Деload копија ставки програма: око половине серија (најмање 1), килажа ~90 % (заокружено на 1,25 кг),
 * вријеме ~75 %; понављања, темпо и пауза остају. Кардио (интервали) се скраћује по трајању, без брисања интервала.
 */
export function deloadItems(items, isCardio = () => false) {
  return items.map((it) => {
    const cardio = isCardio(it.exerciseId);
    const keep = cardio ? it.sets.length : Math.max(1, Math.ceil(it.sets.length * DELOAD.sets));
    const sets = it.sets.slice(0, keep).map((s) => ({
      ...s,
      weightKg: s.weightKg > 0 ? roundKg(s.weightKg * DELOAD.kg) : s.weightKg ?? null,
      durationSec: s.durationSec > 0 ? Math.round((s.durationSec * DELOAD.time) / 5) * 5 : s.durationSec ?? null,
    }));
    const { id: _id, ...rest } = it; // нова ставка добија нови id при чувању
    return { ...rest, sets };
  });
}

export const DELOAD_NOTE = 'Седмица растерећења (deload): око половине серија, килажа ~90 %, без отказа (RPE 6–7). Тијело се опоравља, а снага остаје — послије ове седмице наставља се нови циклус.';
