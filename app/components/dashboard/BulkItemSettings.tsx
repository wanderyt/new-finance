"use client";

import { useState } from "react";
import { NECESSITY_LABELS, NECESSITY_LEVELS, type NecessityLevel } from "../../lib/types/necessity";
import { applyItemClassification } from "../../lib/utils/item-classification";
import Button from "../ui-kit/Button";
import Dropdown from "../ui-kit/Dropdown";
import type { ItemCategoryOptions, LineItem } from "./LineItemEditor";

interface BulkItemSettingsProps extends ItemCategoryOptions {
  items: LineItem[];
  persons: Array<{ personId: number; name: string }>;
  defaultNecessityLevel: NecessityLevel;
  showNecessity: boolean;
  onApply: (items: LineItem[]) => void;
}

const priorityOptions = [
  { value: "", label: "不更改优先级" },
  ...NECESSITY_LEVELS.map((value) => ({ value, label: NECESSITY_LABELS[value] })),
];

function optionsFor(values: string[]) {
  return [...new Set(values.filter(Boolean))].map((value) => ({ value, label: value }));
}

export default function BulkItemSettings({
  items,
  persons,
  categoryPairs = [],
  recordCategory,
  recordSubcategory,
  defaultNecessityLevel,
  showNecessity,
  onApply,
}: BulkItemSettingsProps) {
  const [category, setCategory] = useState("");
  const [subcategory, setSubcategory] = useState("");
  const [priority, setPriority] = useState<NecessityLevel | "">("");
  const [appliedCount, setAppliedCount] = useState(0);

  const categories = optionsFor([...categoryPairs.map((pair) => pair.category), recordCategory || ""]);
  const subcategories = optionsFor([
    ...categoryPairs.filter((pair) => pair.category === category).map((pair) => pair.subcategory),
    category === recordCategory ? recordSubcategory || "" : "",
  ]);

  const handleApply = () => {
    const selection = {
      pair: category ? { category, subcategory: subcategory || null } : undefined,
      necessityLevel: showNecessity && priority ? priority : undefined,
    };
    onApply(applyItemClassification(items, selection, {
      category: recordCategory,
      subcategory: recordSubcategory,
      necessityLevel: defaultNecessityLevel,
    }, persons));
    setAppliedCount(items.length);
    setCategory("");
    setSubcategory("");
    setPriority("");
  };

  if (!items.length || (!categories.length && !showNecessity)) return null;

  return (
    <details className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900">
      <summary className="cursor-pointer text-sm font-medium text-zinc-900 dark:text-zinc-50">批量设置明细</summary>
      <div className="mt-3 space-y-2">
        <div className={`grid gap-2 ${showNecessity ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2"}`}>
          <div role="group" aria-label="批量分类">
            <Dropdown
              value={category}
              options={[{ value: "", label: "不更改分类" }, ...categories]}
              disabled={!categories.length}
              onChange={(value) => {
                if (value === category) return;
                setCategory(value);
                setSubcategory(value && value === recordCategory ? recordSubcategory || "" : "");
                setAppliedCount(0);
              }}
            />
          </div>
          <div role="group" aria-label="批量子分类">
            <Dropdown
              value={subcategory}
              options={category ? [{ value: "", label: "无子分类" }, ...subcategories] : []}
              placeholder="子分类"
              disabled={!category}
              onChange={(value) => {
                setSubcategory(value);
                setAppliedCount(0);
              }}
            />
          </div>
          {showNecessity && (
            <div role="group" aria-label="批量优先级">
              <Dropdown
                value={priority}
                options={priorityOptions}
                onChange={(value) => {
                  setPriority(value as NecessityLevel | "");
                  setAppliedCount(0);
                }}
              />
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" size="sm" disabled={!category && !(showNecessity && priority)} onClick={handleApply}>
            应用到全部明细
          </Button>
          <p role="status" className="text-xs text-zinc-600 dark:text-zinc-400">
            {appliedCount > 0 && `已应用到 ${appliedCount} 项明细`}
          </p>
        </div>
      </div>
    </details>
  );
}
