import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  RefreshCw,
  RotateCcw,
  Upload,
} from "lucide-react";
import type { User } from "firebase/auth";
import type {
  POEvaluationSummary,
  PORecord,
  ProductPricingStats,
  VendorLocationComparisonRow,
} from "../types/procurement";
import {
  createGoogleSpreadsheetWithData,
  fetchSpreadsheetMetadata,
  getInMemoryAccessToken,
  listGoogleSpreadsheets,
  readSpreadsheetTabValues,
  signInWithGoogleWorkspace,
  signOutGoogleWorkspace,
  writeValuesToSpreadsheetTab,
  type DriveSpreadsheetItem,
  type SpreadsheetMetadata,
} from "../utils/firebaseWorkspace";
import { GoogleSignInButton } from "./GoogleSignInButton";

interface LocalFolderFileEntry {
  name: string;
  size: number;
  lastModified: number;
  readText: () => Promise<string>;
}

interface DirectoryHandleLike {
  name: string;
  values: () => AsyncIterable<{
    kind: "file" | "directory";
    name: string;
    getFile?: () => Promise<File>;
  }>;
  queryPermission?: (opts: { mode: "read" | "readwrite" }) => Promise<string>;
  requestPermission?: (opts: { mode: "read" | "readwrite" }) => Promise<string>;
}

interface WorkspaceSyncPanelProps {
  activeSourceLabel: string;
  lastLoadedAt: string;
  totalRowsLoaded: number;
  filteredRecords: PORecord[];
  productStats: ProductPricingStats[];
  vendorLocations: VendorLocationComparisonRow[];
  poEvaluations: POEvaluationSummary[];
  onLoadCsvText: (csvText: string, sourceLabel: string) => void;
  onResetDefaultCsv: () => void;
}

const IDB_NAME = "stratagem_po_handles";
const IDB_STORE = "folders";
const IDB_KEY = "lastFolderHandle";

async function saveDirectoryHandleToIDB(handle: DirectoryHandleLike): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  await new Promise<void>((resolve) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => {
      try {
        const tx = req.result.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).put(handle, IDB_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    };
    req.onerror = () => resolve();
  });
}

async function loadDirectoryHandleFromIDB(): Promise<DirectoryHandleLike | null> {
  if (typeof indexedDB === "undefined") return null;
  return await new Promise<DirectoryHandleLike | null>((resolve) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => {
      try {
        const tx = req.result.transaction(IDB_STORE, "readonly");
        const getReq = tx.objectStore(IDB_STORE).get(IDB_KEY);
        getReq.onsuccess = () => resolve((getReq.result as DirectoryHandleLike) ?? null);
        getReq.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    };
    req.onerror = () => resolve(null);
  });
}

function matrixToCsvString(rows: string[][]): string {
  return rows
    .map((r) => r.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","))
    .join("\n");
}

