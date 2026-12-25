"use client";

import type { NecessityLevel } from "../../lib/types/necessity";
import { useState } from "react";
import Dialog from "../ui-kit/Dialog";
import Button from "../ui-kit/Button";
import BulkItemSettings from "./BulkItemSettings";
import LineItemEditor, { type ItemCategoryOptions, type LineItem } from "./LineItemEditor";
import ResplitTaxButton from "./ResplitTaxButton";

interface LineItemsDialogProps extends ItemCategoryOptions {
  isOpen: boolean;
  lineItems: LineItem[];
  onConfirm: (lineItems: LineItem[]) => void;
  onCancel: () => void;
  persons?: Array<{ personId: number; name: string; isDefault?: boolean }>;
  brandOptions?: Array<{ value: string; label: string }>;
  defaultNecessityLevel?: NecessityLevel;
  showNecessity?: boolean;
}

const LineItemsDialog = ({
  isOpen,
  lineItems: initialLineItems,
  onConfirm,
  onCancel,
  persons = [],
  brandOptions = [],
  defaultNecessityLevel = "essential",
  showNecessity = true,
  categoryPairs,
  recordCategory,
  recordSubcategory,
}: LineItemsDialogProps) => {
  const [lineItems, setLineItems] = useState<LineItem[]>(initialLineItems);

  const handleLineItemChange = (index: number, item: LineItem) => {
    const updated = [...lineItems];
    updated[index] = item;
    setLineItems(updated);
  };

  const handleLineItemRemove = (index: number) => {
    setLineItems(lineItems.filter((_, i) => i !== index));
  };

  const handleAddLineItem = () => {
    // Find the default person
    const defaultPerson = persons.find((p) => p.isDefault);

    setLineItems([
      ...lineItems,
      {
        name: "",
        originalAmountCents: 0,
        personId: defaultPerson?.personId,
      },
    ]);
  };

  const handleConfirm = () => {
    // Filter out empty line items
    const validItems = lineItems.filter(
      (item) => item.name.trim() && item.originalAmountCents > 0
    );
    onConfirm(validItems);
  };

  const totalAmount = lineItems.reduce(
    (sum, item) => sum + item.originalAmountCents,
    0
  );

  return (
    <Dialog isOpen={isOpen} onClose={onCancel}>
      <div className="space-y-3">
        <BulkItemSettings
          items={lineItems}
          persons={persons}
          categoryPairs={categoryPairs}
          recordCategory={recordCategory}
          recordSubcategory={recordSubcategory}
          defaultNecessityLevel={defaultNecessityLevel}
          showNecessity={showNecessity}
          onApply={setLineItems}
        />
        {/* Line Items */}
        <div className="space-y-2">
          {lineItems.map((item, index) => (
            <LineItemEditor
              key={index}
              item={item}
              index={index}
              onChange={handleLineItemChange}
              onRemove={handleLineItemRemove}
              persons={persons}
              brandOptions={brandOptions}
              defaultNecessityLevel={defaultNecessityLevel}
              showNecessity={showNecessity}
              categoryPairs={categoryPairs}
              recordCategory={recordCategory}
              recordSubcategory={recordSubcategory}
            />
          ))}
        </div>

        {/* Add Item and tax split buttons */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleAddLineItem}
            className="flex-1 py-2 border-2 border-dashed border-zinc-300 dark:border-zinc-600 rounded-lg text-sm text-zinc-600 dark:text-zinc-400 hover:border-zinc-400 dark:hover:border-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 transition-colors"
          >
            + Add Line Item
          </button>
          {showNecessity && <ResplitTaxButton items={lineItems} onSplit={setLineItems}
            record={{ category: recordCategory, subcategory: recordSubcategory, necessityLevel: defaultNecessityLevel }} />}
        </div>

        {/* Total */}
        {lineItems.length > 0 && (
          <div className="pt-3 border-t border-zinc-200 dark:border-zinc-700">
            <div className="flex justify-between items-center text-sm font-medium">
              <span className="text-zinc-700 dark:text-zinc-300">Total:</span>
              <span className="text-zinc-900 dark:text-zinc-50">
                ${(totalAmount / 100).toFixed(2)}
              </span>
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex gap-3 pt-4 border-t border-zinc-200 dark:border-zinc-700">
          <Button
            type="button"
            variant="secondary"
            onClick={onCancel}
            fullWidth
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={handleConfirm}
            fullWidth
          >
            Confirm ({lineItems.length} {lineItems.length === 1 ? "item" : "items"})
          </Button>
        </div>
      </div>
    </Dialog>
  );
};

export default LineItemsDialog;
