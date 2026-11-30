"use client";

import type { ReceiptAnalysisResult } from "../../lib/types/receipt";
import { useState, FormEvent, useEffect } from "react";
import { NECESSITY_LEVELS, NECESSITY_LABELS, type NecessityLevel } from "../../lib/types/necessity";
import { highestNecessity } from "../../lib/utils/necessity";
import Button from "../ui-kit/Button";
import SearchableSelect from "../ui-kit/SearchableSelect";
import Dropdown from "../ui-kit/Dropdown";
import CalculatorInput from "../ui-kit/CalculatorInput";
import TagInput from "./TagInput";
import ReceiptUpload from "./ReceiptUpload";
import { LineItem } from "./LineItemEditor";
import ReceiptAnalysisDialog from "./ReceiptAnalysisDialog";
import LineItemsDialog from "./LineItemsDialog";
import HistoricalDataSheet from "./HistoricalDataSheet";
import ReceiptViewer from "./ReceiptViewer";
import ProductPhotos from "./ProductPhotos";
import {
  CreateFinRequest,
  UpdateFinRequest,
  FinData,
  HistoricalDataItem,
  ReceiptData,
  FinPhotoData,
} from "@/app/lib/types/api";

interface FinEditorFormProps {
  type: "expense" | "income";
  existingFin?: FinData;
  onSubmit: (data: CreateFinRequest | UpdateFinRequest | FormData, saveAndCreateAnother?: boolean) => Promise<void>;
  onCancel: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  onDelete?: () => Promise<void>;
  isSubmitting?: boolean;
  onReceiptUpdate?: (finId: string) => Promise<void>;
  preservedFormData?: { date: string; city: string } | null;
}

