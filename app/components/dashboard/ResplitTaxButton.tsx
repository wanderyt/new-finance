"use client";

import type { NecessityLevel } from "../../lib/types/necessity";
import { resplitTaxLines } from "../../lib/utils/tax-split";
import Button from "../ui-kit/Button";
import type { LineItem } from "./LineItemEditor";

interface ResplitTaxButtonProps {
  items: LineItem[];
  record: { category?: string; subcategory?: string; necessityLevel: NecessityLevel };
  onSplit: (items: LineItem[]) => void;
}

export default function ResplitTaxButton({ items, record, onSplit }: ResplitTaxButtonProps) {
  if (!items.some((item) => item.taxStatus === "tax")) return null;
  return (
    <Button type="button" variant="secondary" size="sm" className="shrink-0" title="统一同一分类及子分类的优先级，再按计税商品重新分摊税额"
      onClick={() => onSplit(resplitTaxLines(items, record))}>
      重新分摊税额
    </Button>
  );
}
