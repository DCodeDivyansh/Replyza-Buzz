"use client";

import React, { useState } from "react";
import { AffiliateProduct } from "@/types/automation";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiRequest, ApiClientError } from "@/lib/api-client";
import { toast } from "sonner";
import { AlertCircle, CheckCircle2, FileSpreadsheet, Trash2, Upload } from "lucide-react";

interface BulkImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (products: AffiliateProduct[]) => void;
}

interface ParsedRow {
  id: string;
  name: string;
  url: string;
  price: string;
  imageUrl: string;
  brand: string;
  category: string;
  error?: string;
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseRowsFromText(text: string): ParsedRow[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  // Detect optional CSV header
  const firstLower = lines[0].toLowerCase();
  const hasHeader =
    firstLower.includes("url") &&
    (firstLower.includes("name") || firstLower.includes("title"));
  const dataLines = hasHeader ? lines.slice(1) : lines;

  return dataLines.map((line, index) => {
    let name = "";
    let url = "";
    let price = "";
    let imageUrl = "";
    let brand = "";
    let category = "";

    if (line.includes("|")) {
      const parts = line.split("|").map((p) => p.trim());
      name = parts[0] || "";
      url = parts[1] || "";
      price = parts[2] || "";
    } else if (line.includes(",")) {
      const cols = parseCsvLine(line);
      if (/^https?:\/\//i.test(cols[0] || "")) {
        url = cols[0] || "";
        name = cols[1] || "";
      } else {
        name = cols[0] || "";
        url = cols[1] || "";
      }
      price = cols[2] || "";
      imageUrl = cols[3] || "";
      brand = cols[4] || "";
      category = cols[5] || "";
    } else {
      url = line;
    }

    let error: string | undefined;
    if (!url) {
      error = "Missing URL";
    } else {
      try {
        const parsed = new URL(url);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          error = "URL must start with http:// or https://";
        }
      } catch {
        error = "Invalid URL format";
      }
    }

    return {
      id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      url,
      price,
      imageUrl,
      brand,
      category,
      error,
    };
  });
}

