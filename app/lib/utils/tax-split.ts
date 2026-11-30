import { TAX_ITEM_NAME, type TaxStatus } from "../types/tax";
import type { NecessityLevel } from "../types/necessity";
import { splitByWeight } from "./spending-allocation";

interface SplittableItem {
  name: string;
  originalAmountCents: number;
  category?: string | null;
  subcategory?: string | null;
  taxStatus?: TaxStatus;
  unitPriceCents?: number;
  necessityLevel?: NecessityLevel | null;
}

type Pair = [category: string | null, subcategory: string | null];

// Replaces all tax lines with one 税 line per category pair and priority of the taxable goods.
// The shares follow the goods amounts and add up to the current tax total. The app does not use tax rates.
// Each tax line copies the priority of its goods. A null priority means that the goods and their tax inherit the record priority.
// When all taxable goods follow the record pair, the tax lines have no category, so they also follow the record.
export function splitTaxLines<T extends SplittableItem>(items: T[], record: { category?: string; subcategory?: string }): T[] {
  const taxLines = items.filter((item) => item.taxStatus === "tax");
  const total = taxLines.reduce((sum, item) => sum + item.originalAmountCents, 0);
  if (!taxLines.length || total <= 0) return items;
  const template = taxLines[0];
  const recordPair: Pair = [record.category || null, record.subcategory || null];
  const groups = new Map<string, { pair: Pair; level: NecessityLevel | null; weight: number }>();
  for (const item of items) {
    if (item.taxStatus === "tax" || item.taxStatus === "exempt" || item.originalAmountCents <= 0) continue;
    const pair: Pair = item.category ? [item.category, item.subcategory || null] : recordPair;
    const level = item.necessityLevel ?? null;
    const key = JSON.stringify([...pair, level]);
    const group = groups.get(key) ?? groups.set(key, { pair, level, weight: 0 }).get(key)!;
    group.weight += item.originalAmountCents;
  }
  const targets = groups.size ? [...groups.values()] : [{ pair: recordPair, level: template.necessityLevel ?? null, weight: 1 }];
  const followsRecord = targets.every(({ pair }) => pair[0] === recordPair[0] && pair[1] === recordPair[1]);
  const shares = splitByWeight(total, targets.map((target) => target.weight));
  const split = targets.map(({ pair, level }, index): T => ({ ...template, name: TAX_ITEM_NAME,
    originalAmountCents: shares[index], unitPriceCents: shares[index], necessityLevel: level,
    category: followsRecord ? null : pair[0], subcategory: followsRecord ? null : pair[1] }))
    .filter((line) => line.originalAmountCents > 0);
  const goods = items.filter((item) => item.taxStatus !== "tax");
  // No tax line comes before the first one, so its index is also its position among the goods.
  const at = items.indexOf(template);
  return [...goods.slice(0, at), ...split, ...goods.slice(at)];
}
