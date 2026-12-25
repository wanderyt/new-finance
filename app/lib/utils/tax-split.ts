import { isTipItem, TAX_ITEM_NAME, type TaxStatus } from "../types/tax";
import type { NecessityFields, NecessityLevel } from "../types/necessity";
import { effectiveNecessity, highestNecessity } from "./necessity";
import { splitByWeight } from "./spending-allocation";

interface SplittableItem extends NecessityFields {
  name: string;
  originalAmountCents: number;
  category?: string | null;
  subcategory?: string | null;
  taxStatus?: TaxStatus;
  unitPriceCents?: number;
}

interface TaxSplitRecord {
  category?: string;
  subcategory?: string;
  necessityLevel?: NecessityLevel;
}

type Pair = [category: string | null, subcategory: string | null];

function itemPair(item: SplittableItem, recordPair: Pair): Pair {
  return item.category ? [item.category, item.subcategory || null] : recordPair;
}

export function resplitTaxLines<T extends SplittableItem>(
  items: T[],
  record: TaxSplitRecord & { necessityLevel: NecessityLevel },
): T[] {
  if (!items.some((item) => item.taxStatus === "tax")) return items;

  const recordPair: Pair = [record.category || null, record.subcategory || null];
  const priorities = new Map<string, NecessityLevel[]>();
  const keys = items.map((item) => {
    if (item.taxStatus === "tax" || item.originalAmountCents <= 0 || !item.name.trim() || isTipItem(item.name)) {
      return null;
    }
    const pair = itemPair(item, recordPair);
    if (!pair[0]) return null;
    const key = JSON.stringify(pair);
    const levels = priorities.get(key) ?? [];
    levels.push(effectiveNecessity(item, record.necessityLevel));
    priorities.set(key, levels);
    return key;
  });
  const highestByPair = new Map([...priorities].map(([key, levels]) => [key, highestNecessity(levels)]));
  const aligned = items.map((item, index) => {
    const key = keys[index];
    const level = key === null ? undefined : highestByPair.get(key);
    if (!level || level === effectiveNecessity(item, record.necessityLevel)) return item;
    return { ...item, necessityLevel: level, necessityReason: null };
  });
  return splitTaxLines(aligned, record);
}

// Replaces all tax lines with one 税 line per category pair and priority of the taxable goods.
// The shares follow the goods amounts and add up to the current tax total. The app does not use tax rates.
// Each tax line copies the priority of its goods. A null priority means that the goods and their tax inherit the record priority.
// When all taxable goods follow the record pair, the tax lines have no category, so they also follow the record.
export function splitTaxLines<T extends SplittableItem>(items: T[], record: TaxSplitRecord): T[] {
  const taxLines = items.filter((item) => item.taxStatus === "tax");
  const total = taxLines.reduce((sum, item) => sum + item.originalAmountCents, 0);
  if (!taxLines.length || total <= 0) return items;
  const template = taxLines[0];
  const recordPair: Pair = [record.category || null, record.subcategory || null];
  const groups = new Map<string, { pair: Pair; level: NecessityLevel | null; weight: number }>();
  for (const item of items) {
    if (item.taxStatus === "tax" || item.taxStatus === "exempt" || item.originalAmountCents <= 0) continue;
    const pair = itemPair(item, recordPair);
    const level = item.necessityLevel ?? null;
    const key = JSON.stringify([...pair, level ?? record.necessityLevel ?? null]);
    const group = groups.get(key) ?? groups.set(key, { pair, level, weight: 0 }).get(key)!;
    group.level ??= level;
    group.weight += item.originalAmountCents;
  }
  const targets = groups.size ? [...groups.values()] : [{ pair: recordPair, level: template.necessityLevel ?? null, weight: 1 }];
  const followsRecord = targets.every(({ pair }) => pair[0] === recordPair[0] && pair[1] === recordPair[1]);
  const shares = splitByWeight(total, targets.map((target) => target.weight));
  const split = targets.map(({ pair, level }, index): T => ({ ...template, name: TAX_ITEM_NAME,
    ...(template.necessityReason && (level ?? record.necessityLevel) !== (template.necessityLevel ?? record.necessityLevel)
      ? { necessityReason: null } : {}),
    originalAmountCents: shares[index], unitPriceCents: shares[index], necessityLevel: level,
    category: followsRecord ? null : pair[0], subcategory: followsRecord ? null : pair[1] }))
    .filter((line) => line.originalAmountCents > 0);
  const goods = items.filter((item) => item.taxStatus !== "tax");
  // No tax line comes before the first one, so its index is also its position among the goods.
  const at = items.indexOf(template);
  return [...goods.slice(0, at), ...split, ...goods.slice(at)];
}
