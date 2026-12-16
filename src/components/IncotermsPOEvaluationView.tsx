import React, { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Download } from "lucide-react";
import type {
  IncotermComparisonRow,
  POEvaluationSummary,
  PORecord,
} from "../types/procurement";
import { formatCompactUSD, formatNum, formatUSD } from "../utils/procurementStats";

interface IncotermsPOEvaluationViewProps {
  incoterms: IncotermComparisonRow[];
  poEvaluations: POEvaluationSummary[];
  filteredRecords: PORecord[];
}

export const IncotermsPOEvaluationView: React.FC<IncotermsPOEvaluationViewProps> = ({
  incoterms,
  poEvaluations,
  filteredRecords,
}) => {
  const [ledgerMode, setLedgerMode] = useState<"po" | "lines">("po");
  const [expandedPO, setExpandedPO] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [page, setPage] = useState<number>(1);
  const pageSize = 40;

  const filteredPOs = useMemo(() => {
    if (statusFilter === "ALL") return poEvaluations;
    return poEvaluations.filter((po) => po.evaluationStatus === statusFilter);
  }, [poEvaluations, statusFilter]);

  const activeItemsCount = ledgerMode === "po" ? filteredPOs.length : filteredRecords.length;
  const totalPages = Math.max(1, Math.ceil(activeItemsCount / pageSize));
  const safePage = Math.min(page, totalPages);

  const pagedPOs = useMemo(
    () => filteredPOs.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredPOs, safePage]
  );
  const pagedLines = useMemo(
    () => filteredRecords.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredRecords, safePage]
  );

  const maxIncotermSpend = Math.max(1, ...incoterms.map((i) => i.totalSpendUSD));

  const exportCurrentCSV = () => {
    const escapeCell = (v: string | number | null | undefined) => {
      const s = v === null || v === undefined ? "" : String(v);
      return `"${s.replace(/"/g, '""')}"`;
    };

    const headers = [
      "PO #",
      "Line",
      "Posting Date",
      "Month",
      "Quarter",
      "Year",
      "Product Name",
      "Packing Size",
      "Make",
      "Material Description",
      "Material #",
      "Country",
      "Plant",
      "Plant Name",
      "Region",
      "Incoterm1",
      "Incoterm2",
      "Vendor #",
      "Vendor Name",
      "Contract",
      "Quantity",
      "UOM",
      "Unit Price USD",
      "Amount w/o Tax USD",
      "Tax USD",
      "Total PO Line USD",
      "Total PO Price USD",
      "Baseline USD",
      "Savings USD",
      "Savings Flag",
    ];

    const lines = [
      headers.map(escapeCell).join(","),
      ...filteredRecords.map((r) =>
        [
          r.poDisplayId,
          r.poLineItem,
          r.postingDate,
          r.calendarMonth,
          r.calendarQuarter,
          r.calendarYear,
          r.productName,
          r.packingSize,
          r.make,
          r.materialDescription,
          r.materialNumber,
          r.country,
          r.plant,
          r.plantName,
          r.region,
          r.incoterm1,
          r.incoterm2,
          r.vendorNumber,
          r.vendorName,
          r.onOffContract,
          r.quantity,
          r.uom,
          r.unitPriceUSD ?? "",
          r.amountWoTaxUSD,
          r.taxAmountUSD,
          r.totalSpendUSD,
          r.poTotalSpendUSD,
          r.baselineUSD ?? "",
          r.savingsUSD,
          r.savingsFlag,
        ]
          .map(escapeCell)
          .join(",")
      ),
    ];

    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `stratagem_po_2026_evaluation_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Incoterms vs Price vs Quantity Matrix */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">
            Incoterms vs. Unit Pricing &amp; Order Quantity Evaluation
          </h2>
          <p className="text-xs text-slate-500">
            Compares commercial delivery terms (FCA, FOB, EXW, DDP, Unspecified) against average order size, weighted unit pricing, and contract compliance
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3">Incoterm</th>
                <th className="py-2.5 px-3">Named Places</th>
                <th className="py-2.5 px-3 text-right">POs / Lines</th>
                <th className="py-2.5 px-3 text-right">Vendors</th>
                <th className="py-2.5 px-3 text-right">Total Qty</th>
                <th className="py-2.5 px-3 text-right">Avg Qty / PO</th>
                <th className="py-2.5 px-3 text-right">Wtd Unit Price</th>
                <th className="py-2.5 px-3 text-right">Median Price</th>
                <th className="py-2.5 px-3 text-right">On-Contract %</th>
                <th className="py-2.5 px-3 text-right">vs Baseline</th>
                <th className="py-2.5 px-3 min-w-[160px]">Total Spend (USD)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {incoterms.map((inc) => (
                <tr key={inc.incoterm} className="hover:bg-slate-50/80">
                  <td className="py-2.5 px-3 font-mono font-semibold text-slate-900">
                    {inc.incoterm}
                  </td>
                  <td className="py-2.5 px-3 text-[11px] text-slate-600 max-w-[200px] truncate">
                    {inc.namedPlaces.length > 0 ? inc.namedPlaces.join(", ") : "—"}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                    {inc.poCount} / {inc.lineCount}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                    {inc.vendorCount}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                    {formatNum(inc.totalQuantity, 0)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                    {formatNum(inc.avgOrderQty, 1)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {formatUSD(inc.weightedUnitPriceUSD)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                    {formatUSD(inc.medianUnitPriceUSD)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                    {inc.onContractPct.toFixed(1)}%
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {inc.avgBaselineVariancePct !== null ? (
                      <span
                        className={
                          inc.avgBaselineVariancePct > 3
                            ? "text-rose-700 font-semibold"
                            : inc.avgBaselineVariancePct < -1
                            ? "text-emerald-700 font-semibold"
                            : "text-slate-700"
                        }
                      >
                        {inc.avgBaselineVariancePct > 0 ? "+" : ""}
                        {inc.avgBaselineVariancePct.toFixed(1)}%
                      </span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-2 bg-slate-100 rounded-[2px] overflow-hidden">
                        <div
                          className="h-full bg-blue-700"
                          style={{
                            width: `${Math.max(2, (inc.totalSpendUSD / maxIncotermSpend) * 100)}%`,
                          }}
                        />
                      </div>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 w-16 text-right">
                        {formatCompactUSD(inc.totalSpendUSD)}
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Full PO Evaluation & Line-Item Ledger */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              {ledgerMode === "po"
                ? `Full Purchase Order Evaluation (${filteredPOs.length} POs)`
                : `Complete Line-Item Procurement Ledger (${filteredRecords.length} rows)`}
            </h2>
            <p className="text-xs text-slate-500">
              Includes Posting Date, Month/Quarter/Year, Product Name, Packing Size, Make, Material #, Country, Plant, Region, Incoterm, Vendor, Unit Price, Total PO Price &amp; Qty
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex border border-slate-200 rounded bg-slate-50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setLedgerMode("po");
                  setPage(1);
                }}
                className={`px-2.5 py-1 rounded-[3px] font-medium ${
                  ledgerMode === "po"
                    ? "bg-white text-slate-900 shadow-xs border border-slate-200"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                PO Evaluation ({poEvaluations.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setLedgerMode("lines");
                  setPage(1);
                }}
                className={`px-2.5 py-1 rounded-[3px] font-medium ${
                  ledgerMode === "lines"
                    ? "bg-white text-slate-900 shadow-xs border border-slate-200"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                All Line Items ({filteredRecords.length})
              </button>
            </div>

            {ledgerMode === "po" && (
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="h-8 px-2 text-xs border border-slate-200 rounded bg-slate-50 text-slate-800"
              >
                <option value="ALL">All Evaluation Statuses</option>
                <option value="Nominal">Nominal</option>
                <option value="Variance Alert">Variance Alert (&gt;5% over baseline)</option>
                <option value="Outlier">Outlier Flagged</option>
                <option value="No Baseline">No Baseline</option>
                <option value="Credit / Reversal">Credit / Reversal</option>
                <option value="Freight / Zero-Qty">Freight / Zero-Qty</option>
              </select>
            )}

            <button
              type="button"
              onClick={exportCurrentCSV}
              className="h-8 px-3 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export Filtered CSV
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          {ledgerMode === "po" ? (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-3 w-8" />
                  <th className="py-2.5 px-3">PO # / Posting Date</th>
                  <th className="py-2.5 px-3">Cal. Period</th>
                  <th className="py-2.5 px-3">Product / Packing / Make / Mat #</th>
                  <th className="py-2.5 px-3">Country / Plant / Region</th>
                  <th className="py-2.5 px-3">Incoterm</th>
                  <th className="py-2.5 px-3">Vendor # / Name</th>
                  <th className="py-2.5 px-3 text-right">Qty / UOM</th>
                  <th className="py-2.5 px-3 text-right">Wtd Unit Price</th>
                  <th className="py-2.5 px-3 text-right">Total PO Price</th>
                  <th className="py-2.5 px-3 text-right">Evaluation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {pagedPOs.map((po) => {
                  const isOpen = expandedPO === po.poDisplayId;
                  return (
                    <React.Fragment key={po.poDisplayId}>
                      <tr
                        onClick={() => setExpandedPO(isOpen ? null : po.poDisplayId)}
                        className="hover:bg-slate-50 cursor-pointer"
                      >
                        <td className="py-2.5 px-3 text-slate-400">
                          {isOpen ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="font-mono font-semibold text-slate-900">
                            {po.poDisplayId}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {po.postingDate} · {po.lineCount} line{po.lineCount > 1 ? "s" : ""}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                          {po.calendarMonth} · {po.calendarQuarter} {po.calendarYear}
                        </td>
                        <td className="py-2.5 px-3 max-w-[240px]">
                          <div className="font-semibold text-slate-900 truncate" title={po.materialsSummary}>
                            {po.materialsSummary}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono truncate">
                            {po.packingSizes.join(", ")} · Make: {po.make} · #{po.materialNumbers.join(", ")}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 max-w-[210px]">
                          <div className="font-medium text-slate-900 truncate">
                            {po.country} — {po.plantCity || po.plantName}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate" title={`${po.plant} ${po.plantName} · ${po.region}`}>
                            Plant {po.plant} · {po.region}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                          <div>{po.incoterm1}</div>
                          {po.incoterm2 && (
                            <div className="text-[10px] text-slate-400 truncate max-w-[110px]">
                              {po.incoterm2}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 max-w-[200px]">
                          <div className="font-medium text-slate-900 truncate" title={po.vendorName}>
                            {po.vendorName}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">
                            #{po.vendorNumber} · {po.onOffContract}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatNum(po.totalQuantity, po.uom === "M3" ? 1 : 0)}{" "}
                          <span className="text-slate-400">{po.uom}</span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                          {po.weightedUnitPriceUSD !== null
                            ? formatUSD(po.weightedUnitPriceUSD)
                            : "—"}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          <div>{formatUSD(po.totalPOPriceUSD, 0)}</div>
                          <div className="text-[10px] text-slate-400 font-normal">
                            Net: {formatCompactUSD(po.amountWoTaxUSD)}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <StatusTag status={po.evaluationStatus} />
                        </td>
                      </tr>

                      {isOpen && (
                        <tr className="bg-slate-50/90">
                          <td colSpan={11} className="px-6 py-3 border-b border-slate-200">
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                              Line-Item Breakdown for {po.poDisplayId} ({po.docType})
                            </div>
                            <table className="w-full text-left border border-slate-200 bg-white rounded">
                              <thead>
                                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-semibold uppercase text-slate-500">
                                  <th className="py-1.5 px-2.5">Line</th>
                                  <th className="py-1.5 px-2.5">Posting Date</th>
                                  <th className="py-1.5 px-2.5">Material Description</th>
                                  <th className="py-1.5 px-2.5">G/L Account</th>
                                  <th className="py-1.5 px-2.5">Doc Curr</th>
                                  <th className="py-1.5 px-2.5 text-right">Qty / UOM</th>
                                  <th className="py-1.5 px-2.5 text-right">Unit Price USD</th>
                                  <th className="py-1.5 px-2.5 text-right">Baseline USD</th>
                                  <th className="py-1.5 px-2.5 text-right">Line Total USD</th>
                                  <th className="py-1.5 px-2.5">Savings% Flag</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 text-[11px] font-mono tabular-nums">
                                {po.lines.map((line) => (
                                  <tr key={line.id}>
                                    <td className="py-1.5 px-2.5 text-slate-600">{line.poLineItem}</td>
                                    <td className="py-1.5 px-2.5 text-slate-600">{line.postingDate}</td>
                                    <td className="py-1.5 px-2.5 font-sans text-slate-900">
                                      {line.materialDescription}
                                    </td>
                                    <td className="py-1.5 px-2.5 font-sans text-slate-600">
                                      {line.glAccountDesc}
                                    </td>
                                    <td className="py-1.5 px-2.5 text-slate-600">
                                      {formatNum(line.amountInDocCurr, 0)} {line.documentCurrency}
                                    </td>
                                    <td className="py-1.5 px-2.5 text-right text-slate-800">
                                      {formatNum(line.quantity, 2)} {line.uom}
                                    </td>
                                    <td className="py-1.5 px-2.5 text-right font-semibold text-slate-900">
                                      {formatUSD(line.unitPriceUSD)}
                                    </td>
                                    <td className="py-1.5 px-2.5 text-right text-slate-500">
                                      {formatUSD(line.baselineUSD)}
                                    </td>
                                    <td className="py-1.5 px-2.5 text-right font-semibold text-slate-900">
                                      {formatUSD(line.totalSpendUSD)}
                                    </td>
                                    <td className="py-1.5 px-2.5 font-sans text-slate-600">
                                      {line.savingsFlag}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-3">PO # / Line</th>
                  <th className="py-2.5 px-3">Posting Date (M/Q/Y)</th>
                  <th className="py-2.5 px-3">Product / Packing / Make / Mat #</th>
                  <th className="py-2.5 px-3">Country / Plant / Region</th>
                  <th className="py-2.5 px-3">Incoterm</th>
                  <th className="py-2.5 px-3">Vendor # / Name</th>
                  <th className="py-2.5 px-3 text-right">Qty / UOM</th>
                  <th className="py-2.5 px-3 text-right">Unit Price USD</th>
                  <th className="py-2.5 px-3 text-right">Line Total USD</th>
                  <th className="py-2.5 px-3 text-right">Total PO Price</th>
                  <th className="py-2.5 px-3">Flag</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {pagedLines.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/80">
                    <td className="py-2 px-3 font-mono whitespace-nowrap">
                      <div className="font-semibold text-slate-900">{r.poDisplayId}</div>
                      <div className="text-[11px] text-slate-500">Line {r.poLineItem}</div>
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px] whitespace-nowrap">
                      <div className="text-slate-900">{r.postingDate}</div>
                      <div className="text-slate-500">
                        {r.calendarMonth} · {r.calendarQuarter} {r.calendarYear}
                      </div>
                    </td>
                    <td className="py-2 px-3 max-w-[230px]">
                      <div className="font-semibold text-slate-900 truncate" title={r.materialDescription}>
                        {r.productName}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 truncate">
                        {r.packingSize} · {r.make} · #{r.materialNumber}
                      </div>
                    </td>
                    <td className="py-2 px-3 max-w-[200px]">
                      <div className="text-slate-900 truncate">
                        {r.country} — {r.plantCity || r.plantName}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        Plant {r.plant} · {r.region}
                      </div>
                    </td>
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                      {r.incotermFull}
                    </td>
                    <td className="py-2 px-3 max-w-[190px]">
                      <div className="text-slate-900 truncate" title={r.vendorName}>
                        {r.vendorName}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        #{r.vendorNumber} · {r.onOffContract}
                      </div>
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {formatNum(r.quantity, r.uom === "M3" ? 2 : 0)} {r.uom}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {formatUSD(r.unitPriceUSD)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {formatUSD(r.totalSpendUSD, 2)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {formatUSD(r.poTotalSpendUSD, 0)}
                    </td>
                    <td className="py-2 px-3 text-[11px] text-slate-600 whitespace-nowrap">
                      {r.savingsFlag}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination */}
        <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-600">
          <span className="font-mono tabular-nums">
            Page {safePage} of {totalPages} ({activeItemsCount} total)
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2.5 py-1 bg-white border border-slate-200 rounded disabled:opacity-40 hover:bg-slate-100"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-2.5 py-1 bg-white border border-slate-200 rounded disabled:opacity-40 hover:bg-slate-100"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const StatusTag: React.FC<{ status: POEvaluationSummary["evaluationStatus"] }> = ({ status }) => {
  const styles: Record<POEvaluationSummary["evaluationStatus"], string> = {
    Nominal: "bg-emerald-50 text-emerald-700 border-emerald-200",
    "Variance Alert": "bg-amber-50 text-amber-800 border-amber-200",
    Outlier: "bg-rose-50 text-rose-700 border-rose-200",
    "Credit / Reversal": "bg-slate-100 text-slate-700 border-slate-300",
    "No Baseline": "bg-slate-50 text-slate-600 border-slate-200",
    "Freight / Zero-Qty": "bg-slate-50 text-slate-600 border-slate-200",
  };
  return (
    <span
      className={`inline-block px-2 py-0.5 text-[11px] font-medium rounded border ${styles[status]}`}
    >
      {status}
    </span>
  );
};
