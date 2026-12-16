import React, { useMemo, useState } from "react";
import type {
  ProductPricingStats,
  VendorLocationComparisonRow,
} from "../types/procurement";
import { formatCompactUSD, formatNum, formatUSD } from "../utils/procurementStats";

interface LocationVendorMatrixViewProps {
  productStats: ProductPricingStats[];
  vendorLocations: VendorLocationComparisonRow[];
  selectedProductKey: string;
  onSelectProductKey: (key: string) => void;
}

export const LocationVendorMatrixView: React.FC<LocationVendorMatrixViewProps> = ({
  productStats,
  vendorLocations,
  selectedProductKey,
  onSelectProductKey,
}) => {
  const [locationA, setLocationA] = useState<string>("ALL");
  const [locationB, setLocationB] = useState<string>("ALL");

  const activeProductKey =
    selectedProductKey === "ALL" ||
    productStats.some((p) => `${p.materialNumber}|${p.packingSize}|${p.uom}` === selectedProductKey)
      ? selectedProductKey
      : productStats[0]
      ? `${productStats[0].materialNumber}|${productStats[0].packingSize}|${productStats[0].uom}`
      : "ALL";

  const scopedRows = useMemo(() => {
    if (activeProductKey === "ALL") return vendorLocations;
    return vendorLocations.filter(
      (r) => `${r.materialNumber}|${r.packingSize}|${r.uom}` === activeProductKey
    );
  }, [vendorLocations, activeProductKey]);

  const activeProductMeta = useMemo(
    () =>
      productStats.find(
        (p) => `${p.materialNumber}|${p.packingSize}|${p.uom}` === activeProductKey
      ) ?? null,
    [productStats, activeProductKey]
  );

  const uniqueLocations = useMemo(() => {
    const locs = new Set<string>();
    for (const r of scopedRows) {
      locs.add(`${r.country} — ${r.plantCity || r.plantName} (${r.plant})`);
    }
    return [...locs].sort((a, b) => a.localeCompare(b));
  }, [scopedRows]);

  const sideBySideA = useMemo(() => {
    if (locationA === "ALL") return [];
    return scopedRows
      .filter((r) => `${r.country} — ${r.plantCity || r.plantName} (${r.plant})` === locationA)
      .sort((a, b) => a.weightedUnitPriceUSD - b.weightedUnitPriceUSD);
  }, [scopedRows, locationA]);

  const sideBySideB = useMemo(() => {
    if (locationB === "ALL") return [];
    return scopedRows
      .filter((r) => `${r.country} — ${r.plantCity || r.plantName} (${r.plant})` === locationB)
      .sort((a, b) => a.weightedUnitPriceUSD - b.weightedUnitPriceUSD);
  }, [scopedRows, locationB]);

  const chartRows = useMemo(
    () => [...scopedRows].sort((a, b) => a.weightedUnitPriceUSD - b.weightedUnitPriceUSD).slice(0, 14),
    [scopedRows]
  );
  const maxChartPrice = Math.max(
    1,
    activeProductMeta?.avgBaselineUSD ?? 0,
    ...chartRows.map((r) => r.weightedUnitPriceUSD)
  );

  return (
    <div className="space-y-4">
      {/* Selector & Location A vs B Comparator */}
      <div className="bg-white border border-slate-200 rounded-lg p-4">
        <div className="flex flex-wrap items-end justify-between gap-4 pb-3 border-b border-slate-100">
          <div className="min-w-[260px] flex-1">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Benchmark Material, Packing Size &amp; UOM
            </label>
            <select
              value={activeProductKey}
              onChange={(e) => {
                onSelectProductKey(e.target.value);
                setLocationA("ALL");
                setLocationB("ALL");
              }}
              className="w-full h-9 px-2.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded text-slate-900"
            >
              <option value="ALL">All Materials &amp; Packing Sizes ({vendorLocations.length} Vendor-Site Pairs)</option>
              {productStats.map((p) => {
                const k = `${p.materialNumber}|${p.packingSize}|${p.uom}`;
                return (
                  <option key={k} value={k}>
                    {p.productName} — {p.packingSize} ({p.uom}) · Mat #{p.materialNumber} · {p.vendorCount} vendors / {p.locationCount} sites
                  </option>
                );
              })}
            </select>
          </div>

          <div className="min-w-[210px]">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Compare Location A
            </label>
            <select
              value={locationA}
              onChange={(e) => setLocationA(e.target.value)}
              className="w-full h-9 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded text-slate-900"
            >
              <option value="ALL">Select Location A...</option>
              {uniqueLocations.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-[210px]">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
              vs. Location B
            </label>
            <select
              value={locationB}
              onChange={(e) => setLocationB(e.target.value)}
              className="w-full h-9 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded text-slate-900"
            >
              <option value="ALL">Select Location B...</option>
              {uniqueLocations.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Side-by-Side Location A vs Location B Comparison Panel */}
        {(locationA !== "ALL" || locationB !== "ALL") && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3">
            <LocationCompareCard title={`Location A: ${locationA === "ALL" ? "Not selected" : locationA}`} rows={sideBySideA} />
            <LocationCompareCard title={`Location B: ${locationB === "ALL" ? "Not selected" : locationB}`} rows={sideBySideB} />
          </div>
        )}
      </div>

      {/* Horizontal Vendor-Location Price Benchmark Chart */}
      {activeProductMeta && chartRows.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Unit Price Comparison by Vendor &amp; Delivery Location — {activeProductMeta.productName} ({activeProductMeta.packingSize})
              </h2>
              <p className="text-xs text-slate-500">
                Ranked lowest-to-highest weighted unit price (USD per {activeProductMeta.uom})
              </p>
            </div>
            <div className="flex items-center gap-4 text-[11px] font-mono tabular-nums text-slate-600">
              <span>Median: {formatUSD(activeProductMeta.medianUnitPriceUSD)}</span>
              {activeProductMeta.avgBaselineUSD && (
                <span className="text-amber-700 font-semibold">
                  Baseline: {formatUSD(activeProductMeta.avgBaselineUSD)}
                </span>
              )}
            </div>
          </div>

          <div className="space-y-2">
            {chartRows.map((row) => {
              const widthPct = Math.max(3, (row.weightedUnitPriceUSD / maxChartPrice) * 100);
              const isBest = row.priceRankInGroup === 1;
              return (
                <div key={row.key} className="grid grid-cols-12 items-center gap-2 text-xs">
                  <div className="col-span-5 sm:col-span-4 truncate">
                    <span className="font-mono text-[11px] text-slate-400 mr-1.5">
                      #{row.priceRankInGroup}
                    </span>
                    <span className="font-medium text-slate-900" title={row.vendorName}>
                      {row.vendorName}
                    </span>
                    <div className="text-[10px] text-slate-500 truncate pl-5">
                      {row.country} · {row.plantCity || row.plantName} ({row.incotermsUsed.join("/")})
                    </div>
                  </div>
                  <div className="col-span-4 sm:col-span-6 relative h-5 bg-slate-100 rounded-[2px] flex items-center">
                    <div
                      className={`h-full rounded-[2px] ${
                        isBest ? "bg-emerald-600" : "bg-blue-700"
                      }`}
                      style={{ width: `${Math.min(100, widthPct)}%` }}
                    />
                    {activeProductMeta.avgBaselineUSD && (
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-amber-600"
                        style={{
                          left: `${Math.min(
                            99,
                            (activeProductMeta.avgBaselineUSD / maxChartPrice) * 100
                          )}%`,
                        }}
                        title={`Baseline: ${formatUSD(activeProductMeta.avgBaselineUSD)}`}
                      />
                    )}
                  </div>
                  <div className="col-span-3 sm:col-span-2 text-right font-mono tabular-nums">
                    <span className="font-semibold text-slate-900">
                      {formatUSD(row.weightedUnitPriceUSD)}
                    </span>
                    <span className="text-[10px] text-slate-500 ml-1">/{row.uom}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Full Vendor-Location Matrix Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Vendor &amp; Location Pricing Matrix ({scopedRows.length} entries)
            </h2>
            <p className="text-xs text-slate-500">
              Compare vendor origin, delivery plant/country, incoterms, order quantities, and price competitiveness
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3">Rank</th>
                <th className="py-2.5 px-3">Product &amp; Packing Size</th>
                <th className="py-2.5 px-3">Vendor # / Name / Make</th>
                <th className="py-2.5 px-3">Delivery Location (Country / Plant / Region)</th>
                <th className="py-2.5 px-3">Vendor Origin</th>
                <th className="py-2.5 px-3">Incoterms &amp; Contract</th>
                <th className="py-2.5 px-3 text-right">Qty Ordered</th>
                <th className="py-2.5 px-3 text-right">Total Spend (USD)</th>
                <th className="py-2.5 px-3 text-right">Wtd Unit Price</th>
                <th className="py-2.5 px-3 text-right">Min – Max</th>
                <th className="py-2.5 px-3 text-right">vs Median / Base</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {scopedRows.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-10 text-center text-slate-400">
                    No valid unit-price vendor/location rows match the current filter.
                  </td>
                </tr>
              ) : (
                scopedRows.map((row) => (
                  <tr key={row.key} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                      <span
                        className={`inline-block px-1.5 py-0.5 text-[11px] font-semibold rounded border ${
                          row.priceRankInGroup === 1
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-slate-50 text-slate-700 border-slate-200"
                        }`}
                      >
                        #{row.priceRankInGroup}/{row.groupVendorCount}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-900">{row.productName}</div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {row.packingSize} · Mat #{row.materialNumber}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 max-w-[220px]">
                      <div className="font-medium text-slate-900 truncate" title={row.vendorName}>
                        {row.vendorName}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono truncate">
                        #{row.vendorNumber} · Make: {row.make}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 max-w-[230px]">
                      <div className="font-medium text-slate-900">
                        {row.country} — {row.plantCity || row.plantName}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate" title={`${row.plant} ${row.plantName} · ${row.region}`}>
                        Plant {row.plant} · {row.region}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                      {row.vendorCountry}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="font-mono text-[11px] text-slate-800">
                        {row.incotermsUsed.join(", ")}
                      </div>
                      <div className="text-[11px] text-slate-500">{row.onOffContractMix}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {formatNum(row.totalQuantity, row.uom === "M3" ? 1 : 0)}{" "}
                      <span className="text-slate-400">{row.uom}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {formatCompactUSD(row.totalSpendUSD)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {formatUSD(row.weightedUnitPriceUSD)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[11px] text-slate-600 whitespace-nowrap">
                      {formatUSD(row.minUnitPriceUSD, 0)} – {formatUSD(row.maxUnitPriceUSD, 0)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {row.vsProductMedianPct !== null && (
                        <div
                          className={
                            row.vsProductMedianPct <= -2
                              ? "text-emerald-700 font-semibold"
                              : row.vsProductMedianPct >= 5
                              ? "text-rose-700 font-semibold"
                              : "text-slate-700"
                          }
                        >
                          {row.vsProductMedianPct > 0 ? "+" : ""}
                          {row.vsProductMedianPct.toFixed(1)}% vs Med
                        </div>
                      )}
                      {row.vsBaselinePct !== null && (
                        <div className="text-[10px] text-slate-500">
                          {row.vsBaselinePct > 0 ? "+" : ""}
                          {row.vsBaselinePct.toFixed(1)}% vs Base
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

const LocationCompareCard: React.FC<{
  title: string;
  rows: VendorLocationComparisonRow[];
}> = ({ title, rows }) => (
  <div className="border border-slate-200 rounded bg-slate-50/70 p-3">
    <div className="text-xs font-semibold text-slate-900 mb-2 truncate">{title}</div>
    {rows.length === 0 ? (
      <div className="text-xs text-slate-400 py-3">No pricing records for this location.</div>
    ) : (
      <div className="space-y-2">
        {rows.map((r) => (
          <div
            key={r.key}
            className="flex items-center justify-between gap-2 text-xs bg-white border border-slate-200 rounded px-2.5 py-1.5"
          >
            <div className="min-w-0">
              <div className="font-medium text-slate-900 truncate">{r.vendorName}</div>
              <div className="text-[11px] text-slate-500 font-mono truncate">
                {r.productName} ({r.packingSize}) · {r.incotermsUsed.join("/")} · {formatNum(r.totalQuantity, 0)} {r.uom}
              </div>
            </div>
            <div className="text-right font-mono tabular-nums shrink-0">
              <div className="font-semibold text-slate-900">{formatUSD(r.weightedUnitPriceUSD)}</div>
              <div className="text-[10px] text-slate-500">{r.poCount} POs</div>
            </div>
          </div>
        ))}
      </div>
    )}
  </div>
);
