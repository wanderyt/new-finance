import type { NecessityFields, NecessityLevel } from "../types/necessity";
import { personIdForItemCategory } from "./children";
import { effectiveNecessity } from "./necessity";

interface ItemCategoryFields {
  category?: string | null;
  subcategory?: string | null;
  personId?: number;
}

interface CategorySelection {
  category: string;
  subcategory: string | null;
}

interface RecordCategory {
  category?: string;
  subcategory?: string;
}

type Person = { personId: number; name: string };

export function itemCategoryFields(
  item: ItemCategoryFields,
  selection: CategorySelection,
  record: RecordCategory,
  persons: Person[],
): ItemCategoryFields {
  const { category, subcategory } = selection;
  const followsRecord = category === record.category && subcategory === (record.subcategory || null);
  const currentCategory = item.category || record.category;
  const personId = category === currentCategory ? item.personId : personIdForItemCategory(category, persons) ?? item.personId;

  return {
    category: followsRecord ? null : category,
    subcategory: followsRecord ? null : subcategory,
    personId,
  };
}

export function applyItemClassification<T extends ItemCategoryFields & NecessityFields>(
  items: T[],
  selection: { pair?: CategorySelection; necessityLevel?: NecessityLevel },
  record: RecordCategory & { necessityLevel: NecessityLevel },
  persons: Person[],
): T[] {
  const { pair, necessityLevel } = selection;
  return items.map((item) => ({
    ...item,
    ...(pair && itemCategoryFields(item, pair, record, persons)),
    ...(necessityLevel && {
      necessityLevel,
      necessityReason: effectiveNecessity(item, record.necessityLevel) === necessityLevel ? item.necessityReason : null,
    }),
  }));
}
