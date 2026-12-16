import type { PORecord } from "../types/procurement";

const MONTH_ORDER: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

export function parseCSVMatrix(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(current);
        current = "";
      } else if (ch === "\r" && text[i + 1] === "\n") {
        row.push(current);
        rows.push(row);
        row = [];
        current = "";
        i++;
      } else if (ch === "\n") {
        row.push(current);
        rows.push(row);
        row = [];
        current = "";
      } else {
        current += ch;
      }
    }
  }
  if (current.length > 0 || row.length > 0) {
    row.push(current);
    rows.push(row);
  }
  return rows.filter((r) => r.length > 1 || (r.length === 1 && r[0].trim() !== ""));
}

function toNumber(val: string | undefined): number {
  if (!val) return 0;
  const cleaned = val.trim().replace(/,/g, "");
  if (!cleaned || cleaned === "-" || cleaned === "#") return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function toNullableNumber(val: string | undefined): number | null {
  if (!val) return null;
  const cleaned = val.trim().replace(/,/g, "");
  if (!cleaned || cleaned === "-" || cleaned === "#") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function cleanMaterialCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "-" || trimmed === "#") return "N/A";
  return trimmed.replace(/^0+/, "") || trimmed;
}

function cleanVendorCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "-" || trimmed === "#") return "N/A";
  return trimmed.replace(/^0+/, "") || trimmed;
}

function normalizeTitleCase(input: string): string {
  const acronyms = new Set(["GOM", "LTE", "E", "SA", "IBC", "KG", "LB", "TON", "M3", "SG", "BARAFLC", "FILTER-CHEK"]);
  return input
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      const upper = word.toUpperCase();
      if (acronyms.has(upper)) return upper;
      if (upper.includes("-")) {
        return upper
          .split("-")
          .map((part) => (acronyms.has(part) ? part : part.charAt(0) + part.slice(1).toLowerCase()))
          .join("-");
      }
      return upper.charAt(0) + upper.slice(1).toLowerCase();
    })
    .join(" ");
}

export function extractProductAndPacking(materialDescription: string): {
  productName: string;
  packingSize: string;
} {
  const raw = materialDescription.trim();
  if (!raw || raw === "-" || raw === "#") {
    return { productName: "Unspecified Material", packingSize: "Unspecified" };
  }

  // Handle explicit bulk SG pattern like "M3 1.71 SG" or "M3 1.50 SG"
  const bulkMatch = raw.match(/^(.*?)\s*[-,]\s*(M3\s+\d+(?:\.\d+)?\s*SG)\b(.*)$/i);
  if (bulkMatch) {
    const product = normalizeTitleCase(bulkMatch[1].replace(/,\s*$/, "").trim());
    const pack = `${bulkMatch[2].toUpperCase().replace(/\s+/g, " ")} (Bulk)`;
    return { productName: product, packingSize: pack };
  }

  // Handle packaging like "1 TON BAG", "1700 KG IBC", "500 KG BAG", "25 KG BAG", "50 LB BAG", "600 KG BAG", optional suffix like ", SA"
  const packMatch = raw.match(
    /^(.*?)\s*(?:[-,]\s*|\s+)(\d+(?:\.\d+)?\s*(?:TON|KG|LB|G|L|GAL|MT)\s*(?:BAG|IBC|DRUM|PAIL|TOTE|TANK|BULK|SACK))(?:\s*,\s*([A-Za-z0-9]+))?$/i
  );
  if (packMatch) {
    const product = normalizeTitleCase(packMatch[1].replace(/[,-]\s*$/, "").trim());
    const basePack = packMatch[2].toUpperCase().replace(/\s+/g, " ");
    const regionVariant = packMatch[3] ? ` (${packMatch[3].toUpperCase()})` : "";
    return {
      productName: product,
      packingSize: `${basePack}${regionVariant}`,
    };
  }

  // Fallback split on " - "
  const dashIdx = raw.lastIndexOf(" - ");
  if (dashIdx > 0) {
    return {
      productName: normalizeTitleCase(raw.slice(0, dashIdx).trim()),
      packingSize: raw.slice(dashIdx + 3).trim().toUpperCase(),
    };
  }

  return {
    productName: normalizeTitleCase(raw),
    packingSize: "Standard / Unspecified",
  };
}

