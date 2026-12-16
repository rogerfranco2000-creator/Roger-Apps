import React, { useState } from "react";
import type {
  GlobalProcurementSummary,
  MonthlyTrendPoint,
  ProductPricingStats,
} from "../types/procurement";
import { formatCompactUSD, formatNum, formatUSD } from "../utils/procurementStats";

interface OverviewStatsViewProps {
  summary: GlobalProcurementSummary;
  productStats: ProductPricingStats[];
  monthlyTrend: MonthlyTrendPoint[];
  onSelectProductForLocationCompare: (productKey: string) => void;
  onSelectProductForVendorChart: (productKey: string) => void;
}

export const OverviewStatsView: React.FC<OverviewStatsViewProps> = ({
  summary,
  productStats,
  monthlyTrend,
  onSelectProductForLocationCompare,
  onSelectProductForVendorChart,
}) => {
  const [hoveredMonth, setHoveredMonth] = useState<MonthlyTrendPoint | null>(null);
  const [sortBy, setSortBy] = useState<"spend" | "variance" | "cv" | "outliers">("spend");

  const sortedProducts = [...productStats].sort((a, b) => {
    if (sortBy === "spend") return b.totalSpendUSD - a.totalSpendUSD;
    if (sortBy === "variance") {
      return Math.abs(b.baselineVariancePct ?? 0) - Math.abs(a.baselineVariancePct ?? 0);
    }
    if (sortBy === "cv") return b.cvPercent - a.cvPercent;
    return b.outlierCount - a.outlierCount;
  });

  const maxMonthlySpend = Math.max(
    1,
    ...monthlyTrend.map((m) => Math.max(m.totalSpendUSD, m.onContractSpendUSD + m.offContractSpendUSD))
  );
  const maxMonthlyUnitPrice = Math.max(
    1,
    ...monthlyTrend.map((m) => m.weightedUnitPriceUSD)
  );

  // Quarter rollup
  const quarterMap = new Map<
    string,
    { quarter: string; spend: number; pos: number; lines: number; savings: number }
  >();
  for (const m of monthlyTrend) {
    const prev = quarterMap.get(m.quarter) ?? {
      quarter: m.quarter,
      spend: 0,
      pos: 0,
      lines: 0,
      savings: 0,
    };
    prev.spend += m.totalSpendUSD;
    prev.pos += m.poCount;
    prev.lines += m.lineCount;
    prev.savings += m.totalSavingsUSD;
    quarterMap.set(m.quarter, prev);
  }
  const quarters = [...quarterMap.values()];

  return (
    <div className="space-y-4">
      {/* KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <KPICell
          label="2026 Total PO Spend"
          value={formatCompactUSD(summary.totalSpendUSD)}
          subValue={`Excl. Tax: ${formatCompactUSD(summary.amountWoTaxUSD)}`}
        />
        <KPICell
          label="Purchase Orders & Lines"
          value={`${formatNum(summary.uniquePOs)} POs`}
          subValue={`${formatNum(summary.totalLines)} lines across ${summary.uniqueCountries} countries`}
        />
        <KPICell
          label="Weighted / Median Unit Price"
          value={formatUSD(summary.weightedUnitPriceUSD)}
          subValue={`Median: ${formatUSD(summary.medianUnitPriceUSD)} | SD: ${formatUSD(summary.stdDevUnitPriceUSD)}`}
        />
        <KPICell
          label="Interquartile Price Range"
          value={`${formatUSD(summary.q1UnitPriceUSD, 0)} – ${formatUSD(summary.q3UnitPriceUSD, 0)}`}
          subValue={`Min ${formatUSD(summary.minUnitPriceUSD, 0)} / Max ${formatUSD(summary.maxUnitPriceUSD, 0)}`}
        />
        <KPICell
          label="On-Contract Compliance"
          value={`${summary.onContractPct.toFixed(1)}%`}
          subValue={`Off-Contract: ${formatCompactUSD(summary.offContractSpendUSD)}`}
          tone={summary.onContractPct >= 80 ? "nominal" : "warn"}
        />
        <KPICell
          label="Net Savings vs Baseline"
          value={formatCompactUSD(summary.totalSavingsUSD)}
          subValue={`${summary.outlierLineCount} outlier lines | ${summary.creditMemoCount} credits`}
          tone={summary.totalSavingsUSD >= 0 ? "nominal" : "alert"}
        />
      </div>

      {/* Monthly & Quarterly Trend */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                2026 Monthly Spend &amp; Weighted Unit Price Trajectory
              </h2>
              <p className="text-xs text-slate-500">
                On-contract vs. off-contract spend bars overlaid with weighted unit price curve
              </p>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-blue-700 inline-block rounded-[2px]" />
                On Contract
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-amber-500 inline-block rounded-[2px]" />
                Off Contract
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-slate-900 inline-block" />
                Weighted Unit Price
              </span>
            </div>
          </div>

          {monthlyTrend.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 rounded">
              No monthly 2026 transactions match the current filter selection.
            </div>
          ) : (
            <div className="relative">
              <svg
                viewBox="0 0 720 220"
                className="w-full h-56 select-none"
                role="img"
                aria-label="2026 Monthly Spend and Unit Price Trend"
              >
                {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                  const y = 180 - ratio * 150;
                  return (
                    <g key={ratio}>
                      <line
                        x1={56}
                        x2={690}
                        y1={y}
                        y2={y}
                        stroke="#e2e8f0"
                        strokeWidth={1}
                      />
                      <text
                        x={50}
                        y={y + 4}
                        textAnchor="end"
                        className="fill-slate-400 text-[10px] font-mono"
                      >
                        {formatCompactUSD(maxMonthlySpend * ratio)}
                      </text>
                    </g>
                  );
                })}

                {monthlyTrend.map((pt, idx) => {
                  const slotWidth = (690 - 66) / monthlyTrend.length;
                  const barW = Math.min(34, slotWidth * 0.58);
                  const x = 66 + idx * slotWidth + (slotWidth - barW) / 2;

                  const onH = Math.max(0, (pt.onContractSpendUSD / maxMonthlySpend) * 150);
                  const offH = Math.max(0, (pt.offContractSpendUSD / maxMonthlySpend) * 150);
                  const yOn = 180 - onH;
                  const yOff = yOn - offH;

                  return (
                    <g
                      key={pt.month}
                      onMouseEnter={() => setHoveredMonth(pt)}
                      onMouseLeave={() => setHoveredMonth(null)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={x - 4}
                        y={20}
                        width={barW + 8}
                        height={165}
                        fill={hoveredMonth?.month === pt.month ? "#f1f5f9" : "transparent"}
                      />
                      <rect x={x} y={yOn} width={barW} height={onH} fill="#1d4ed8" rx={1} />
                      <rect x={x} y={yOff} width={barW} height={offH} fill="#f59e0b" rx={1} />
                      <text
                        x={x + barW / 2}
                        y={197}
                        textAnchor="middle"
                        className="fill-slate-600 text-[10px] font-mono font-medium"
                      >
                        {pt.month}
                      </text>
                      <text
                        x={x + barW / 2}
                        y={209}
                        textAnchor="middle"
                        className="fill-slate-400 text-[9px] font-mono"
                      >
                        {pt.quarter}
                      </text>
                    </g>
                  );
                })}

                {/* Unit Price polyline */}
                {monthlyTrend.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="#0f172a"
                    strokeWidth={2}
                    points={monthlyTrend
                      .map((pt, idx) => {
                        const slotWidth = (690 - 66) / monthlyTrend.length;
                        const cx = 66 + idx * slotWidth + slotWidth / 2;
                        const cy = 180 - (pt.weightedUnitPriceUSD / maxMonthlyUnitPrice) * 140;
                        return `${cx},${cy}`;
                      })
                      .join(" ")}
                  />
                )}
                {monthlyTrend.map((pt, idx) => {
                  const slotWidth = (690 - 66) / monthlyTrend.length;
                  const cx = 66 + idx * slotWidth + slotWidth / 2;
                  const cy = 180 - (pt.weightedUnitPriceUSD / maxMonthlyUnitPrice) * 140;
                  return (
                    <circle
                      key={`dot-${pt.month}`}
                      cx={cx}
                      cy={cy}
                      r={3.2}
                      fill="#ffffff"
                      stroke="#0f172a"
                      strokeWidth={2}
                    />
                  );
                })}
              </svg>

              <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between text-xs text-slate-600 min-h-[24px]">
                {hoveredMonth ? (
                  <div className="flex flex-wrap items-center gap-4 tabular-nums font-mono">
                    <span className="font-semibold text-slate-900">
                      {hoveredMonth.month} ({hoveredMonth.quarter} 2026)
                    </span>
                    <span>Spend: {formatUSD(hoveredMonth.totalSpendUSD, 0)}</span>
                    <span>POs: {hoveredMonth.poCount} ({hoveredMonth.lineCount} lines)</span>
                    <span>Weighted Unit: {formatUSD(hoveredMonth.weightedUnitPriceUSD)}</span>
                    <span>Savings: {formatUSD(hoveredMonth.totalSavingsUSD, 0)}</span>
                  </div>
                ) : (
                  <span className="text-slate-400">
                    Hover over any month column to inspect 2026 monthly spend, PO count, and unit price.
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Quarterly Summary */}
        <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 mb-0.5">
              2026 Calendar Quarter Breakdown
            </h2>
            <p className="text-xs text-slate-500 mb-3">
              Quarterly volume, spend distribution, and baseline savings
            </p>
            <div className="divide-y divide-slate-100 border-t border-b border-slate-100">
              {quarters.length === 0 ? (
                <p className="py-6 text-xs text-slate-400 text-center">No quarter data</p>
              ) : (
                quarters.map((q) => {
                  const pct =
                    summary.totalSpendUSD > 0
                      ? (q.spend / summary.totalSpendUSD) * 100
                      : 0;
                  return (
                    <div key={q.quarter} className="py-2.5">
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-mono font-semibold text-slate-900">
                          {q.quarter} 2026
                        </span>
                        <span className="font-mono tabular-nums font-semibold text-slate-900">
                          {formatUSD(q.spend, 0)}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 rounded-[2px] overflow-hidden mb-1">
                        <div
                          className="h-full bg-blue-700"
                          style={{ width: `${Math.max(2, Math.min(100, pct))}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums font-mono">
                        <span>{q.pos} POs / {q.lines} lines ({pct.toFixed(1)}%)</span>
                        <span className={q.savings >= 0 ? "text-emerald-700" : "text-rose-700"}>
                          Net: {formatCompactUSD(q.savings)}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="mt-3 pt-2 text-[11px] text-slate-500 flex items-center justify-between tabular-nums font-mono">
            <span>Total Tax (USD): {formatCompactUSD(summary.totalTaxUSD)}</span>
            <span>Credits: {formatCompactUSD(summary.creditMemoTotalUSD)}</span>
          </div>
        </div>
      </div>

      {/* Product & Packing Size Statistical Pricing Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              2026 Statistical Pricing Analysis by Product, Packing Size &amp; Make
            </h2>
            <p className="text-xs text-slate-500">
              Descriptive pricing statistics (Weighted Avg, Mean, Median, Q1–Q3 IQR, Min–Max, Std Dev, Baseline Variance &amp; Outliers)
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500">Sort by:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="h-7 px-2 border border-slate-200 rounded bg-slate-50 text-xs text-slate-800"
            >
              <option value="spend">Total Spend (USD)</option>
              <option value="variance">Abs. Baseline Variance %</option>
              <option value="cv">Price Volatility (CV %)</option>
              <option value="outliers">Outlier Line Count</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3">Product / Material #</th>
                <th className="py-2.5 px-3">Packing Size</th>
                <th className="py-2.5 px-3">Make(s)</th>
                <th className="py-2.5 px-3 text-right">Qty / UOM</th>
                <th className="py-2.5 px-3 text-right">Spend (USD)</th>
                <th className="py-2.5 px-3 text-right">Wtd Avg</th>
                <th className="py-2.5 px-3 text-right">Median (P50)</th>
                <th className="py-2.5 px-3 text-right">Q1 – Q3 (IQR)</th>
                <th className="py-2.5 px-3">Min–Max Range</th>
                <th className="py-2.5 px-3 text-right">Std Dev (CV)</th>
                <th className="py-2.5 px-3 text-right">vs Baseline</th>
                <th className="py-2.5 px-3 text-right">Compare</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {sortedProducts.length === 0 ? (
                <tr>
                  <td colSpan={12} className="py-10 text-center text-slate-400">
                    No products match the active filter criteria.
                  </td>
                </tr>
              ) : (
                sortedProducts.map((p) => {
                  const span = p.maxUnitPriceUSD - p.minUnitPriceUSD;
                  const q1Pos = span > 0 ? ((p.q1UnitPriceUSD - p.minUnitPriceUSD) / span) * 100 : 25;
                  const q3Pos = span > 0 ? ((p.q3UnitPriceUSD - p.minUnitPriceUSD) / span) * 100 : 75;
                  const medPos =
                    span > 0 ? ((p.medianUnitPriceUSD - p.minUnitPriceUSD) / span) * 100 : 50;
                  const basePos =
                    span > 0 && p.avgBaselineUSD
                      ? Math.max(0, Math.min(100, ((p.avgBaselineUSD - p.minUnitPriceUSD) / span) * 100))
                      : null;

                  return (
                    <tr key={p.key} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2.5 px-3 align-top">
                        <div className="font-semibold text-slate-900">{p.productName}</div>
                        <div className="text-[11px] font-mono text-slate-500">
                          Mat #{p.materialNumber} · {p.poCount} POs ({p.vendorCount} vendors, {p.locationCount} sites)
                        </div>
                      </td>
                      <td className="py-2.5 px-3 align-top font-mono text-[11px] text-slate-800 whitespace-nowrap">
                        {p.packingSize}
                      </td>
                      <td className="py-2.5 px-3 align-top text-[11px] text-slate-700 max-w-[170px]">
                        <div className="truncate" title={p.makeList.join(", ")}>
                          {p.makeList.slice(0, 2).join(", ")}
                          {p.makeList.length > 2 ? ` +${p.makeList.length - 2}` : ""}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="text-slate-900">{formatNum(p.totalQuantity, p.uom === "M3" ? 1 : 0)}</div>
                        <div className="text-[10px] text-slate-500">{p.uom}</div>
                      </td>
                      <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatUSD(p.totalSpendUSD, 0)}
                      </td>
                      <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatUSD(p.weightedAvgUnitPriceUSD)}
                      </td>
                      <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatUSD(p.medianUnitPriceUSD)}
                      </td>
                      <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        <div>
                          {formatUSD(p.q1UnitPriceUSD, 0)}–{formatUSD(p.q3UnitPriceUSD, 0)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          IQR: {formatUSD(p.iqrUnitPriceUSD)}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 align-top min-w-[130px]">
                        <div className="relative h-4 flex items-center">
                          <div className="w-full h-0.5 bg-slate-200" />
                          <div
                            className="absolute h-2.5 bg-blue-200 border border-blue-600 rounded-[1px]"
                            style={{
                              left: `${Math.max(0, Math.min(96, q1Pos))}%`,
                              width: `${Math.max(4, q3Pos - q1Pos)}%`,
                            }}
                          />
                          <div
                            className="absolute w-0.5 h-3.5 bg-slate-900"
                            style={{ left: `${Math.max(0, Math.min(99, medPos))}%` }}
                            title={`Median: ${formatUSD(p.medianUnitPriceUSD)}`}
                          />
                          {basePos !== null && (
                            <div
                              className="absolute w-1.5 h-1.5 bg-amber-600 rotate-45"
                              style={{ left: `calc(${basePos}% - 3px)` }}
                              title={`Baseline: ${formatUSD(p.avgBaselineUSD)}`}
                            />
                          )}
                        </div>
                        <div className="flex justify-between text-[10px] font-mono tabular-nums text-slate-400">
                          <span>{formatUSD(p.minUnitPriceUSD, 0)}</span>
                          <span>{formatUSD(p.maxUnitPriceUSD, 0)}</span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="text-slate-800">{formatUSD(p.stdDevUnitPriceUSD)}</div>
                        <div className="text-[10px] text-slate-500">{p.cvPercent.toFixed(1)}% CV</div>
                      </td>
                      <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
                        {p.baselineVariancePct !== null ? (
                          <div
                            className={
                              p.baselineVariancePct > 3
                                ? "text-rose-700 font-semibold"
                                : p.baselineVariancePct < -1
                                ? "text-emerald-700 font-semibold"
                                : "text-slate-700"
                            }
                          >
                            {p.baselineVariancePct > 0 ? "+" : ""}
                            {p.baselineVariancePct.toFixed(1)}%
                          </div>
                        ) : (
                          <div className="text-slate-400">No Base</div>
                        )}
                        {p.outlierCount > 0 && (
                          <div className="text-[10px] text-rose-600 font-medium">
                            {p.outlierCount} outlier{p.outlierCount > 1 ? "s" : ""}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectProductForVendorChart(`${p.materialNumber}|${p.packingSize}|${p.uom}`)}
                            className="px-2 py-1 text-[11px] font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded"
                          >
                            Year Chart
                          </button>
                          <button
                            type="button"
                            onClick={() => onSelectProductForLocationCompare(`${p.materialNumber}|${p.packingSize}|${p.uom}`)}
                            className="px-2 py-1 text-[11px] font-medium text-blue-700 hover:text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded"
                          >
                            Locations
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

interface KPICellProps {
  label: string;
  value: string;
  subValue: string;
  tone?: "default" | "nominal" | "warn" | "alert";
}

const KPICell: React.FC<KPICellProps> = ({ label, value, subValue, tone = "default" }) => {
  const valColor =
    tone === "nominal"
      ? "text-emerald-700"
      : tone === "warn"
      ? "text-amber-700"
      : tone === "alert"
      ? "text-rose-700"
      : "text-slate-900";

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-3.5">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1 truncate">
        {label}
      </div>
      <div className={`text-lg font-bold font-mono tabular-nums tracking-tight ${valColor}`}>
        {value}
      </div>
      <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums truncate" title={subValue}>
        {subValue}
      </div>
    </div>
  );
};
