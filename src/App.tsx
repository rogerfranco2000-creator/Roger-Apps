import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  BrainCircuit,
  ClipboardCheck,
  FolderSync,
  MapPin,
  Menu,
  TrendingUp,
  Upload,
  X,
} from "lucide-react";
import { AIAnalystPanel } from "./components/AIAnalystPanel";
import { AnnualVendorChartView } from "./components/AnnualVendorChartView";
import { FilterToolbar } from "./components/FilterToolbar";
import { IncotermsPOEvaluationView } from "./components/IncotermsPOEvaluationView";
import { LocationVendorMatrixView } from "./components/LocationVendorMatrixView";
import { OverviewStatsView } from "./components/OverviewStatsView";
import { WorkspaceSyncPanel } from "./components/WorkspaceSyncPanel";
import type { FilterState, PORecord } from "./types/procurement";
import { parseProcurementCSV } from "./utils/procurementParser";
import {
  applyProcurementFilters,
  buildAIContextSummary,
  computeGlobalSummary,
  computeIncotermComparison,
  computeMonthlyTrend,
  computePOEvaluations,
  computeProductPricingStats,
  computeVendorLocationComparison,
} from "./utils/procurementStats";

type ActiveTab = "overview" | "vendor-chart" | "locations" | "evaluations" | "sync" | "ai";

const DEFAULT_CSV_URL = "/assets/aistudio/Download_CSV_File_3ebfdadd.csv";

const INITIAL_FILTERS: FilterState = {
  search: "",
  year: "2026",
  quarter: "ALL",
  month: "ALL",
  productName: "ALL",
  packingSize: "ALL",
  make: "ALL",
  country: "ALL",
  region: "ALL",
  plant: "ALL",
  vendorName: "ALL",
  incoterm: "ALL",
  contractStatus: "ALL",
  excludeCreditsAndZeroQty: true,
};

const NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  breadcrumb: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    id: "overview",
    label: "2026 Pricing Statistics",
    breadcrumb: "2026 Statistical Pricing Analysis",
    icon: BarChart3,
  },
  {
    id: "vendor-chart",
    label: "Vendor Price Chart (Up to 5)",
    breadcrumb: "Annual Vendor Price Comparison by Product",
    icon: TrendingUp,
  },
  {
    id: "locations",
    label: "Vendor & Location Matrix",
    breadcrumb: "Vendor Pricing by Location",
    icon: MapPin,
  },
  {
    id: "evaluations",
    label: "Incoterms & PO Evaluation",
    breadcrumb: "Incoterms, Quantities & PO Ledger",
    icon: ClipboardCheck,
  },
  {
    id: "sync",
    label: "Folder & Google Sheets",
    breadcrumb: "Local Folder Sync & Google Sheets",
    icon: FolderSync,
  },
  {
    id: "ai",
    label: "Docs & Deep Reasoning",
    breadcrumb: "Document Analysis & High Thinking",
    icon: BrainCircuit,
  },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [records, setRecords] = useState<PORecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string>("");
  const [activeSourceLabel, setActiveSourceLabel] = useState<string>(
    "Download_CSV_File_3ebfdadd.csv (Bundled 2026 Export)"
  );
  const [lastLoadedAt, setLastLoadedAt] = useState<string>("");

  const [filters, setFilters] = useState<FilterState>(INITIAL_FILTERS);
  const [selectedLocationProductKey, setSelectedLocationProductKey] = useState<string>("ALL");
  const [selectedChartProductKey, setSelectedChartProductKey] = useState<string>("");

  const quickUploadRef = useRef<HTMLInputElement | null>(null);

  const loadDefaultCsv = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const res = await fetch(DEFAULT_CSV_URL);
      if (!res.ok) {
        throw new Error(`Unable to fetch bundled CSV (${res.status}).`);
      }
      const text = await res.text();
      const parsed = parseProcurementCSV(text);
      setRecords(parsed);
      setActiveSourceLabel("Download_CSV_File_3ebfdadd.csv (2026 Procurement Export)");
      setLastLoadedAt(new Date().toLocaleString());
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load CSV dataset.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDefaultCsv();
  }, [loadDefaultCsv]);

  const handleLoadCsvText = useCallback((csvText: string, sourceLabel: string) => {
    const parsed = parseProcurementCSV(csvText);
    if (parsed.length === 0) {
      setLoadError(`No valid purchase order rows were detected in "${sourceLabel}".`);
      return;
    }
    setLoadError("");
    setRecords(parsed);
    setActiveSourceLabel(sourceLabel);
    setLastLoadedAt(new Date().toLocaleString());

    // Keep year filter aligned if new file includes other years
    const years = new Set(parsed.map((r) => String(r.calendarYear)));
    setFilters((prev) => ({
      ...prev,
      year: years.has(prev.year) ? prev.year : "ALL",
    }));
  }, []);

  const handleQuickCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    handleLoadCsvText(text, file.name);
    e.target.value = "";
  };

  // Filtered dataset & analytical derivations
  const filteredRecords = useMemo(
    () => applyProcurementFilters(records, filters),
    [records, filters]
  );

  const globalSummary = useMemo(
    () => computeGlobalSummary(filteredRecords),
    [filteredRecords]
  );

  const productStats = useMemo(
    () => computeProductPricingStats(filteredRecords),
    [filteredRecords]
  );

  const vendorLocations = useMemo(
    () => computeVendorLocationComparison(filteredRecords, productStats),
    [filteredRecords, productStats]
  );

  const incoterms = useMemo(
    () => computeIncotermComparison(filteredRecords),
    [filteredRecords]
  );

  const monthlyTrend = useMemo(
    () => computeMonthlyTrend(filteredRecords),
    [filteredRecords]
  );

  const poEvaluations = useMemo(
    () => computePOEvaluations(filteredRecords),
    [filteredRecords]
  );

  const aiContextSummary = useMemo(
    () =>
      buildAIContextSummary(
        filteredRecords,
        globalSummary,
        productStats,
        vendorLocations,
        incoterms,
        monthlyTrend
      ),
    [filteredRecords, globalSummary, productStats, vendorLocations, incoterms, monthlyTrend]
  );

  const currentNav = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-white border-r border-slate-200">
        <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <div className="text-sm font-bold tracking-tight text-slate-900">Stratagem PO</div>
            <div className="text-[11px] text-slate-500">2026 Procurement Ledger</div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full px-3 py-2 text-xs font-medium rounded-md flex items-center gap-2.5 text-left transition-colors ${
                  active
                    ? "bg-slate-900 text-white"
                    : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3.5 border-t border-slate-200 text-[11px] text-slate-500 space-y-1">
          <div className="font-semibold text-slate-700 truncate" title={activeSourceLabel}>
            {activeSourceLabel}
          </div>
          <div className="font-mono tabular-nums">
            {filteredRecords.length} / {records.length} active lines
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-64 max-w-full bg-white border-r border-slate-200 flex flex-col z-50">
            <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900">Stratagem PO</span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full px-3 py-2 text-xs font-medium rounded-md flex items-center gap-2.5 text-left ${
                      active ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-xs text-slate-500 truncate">
              <span className="font-medium text-slate-700">Procurement Ledger</span>
              <span className="mx-2 text-slate-300">/</span>
              <span className="font-semibold text-slate-900">{currentNav.breadcrumb}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <input
              ref={quickUploadRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleQuickCsvUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => setActiveTab("vendor-chart")}
              className={`h-8 px-3 text-xs font-medium rounded inline-flex items-center gap-1.5 whitespace-nowrap border ${
                activeTab === "vendor-chart"
                  ? "bg-slate-900 text-white border-slate-900"
                  : "text-slate-700 bg-white hover:bg-slate-50 border-slate-200"
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              Compare Vendors (5)
            </button>
            <button
              type="button"
              onClick={() => quickUploadRef.current?.click()}
              className="h-8 px-3 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Load CSV
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("sync")}
              className="h-8 px-3 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FolderSync className="w-3.5 h-3.5" />
              Folder &amp; Sheets
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 space-y-4 max-w-[1680px] w-full mx-auto">
          {loadError && (
            <div className="p-3 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg">
              {loadError}
            </div>
          )}

          {loading ? (
            <div className="space-y-4">
              <div className="h-24 bg-white border border-slate-200 rounded-lg animate-pulse" />
              <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-20 bg-white border border-slate-200 rounded-lg animate-pulse"
                  />
                ))}
              </div>
              <div className="h-72 bg-white border border-slate-200 rounded-lg animate-pulse" />
            </div>
          ) : (
            <>
              <FilterToolbar
                records={records}
                filters={filters}
                onChange={setFilters}
                onReset={() => setFilters(INITIAL_FILTERS)}
              />

              {activeTab === "overview" && (
                <OverviewStatsView
                  summary={globalSummary}
                  productStats={productStats}
                  monthlyTrend={monthlyTrend}
                  onSelectProductForLocationCompare={(productKey) => {
                    setSelectedLocationProductKey(productKey);
                    setActiveTab("locations");
                  }}
                  onSelectProductForVendorChart={(productKey) => {
                    setSelectedChartProductKey(productKey);
                    setActiveTab("vendor-chart");
                  }}
                />
              )}

              {activeTab === "vendor-chart" && (
                <AnnualVendorChartView
                  records={filteredRecords}
                  productStats={productStats}
                  selectedProductKey={selectedChartProductKey}
                  onSelectProductKey={setSelectedChartProductKey}
                />
              )}

              {activeTab === "locations" && (
                <LocationVendorMatrixView
                  productStats={productStats}
                  vendorLocations={vendorLocations}
                  selectedProductKey={selectedLocationProductKey}
                  onSelectProductKey={setSelectedLocationProductKey}
                />
              )}

              {activeTab === "evaluations" && (
                <IncotermsPOEvaluationView
                  incoterms={incoterms}
                  poEvaluations={poEvaluations}
                  filteredRecords={filteredRecords}
                />
              )}

              {activeTab === "sync" && (
                <WorkspaceSyncPanel
                  activeSourceLabel={activeSourceLabel}
                  lastLoadedAt={lastLoadedAt}
                  totalRowsLoaded={records.length}
                  filteredRecords={filteredRecords}
                  productStats={productStats}
                  vendorLocations={vendorLocations}
                  poEvaluations={poEvaluations}
                  onLoadCsvText={handleLoadCsvText}
                  onResetDefaultCsv={loadDefaultCsv}
                />
              )}

              {activeTab === "ai" && <AIAnalystPanel poContextSummary={aiContextSummary} />}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