export const WorkspaceSyncPanel: React.FC<WorkspaceSyncPanelProps> = ({
  activeSourceLabel,
  lastLoadedAt,
  totalRowsLoaded,
  filteredRecords,
  productStats,
  vendorLocations,
  poEvaluations,
  onLoadCsvText,
  onResetDefaultCsv,
}) => {
  // Local folder / file sync state
  const [folderName, setFolderName] = useState<string>("");
  const [folderFiles, setFolderFiles] = useState<LocalFolderFileEntry[]>([]);
  const [savedDirHandle, setSavedDirHandle] = useState<DirectoryHandleLike | null>(null);
  const [localError, setLocalError] = useState<string>("");
  const [localMessage, setLocalMessage] = useState<string>("");
  const singleFileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  // Google Sheets state
  const [workspaceUser, setWorkspaceUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(() => getInMemoryAccessToken());
  const [authBusy, setAuthBusy] = useState(false);
  const [sheetsError, setSheetsError] = useState<string>("");
  const [sheetsMessage, setSheetsMessage] = useState<string>("");
  const [spreadsheets, setSpreadsheets] = useState<DriveSpreadsheetItem[]>([]);
  const [loadingSheets, setLoadingSheets] = useState(false);
  const [selectedSheetId, setSelectedSheetId] = useState<string>("");
  const [manualSheetInput, setManualSheetInput] = useState<string>("");
  const [sheetMeta, setSheetMeta] = useState<SpreadsheetMetadata | null>(null);
  const [selectedTab, setSelectedTab] = useState<string>("");
  const [previewRows, setPreviewRows] = useState<string[][]>([]);
  const [readingTab, setReadingTab] = useState(false);

  // Export target + mandatory confirmation dialog
  const [exportDataset, setExportDataset] = useState<
    "stats" | "vendor_location" | "po_eval" | "line_items"
  >("stats");
  const [exportMode, setExportMode] = useState<"new" | "existing">("new");
  const [newSheetTitle, setNewSheetTitle] = useState<string>(
    `Stratagem PO 2026 Analysis (${new Date().toISOString().slice(0, 10)})`
  );
  const [newTabTitle, setNewTabTitle] = useState<string>("2026 Analysis");
  const [pendingWriteConfirm, setPendingWriteConfirm] = useState<{
    title: string;
    tabTitle: string;
    mode: "new" | "existing";
    spreadsheetId?: string;
    rows: Array<Array<string | number>>;
  } | null>(null);
  const [writingSheet, setWritingSheet] = useState(false);
  const [lastWrittenUrl, setLastWrittenUrl] = useState<string>("");

  useEffect(() => {
    loadDirectoryHandleFromIDB().then((h) => {
      if (h) {
        setSavedDirHandle(h);
        setFolderName(h.name);
      }
    });
  }, []);

  const readDirectoryHandle = async (handle: DirectoryHandleLike) => {
    const perm = handle.queryPermission ? await handle.queryPermission({ mode: "read" }) : "granted";
    if (perm !== "granted" && handle.requestPermission) {
      const req = await handle.requestPermission({ mode: "read" });
      if (req !== "granted") {
        throw new Error("Folder read permission was not granted.");
      }
    }

    const entries: LocalFolderFileEntry[] = [];
    for await (const item of handle.values()) {
      if (item.kind === "file" && item.name.toLowerCase().endsWith(".csv") && item.getFile) {
        const file = await item.getFile();
        entries.push({
          name: file.name,
          size: file.size,
          lastModified: file.lastModified,
          readText: async () => await file.text(),
        });
      }
    }
    entries.sort((a, b) => b.lastModified - a.lastModified);
    setFolderName(handle.name);
    setFolderFiles(entries);
    setSavedDirHandle(handle);
    await saveDirectoryHandleToIDB(handle);
    return entries;
  };

  const handlePickFolder = async () => {
    setLocalError("");
    setLocalMessage("");
    const picker = (
      window as unknown as { showDirectoryPicker?: () => Promise<DirectoryHandleLike> }
    ).showDirectoryPicker;

    if (typeof picker === "function") {
      try {
        const handle = await picker();
        const entries = await readDirectoryHandle(handle);
        setLocalMessage(
          `Connected folder "${handle.name}" (${entries.length} CSV file${entries.length === 1 ? "" : "s"} found).`
        );
        return;
      } catch (err) {
        // If aborted by user, don't force fallback; if SecurityError (iframe restriction), trigger webkitdirectory fallback
        const name = err instanceof Error ? err.name : "";
        if (name === "AbortError") return;
      }
    }
    folderInputRef.current?.click();
  };

  const handleRefreshFolder = async () => {
    if (!savedDirHandle) return;
    setLocalError("");
    setLocalMessage("");
    try {
      const entries = await readDirectoryHandle(savedDirHandle);
      if (entries.length > 0) {
        const newest = entries[0];
        const text = await newest.readText();
        onLoadCsvText(text, `${savedDirHandle.name}/${newest.name}`);
        setLocalMessage(`Re-scanned "${savedDirHandle.name}" and loaded latest file: ${newest.name}`);
      } else {
        setLocalMessage(`Folder "${savedDirHandle.name}" contains no .csv files.`);
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Failed to re-scan folder.");
    }
  };

  const handleFolderFallbackChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const csvFiles = Array.from(fileList).filter((f) => f.name.toLowerCase().endsWith(".csv"));
    csvFiles.sort((a, b) => b.lastModified - a.lastModified);
    const firstRel = (csvFiles[0] as File & { webkitRelativePath?: string })?.webkitRelativePath ?? "";
    const inferredFolder = firstRel.includes("/") ? firstRel.split("/")[0] : "Selected Folder";
    setFolderName(inferredFolder);
    setFolderFiles(
      csvFiles.map((f) => ({
        name: f.name,
        size: f.size,
        lastModified: f.lastModified,
        readText: async () => await f.text(),
      }))
    );
    if (csvFiles.length > 0) {
      csvFiles[0].text().then((txt) => {
        onLoadCsvText(txt, `${inferredFolder}/${csvFiles[0].name}`);
        setLocalMessage(`Loaded ${csvFiles[0].name} from "${inferredFolder}".`);
      });
    } else {
      setLocalError("No .csv files found in the selected folder.");
    }
  };

  const handleSingleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLocalError("");
    const text = await file.text();
    onLoadCsvText(text, file.name);
    setLocalMessage(`Loaded updated CSV file: ${file.name}`);
    e.target.value = "";
  };

  // Google Sheets handlers
  const loadSpreadsheetsList = async (token: string) => {
    setLoadingSheets(true);
    setSheetsError("");
    try {
      const list = await listGoogleSpreadsheets(token);
      setSpreadsheets(list);
      if (list.length > 0 && !selectedSheetId) {
        setSelectedSheetId(list[0].id);
        const meta = await fetchSpreadsheetMetadata(token, list[0].id);
        setSheetMeta(meta);
        if (meta.sheets.length > 0) setSelectedTab(meta.sheets[0].title);
      }
    } catch (err) {
      setSheetsError(err instanceof Error ? err.message : "Failed to list Google Spreadsheets.");
    } finally {
      setLoadingSheets(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setSheetsError("");
    try {
      const { user, accessToken: token } = await signInWithGoogleWorkspace();
      setWorkspaceUser(user);
      setAccessToken(token);
      await loadSpreadsheetsList(token);
    } catch (err) {
      setSheetsError(err instanceof Error ? err.message : "Google Sign-In failed.");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await signOutGoogleWorkspace();
    setWorkspaceUser(null);
    setAccessToken(null);
    setSpreadsheets([]);
    setSheetMeta(null);
    setPreviewRows([]);
    setLastWrittenUrl("");
  };

  const handleInspectSpreadsheet = async (sheetIdOrUrl: string) => {
    if (!accessToken) return;
    setSheetsError("");
    const match = sheetIdOrUrl.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    const id = match ? match[1] : sheetIdOrUrl.trim();
    if (!id) return;
    setSelectedSheetId(id);
    try {
      const meta = await fetchSpreadsheetMetadata(accessToken, id);
      setSheetMeta(meta);
      setPreviewRows([]);
      if (meta.sheets.length > 0) {
        setSelectedTab(meta.sheets[0].title);
      }
    } catch (err) {
      setSheetsError(err instanceof Error ? err.message : "Could not load spreadsheet metadata.");
    }
  };

  const handleReadSelectedTab = async () => {
    if (!accessToken || !selectedSheetId || !selectedTab) return;
    setReadingTab(true);
    setSheetsError("");
    setSheetsMessage("");
    try {
      const rows = await readSpreadsheetTabValues(accessToken, selectedSheetId, selectedTab);
      setPreviewRows(rows);
      setSheetsMessage(`Read ${rows.length} rows from "${selectedTab}".`);
    } catch (err) {
      setSheetsError(err instanceof Error ? err.message : "Failed to read Google Sheet tab.");
    } finally {
      setReadingTab(false);
    }
  };

  const handleImportSheetIntoAnalyzer = () => {
    if (previewRows.length < 2) return;
    const csv = matrixToCsvString(previewRows);
    onLoadCsvText(csv, `Google Sheet: ${sheetMeta?.title ?? selectedSheetId} / ${selectedTab}`);
    setSheetsMessage(`Imported ${previewRows.length - 1} rows into Stratagem PO analyzer.`);
  };

  const buildExportMatrix = (): Array<Array<string | number>> => {
    if (exportDataset === "stats") {
      return [
        [
          "Material #",
          "Product Name",
          "Packing Size",
          "Make(s)",
          "UOM",
          "PO Count",
          "Line Count",
          "Vendors",
          "Locations",
          "Total Qty",
          "Total Spend (USD)",
          "Weighted Avg Unit Price (USD)",
          "Mean Unit Price (USD)",
          "Median Unit Price (USD)",
          "Q1 (USD)",
          "Q3 (USD)",
          "Min (USD)",
          "Max (USD)",
          "Std Dev (USD)",
          "Baseline Avg (USD)",
          "Baseline Variance %",
          "Outlier Count",
        ],
        ...productStats.map((p) => [
          p.materialNumber,
          p.productName,
          p.packingSize,
          p.makeList.join("; "),
          p.uom,
          p.poCount,
          p.lineCount,
          p.vendorCount,
          p.locationCount,
          Number(p.totalQuantity.toFixed(3)),
          Number(p.totalSpendUSD.toFixed(2)),
          Number(p.weightedAvgUnitPriceUSD.toFixed(2)),
          Number(p.meanUnitPriceUSD.toFixed(2)),
          Number(p.medianUnitPriceUSD.toFixed(2)),
          Number(p.q1UnitPriceUSD.toFixed(2)),
          Number(p.q3UnitPriceUSD.toFixed(2)),
          Number(p.minUnitPriceUSD.toFixed(2)),
          Number(p.maxUnitPriceUSD.toFixed(2)),
          Number(p.stdDevUnitPriceUSD.toFixed(2)),
          p.avgBaselineUSD !== null ? Number(p.avgBaselineUSD.toFixed(2)) : "",
          p.baselineVariancePct !== null ? Number(p.baselineVariancePct.toFixed(2)) : "",
          p.outlierCount,
        ]),
      ];
    }

    if (exportDataset === "vendor_location") {
      return [
        [
          "Price Rank",
          "Material #",
          "Product Name",
          "Packing Size",
          "UOM",
          "Vendor #",
          "Vendor Name",
          "Make",
          "Vendor Country",
          "Delivery Country",
          "Region",
          "Plant",
          "Plant Name",
          "City",
          "Incoterms",
          "Contract",
          "PO Count",
          "Total Qty",
          "Total Spend (USD)",
          "Weighted Unit Price (USD)",
          "Min Unit Price (USD)",
          "Max Unit Price (USD)",
          "vs Product Median %",
          "vs Baseline %",
        ],
        ...vendorLocations.map((v) => [
          `${v.priceRankInGroup}/${v.groupVendorCount}`,
          v.materialNumber,
          v.productName,
          v.packingSize,
          v.uom,
          v.vendorNumber,
          v.vendorName,
          v.make,
          v.vendorCountry,
          v.country,
          v.region,
          v.plant,
          v.plantName,
          v.plantCity,
          v.incotermsUsed.join(", "),
          v.onOffContractMix,
          v.poCount,
          Number(v.totalQuantity.toFixed(3)),
          Number(v.totalSpendUSD.toFixed(2)),
          Number(v.weightedUnitPriceUSD.toFixed(2)),
          Number(v.minUnitPriceUSD.toFixed(2)),
          Number(v.maxUnitPriceUSD.toFixed(2)),
          v.vsProductMedianPct !== null ? Number(v.vsProductMedianPct.toFixed(2)) : "",
          v.vsBaselinePct !== null ? Number(v.vsBaselinePct.toFixed(2)) : "",
        ]),
      ];
    }

    if (exportDataset === "po_eval") {
      return [
        [
          "PO #",
          "Posting Date",
          "Month",
          "Quarter",
          "Year",
          "Products",
          "Packing Sizes",
          "Make",
          "Material #",
          "Country",
          "Plant",
          "Region",
          "Incoterm",
          "Vendor #",
          "Vendor Name",
          "Contract",
          "Lines",
          "Total Qty",
          "UOM",
          "Weighted Unit Price (USD)",
          "Total PO Price (USD)",
          "Savings (USD)",
          "Evaluation Status",
        ],
        ...poEvaluations.map((po) => [
          po.poDisplayId,
          po.postingDate,
          po.calendarMonth,
          po.calendarQuarter,
          po.calendarYear,
          po.productNames.join("; "),
          po.packingSizes.join("; "),
          po.make,
          po.materialNumbers.join("; "),
          po.country,
          `${po.plant} ${po.plantCity || po.plantName}`,
          po.region,
          po.incotermFull,
          po.vendorNumber,
          po.vendorName,
          po.onOffContract,
          po.lineCount,
          Number(po.totalQuantity.toFixed(3)),
          po.uom,
          po.weightedUnitPriceUSD !== null ? Number(po.weightedUnitPriceUSD.toFixed(2)) : "",
          Number(po.totalPOPriceUSD.toFixed(2)),
          Number(po.totalSavingsUSD.toFixed(2)),
          po.evaluationStatus,
        ]),
      ];
    }

    return [
      [
        "PO #",
        "Line",
        "Posting Date",
        "Month",
        "Quarter",
        "Year",
        "Product Name",
        "Packing Size",
        "Make",
        "Material #",
        "Country",
        "Plant",
        "Region",
        "Incoterm",
        "Vendor #",
        "Vendor Name",
        "Quantity",
        "UOM",
        "Unit Price (USD)",
        "Total Spend (USD)",
      ],
      ...filteredRecords.map((r) => [
        r.poDisplayId,
        r.poLineItem,
        r.postingDate,
        r.calendarMonth,
        r.calendarQuarter,
        r.calendarYear,
        r.productName,
        r.packingSize,
        r.make,
        r.materialNumber,
        r.country,
        `${r.plant} ${r.plantName}`,
        r.region,
        r.incotermFull,
        r.vendorNumber,
        r.vendorName,
        r.quantity,
        r.uom,
        r.unitPriceUSD ?? "",
        r.totalSpendUSD,
      ]),
    ];
  };

  const handlePrepareGoogleSheetExport = () => {
    if (!accessToken) return;
    setSheetsError("");
    const rows = buildExportMatrix();
    if (exportMode === "new") {
      setPendingWriteConfirm({
        mode: "new",
        title: newSheetTitle.trim() || "Stratagem PO 2026 Export",
        tabTitle: newTabTitle.trim() || "2026 Analysis",
        rows,
      });
    } else {
      if (!selectedSheetId || !selectedTab) {
        setSheetsError("Select an existing Google Spreadsheet and sheet tab first.");
        return;
      }
      setPendingWriteConfirm({
        mode: "existing",
        spreadsheetId: selectedSheetId,
        title: sheetMeta?.title ?? selectedSheetId,
        tabTitle: selectedTab,
        rows,
      });
    }
  };

  const handleConfirmGoogleSheetWrite = async () => {
    if (!accessToken || !pendingWriteConfirm) return;
    setWritingSheet(true);
    setSheetsError("");
    setSheetsMessage("");
    try {
      if (pendingWriteConfirm.mode === "new") {
        const created = await createGoogleSpreadsheetWithData(
          accessToken,
          pendingWriteConfirm.title,
          pendingWriteConfirm.tabTitle,
          pendingWriteConfirm.rows
        );
        setLastWrittenUrl(created.spreadsheetUrl);
        setSheetsMessage(
          `Created spreadsheet "${pendingWriteConfirm.title}" and synced ${pendingWriteConfirm.rows.length} rows.`
        );
        await loadSpreadsheetsList(accessToken);
      } else if (pendingWriteConfirm.spreadsheetId) {
        const result = await writeValuesToSpreadsheetTab(
          accessToken,
          pendingWriteConfirm.spreadsheetId,
          pendingWriteConfirm.tabTitle,
          pendingWriteConfirm.rows
        );
        setLastWrittenUrl(
          `https://docs.google.com/spreadsheets/d/${pendingWriteConfirm.spreadsheetId}/edit`
        );
        setSheetsMessage(
          `Updated "${pendingWriteConfirm.title}" (${pendingWriteConfirm.tabTitle}): ${result.updatedRows} rows (${result.updatedCells} cells).`
        );
      }
      setPendingWriteConfirm(null);
    } catch (err) {
      setSheetsError(err instanceof Error ? err.message : "Failed to write to Google Sheets.");
    } finally {
      setWritingSheet(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      {/* Local Computer Folder & CSV Sync */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Local Computer Folder &amp; CSV Sync
            </h2>
            <p className="text-xs text-slate-500">
              Connect the local folder where your updated CSV file is stored or upload a refreshed export directly
            </p>
          </div>
          <button
            type="button"
            onClick={onResetDefaultCsv}
            className="h-8 px-2.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Default CSV
          </button>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded p-3 text-xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-slate-500 font-medium">Active Data Source</span>
            <span className="font-mono text-slate-700">{totalRowsLoaded} PO lines loaded</span>
          </div>
          <div className="font-mono font-semibold text-slate-900 truncate">{activeSourceLabel}</div>
          <div className="text-[11px] text-slate-500">Last refreshed: {lastLoadedAt}</div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePickFolder}
            className="h-9 px-3 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded inline-flex items-center gap-1.5"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Connect Local Folder
          </button>

          {savedDirHandle && (
            <button
              type="button"
              onClick={handleRefreshFolder}
              className="h-9 px-3 text-xs font-medium text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Re-scan &amp; Load Latest ({folderName})
            </button>
          )}

          <button
            type="button"
            onClick={() => singleFileInputRef.current?.click()}
            className="h-9 px-3 text-xs font-medium text-slate-800 bg-white hover:bg-slate-50 border border-slate-200 rounded inline-flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload Updated CSV
          </button>

          <input
            ref={singleFileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleSingleFileChange}
            className="hidden"
          />
          <input
            ref={folderInputRef}
            type="file"
            webkitdirectory="true"
            multiple
            accept=".csv"
            onChange={handleFolderFallbackChange}
            className="hidden"
          />
        </div>

        {localError && (
          <div className="p-2.5 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded">
            {localError}
          </div>
        )}
        {localMessage && (
          <div className="p-2.5 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{localMessage}</span>
          </div>
        )}

        <div className="border border-slate-200 rounded overflow-hidden">
          <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            {folderName ? `CSV Files in "${folderName}" (${folderFiles.length})` : "Connected Folder Files"}
          </div>
          {folderFiles.length === 0 ? (
            <div className="p-4 text-xs text-slate-500">
              Click <strong>Connect Local Folder</strong> to select the folder on your computer where updated CSV exports are saved. Any CSV file listed there can be loaded into the dashboard with one click.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
              {folderFiles.map((f) => (
                <div
                  key={f.name}
                  className="px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <div className="font-mono font-medium text-slate-900 truncate">{f.name}</div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {(f.size / 1024).toFixed(1)} KB · Modified{" "}
                      {new Date(f.lastModified).toLocaleString()}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const txt = await f.readText();
                      onLoadCsvText(txt, `${folderName}/${f.name}`);
                      setLocalMessage(`Loaded ${f.name} from "${folderName}".`);
                    }}
                    className="px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded shrink-0"
                  >
                    Load CSV
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Google Sheets Integration */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Google Sheets Sync &amp; Import
            </h2>
            <p className="text-xs text-slate-500">
              Read PO spreadsheets from Google Drive or export 2026 statistical and vendor matrices to Google Sheets
            </p>
          </div>
          {workspaceUser && accessToken && (
            <button
              type="button"
              onClick={handleGoogleSignOut}
              className="h-8 px-2.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded"
            >
              Sign Out
            </button>
          )}
        </div>

        {!accessToken ? (
          <div className="border border-slate-200 bg-slate-50 rounded-lg p-6 text-center space-y-3">
            <FileSpreadsheet className="w-8 h-8 text-slate-400 mx-auto" />
            <div className="space-y-1 max-w-sm mx-auto">
              <h3 className="text-sm font-semibold text-slate-900">
                Connect your Google account
              </h3>
              <p className="text-xs text-slate-500">
                Sign in with Google to browse your existing Google Sheets, import updated PO tabs, or export your 2026 pricing evaluations.
              </p>
            </div>
            <div className="pt-1 flex justify-center">
              <GoogleSignInButton
                onClick={handleGoogleSignIn}
                disabled={authBusy}
                label={authBusy ? "Connecting..." : "Sign in with Google"}
              />
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded px-3 py-2 text-xs">
              <div>
                <span className="text-slate-500">Connected as </span>
                <span className="font-semibold text-slate-900">
                  {workspaceUser?.email ?? "Google User"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => loadSpreadsheetsList(accessToken)}
                disabled={loadingSheets}
                className="text-blue-700 hover:text-blue-900 font-medium inline-flex items-center gap-1"
              >
                <RefreshCw className={`w-3 h-3 ${loadingSheets ? "animate-spin" : ""}`} />
                Refresh Drive List
              </button>
            </div>

            {/* Select Spreadsheet & Read Tab */}
            <div className="space-y-2.5 border border-slate-200 rounded p-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                1. Browse or Open a Google Spreadsheet
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={selectedSheetId}
                  onChange={(e) => handleInspectSpreadsheet(e.target.value)}
                  className="h-8 px-2 text-xs border border-slate-200 rounded bg-slate-50 text-slate-900"
                >
                  <option value="">Select from Google Drive ({spreadsheets.length})...</option>
                  {spreadsheets.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={manualSheetInput}
                    onChange={(e) => setManualSheetInput(e.target.value)}
                    placeholder="Or paste Spreadsheet URL / ID"
                    className="flex-1 h-8 px-2 text-xs border border-slate-200 rounded bg-slate-50"
                  />
                  <button
                    type="button"
                    onClick={() => handleInspectSpreadsheet(manualSheetInput)}
                    className="h-8 px-2.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded"
                  >
                    Open
                  </button>
                </div>
              </div>

              {sheetMeta && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <select
                    value={selectedTab}
                    onChange={(e) => setSelectedTab(e.target.value)}
                    className="h-8 px-2 text-xs border border-slate-200 rounded bg-white text-slate-900"
                  >
                    {sheetMeta.sheets.map((tab) => (
                      <option key={tab.sheetId} value={tab.title}>
                        Tab: {tab.title}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleReadSelectedTab}
                    disabled={readingTab}
                    className="h-8 px-3 text-xs font-medium bg-slate-800 hover:bg-slate-900 text-white rounded"
                  >
                    {readingTab ? "Reading..." : "Read Sheet Tab"}
                  </button>
                  {previewRows.length > 1 && (
                    <button
                      type="button"
                      onClick={handleImportSheetIntoAnalyzer}
                      className="h-8 px-3 text-xs font-medium bg-emerald-700 hover:bg-emerald-800 text-white rounded"
                    >
                      Load into Analyzer ({previewRows.length - 1} rows)
                    </button>
                  )}
                </div>
              )}

              {previewRows.length > 0 && (
                <div className="overflow-x-auto border border-slate-200 rounded max-h-36">
                  <table className="w-full text-left text-[11px] font-mono">
                    <tbody>
                      {previewRows.slice(0, 6).map((row, rIdx) => (
                        <tr
                          key={rIdx}
                          className={rIdx === 0 ? "bg-slate-100 font-semibold" : "border-t border-slate-100"}
                        >
                          {row.slice(0, 8).map((cell, cIdx) => (
                            <td key={cIdx} className="px-2 py-1 truncate max-w-[140px]">
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Export / Sync Analytics to Google Sheets */}
            <div className="space-y-2.5 border border-slate-200 rounded p-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                2. Export Filtered Analytics to Google Sheets
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Dataset to Sync</label>
                  <select
                    value={exportDataset}
                    onChange={(e) => setExportDataset(e.target.value as typeof exportDataset)}
                    className="w-full h-8 px-2 text-xs border border-slate-200 rounded bg-slate-50"
                  >
                    <option value="stats">
                      2026 Product &amp; Packing Pricing Stats ({productStats.length} rows)
                    </option>
                    <option value="vendor_location">
                      Vendor &amp; Location Price Matrix ({vendorLocations.length} rows)
                    </option>
                    <option value="po_eval">
                      Full PO Evaluations ({poEvaluations.length} POs)
                    </option>
                    <option value="line_items">
                      Filtered Line-Item Ledger ({filteredRecords.length} rows)
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Destination</label>
                  <select
                    value={exportMode}
                    onChange={(e) => setExportMode(e.target.value as "new" | "existing")}
                    className="w-full h-8 px-2 text-xs border border-slate-200 rounded bg-slate-50"
                  >
                    <option value="new">Create New Google Spreadsheet</option>
                    <option value="existing">Update Selected Spreadsheet Tab</option>
                  </select>
                </div>
              </div>

              {exportMode === "new" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newSheetTitle}
                    onChange={(e) => setNewSheetTitle(e.target.value)}
                    placeholder="New Spreadsheet Title"
                    className="h-8 px-2 text-xs border border-slate-200 rounded"
                  />
                  <input
                    type="text"
                    value={newTabTitle}
                    onChange={(e) => setNewTabTitle(e.target.value)}
                    placeholder="Tab Name"
                    className="h-8 px-2 text-xs border border-slate-200 rounded"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={handlePrepareGoogleSheetExport}
                  className="h-8 px-3 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded"
                >
                  Sync to Google Sheets...
                </button>
                {lastWrittenUrl && (
                  <a
                    href={lastWrittenUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-medium text-blue-700 hover:underline inline-flex items-center gap-1"
                  >
                    Open in Google Sheets
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          </div>
        )}

        {sheetsError && (
          <div className="p-2.5 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded">
            {sheetsError}
          </div>
        )}
        {sheetsMessage && (
          <div className="p-2.5 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{sheetsMessage}</span>
          </div>
        )}
      </section>

      {/* Mandatory Explicit Confirmation Modal before mutating Google Sheets */}
      {pendingWriteConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Confirm Google Sheets Write Operation
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                Please confirm before modifying data in your Google Sheets account:
              </p>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded p-3 text-xs space-y-1.5">
              <div>
                <span className="text-slate-500">Action: </span>
                <span className="font-semibold text-slate-900">
                  {pendingWriteConfirm.mode === "new"
                    ? "Create new spreadsheet & write rows"
                    : "Clear existing tab & write updated rows"}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Spreadsheet: </span>
                <span className="font-medium text-slate-900">{pendingWriteConfirm.title}</span>
              </div>
              <div>
                <span className="text-slate-500">Sheet Tab: </span>
                <span className="font-mono text-slate-900">{pendingWriteConfirm.tabTitle}</span>
              </div>
              <div>
                <span className="text-slate-500">Payload Size: </span>
                <span className="font-mono text-slate-900">
                  {pendingWriteConfirm.rows.length} rows × {pendingWriteConfirm.rows[0]?.length ?? 0} columns
                </span>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={writingSheet}
                onClick={() => setPendingWriteConfirm(null)}
                className="h-8 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={writingSheet}
                onClick={handleConfirmGoogleSheetWrite}
                className="h-8 px-3 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded disabled:opacity-60"
              >
                {writingSheet ? "Writing to Google Sheets..." : "Confirm & Write"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