function extractMake(l7: string, ultimateParent: string, vendorName: string): string {
  const cleanParent = ultimateParent && ultimateParent !== "#" && ultimateParent !== "-" ? ultimateParent.trim() : "";
  const cleanL7 = l7 && l7 !== "#" && l7 !== "-" ? l7.trim() : "";
  const cleanVendor = vendorName && vendorName !== "#" && vendorName !== "-" ? vendorName.trim() : "";

  if (cleanParent) return cleanParent;
  if (cleanVendor) return cleanVendor;
  if (cleanL7) return cleanL7;
  return "Unspecified Make";
}

function parseDateTimestamp(dateStr: string): number {
  const parts = dateStr.trim().split("/");
  if (parts.length === 3) {
    const month = Number(parts[0]);
    const day = Number(parts[1]);
    const year = Number(parts[2]);
    if (month && day && year) {
      return Date.UTC(year, month - 1, day);
    }
  }
  const parsed = Date.parse(dateStr);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function parseProcurementCSV(rawText: string): PORecord[] {
  const matrix = parseCSVMatrix(rawText);
  if (matrix.length < 2) return [];

  const header = matrix[0].map((h) => h.trim());
  const colIndex = new Map<string, number>();
  header.forEach((h, i) => colIndex.set(h, i));

  const get = (row: string[], name: string): string => {
    const idx = colIndex.get(name);
    if (idx === undefined) return "";
    return (row[idx] ?? "").trim();
  };

  const draftRecords: PORecord[] = [];
  const poAggSpend = new Map<string, { totalSpend: number; count: number }>();

  for (let r = 1; r < matrix.length; r++) {
    const row = matrix[r];
    if (row.length < 10) continue;

    const poNumberRaw = get(row, "PO #");
    const fiDocText = get(row, "FI Doc. Item Text");
    const docType = get(row, "Type");
    const isSettlement = !poNumberRaw || poNumberRaw === "-" || poNumberRaw === "#";

    // Build stable PO display identifier even for consignment settlements
    let poDisplayId = poNumberRaw;
    if (isSettlement) {
      const matDocMatch = fiDocText.match(/(\d{6,})/);
      poDisplayId = matDocMatch ? `CS-${matDocMatch[1]}` : `CS-ROW-${r}`;
    }

    const materialDesc = get(row, "Material Description") || get(row, "PO Item Text");
    const { productName, packingSize } = extractProductAndPacking(materialDesc);
    const l7 = get(row, "L7");
    const ultimateParent = get(row, "Ultimate Parent");
    const vendorName = get(row, "Vendor Name");
    const make = extractMake(l7, ultimateParent, vendorName);

    const incoterm1Raw = get(row, "Incoterms1");
    const incoterm2Raw = get(row, "Incoterms2");
    const incoterm1 =
      !incoterm1Raw || incoterm1Raw === "-" || incoterm1Raw === "#" ? "Unspecified" : incoterm1Raw.toUpperCase();
    const incoterm2 = !incoterm2Raw || incoterm2Raw === "-" || incoterm2Raw === "#" ? "" : incoterm2Raw;
    const incotermFull =
      incoterm1 === "Unspecified"
        ? "Unspecified"
        : incoterm2
        ? `${incoterm1} — ${incoterm2}`
        : incoterm1;

    const postingDate = get(row, "Posting Date");
    const calendarMonth = get(row, "CalendarMonth");
    const calendarQuarter = get(row, "CalendarQuarter");
    const calendarYear = toNumber(get(row, "CalendarYear")) || 2026;
    const monthIndex = MONTH_ORDER[calendarMonth.toLowerCase()] ?? 0;

    const plantCountry = get(row, "Plant Country Name");
    const countryPC = get(row, "Country PC");
    const country =
      plantCountry && plantCountry !== "Misc Non Country" && plantCountry !== "#"
        ? plantCountry
        : countryPC && countryPC !== "Misc Non Country" && countryPC !== "#"
        ? countryPC
        : plantCountry || countryPC || "Unspecified";

    const amountWoTaxUSD = toNumber(get(row, "Amount w/o Tax (USD)"));
    const taxAmountUSD = toNumber(get(row, "Tax Amount (USD)"));
    const totalSpendUSD = toNumber(get(row, "Total Spend (USD)"));
    const quantity = toNumber(get(row, "Quantity"));
    const unitPriceUSD = toNullableNumber(get(row, "Unit Price USD"));
    const baselineUSD = toNullableNumber(get(row, "Baseline USD"));
    const savingsUSD = toNumber(get(row, "Savings"));
    const savingsPercent = toNullableNumber(get(row, "SavingsPercent"));
    const savingsFlag = get(row, "Savings% Flag");
    const glAccountDesc = get(row, "G/L Account Description");

    const isCreditOrReversal = totalSpendUSD < 0 || quantity < 0;
    const isZeroQuantity = quantity === 0;
    const isFreightOrVariance =
      glAccountDesc.toLowerCase().includes("freight") || glAccountDesc.toLowerCase().includes("variance");
    const isValidUnitPricingRow =
      !isCreditOrReversal && !isZeroQuantity && unitPriceUSD !== null && unitPriceUSD > 0;
    const isOutlierFlagged = savingsFlag.toLowerCase().includes("outlier");

    const currentAgg = poAggSpend.get(poDisplayId) ?? { totalSpend: 0, count: 0 };
    currentAgg.totalSpend += totalSpendUSD;
    currentAgg.count += 1;
    poAggSpend.set(poDisplayId, currentAgg);

    const materialNumberRaw = get(row, "Material");
    const vendorNumberRaw = get(row, "Vendor Number");

    draftRecords.push({
      id: `${poDisplayId}-${get(row, "[PO Line Item]")}-${r}`,
      poNumber: poNumberRaw || "-",
      poDisplayId,
      poLineItem: get(row, "[PO Line Item]") || "-",
      poItemText: get(row, "PO Item Text"),
      fiDocItemText: fiDocText,
      docType,
      onOffContract: get(row, "On/Off Contract") || "Unknown",
      postingDate,
      postingTimestamp: parseDateTimestamp(postingDate),
      calendarMonth,
      monthIndex,
      calendarQuarter,
      calendarYear,
      purchasingGroup: get(row, "Purchasing Group Description"),
      l5Category: get(row, "L5 Generic Description"),
      l6Category: get(row, "L6"),
      l7Family: l7 && l7 !== "#" ? l7 : productName,
      materialNumberRaw,
      materialNumber: cleanMaterialCode(materialNumberRaw),
      materialDescription: materialDesc,
      productName,
      packingSize,
      make,
      commodityCode: get(row, "Commodity Code/HS Code"),
      materialGroup: get(row, "Material Group"),
      region: get(row, "Region Name") || "Unspecified",
      countryPC,
      areaSummary: get(row, "Area Summary"),
      district: get(row, "District"),
      plant: get(row, "Plant"),
      plantName: get(row, "Plant Name"),
      plantCountry,
      plantCity: get(row, "Plant City"),
      country,
      glAccountDesc,
      vendorNumberRaw,
      vendorNumber: cleanVendorCode(vendorNumberRaw),
      vendorName: vendorName || "Unknown Vendor",
      ultimateParent: ultimateParent || vendorName || "Unknown",
      vendorCountry: get(row, "Vendor Country"),
      vendorHemisphere: get(row, "Vendor Hemisphere"),
      incoterm1,
      incoterm2,
      incotermFull,
      documentCurrency: get(row, "Document currency") || "USD",
      amountInDocCurr: toNumber(get(row, "Amount in Doc Curr w/o Tax in Doc Curr")),
      exchangeRate: toNumber(get(row, "P Exch_Rt")),
      amountWoTaxUSD,
      taxAmountUSD,
      totalSpendUSD,
      spendInScopeUSD: toNumber(get(row, "Spend in Scope")),
      quantity,
      uom: get(row, "Unit Of Measure") || "-",
      uomDescription: get(row, "Unit Of Measure Description") || "-",
      baselineUSD,
      unitPriceUSD,
      savingsType: get(row, "Savings Type"),
      savingsUSD,
      savingsPercent,
      savingsFlag,
      scopeFlag: get(row, "Scope Flag"),
      poTotalSpendUSD: 0,
      poLineCount: 1,
      isCreditOrReversal,
      isZeroQuantity,
      isFreightOrVariance,
      isValidUnitPricingRow,
      isOutlierFlagged,
    });
  }

  for (const rec of draftRecords) {
    const agg = poAggSpend.get(rec.poDisplayId);
    if (agg) {
      rec.poTotalSpendUSD = agg.totalSpend;
      rec.poLineCount = agg.count;
    }
  }

  return draftRecords;
}