export function BulkImportModal({ open, onClose, onImported }: BulkImportModalProps) {
  const [rawText, setRawText] = useState("");
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdCount, setCreatedCount] = useState(0);

  const handleParse = (text: string) => {
    setRawText(text);
    setError(null);
    setRows(parseRowsFromText(text));
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        handleParse(reader.result);
      }
    };
    reader.readAsText(file);
  };

  const updateRow = (index: number, patch: Partial<ParsedRow>) => {
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== index) return row;
        const next: ParsedRow = { ...row, ...patch, error: undefined };
        try {
          const parsed = new URL(next.url.trim());
          if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            next.error = "URL must start with http:// or https://";
          }
        } catch {
          next.error = next.url.trim() ? "Invalid URL format" : "Missing URL";
        }
        return next;
      })
    );
  };

  const removeRow = (index: number) => {
    setRows((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const activeRows = rows.length > 0 ? rows : parseRowsFromText(rawText);
    if (activeRows.length === 0) {
      setError("Paste product rows or upload a CSV file first.");
      return;
    }

    setIsImporting(true);
    try {
      const res = await apiRequest<{
        created: AffiliateProduct[];
        failed: Array<{ rowIndex: number; url: string; reason: string }>;
      }>("/products/bulk-import", {
        method: "POST",
        body: JSON.stringify({
          items: activeRows.map((r) => ({
            name: r.name.trim() || undefined,
            affiliateUrl: r.url.trim(),
            price: r.price.trim() || null,
            imageUrl: r.imageUrl.trim() || null,
            brand: r.brand.trim() || null,
            category: r.category.trim() || null,
          })),
        }),
      });

      const created = res.data?.created ?? [];
      const failed = res.data?.failed ?? [];

      if (created.length > 0) {
        onImported(created);
        setCreatedCount((c) => c + created.length);
      }

      if (failed.length === 0) {
        toast.success(`Imported ${created.length} product(s) in order`);
        setRawText("");
        setRows([]);
        setCreatedCount(0);
        onClose();
      } else {
        // Keep only failed rows with their exact error messages for inline editing
        const failedMap = new Map(failed.map((f) => [f.rowIndex, f.reason]));
        const remaining: ParsedRow[] = activeRows
          .map((row, idx): ParsedRow | null =>
            failedMap.has(idx) ? { ...row, error: failedMap.get(idx) } : null
          )
          .filter((r): r is ParsedRow => r !== null);
        setRows(remaining);
        toast.warning(
          `Saved ${created.length} product(s). ${failed.length} row(s) need attention.`
        );
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Bulk import failed."
      );
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title="Bulk Import Products (CSV or Paste)"
      description="Upload a CSV or paste rows. Products are saved in exact order and failed rows can be fixed inline."
      className="max-w-3xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {createdCount > 0 && rows.length > 0 && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              {createdCount} product(s) already saved. Fix the highlighted row(s) below and submit again.
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-[#827D87]">
            Format: <code className="bg-[#FAF8F5] px-1.5 py-0.5 rounded">Name, URL, Price</code> or{" "}
            <code className="bg-[#FAF8F5] px-1.5 py-0.5 rounded">Name | URL</code> or one URL per line.
          </p>
          <label className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6DFD8] bg-white px-3 py-1.5 text-xs font-semibold text-[#17131D] hover:bg-[#FAF8F5] cursor-pointer">
            <Upload className="h-3.5 w-3.5" />
            <span>Upload CSV</span>
            <input
              type="file"
              accept=".csv,.txt"
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>
        </div>

        <Textarea
          label="Paste Product Rows"
          rows={4}
          value={rawText}
          onChange={(e) => handleParse(e.target.value)}
          placeholder={`Serum | https://linksredirect.com/?pub_id=123&url=...\nSneakers, https://ekaro.in/enkr123, ₹2,499`}
        />

        {rows.length > 0 && (
          <div className="space-y-2 max-h-64 overflow-y-auto rounded-xl border border-[#E6DFD8] p-2.5 bg-[#FAF8F5]">
            <div className="flex items-center justify-between px-1 text-[11px] font-semibold text-[#6E655F]">
              <span className="flex items-center gap-1.5">
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Ordered Preview ({rows.length} row{rows.length === 1 ? "" : "s"})
              </span>
            </div>
            {rows.map((row, index) => (
              <div
                key={row.id}
                className={`rounded-lg border p-2.5 bg-white space-y-2 ${
                  row.error ? "border-rose-300 bg-rose-50/40" : "border-[#E6DFD8]"
                }`}
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                  <span className="sm:col-span-1 text-[11px] font-mono font-semibold text-[#6E655F]">
                    #{index + 1}
                  </span>
                  <div className="sm:col-span-4">
                    <Input
                      value={row.name}
                      onChange={(e) => updateRow(index, { name: e.target.value })}
                      placeholder="Product Name"
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <Input
                      value={row.url}
                      onChange={(e) => updateRow(index, { url: e.target.value })}
                      placeholder="https://..."
                    />
                  </div>
                  <div className="sm:col-span-1">
                    <Input
                      value={row.price}
                      onChange={(e) => updateRow(index, { price: e.target.value })}
                      placeholder="Price"
                    />
                  </div>
                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => removeRow(index)}
                      className="p-1.5 rounded-lg text-[#827D87] hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Remove row"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                {row.error && (
                  <p className="text-[11px] font-medium text-rose-700 flex items-center gap-1">
                    <AlertCircle className="h-3 w-3 shrink-0" />
                    {row.error}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#17131D]/8">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" isLoading={isImporting} className="rounded-xl">
            <Upload className="h-3.5 w-3.5" />
            Import {rows.length > 0 ? `${rows.length} Row(s)` : "Products"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