const FinEditorForm = ({
  type,
  existingFin,
  onSubmit,
  onCancel,
  onDirtyChange,
  onDelete,
  isSubmitting = false,
  onReceiptUpdate,
  preservedFormData,
}: FinEditorFormProps) => {
  // Helper function to convert UTC date to local datetime-local format
  const toLocalDatetimeString = (utcDate: string | Date) => {
    const date = new Date(utcDate);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    const hours = String(date.getHours()).padStart(2, "0");
    const minutes = String(date.getMinutes()).padStart(2, "0");
    return `${year}-${month}-${day}T${hours}:${minutes}`;
  };

  // Form state
  // For scheduled transactions, use scheduledOn; otherwise use date
  // If preservedFormData exists, use it for date and city
  const [date, setDate] = useState(
    preservedFormData?.date ||
    (existingFin
      ? toLocalDatetimeString(existingFin.isScheduled && existingFin.scheduledOn ? existingFin.scheduledOn : existingFin.date)
      : toLocalDatetimeString(new Date()))
  );
  const isScheduledTransaction = Boolean(existingFin?.isScheduled && existingFin?.scheduleRuleId);
  const [merchant, setMerchant] = useState(existingFin?.merchant || "");
  const [amount, setAmount] = useState(
    existingFin ? (existingFin.originalAmountCents / 100).toFixed(2) : ""
  );
  const [currency, setCurrency] = useState<"CAD" | "USD" | "CNY">(
    (existingFin?.originalCurrency as "CAD" | "USD" | "CNY") || "CAD"
  );
  const [category, setCategory] = useState(existingFin?.category || "");
  const [subcategory, setSubcategory] = useState(
    existingFin?.subcategory || ""
  );
  const [place, setPlace] = useState(existingFin?.place || "");
  const [city, setCity] = useState(preservedFormData?.city || existingFin?.city || "");
  const [tags, setTags] = useState<string[]>([]);
  const [isScheduled, setIsScheduled] = useState(
    existingFin?.isScheduled || false
  );
  const [frequency, setFrequency] = useState<
    "daily" | "weekly" | "biweekly" | "monthly" | "annually"
  >("monthly");
  const [details, setDetails] = useState(existingFin?.details || "");
  const [lineItems, setLineItems] = useState<LineItem[]>([]);
  const [itemsChanged, setItemsChanged] = useState(false);
  const [necessityLevel, setNecessityLevel] = useState<NecessityLevel>(existingFin?.necessityLevel ?? "essential");
  const [savedPhotos, setSavedPhotos] = useState<FinPhotoData[]>(existingFin?.photos || []);
  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  const [removedPhotoIds, setRemovedPhotoIds] = useState<number[]>([]);
  const [isLoadingPhotos, setIsLoadingPhotos] = useState(Boolean(existingFin));
  const [photoLoadError, setPhotoLoadError] = useState(false);
  const [photoLoadAttempt, setPhotoLoadAttempt] = useState(0);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [isAnalyzingReceipt, setIsAnalyzingReceipt] = useState(false);
  const [categories, setCategories] = useState<
    Array<{ category: string; subcategory: string; appliesTo: string }>
  >([]);

  // Receipt analysis state
  const [showAnalysisDialog, setShowAnalysisDialog] = useState(false);
  const [analysisResult, setAnalysisResult] =
    useState<ReceiptAnalysisResult | null>(null);

  // Receipt viewer state
  const [showReceiptViewer, setShowReceiptViewer] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<ReceiptData | null>(null);

  // Line items dialog state
  const [showLineItemsDialog, setShowLineItemsDialog] = useState(false);
  const [lineItemsDialogKey, setLineItemsDialogKey] = useState(0);

  // Historical data sheet state
  const [showHistoricalDataSheet, setShowHistoricalDataSheet] = useState(false);
  const [selectedMerchantForHistory, setSelectedMerchantForHistory] = useState("");

  // Autocomplete data
  const [merchantOptions, setMerchantOptions] = useState<
    Array<{ value: string; label: string }>
  >([]);
  const [placeOptions, setPlaceOptions] = useState<
    Array<{ value: string; label: string }>
  >([]);
  const [cityOptions, setCityOptions] = useState<
    Array<{ value: string; label: string }>
  >([]);
  const [brandOptions, setBrandOptions] = useState<
    Array<{ value: string; label: string }>
  >([]);
  const [persons, setPersons] = useState<
    Array<{ personId: number; name: string; isDefault?: boolean }>
  >([]);

  // Fetch categories, autocomplete data, and persons on mount
  useEffect(() => {
    // Fetch categories
    fetch("/api/categories")
      .then((res) => res.json())
      .then((data) => setCategories(data.categories || []))
      .catch(console.error);

    // Fetch autocomplete data
    fetch("/api/fin/autocomplete")
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setMerchantOptions(
            data.data.merchants.map((m: string) => ({ value: m, label: m }))
          );
          setPlaceOptions(
            data.data.places.map((p: string) => ({ value: p, label: p }))
          );
          // Pin common cities at the top
          const pinnedCities = ["Waterloo", "Kitchener", "Toronto"];
          const otherCities = data.data.cities.filter(
            (c: string) => !pinnedCities.includes(c)
          );
          setCityOptions([
            ...pinnedCities.map((c) => ({ value: c, label: c })),
            ...otherCities.map((c: string) => ({ value: c, label: c })),
          ]);
          setBrandOptions(
            (data.data.brands || []).map((brand: string) => ({
              value: brand,
              label: brand,
            }))
          );
        }
      })
      .catch(console.error);

    // Fetch persons
    fetch("/api/persons")
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setPersons(data.persons);
        }
      })
      .catch(console.error);
  }, []);

  // Load photo metadata before users change the gallery.
  useEffect(() => {
    if (!existingFin?.finId) return;
    let cancelled = false;
    fetch(`/api/fin/${existingFin.finId}`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Failed to load the record");
        return response.json();
      })
      .then((data) => {
        if (cancelled) return;
        if (!data.success) throw new Error("Failed to load the record");
        setLineItems((data.data.items || []) as LineItem[]);
        setSavedPhotos(data.data.photos || []);
        setPhotoLoadError(false);
      })
      .catch(() => { if (!cancelled) setPhotoLoadError(true); })
      .finally(() => { if (!cancelled) setIsLoadingPhotos(false); });
    return () => { cancelled = true; };
  }, [existingFin?.finId, photoLoadAttempt]);

  // Sync form state when existingFin changes (e.g., after receipt update)
  useEffect(() => {
    if (existingFin) {
      setDate(
        toLocalDatetimeString(
          existingFin.isScheduled && existingFin.scheduledOn
            ? existingFin.scheduledOn
            : existingFin.date
        )
      );
      setMerchant(existingFin.merchant || "");
      setPlace(existingFin.place || "");
      setCity(existingFin.city || "");
      setAmount(
        existingFin.originalAmountCents
          ? (existingFin.originalAmountCents / 100).toFixed(2)
          : ""
      );
      setCurrency((existingFin.originalCurrency as "CAD" | "USD" | "CNY") || "CAD");
      setNecessityLevel(existingFin.necessityLevel ?? "essential");
      setCategory(existingFin.category || "");
      setSubcategory(existingFin.subcategory || "");
      setDetails(existingFin.details || "");
      setIsScheduled(existingFin.isScheduled || false);
    }
  }, [existingFin]);

  // Form validation
  const isValid = () => {
    if (!date) return false;
    if (!amount || parseFloat(amount) <= 0) return false;
    if (!currency) return false;
    if (!city || city.trim() === "") return false;
    if (!merchant || merchant.trim() === "") return false;
    return true;
  };

  // Handle form submission
  const handleSubmit = async (e: FormEvent, saveAndCreateAnother = false) => {
    e.preventDefault();

    if (isSubmitting || isLoadingPhotos || photoLoadError) return;

    if (!isValid()) {
      alert("Please fill in all required fields");
      return;
    }

    const amountCents = Math.round(parseFloat(amount) * 100);

    if (existingFin) {
      const updateData: UpdateFinRequest = {
        finId: existingFin.finId,
        removedPhotoIds,
        type,
        date: new Date(date).toISOString(),
        merchant: merchant || undefined,
        place: place || undefined,
        city: city || undefined,
        category: category || undefined,
        subcategory: subcategory || undefined,
        details: details || undefined,
        originalCurrency: currency,
        originalAmountCents: amountCents,
        lineItems: itemsChanged ? lineItems : undefined,
        necessityLevel: necessityLevel !== existingFin.necessityLevel ? necessityLevel : undefined,
      };

      if (photoFiles.length > 0) {
        const formData = new FormData();
        formData.append("data", JSON.stringify(updateData));
        photoFiles.forEach((file) => formData.append("photos", file));
        await onSubmit(formData, saveAndCreateAnother);
      } else {
        await onSubmit(updateData, saveAndCreateAnother);
      }
    } else {
      // Build FormData to include receipt file
      const formData = new FormData();

      const createData: CreateFinRequest = {
        type,
        date: new Date(date).toISOString(),
        merchant: merchant || undefined,
        place: place || undefined,
        city: city || undefined,
        category: category || undefined,
        subcategory: subcategory || undefined,
        details: details || undefined,
        originalCurrency: currency,
        originalAmountCents: amountCents,
        isScheduled,
        frequency: isScheduled ? frequency : undefined,
        lineItems: lineItems.length > 0 ? lineItems : undefined,
        necessityLevel,
      };

      // Append data as JSON string
      formData.append("data", JSON.stringify(createData));

      photoFiles.forEach((file) => formData.append("photos", file));

      // Append receipt file if present
      if (receiptFile) {
        formData.append("receipt", receiptFile);
      }

      await onSubmit(formData, saveAndCreateAnother);
    }
  };

  // Handler for "save and create another" button
  const handleSaveAndCreateAnother = async (e: FormEvent) => {
    await handleSubmit(e, true);
  };

  // Handle receipt upload
  const handleReceiptUpload = async (file: File) => {
    setReceiptFile(file);
    setIsAnalyzingReceipt(true);

    try {
      const formData = new FormData();
      formData.append("receipt", file);

      const response = await fetch("/api/receipts/analyze", {
        method: "POST",
        body: formData,
      });

      if (response.ok) {
        const result = await response.json();

        // Store analysis result and show dialog
        setAnalysisResult(result);
        setShowAnalysisDialog(true);

        // Auto-populate form fields if detected
        if (result.merchant) {
          setMerchant(result.merchant);
          // Default the record's place to the store name when the user hasn't set one
          setPlace((prev) => prev || result.merchant);
        }
        if (result.city) setCity(result.city);
        if (result.date) {
          // Gemini returns naive ISO datetime (no timezone) representing local time
          // Use the string directly, slicing to YYYY-MM-DDTHH:mm for datetime-local input
          // Avoid new Date() parsing which treats naive ISO strings as UTC
          setDate(result.date.slice(0, 16));
        }
        if (result.detectedCurrency) {
          setCurrency(result.detectedCurrency as "CAD" | "USD" | "CNY");
        }
        if (result.totalAmount) {
          setAmount((result.totalAmount / 100).toFixed(2));
        }
        // Auto-populate category and subcategory if suggested
        if (result.suggestedCategory) {
          setCategory(result.suggestedCategory);
        }
        if (result.suggestedSubcategory) {
          setSubcategory(result.suggestedSubcategory);
        }
      } else {
        const error = await response.json();
        alert(error.error || "Failed to analyze receipt. Please try again.");
      }
    } catch (error) {
      console.error("Failed to analyze receipt:", error);
      alert("Failed to analyze receipt. Please try again.");
    } finally {
      setIsAnalyzingReceipt(false);
    }
  };

  // Handle merchant selection from dropdown
  const handleMerchantSelected = (selectedMerchant: string) => {
    // Don't set merchant immediately - wait for user confirmation
    // Only store the selected merchant for historical data lookup
    if (selectedMerchant?.trim()) {
      setSelectedMerchantForHistory(selectedMerchant);
      setShowHistoricalDataSheet(true);
    }
  };

  // Handle historical data confirmation
  const handleHistoricalDataConfirm = (selections: HistoricalDataItem[]) => {
    // Set the merchant when user confirms the autopopulate
    setMerchant(selectedMerchantForHistory);

    // Apply selected historical data to form fields
    selections.forEach((item) => {
      if (item.type === "category") {
        setCategory(item.category || "");
        setSubcategory(item.subcategory || "");
      } else if (item.type === "location") {
        setPlace(item.place || "");
        setCity(item.city || "");
      } else if (item.type === "detail") {
        setDetails(item.detail || "");
      }
    });

    setShowHistoricalDataSheet(false);
  };

  // Handle historical data cancellation
  const handleHistoricalDataCancel = () => {
    // Set the merchant even when user cancels - they selected it from the dropdown
    setMerchant(selectedMerchantForHistory);
    setShowHistoricalDataSheet(false);
  };

  // Handle receipt click - open viewer
  const handleReceiptClick = (receipt: ReceiptData) => {
    setSelectedReceipt(receipt);
    setShowReceiptViewer(true);
  };

  // Handle receipt re-upload
  const handleReceiptReupload = async (receiptId: number, file: File) => {
    if (!existingFin) return;

    try {
      // Create FormData with new image
      const formData = new FormData();
      formData.append("receipt", file);

      // Upload new receipt (this will replace the old one)
      const response = await fetch(`/api/receipts/${receiptId}/replace`, {
        method: "PUT",
        body: formData,
      });

      if (!response.ok) {
        throw new Error("Failed to reupload receipt");
      }

      // Notify parent to refresh the fin data
      if (onReceiptUpdate) {
        await onReceiptUpdate(existingFin.finId);
      }
    } catch (error) {
      console.error("Failed to reupload receipt:", error);
      throw error;
    }
  };

  // Filter categories by type
  const filteredCategories = categories.filter(
    (cat) => cat.appliesTo === type || cat.appliesTo === "both"
  );

  const uniqueCategories = Array.from(
    new Set(filteredCategories.map((cat) => cat.category))
  ).sort();

  const subcategories = filteredCategories
    .filter((cat) => cat.category === category)
    .map((cat) => cat.subcategory)
    .sort();

  const categoryOptions = [
    { value: "", label: "分类" },
    ...uniqueCategories.map((cat) => ({ value: cat, label: cat })),
  ];

  const subcategoryOptions = [
    { value: "", label: "子分类" },
    ...subcategories.map((sub) => ({ value: sub, label: sub })),
  ];

  const frequencyOptions = [
    { value: "", label: "一次" },
    { value: "daily", label: "每日" },
    { value: "weekly", label: "每周" },
    { value: "biweekly", label: "双周" },
    { value: "monthly", label: "每月" },
    { value: "annually", label: "每年" },
  ];

  return (
    <form onSubmit={handleSubmit} onChangeCapture={() => onDirtyChange?.(true)} className="space-y-3">
      {/* Date and Scheduled */}
      <div className="flex gap-2">
        <div className="flex-1 relative min-w-0">
          <svg
            className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-zinc-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
            />
          </svg>
          <input
            type="datetime-local"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
            disabled={isScheduledTransaction}
            className={`w-full pl-10 pr-3 py-1.5 text-[10px] sm:text-xs rounded-lg border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:focus:ring-blue-400 focus:border-transparent transition-all ${
              isScheduledTransaction ? 'opacity-60 cursor-not-allowed' : ''
            }`}
          />
        </div>
        <Dropdown
          value={isScheduled ? frequency : ""}
          onChange={(val) => {
            if (val) {
              setIsScheduled(true);
              setFrequency(val as typeof frequency);
            } else {
              setIsScheduled(false);
            }
          }}
          options={frequencyOptions}
          placeholder={isScheduledTransaction ? "已排期" : "一次"}
          className="w-32 shrink-0"
          disabled={isScheduledTransaction}
        />
      </div>

      {/* Merchant */}
      <SearchableSelect
        value={merchant}
        onChange={setMerchant}
        options={merchantOptions}
        placeholder="商家名称"
        onOptionSelected={handleMerchantSelected}
        icon={
          <svg
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            className="w-5 h-5"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"
            />
          </svg>
        }
      />

      {/* Amount, currency, and spending priority. */}
      <div className="flex gap-2">
        <div className="min-w-0 flex-1">
          <CalculatorInput
            value={amount}
            onChange={(val) => setAmount(val)}
            onBlur={(e) => {
              const value = parseFloat(e.target.value);
              if (!isNaN(value)) {
                setAmount(value.toFixed(2));
              }
            }}
            placeholder="0.00"
            required
            leftIcon={
              <svg
                className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-zinc-400 pointer-events-none"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
            }
          />
        </div>
        <Dropdown
          value={currency}
          onChange={(val) => setCurrency(val as "CAD" | "USD" | "CNY")}
          options={[
            { value: "CAD", label: "CAD" },
            { value: "USD", label: "USD" },
            { value: "CNY", label: "CNY" },
          ]}
          placeholder="CAD"
          className="w-20 shrink-0"
        />
        {type === "expense" && (
          <div className="w-20 shrink-0" role="group" aria-label="账单默认优先级">
            <Dropdown
              value={necessityLevel}
              options={NECESSITY_LEVELS.map((value) => ({ value, label: NECESSITY_LABELS[value] }))}
              onChange={(value) => {
                if (value === necessityLevel) return;
                setNecessityLevel(value as NecessityLevel);
                setLineItems((items) => items.map((item) => item.necessityLevel == null ? { ...item, necessityReason: null } : item));
                onDirtyChange?.(true);
              }}
            />
          </div>
        )}
      </div>

      {/* Category and Subcategory with Line Items Button */}
      <div className="flex gap-2">
        <div className="grid grid-cols-2 gap-2 flex-1">
          <Dropdown
            value={category}
            onChange={(val) => {
              setCategory(val);
              if (val !== category) {
                setSubcategory("");
              }
            }}
            options={categoryOptions}
            placeholder=""
          />

          <Dropdown
            value={subcategory}
            onChange={setSubcategory}
            options={subcategoryOptions}
            placeholder=""
            disabled={!category}
          />
        </div>

        <button
          type="button"
          onClick={() => {
            setLineItemsDialogKey((key) => key + 1);
            setShowLineItemsDialog(true);
          }}
          className="px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors flex items-center justify-center"
          title="管理明细项"
        >
          <svg
            className="w-3.5 h-3.5"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01"
            />
          </svg>
        </button>
      </div>

      {/* Place and City */}
      <div className="flex gap-2">
        <SearchableSelect
          value={place}
          onChange={setPlace}
          options={placeOptions}
          placeholder="地点"
          className="flex-[2]"
          icon={
            <svg
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              className="w-5 h-5"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
              />
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"
              />
            </svg>
          }
        />

        <SearchableSelect
          value={city}
          onChange={setCity}
          options={cityOptions}
          placeholder="城市"
          className="flex-1"
        />
      </div>

      {/* Tags */}
      <TagInput
        tags={tags}
        onTagsChange={setTags}
        label=""
        placeholder="标签（按回车）"
      />

      {/* Details */}
      <div className="relative">
        <svg
          className="absolute left-3 top-3 w-5 h-5 text-zinc-400"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M4 6h16M4 12h16M4 18h7"
          />
        </svg>
        <textarea
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          placeholder="详细说明（可选）"
          rows={2}
          className="w-full pl-10 pr-3 py-1.5 text-xs rounded-lg border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-50 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:focus:ring-blue-400 focus:border-transparent transition-all resize-none"
        />
      </div>

      {/* Receipt Upload / Display */}
      {!existingFin ? (
        <ReceiptUpload
          onFileSelect={setReceiptFile}
          onAnalyze={handleReceiptUpload}
          isAnalyzing={isAnalyzingReceipt}
          label=""
        />
      ) : existingFin.receipts && existingFin.receipts.length > 0 ? (
        <div className="space-y-2">
          <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
            小票
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {existingFin.receipts.map((receipt) => (
              <button
                key={receipt.receiptId}
                type="button"
                onClick={() => handleReceiptClick(receipt)}
                className="relative aspect-square rounded-lg overflow-hidden border border-zinc-300 dark:border-zinc-600 bg-zinc-100 dark:bg-zinc-800 hover:ring-2 hover:ring-blue-500 dark:hover:ring-blue-400 transition-all cursor-pointer"
              >
                <img
                  src={`/api/receipts/${receipt.receiptId}`}
                  alt="Receipt"
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    // Fallback for images that fail to load
                    e.currentTarget.src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='currentColor'%3E%3Cpath d='M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z'/%3E%3C/svg%3E";
                  }}
                />
                <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/60 to-transparent p-2">
                  <p className="text-[10px] text-white truncate">
                    {new Date(receipt.uploadedAt).toLocaleDateString()}
                  </p>
                </div>
                {/* Hover overlay with zoom icon */}
                <div className="absolute inset-0 bg-black/0 hover:bg-black/20 transition-all flex items-center justify-center opacity-0 hover:opacity-100">
                  <svg
                    className="w-8 h-8 text-white"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v6m3-3H7"
                    />
                  </svg>
                </div>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <ProductPhotos
        photos={savedPhotos}
        files={photoFiles}
        removedPhotoIds={removedPhotoIds}
        onFilesChange={(files) => { setPhotoFiles(files); onDirtyChange?.(true); }}
        onRemovePhoto={(photoId) => {
          setRemovedPhotoIds((ids) => [...ids, photoId]);
          onDirtyChange?.(true);
        }}
        disabled={isSubmitting}
        isLoading={isLoadingPhotos}
        loadError={photoLoadError}
        onRetry={() => {
          setIsLoadingPhotos(true);
          setPhotoLoadError(false);
          setPhotoLoadAttempt((attempt) => attempt + 1);
        }}
      />

      {/* Action Buttons */}
      <div className="flex gap-2 pt-4">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={onCancel}
          disabled={isSubmitting}
          className="flex-1"
        >
          取消
        </Button>

        {existingFin && onDelete && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onDelete}
            disabled={isSubmitting}
            className="flex-1 !bg-red-100 dark:!bg-red-900/30 !text-red-700 dark:!text-red-300 hover:!bg-red-200 dark:hover:!bg-red-900/50"
          >
            删除
          </Button>
        )}

        {!existingFin && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleSaveAndCreateAnother}
            disabled={!isValid() || isSubmitting || isLoadingPhotos || photoLoadError}
            className="flex-1"
          >
            再记一笔
          </Button>
        )}

        <Button
          type="submit"
          variant="primary"
          size="sm"
          disabled={!isValid() || isSubmitting || isLoadingPhotos || photoLoadError}
          className="flex-1"
        >
          {isSubmitting ? "保存中..." : existingFin ? "更新" : "保存"}
        </Button>
      </div>

      {/* Receipt Analysis Dialog */}
      {showAnalysisDialog && analysisResult && (
        <ReceiptAnalysisDialog
          isOpen={showAnalysisDialog}
          result={analysisResult}
          onConfirm={(items) => {
            if (lineItems.length && !window.confirm("替换现有明细及其优先级设置？")) return;
            setLineItems(items);
            // The record uses the highest item priority. One essential item makes the record essential.
            setNecessityLevel(highestNecessity(items.map((item) => item.necessityLevel)) ?? necessityLevel);
            setItemsChanged(true);
            onDirtyChange?.(true);
            // Auto-populate category and subcategory if suggested
            if (analysisResult.suggestedCategory) {
              setCategory(analysisResult.suggestedCategory);
            }
            if (analysisResult.suggestedSubcategory) {
              setSubcategory(analysisResult.suggestedSubcategory);
            }
            setShowAnalysisDialog(false);
          }}
          onCancel={() => setShowAnalysisDialog(false)}
          persons={persons}
          brandOptions={brandOptions}
          defaultNecessityLevel={necessityLevel}
          showNecessity={type === "expense"}
          categoryPairs={filteredCategories}
          recordCategory={analysisResult.suggestedCategory || category}
          recordSubcategory={analysisResult.suggestedSubcategory || subcategory}
        />
      )}

      {/* Line Items Dialog */}
      <LineItemsDialog
        key={lineItemsDialogKey}
        isOpen={showLineItemsDialog}
        lineItems={lineItems}
        onConfirm={(items) => {
          setLineItems(items);
          setItemsChanged(true);
          onDirtyChange?.(true);
          setShowLineItemsDialog(false);
        }}
        onCancel={() => setShowLineItemsDialog(false)}
        persons={persons}
        brandOptions={brandOptions}
        defaultNecessityLevel={necessityLevel}
        showNecessity={type === "expense"}
        categoryPairs={filteredCategories}
        recordCategory={category}
        recordSubcategory={subcategory}
      />

      {/* Historical Data Selection Sheet */}
      <HistoricalDataSheet
        isOpen={showHistoricalDataSheet}
        merchant={selectedMerchantForHistory}
        onConfirm={handleHistoricalDataConfirm}
        onCancel={handleHistoricalDataCancel}
      />

      {/* Receipt Viewer Dialog */}
      <ReceiptViewer
        isOpen={showReceiptViewer}
        receipt={selectedReceipt}
        onClose={() => setShowReceiptViewer(false)}
        onReupload={handleReceiptReupload}
      />
    </form>
  );
};

export default FinEditorForm;
