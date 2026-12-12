// Лаки дио слике тијела (без 3Д библиотеке): партије на слици и нијанса сиве.
// Издвојено да мјесечни извјештај не учитава three.js док слика није потребна.
import { MUSCLE_GROUPS } from '../data/muscle-groups.js';

export const FIG_CATS = MUSCLE_GROUPS;

/** Нијанса сиве за напредак у %: нема података = врло свијетло, пад = свијетло, раст = тамније. */
export function shadeFor(pct, max) {
  if (pct === null || pct === undefined) return '#ececec';
  if (pct <= 0.5) return '#d6d6d6';
  const t = Math.min(1, pct / Math.max(1, max));
  const v = Math.round(200 - t * 110); // 200 → 90
  return `rgb(${v},${v},${v})`;
}
