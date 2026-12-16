import React from "react";
import { RotateCcw, Search } from "lucide-react";
import type { FilterState, PORecord } from "../types/procurement";

interface FilterToolbarProps {
  records: PORecord[];
  filters: FilterState;
  onChange: (next: FilterState) => void;
  onReset: () => void;
}

export const FilterToolbar: React.FC<FilterToolbarProps> = ({
  records,
  filters,
  onChange,
  onReset,
}) => {
  const uniqueSorted = (extractor: (r: PORecord) => string): string[] => {
    const set = new Set<string>();
    for (const r of records) {
      const val = extractor(r);
      if (val) set.add(val);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  };

  const years = uniqueSorted((r) => String(r.calendarYear));
  const quarters = uniqueSorted((r) => r.calendarQuarter);
  const months = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ].filter((m) => records.some((r) => r.calendarMonth === m));
  const products = uniqueSorted((r) => r.productName);
  const packings = uniqueSorted((r) => r.packingSize);
  const makes = uniqueSorted((r) => r.make);
  const countries = uniqueSorted((r) => r.country);
  const regions = uniqueSorted((r) => r.region);
  const plants = uniqueSorted((r) => (r.plant ? `${r.plant} — ${r.plantName}` : ""));
  const vendors = uniqueSorted((r) => r.vendorName);
  const incoterms = uniqueSorted((r) => r.incoterm1);

  const update = <K extends keyof FilterState>(key: K, value: FilterState[K]) => {
    onChange({ ...filters, [key]: value });
  };

  const hasActiveFilter =
    filters.search !== "" ||
    filters.year !== "ALL" ||
    filters.quarter !== "ALL" ||
    filters.month !== "ALL" ||
    filters.productName !== "ALL" ||
    filters.packingSize !== "ALL" ||
    filters.make !== "ALL" ||
    filters.country !== "ALL" ||
    filters.region !== "ALL" ||
    filters.plant !== "ALL" ||
    filters.vendorName !== "ALL" ||
    filters.incoterm !== "ALL" ||
    filters.contractStatus !== "ALL" ||
    filters.excludeCreditsAndZeroQty;

  return (
    <section className="bg-white border border-slate-200 rounded-lg p-3.5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-2.5">
        <div className="sm:col-span-2 relative">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
            Search PO / Material / Vendor / Plant
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => update("search", e.target.value)}
              placeholder="e.g. 4518172927, 430176, ICL, Norway, 1 TON BAG..."
              className="w-full h-8 pl-8 pr-2.5 text-xs bg-slate-50 border border-slate-200 rounded text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:bg-white"
            />
          </div>
        </div>

        <SelectBox
          label="Calendar Year"
          value={filters.year}
          onChange={(v) => update("year", v)}
          options={years}
          allLabel="All Years"
        />
        <SelectBox
          label="Quarter"
          value={filters.quarter}
          onChange={(v) => update("quarter", v)}
          options={quarters}
          allLabel="All Quarters"
        />
        <SelectBox
          label="Month"
          value={filters.month}
          onChange={(v) => update("month", v)}
          options={months}
          allLabel="All Months"
        />
        <SelectBox
          label="Contract Status"
          value={filters.contractStatus}
          onChange={(v) => update("contractStatus", v)}
          options={["On Contract", "Off Contract"]}
          allLabel="On & Off Contract"
        />

        <SelectBox
          label="Product Name"
          value={filters.productName}
          onChange={(v) => update("productName", v)}
          options={products}
          allLabel="All Products"
        />
        <SelectBox
          label="Packing Size"
          value={filters.packingSize}
          onChange={(v) => update("packingSize", v)}
          options={packings}
          allLabel="All Packing Sizes"
        />
        <SelectBox
          label="Make / Parent"
          value={filters.make}
          onChange={(v) => update("make", v)}
          options={makes}
          allLabel="All Makes"
        />
        <SelectBox
          label="Country"
          value={filters.country}
          onChange={(v) => update("country", v)}
          options={countries}
          allLabel="All Countries"
        />
        <SelectBox
          label="Region"
          value={filters.region}
          onChange={(v) => update("region", v)}
          options={regions}
          allLabel="All Regions"
        />
        <SelectBox
          label="Plant"
          value={filters.plant}
          onChange={(v) => update("plant", v)}
          options={plants}
          allLabel="All Plants"
        />
        <SelectBox
          label="Vendor"
          value={filters.vendorName}
          onChange={(v) => update("vendorName", v)}
          options={vendors}
          allLabel="All Vendors"
        />
        <SelectBox
          label="Incoterm"
          value={filters.incoterm}
          onChange={(v) => update("incoterm", v)}
          options={incoterms}
          allLabel="All Incoterms"
        />

        <div className="sm:col-span-2 xl:col-span-4 flex flex-wrap items-end justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none h-8">
            <input
              type="checkbox"
              checked={filters.excludeCreditsAndZeroQty}
              onChange={(e) => update("excludeCreditsAndZeroQty", e.target.checked)}
              className="w-3.5 h-3.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
            <span>
              Exclude credit reversals &amp; zero-quantity freight/variance lines from pricing stats
            </span>
          </label>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={onReset}
              className="h-8 px-2.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Filters
            </button>
          )}
        </div>
      </div>
    </section>
  );
};

interface SelectBoxProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: string[];
  allLabel: string;
}

const SelectBox: React.FC<SelectBoxProps> = ({
  label,
  value,
  onChange,
  options,
  allLabel,
}) => (
  <div>
    <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1 truncate">
      {label}
    </label>
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full h-8 px-2 text-xs bg-slate-50 border border-slate-200 rounded text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
    >
      <option value="ALL">{allLabel}</option>
      {options.map((opt) => (
        <option key={opt} value={opt}>
          {opt}
        </option>
      ))}
    </select>
  </div>
);
