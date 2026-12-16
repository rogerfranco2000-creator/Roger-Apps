import React, { useMemo, useState } from "react";
import { Check, Search, TrendingUp, X } from "lucide-react";
import type { PORecord, ProductPricingStats } from "../types/procurement";
import { formatCompactUSD, formatNum, formatUSD } from "../utils/procurementStats";

interface AnnualVendorChartViewProps {
  records: PORecord[];
  productStats: ProductPricingStats[];
  selectedProductKey: string;
  onSelectProductKey: (key: string) => void;
}

const SERIES_COLORS = [
  { hex: "#1d4ed8", bg: "bg-blue-700", border: "border-blue-700", light: "bg-blue-50 text-blue-800 border-blue-200" },
  { hex: "#dc2626", bg: "bg-rose-600", border: "border-rose-600", light: "bg-rose-50 text-rose-800 border-rose-200" },
  { hex: "#059669", bg: "bg-emerald-600", border: "border-emerald-600", light: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  { hex: "#d97706", bg: "bg-amber-600", border: "border-amber-600", light: "bg-amber-50 text-amber-800 border-amber-200" },
  { hex: "#7c3aed", bg: "bg-violet-600", border: "border-violet-600", light: "bg-violet-50 text-violet-800 border-violet-200" },
];

const MONTHS_2026 = [
  { label: "Jan", index: 1, quarter: "Q1" },
  { label: "Feb", index: 2, quarter: "Q1" },
  { label: "Mar", index: 3, quarter: "Q1" },
  { label: "Apr", index: 4, quarter: "Q2" },
  { label: "May", index: 5, quarter: "Q2" },
  { label: "Jun", index: 6, quarter: "Q2" },
  { label: "Jul", index: 7, quarter: "Q3" },
  { label: "Aug", index: 8, quarter: "Q3" },
  { label: "Sep", index: 9, quarter: "Q3" },
  { label: "Oct", index: 10, quarter: "Q4" },
  { label: "Nov", index: 11, quarter: "Q4" },
  { label: "Dec", index: 12, quarter: "Q4" },
];

interface VendorCandidate {
  id: string;
  label: string;
  subLabel: string;
  poCount: number;
  lineCount: number;
  totalQty: number;
  totalSpendUSD: number;
  weightedUnitPriceUSD: number;
  minUnitPriceUSD: number;
  maxUnitPriceUSD: number;
  medianUnitPriceUSD: number;
  countries: string[];
  incoterms: string[];
  avgBaselineUSD: number | null;
}

interface MonthlyPoint {
  monthIndex: number;
  monthLabel: string;
  weightedPrice: number;
  minPrice: number;
  maxPrice: number;
  qty: number;
  spend: number;
  poCount: number;
  locations: string[];
  incoterms: string[];
}

export const AnnualVendorChartView: React.FC<AnnualVendorChartViewProps> = ({
  records,
  productStats,
  selectedProductKey,
  onSelectProductKey,
}) => {
  // Prefer a multi-vendor product by default (e.g. BARAFLC 903 where WATER SYSTEMS & PROEC both appear, or product with most vendors)
  const sortedByCompetitors = useMemo(() => {
    return [...productStats].sort((a, b) => {
      if (b.vendorCount !== a.vendorCount) return b.vendorCount - a.vendorCount;
      return b.totalSpendUSD - a.totalSpendUSD;
    });
  }, [productStats]);

  const defaultProductKey = useMemo(() => {
    const baraflc = sortedByCompetitors.find((p) =>
      p.productName.toUpperCase().includes("BARAFLC")
    );
    if (baraflc) return `${baraflc.materialNumber}|${baraflc.packingSize}|${baraflc.uom}`;
    const first = sortedByCompetitors[0];
    return first ? `${first.materialNumber}|${first.packingSize}|${first.uom}` : "";
  }, [sortedByCompetitors]);

  const [groupByMode, setGroupByMode] = useState<"vendor" | "parent">("vendor");
  const [vendorSearch, setVendorSearch] = useState<string>("");
  const [selectedVendorIds, setSelectedVendorIds] = useState<string[] | null>(null);
  const [showBaseline, setShowBaseline] = useState<boolean>(true);
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number | null>(null);

  const activeProductKey =
    selectedProductKey &&
    productStats.some((p) => `${p.materialNumber}|${p.packingSize}|${p.uom}` === selectedProductKey)
      ? selectedProductKey
      : defaultProductKey;

  const activeProduct = useMemo(
    () =>
      productStats.find(
        (p) => `${p.materialNumber}|${p.packingSize}|${p.uom}` === activeProductKey
      ) ?? null,
    [productStats, activeProductKey]
  );

  // Records for the selected product with valid positive unit pricing
  const productRecords = useMemo(() => {
    if (!activeProduct) return [];
    return records.filter(
      (r) =>
        r.isValidUnitPricingRow &&
        r.unitPriceUSD !== null &&
        `${r.materialNumber}|${r.packingSize}|${r.uom}` === activeProductKey
    );
  }, [records, activeProduct, activeProductKey]);

  // Build available vendors (either exact Vendor Name or Ultimate Parent group)
  const vendorCandidates = useMemo<VendorCandidate[]>(() => {
    const map = new Map<string, PORecord[]>();
    for (const r of productRecords) {
      const key =
        groupByMode === "parent"
          ? r.ultimateParent || r.vendorName
          : r.vendorName;
      const arr = map.get(key);
      if (arr) arr.push(r);
      else map.set(key, [r]);
    }

    const list: VendorCandidate[] = [];
    for (const [key, listRows] of map.entries()) {
      const pos = new Set<string>();
      const countries = new Set<string>();
      const incoterms = new Set<string>();
      const vendorEntities = new Set<string>();
      const prices: number[] = [];
      const baselines: number[] = [];
      let totalQty = 0;
      let totalSpendUSD = 0;

      for (const r of listRows) {
        pos.add(r.poDisplayId);
        countries.add(r.country);
        incoterms.add(r.incoterm1);
        vendorEntities.add(r.vendorName);
        totalQty += r.quantity;
        totalSpendUSD += r.totalSpendUSD;
        if (r.unitPriceUSD !== null) prices.push(r.unitPriceUSD);
        if (r.baselineUSD !== null && r.baselineUSD > 0) baselines.push(r.baselineUSD);
      }

      prices.sort((a, b) => a - b);
      const mid = Math.floor(prices.length / 2);
      const medianUnitPriceUSD =
        prices.length === 0
          ? 0
          : prices.length % 2 === 1
          ? prices[mid]
          : (prices[mid - 1] + prices[mid]) / 2;

      list.push({
        id: key,
        label: key,
        subLabel:
          groupByMode === "parent"
            ? `${vendorEntities.size} vendor entit${vendorEntities.size > 1 ? "ies" : "y"}`
            : `Make: ${listRows[0].make} · #${listRows[0].vendorNumber}`,
        poCount: pos.size,
        lineCount: listRows.length,
        totalQty,
        totalSpendUSD,
        weightedUnitPriceUSD: totalQty > 0 ? totalSpendUSD / totalQty : medianUnitPriceUSD,
        minUnitPriceUSD: prices[0] ?? 0,
        maxUnitPriceUSD: prices[prices.length - 1] ?? 0,
        medianUnitPriceUSD,
        countries: [...countries],
        incoterms: [...incoterms],
        avgBaselineUSD:
          baselines.length > 0
            ? baselines.reduce((a, b) => a + b, 0) / baselines.length
            : null,
      });
    }

    return list.sort((a, b) => b.totalSpendUSD - a.totalSpendUSD);
  }, [productRecords, groupByMode]);

  // Effective up to 5 selected vendors
  const activeVendorIds = useMemo(() => {
    if (selectedVendorIds !== null) {
      const valid = selectedVendorIds.filter((id) =>
        vendorCandidates.some((v) => v.id === id)
      );
      if (valid.length > 0) return valid.slice(0, 5);
    }
    // Auto-select smart defaults: include WATER SYSTEMS & PROEC if present on this product, plus top spenders up to 5
    const picked: string[] = [];
    const waterSys = vendorCandidates.find((v) =>
      v.label.toUpperCase().includes("WATER SYSTEMS")
    );
    const proec = vendorCandidates.find((v) => v.label.toUpperCase().includes("PROEC"));
    if (waterSys) picked.push(waterSys.id);
    if (proec && !picked.includes(proec.id)) picked.push(proec.id);
    for (const v of vendorCandidates) {
      if (picked.length >= 5) break;
      if (!picked.includes(v.id)) picked.push(v.id);
    }
    return picked;
  }, [selectedVendorIds, vendorCandidates]);

  const filteredCandidates = useMemo(() => {
    const q = vendorSearch.trim().toLowerCase();
    if (!q) return vendorCandidates;
    return vendorCandidates.filter(
      (v) =>
        v.label.toLowerCase().includes(q) ||
        v.subLabel.toLowerCase().includes(q) ||
        v.countries.some((c) => c.toLowerCase().includes(q))
    );
  }, [vendorCandidates, vendorSearch]);

  const toggleVendorSelection = (vendorId: string) => {
    const current = activeVendorIds;
    if (current.includes(vendorId)) {
      if (current.length <= 1) return; // keep at least 1 selected
      setSelectedVendorIds(current.filter((id) => id !== vendorId));
    } else {
      if (current.length >= 5) return; // max 5 vendors
      setSelectedVendorIds([...current, vendorId]);
    }
  };

  // Compute monthly time series for each selected vendor
  const vendorSeries = useMemo(() => {
    return activeVendorIds.map((vendorId, idx) => {
      const meta = vendorCandidates.find((v) => v.id === vendorId)!;
      const rows = productRecords.filter(
        (r) => (groupByMode === "parent" ? r.ultimateParent || r.vendorName : r.vendorName) === vendorId
      );

      const byMonth = new Map<number, PORecord[]>();
      for (const r of rows) {
        if (!r.monthIndex) continue;
        const arr = byMonth.get(r.monthIndex);
        if (arr) arr.push(r);
        else byMonth.set(r.monthIndex, [r]);
      }

      const points: MonthlyPoint[] = [];
      for (const m of MONTHS_2026) {
        const mRows = byMonth.get(m.index);
        if (!mRows || mRows.length === 0) continue;

        let qty = 0;
        let spend = 0;
        const pos = new Set<string>();
        const locs = new Set<string>();
        const incs = new Set<string>();
        const prices: number[] = [];

        for (const r of mRows) {
          qty += r.quantity;
          spend += r.totalSpendUSD;
          pos.add(r.poDisplayId);
          locs.add(r.country);
          incs.add(r.incoterm1);
          if (r.unitPriceUSD !== null) prices.push(r.unitPriceUSD);
        }

        points.push({
          monthIndex: m.index,
          monthLabel: m.label,
          weightedPrice: qty > 0 ? spend / qty : prices[0] ?? 0,
          minPrice: Math.min(...prices),
          maxPrice: Math.max(...prices),
          qty,
          spend,
          poCount: pos.size,
          locations: [...locs],
          incoterms: [...incs],
        });
      }

      return {
        vendorId,
        meta,
        color: SERIES_COLORS[idx % SERIES_COLORS.length],
        points,
        rawRows: [...rows].sort((a, b) => a.postingTimestamp - b.postingTimestamp),
      };
    });
  }, [activeVendorIds, vendorCandidates, productRecords, groupByMode]);

  // Compute chart Y-axis bounds cleanly
  const yBounds = useMemo(() => {
    const vals: number[] = [];
    for (const s of vendorSeries) {
      for (const pt of s.points) vals.push(pt.weightedPrice);
    }
    if (showBaseline && activeProduct?.avgBaselineUSD) {
      vals.push(activeProduct.avgBaselineUSD);
    }
    if (vals.length === 0) return { min: 0, max: 100 };
    const rawMin = Math.min(...vals);
    const rawMax = Math.max(...vals);
    const pad = Math.max((rawMax - rawMin) * 0.15, rawMax * 0.08, 1);
    return {
      min: Math.max(0, rawMin - pad),
      max: rawMax + pad,
    };
  }, [vendorSeries, showBaseline, activeProduct]);

  const lowestVendorPrice = useMemo(() => {
    if (vendorSeries.length === 0) return 0;
    return Math.min(...vendorSeries.map((s) => s.meta.weightedUnitPriceUSD));
  }, [vendorSeries]);

  // SVG layout coordinates
  const svgW = 840;
  const svgH = 310;
  const padL = 70;
  const padR = 26;
  const padT = 22;
  const padB = 46;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const getX = (monthIdx: number) =>
    padL + ((monthIdx - 1) / 11) * plotW;

  const getY = (price: number) => {
    const span = yBounds.max - yBounds.min || 1;
    return padT + plotH - ((price - yBounds.min) / span) * plotH;
  };

  return (
    <div className="space-y-4">
      {/* Top Product Selector & Mode Controls */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex-1 min-w-[260px]">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Product / Packing Size / Material #
            </label>
            <select
              value={activeProductKey}
              onChange={(e) => {
                onSelectProductKey(e.target.value);
                setSelectedVendorIds(null);
                setVendorSearch("");
              }}
              className="w-full h-9 px-2.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded text-slate-900"
            >
              {sortedByCompetitors.map((p) => {
                const k = `${p.materialNumber}|${p.packingSize}|${p.uom}`;
                return (
                  <option key={k} value={k}>
                    {p.productName} — {p.packingSize} ({p.uom}) · {p.vendorCount} vendor{p.vendorCount > 1 ? "s" : ""} · Mat #{p.materialNumber}
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Group Competitors By
            </label>
            <div className="inline-flex border border-slate-200 rounded bg-slate-50 p-0.5 text-xs h-9 items-center">
              <button
                type="button"
                onClick={() => {
                  setGroupByMode("vendor");
                  setSelectedVendorIds(null);
                }}
                className={`px-2.5 h-7 rounded-[3px] font-medium ${
                  groupByMode === "vendor"
                    ? "bg-white text-slate-900 shadow-xs border border-slate-200"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Vendor Name
              </button>
              <button
                type="button"
                onClick={() => {
                  setGroupByMode("parent");
                  setSelectedVendorIds(null);
                }}
                className={`px-2.5 h-7 rounded-[3px] font-medium ${
                  groupByMode === "parent"
                    ? "bg-white text-slate-900 shadow-xs border border-slate-200"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Parent / Make Group
              </button>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-700 h-9 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showBaseline}
              onChange={(e) => setShowBaseline(e.target.checked)}
              className="w-3.5 h-3.5 rounded border-slate-300 text-blue-700"
            />
            <span>Show Baseline USD line</span>
          </label>
        </div>

        {/* Vendor Multi-Select (Max 5) */}
        <div className="pt-2 border-t border-slate-100 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-900">
              Select up to 5 Vendors to Compare Across 2026{" "}
              <span className="font-mono text-slate-500 font-normal">
                ({activeVendorIds.length} / 5 selected · {vendorCandidates.length} available)
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={vendorSearch}
                  onChange={(e) => setVendorSearch(e.target.value)}
                  placeholder="Find vendor (e.g. Water Systems, PROEC)..."
                  className="h-7 pl-7 pr-2.5 text-xs bg-slate-50 border border-slate-200 rounded w-60 focus:outline-none focus:border-blue-600 focus:bg-white"
                />
              </div>
              <button
                type="button"
                onClick={() => setSelectedVendorIds(vendorCandidates.slice(0, 5).map((v) => v.id))}
                className="h-7 px-2.5 text-[11px] font-medium bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded text-slate-700 whitespace-nowrap"
              >
                Top 5 by Spend
              </button>
            </div>
          </div>

          {/* Active Selected Vendor Chips */}
          {vendorSeries.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {vendorSeries.map((s) => (
                <div
                  key={s.vendorId}
                  className={`inline-flex items-center gap-2 px-2.5 py-1 rounded border text-xs ${s.color.light}`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-[2px] shrink-0"
                    style={{ backgroundColor: s.color.hex }}
                  />
                  <span className="font-medium truncate max-w-[210px]">{s.meta.label}</span>
                  <span className="font-mono tabular-nums text-[11px] opacity-80">
                    {formatUSD(s.meta.weightedUnitPriceUSD)}/{activeProduct?.uom}
                  </span>
                  {activeVendorIds.length > 1 && (
                    <button
                      type="button"
                      onClick={() => toggleVendorSelection(s.vendorId)}
                      className="hover:opacity-70"
                      aria-label={`Remove ${s.meta.label}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Available Vendors Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2 max-h-48 overflow-y-auto pr-1">
            {filteredCandidates.map((v) => {
              const selectedIdx = activeVendorIds.indexOf(v.id);
              const isSelected = selectedIdx !== -1;
              const disabled = !isSelected && activeVendorIds.length >= 5;
              const color = isSelected ? SERIES_COLORS[selectedIdx % SERIES_COLORS.length] : null;

              return (
                <button
                  key={v.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => toggleVendorSelection(v.id)}
                  className={`text-left p-2 rounded border text-xs transition-colors flex items-start justify-between gap-2 ${
                    isSelected
                      ? "bg-slate-50 border-slate-400"
                      : disabled
                      ? "bg-slate-50/40 border-slate-100 opacity-50 cursor-not-allowed"
                      : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/60"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 truncate" title={v.label}>
                      {v.label}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono truncate">
                      {formatUSD(v.weightedUnitPriceUSD)}/{activeProduct?.uom} · {v.poCount} POs · {v.countries.join(", ")}
                    </div>
                  </div>
                  <div
                    className={`w-4 h-4 rounded-[3px] border shrink-0 mt-0.5 flex items-center justify-center ${
                      isSelected ? "text-white border-transparent" : "border-slate-300 bg-white"
                    }`}
                    style={isSelected && color ? { backgroundColor: color.hex } : undefined}
                  >
                    {isSelected && <Check className="w-3 h-3" />}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Yearly Multi-Line Price Chart */}
      <div className="bg-white border border-slate-200 rounded-lg p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-blue-700" />
              2026 Annual Unit Price Trajectory — {activeProduct?.productName ?? "Product"}{" "}
              {activeProduct ? `(${activeProduct.packingSize})` : ""}
            </h2>
            <p className="text-xs text-slate-500">
              Monthly weighted unit price (USD per {activeProduct?.uom ?? "unit"}) across Jan–Dec 2026 for up to 5 selected vendors
            </p>
          </div>
          {showBaseline && activeProduct?.avgBaselineUSD && (
            <div className="text-xs font-mono tabular-nums text-amber-700 font-medium">
              --- Baseline: {formatUSD(activeProduct.avgBaselineUSD)} / {activeProduct.uom}
            </div>
          )}
        </div>

        {vendorSeries.length === 0 ? (
          <div className="h-64 flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 rounded">
            Select a product and at least one vendor to render the 2026 annual price comparison chart.
          </div>
        ) : (
          <div>
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="w-full h-72 select-none"
              role="img"
              aria-label="2026 Annual Vendor Unit Price Comparison Chart"
            >
              {/* Horizontal gridlines & Y ticks */}
              {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                const val = yBounds.min + (yBounds.max - yBounds.min) * t;
                const y = getY(val);
                return (
                  <g key={t}>
                    <line
                      x1={padL}
                      x2={svgW - padR}
                      y1={y}
                      y2={y}
                      stroke="#e2e8f0"
                      strokeWidth={1}
                    />
                    <text
                      x={padL - 8}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-slate-500 text-[10px] font-mono"
                    >
                      {formatUSD(val, val >= 100 ? 0 : 2)}
                    </text>
                  </g>
                );
              })}

              {/* Vertical month gridlines & hover columns */}
              {MONTHS_2026.map((m) => {
                const cx = getX(m.index);
                const colW = plotW / 11;
                const isHovered = hoveredMonthIdx === m.index;
                return (
                  <g
                    key={m.label}
                    onMouseEnter={() => setHoveredMonthIdx(m.index)}
                    onMouseLeave={() => setHoveredMonthIdx(null)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={cx - colW / 2}
                      y={padT}
                      width={colW}
                      height={plotH + 22}
                      fill={isHovered ? "#f8fafc" : "transparent"}
                    />
                    <line
                      x1={cx}
                      x2={cx}
                      y1={padT}
                      y2={padT + plotH}
                      stroke={isHovered ? "#cbd5e1" : "#f1f5f9"}
                      strokeWidth={1}
                    />
                    <text
                      x={cx}
                      y={padT + plotH + 16}
                      textAnchor="middle"
                      className={`text-[11px] font-mono ${
                        isHovered ? "fill-slate-900 font-semibold" : "fill-slate-600"
                      }`}
                    >
                      {m.label}
                    </text>
                    <text
                      x={cx}
                      y={padT + plotH + 29}
                      textAnchor="middle"
                      className="fill-slate-400 text-[9px] font-mono"
                    >
                      {m.quarter}
                    </text>
                  </g>
                );
              })}

              {/* Baseline USD dashed horizontal line */}
              {showBaseline && activeProduct?.avgBaselineUSD && (
                <line
                  x1={padL}
                  x2={svgW - padR}
                  y1={getY(activeProduct.avgBaselineUSD)}
                  y2={getY(activeProduct.avgBaselineUSD)}
                  stroke="#d97706"
                  strokeWidth={1.5}
                  strokeDasharray="6 4"
                />
              )}

              {/* Vendor lines & points */}
              {vendorSeries.map((series) => {
                if (series.points.length === 0) return null;
                const polylinePoints = series.points
                  .map((pt) => `${getX(pt.monthIndex)},${getY(pt.weightedPrice)}`)
                  .join(" ");

                return (
                  <g key={series.vendorId}>
                    {series.points.length > 1 && (
                      <polyline
                        fill="none"
                        stroke={series.color.hex}
                        strokeWidth={2.5}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        points={polylinePoints}
                      />
                    )}
                    {series.points.map((pt) => {
                      const cx = getX(pt.monthIndex);
                      const cy = getY(pt.weightedPrice);
                      const isHovered = hoveredMonthIdx === pt.monthIndex;
                      return (
                        <g key={`${series.vendorId}-${pt.monthIndex}`}>
                          <circle
                            cx={cx}
                            cy={cy}
                            r={isHovered ? 5.5 : 4}
                            fill="#ffffff"
                            stroke={series.color.hex}
                            strokeWidth={2.5}
                          />
                        </g>
                      );
                    })}
                  </g>
                );
              })}
            </svg>

            {/* Hover Inspection Bar */}
            <div className="mt-2 pt-2.5 border-t border-slate-100 text-xs">
              {hoveredMonthIdx !== null ? (
                <div className="space-y-1.5">
                  <div className="font-mono font-semibold text-slate-900">
                    {MONTHS_2026[hoveredMonthIdx - 1]?.label} 2026 (
                    {MONTHS_2026[hoveredMonthIdx - 1]?.quarter}) Breakdown
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {vendorSeries.map((s) => {
                      const pt = s.points.find((p) => p.monthIndex === hoveredMonthIdx);
                      return (
                        <div
                          key={s.vendorId}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-slate-200 bg-slate-50"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-[2px] shrink-0"
                              style={{ backgroundColor: s.color.hex }}
                            />
                            <div className="min-w-0">
                              <div className="font-medium text-slate-900 truncate">
                                {s.meta.label}
                              </div>
                              <div className="text-[10px] text-slate-500 font-mono truncate">
                                {pt
                                  ? `${formatNum(pt.qty, 0)} ${activeProduct?.uom} · ${pt.locations.join(", ")} · ${pt.incoterms.join("/")}`
                                  : "No POs in this month"}
                              </div>
                            </div>
                          </div>
                          <div className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                            {pt ? formatUSD(pt.weightedPrice) : "—"}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="text-slate-400">
                  Hover over any month (Jan–Dec) on the chart to inspect exact unit prices, quantities, locations, and incoterms across the selected vendors.
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Annual Side-by-Side Vendor Comparison Table */}
      {vendorSeries.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              2026 Annual Vendor Comparison Summary ({vendorSeries.length} Selected)
            </h2>
            <p className="text-xs text-slate-500">
              Side-by-side price, quantity, location, and incoterm summary for {activeProduct?.productName} ({activeProduct?.packingSize})
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-3">Vendor</th>
                  <th className="py-2.5 px-3">Countries Served</th>
                  <th className="py-2.5 px-3">Incoterms</th>
                  <th className="py-2.5 px-3 text-right">POs / Lines</th>
                  <th className="py-2.5 px-3 text-right">Total Qty</th>
                  <th className="py-2.5 px-3 text-right">2026 Spend (USD)</th>
                  <th className="py-2.5 px-3 text-right">Wtd Avg Price</th>
                  <th className="py-2.5 px-3 text-right">Median Price</th>
                  <th className="py-2.5 px-3 text-right">Min – Max</th>
                  <th className="py-2.5 px-3 text-right">vs Lowest Selected</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {vendorSeries.map((s) => {
                  const spreadPct =
                    lowestVendorPrice > 0
                      ? ((s.meta.weightedUnitPriceUSD - lowestVendorPrice) / lowestVendorPrice) * 100
                      : 0;
                  return (
                    <tr key={s.vendorId} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-[2px] shrink-0"
                            style={{ backgroundColor: s.color.hex }}
                          />
                          <div>
                            <div className="font-semibold text-slate-900">{s.meta.label}</div>
                            <div className="text-[11px] font-mono text-slate-500">
                              {s.meta.subLabel}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">
                        {s.meta.countries.join(", ")}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700">
                        {s.meta.incoterms.join(", ")}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {s.meta.poCount} / {s.meta.lineCount}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                        {formatNum(s.meta.totalQty, activeProduct?.uom === "M3" ? 1 : 0)}{" "}
                        <span className="text-slate-400">{activeProduct?.uom}</span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatCompactUSD(s.meta.totalSpendUSD)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatUSD(s.meta.weightedUnitPriceUSD)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {formatUSD(s.meta.medianUnitPriceUSD)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[11px] text-slate-600">
                        {formatUSD(s.meta.minUnitPriceUSD)} – {formatUSD(s.meta.maxUnitPriceUSD)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {spreadPct <= 0.01 ? (
                          <span className="inline-block px-2 py-0.5 text-[11px] font-semibold rounded border bg-emerald-50 text-emerald-700 border-emerald-200">
                            Lowest Price
                          </span>
                        ) : (
                          <span className="text-rose-700 font-semibold">
                            +{spreadPct.toFixed(1)}%
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
