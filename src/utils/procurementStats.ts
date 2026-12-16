import type {
  FilterState,
  GlobalProcurementSummary,
  IncotermComparisonRow,
  MonthlyTrendPoint,
  POEvaluationSummary,
  PORecord,
  ProductPricingStats,
  VendorLocationComparisonRow,
} from "../types/procurement";

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  const frac = idx - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

function calcDistribution(values: number[]): {
  mean: number;
  median: number;
  q1: number;
  q3: number;
  iqr: number;
  min: number;
  max: number;
  stdDev: number;
} {
  if (values.length === 0) {
    return { mean: 0, median: 0, q1: 0, q3: 0, iqr: 0, min: 0, max: 0, stdDev: 0 };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const mean = sum / sorted.length;
  const median = percentile(sorted, 0.5);
  const q1 = percentile(sorted, 0.25);
  const q3 = percentile(sorted, 0.75);
  const variance =
    sorted.length > 1
      ? sorted.reduce((acc, v) => acc + (v - mean) ** 2, 0) / sorted.length
      : 0;
  return {
    mean,
    median,
    q1,
    q3,
    iqr: q3 - q1,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    stdDev: Math.sqrt(variance),
  };
}

export function applyProcurementFilters(records: PORecord[], filters: FilterState): PORecord[] {
  const q = filters.search.trim().toLowerCase();
  return records.filter((r) => {
    if (filters.excludeCreditsAndZeroQty && (r.isCreditOrReversal || r.isZeroQuantity)) {
      return false;
    }
    if (filters.year !== "ALL" && String(r.calendarYear) !== filters.year) return false;
    if (filters.quarter !== "ALL" && r.calendarQuarter !== filters.quarter) return false;
    if (filters.month !== "ALL" && r.calendarMonth !== filters.month) return false;
    if (filters.productName !== "ALL" && r.productName !== filters.productName) return false;
    if (filters.packingSize !== "ALL" && r.packingSize !== filters.packingSize) return false;
    if (filters.make !== "ALL" && r.make !== filters.make) return false;
    if (filters.country !== "ALL" && r.country !== filters.country) return false;
    if (filters.region !== "ALL" && r.region !== filters.region) return false;
    if (filters.plant !== "ALL" && `${r.plant} — ${r.plantName}` !== filters.plant) return false;
    if (filters.vendorName !== "ALL" && r.vendorName !== filters.vendorName) return false;
    if (filters.incoterm !== "ALL" && r.incoterm1 !== filters.incoterm) return false;
    if (filters.contractStatus !== "ALL" && r.onOffContract !== filters.contractStatus) return false;

    if (q) {
      const haystack = [
        r.poDisplayId,
        r.poNumber,
        r.materialNumber,
        r.materialDescription,
        r.productName,
        r.packingSize,
        r.make,
        r.vendorNumber,
        r.vendorName,
        r.country,
        r.plant,
        r.plantName,
        r.plantCity,
        r.region,
        r.incotermFull,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export function computeGlobalSummary(records: PORecord[]): GlobalProcurementSummary {
  const pos = new Set<string>();
  const vendors = new Set<string>();
  const materials = new Set<string>();
  const countries = new Set<string>();
  const plants = new Set<string>();

  let totalSpendUSD = 0;
  let amountWoTaxUSD = 0;
  let totalTaxUSD = 0;
  let totalSavingsUSD = 0;
  let onContractSpendUSD = 0;
  let offContractSpendUSD = 0;
  let creditMemoCount = 0;
  let creditMemoTotalUSD = 0;
  let zeroQtyCount = 0;
  let outlierLineCount = 0;

  let validSpendSum = 0;
  let validQtySum = 0;
  const validUnitPrices: number[] = [];

  for (const r of records) {
    pos.add(r.poDisplayId);
    vendors.add(r.vendorName);
    materials.add(r.materialNumber);
    countries.add(r.country);
    if (r.plant) plants.add(r.plant);

    totalSpendUSD += r.totalSpendUSD;
    amountWoTaxUSD += r.amountWoTaxUSD;
    totalTaxUSD += r.taxAmountUSD;
    totalSavingsUSD += r.savingsUSD;

    if (r.onOffContract === "On Contract") onContractSpendUSD += r.totalSpendUSD;
    else offContractSpendUSD += r.totalSpendUSD;

    if (r.isCreditOrReversal) {
      creditMemoCount += 1;
      creditMemoTotalUSD += r.totalSpendUSD;
    }
    if (r.isZeroQuantity) zeroQtyCount += 1;
    if (r.isOutlierFlagged) outlierLineCount += 1;

    if (r.isValidUnitPricingRow && r.unitPriceUSD !== null) {
      validUnitPrices.push(r.unitPriceUSD);
      validSpendSum += r.totalSpendUSD;
      validQtySum += r.quantity;
    }
  }

  const dist = calcDistribution(validUnitPrices);
  const weightedUnitPriceUSD = validQtySum > 0 ? validSpendSum / validQtySum : 0;
  const onContractPct =
    totalSpendUSD !== 0 ? (onContractSpendUSD / Math.abs(totalSpendUSD)) * 100 : 0;

  return {
    totalLines: records.length,
    validPricingLines: validUnitPrices.length,
    uniquePOs: pos.size,
    uniqueVendors: vendors.size,
    uniqueMaterials: materials.size,
    uniqueCountries: countries.size,
    uniquePlants: plants.size,
    totalSpendUSD,
    amountWoTaxUSD,
    totalTaxUSD,
    totalSavingsUSD,
    onContractSpendUSD,
    offContractSpendUSD,
    onContractPct: Math.min(100, Math.max(0, onContractPct)),
    creditMemoCount,
    creditMemoTotalUSD,
    zeroQtyCount,
    outlierLineCount,
    weightedUnitPriceUSD,
    medianUnitPriceUSD: dist.median,
    meanUnitPriceUSD: dist.mean,
    q1UnitPriceUSD: dist.q1,
    q3UnitPriceUSD: dist.q3,
    minUnitPriceUSD: dist.min,
    maxUnitPriceUSD: dist.max,
    stdDevUnitPriceUSD: dist.stdDev,
  };
}

export function computeProductPricingStats(records: PORecord[]): ProductPricingStats[] {
  const groups = new Map<string, PORecord[]>();
  for (const r of records) {
    const key = `${r.materialNumber}|${r.productName}|${r.packingSize}|${r.uom}`;
    const list = groups.get(key);
    if (list) list.push(r);
    else groups.set(key, [r]);
  }

  const results: ProductPricingStats[] = [];
  for (const [key, list] of groups.entries()) {
    const first = list[0];
    const makes = new Set<string>();
    const pos = new Set<string>();
    const vendors = new Set<string>();
    const locations = new Set<string>();

    let totalQuantity = 0;
    let totalSpendUSD = 0;
    let amountWoTaxUSD = 0;
    let onContractSpend = 0;
    let outlierCount = 0;

    let validSpendSum = 0;
    let validQtySum = 0;
    const validPrices: number[] = [];
    const baselines: number[] = [];

    for (const r of list) {
      makes.add(r.make);
      pos.add(r.poDisplayId);
      vendors.add(r.vendorName);
      locations.add(`${r.country} (${r.plantCity || r.plantName})`);
      totalQuantity += r.quantity;
      totalSpendUSD += r.totalSpendUSD;
      amountWoTaxUSD += r.amountWoTaxUSD;
      if (r.onOffContract === "On Contract") onContractSpend += r.totalSpendUSD;
      if (r.isOutlierFlagged) outlierCount += 1;

      if (r.isValidUnitPricingRow && r.unitPriceUSD !== null) {
        validPrices.push(r.unitPriceUSD);
        validSpendSum += r.totalSpendUSD;
        validQtySum += r.quantity;
      }
      if (r.baselineUSD !== null && r.baselineUSD > 0) {
        baselines.push(r.baselineUSD);
      }
    }

    const dist = calcDistribution(validPrices);
    const weightedAvgUnitPriceUSD = validQtySum > 0 ? validSpendSum / validQtySum : 0;
    const avgBaselineUSD =
      baselines.length > 0 ? baselines.reduce((a, b) => a + b, 0) / baselines.length : null;
    const baselineVariancePct =
      avgBaselineUSD && weightedAvgUnitPriceUSD > 0
        ? ((weightedAvgUnitPriceUSD - avgBaselineUSD) / avgBaselineUSD) * 100
        : null;

    results.push({
      key,
      materialNumber: first.materialNumber,
      materialDescription: first.materialDescription,
      productName: first.productName,
      packingSize: first.packingSize,
      makeList: [...makes],
      uom: first.uom,
      lineCount: list.length,
      validPriceCount: validPrices.length,
      poCount: pos.size,
      vendorCount: vendors.size,
      locationCount: locations.size,
      totalQuantity,
      totalSpendUSD,
      amountWoTaxUSD,
      weightedAvgUnitPriceUSD,
      meanUnitPriceUSD: dist.mean,
      medianUnitPriceUSD: dist.median,
      q1UnitPriceUSD: dist.q1,
      q3UnitPriceUSD: dist.q3,
      iqrUnitPriceUSD: dist.iqr,
      minUnitPriceUSD: dist.min,
      maxUnitPriceUSD: dist.max,
      stdDevUnitPriceUSD: dist.stdDev,
      cvPercent: dist.mean > 0 ? (dist.stdDev / dist.mean) * 100 : 0,
      avgBaselineUSD,
      baselineVariancePct,
      outlierCount,
      onContractSpendPct: totalSpendUSD > 0 ? (onContractSpend / totalSpendUSD) * 100 : 0,
    });
  }

  return results.sort((a, b) => b.totalSpendUSD - a.totalSpendUSD);
}

export function computeVendorLocationComparison(
  records: PORecord[],
  productStats: ProductPricingStats[]
): VendorLocationComparisonRow[] {
  const productMedianMap = new Map<string, number>();
  for (const ps of productStats) {
    productMedianMap.set(`${ps.materialNumber}|${ps.packingSize}|${ps.uom}`, ps.medianUnitPriceUSD);
  }

  const groups = new Map<string, PORecord[]>();
  for (const r of records) {
    if (!r.isValidUnitPricingRow) continue;
    const key = `${r.materialNumber}|${r.packingSize}|${r.uom}|${r.vendorNumber}|${r.country}|${r.plant}`;
    const list = groups.get(key);
    if (list) list.push(r);
    else groups.set(key, [r]);
  }

  const rows: VendorLocationComparisonRow[] = [];
  for (const [key, list] of groups.entries()) {
    const first = list[0];
    const pos = new Set<string>();
    const incoterms = new Set<string>();
    const contractFlags = new Set<string>();
    const prices: number[] = [];
    const baselines: number[] = [];

    let totalQuantity = 0;
    let totalSpendUSD = 0;

    for (const r of list) {
      pos.add(r.poDisplayId);
      incoterms.add(r.incoterm1);
      contractFlags.add(r.onOffContract);
      totalQuantity += r.quantity;
      totalSpendUSD += r.totalSpendUSD;
      if (r.unitPriceUSD !== null) prices.push(r.unitPriceUSD);
      if (r.baselineUSD !== null && r.baselineUSD > 0) baselines.push(r.baselineUSD);
    }

    const dist = calcDistribution(prices);
    const weightedUnitPriceUSD = totalQuantity > 0 ? totalSpendUSD / totalQuantity : dist.mean;
    const avgBaselineUSD =
      baselines.length > 0 ? baselines.reduce((a, b) => a + b, 0) / baselines.length : null;
    const vsBaselinePct =
      avgBaselineUSD && weightedUnitPriceUSD > 0
        ? ((weightedUnitPriceUSD - avgBaselineUSD) / avgBaselineUSD) * 100
        : null;
    const prodMedian =
      productMedianMap.get(`${first.materialNumber}|${first.packingSize}|${first.uom}`) ?? 0;
    const vsProductMedianPct =
      prodMedian > 0 ? ((weightedUnitPriceUSD - prodMedian) / prodMedian) * 100 : null;

    rows.push({
      key,
      materialNumber: first.materialNumber,
      productName: first.productName,
      packingSize: first.packingSize,
      uom: first.uom,
      vendorNumber: first.vendorNumber,
      vendorName: first.vendorName,
      make: first.make,
      vendorCountry: first.vendorCountry || "Unspecified",
      country: first.country,
      region: first.region,
      plant: first.plant,
      plantName: first.plantName,
      plantCity: first.plantCity,
      incotermsUsed: [...incoterms],
      onOffContractMix: [...contractFlags].join(" / "),
      lineCount: list.length,
      poCount: pos.size,
      totalQuantity,
      totalSpendUSD,
      weightedUnitPriceUSD,
      minUnitPriceUSD: dist.min,
      maxUnitPriceUSD: dist.max,
      medianUnitPriceUSD: dist.median,
      avgBaselineUSD,
      vsBaselinePct,
      vsProductMedianPct,
      priceRankInGroup: 1,
      groupVendorCount: 1,
    });
  }

  // Rank vendors within each material + packingSize group
  const byMaterial = new Map<string, VendorLocationComparisonRow[]>();
  for (const r of rows) {
    const mk = `${r.materialNumber}|${r.packingSize}|${r.uom}`;
    const arr = byMaterial.get(mk);
    if (arr) arr.push(r);
    else byMaterial.set(mk, [r]);
  }
  for (const arr of byMaterial.values()) {
    arr.sort((a, b) => a.weightedUnitPriceUSD - b.weightedUnitPriceUSD);
    arr.forEach((item, idx) => {
      item.priceRankInGroup = idx + 1;
      item.groupVendorCount = arr.length;
    });
  }

  return rows.sort((a, b) => b.totalSpendUSD - a.totalSpendUSD);
}

export function computeIncotermComparison(records: PORecord[]): IncotermComparisonRow[] {
  const groups = new Map<string, PORecord[]>();
  for (const r of records) {
    const list = groups.get(r.incoterm1);
    if (list) list.push(r);
    else groups.set(r.incoterm1, [r]);
  }

  const rows: IncotermComparisonRow[] = [];
  for (const [incoterm, list] of groups.entries()) {
    const pos = new Set<string>();
    const vendors = new Set<string>();
    const places = new Set<string>();
    const validPrices: number[] = [];
    const baselineVars: number[] = [];

    let totalSpendUSD = 0;
    let totalQuantity = 0;
    let validSpend = 0;
    let validQty = 0;
    let onContractSpend = 0;

    for (const r of list) {
      pos.add(r.poDisplayId);
      vendors.add(r.vendorName);
      if (r.incoterm2) places.add(r.incoterm2);
      totalSpendUSD += r.totalSpendUSD;
      totalQuantity += r.quantity;
      if (r.onOffContract === "On Contract") onContractSpend += r.totalSpendUSD;
      if (r.isValidUnitPricingRow && r.unitPriceUSD !== null) {
        validPrices.push(r.unitPriceUSD);
        validSpend += r.totalSpendUSD;
        validQty += r.quantity;
        if (r.baselineUSD && r.baselineUSD > 0) {
          baselineVars.push(((r.unitPriceUSD - r.baselineUSD) / r.baselineUSD) * 100);
        }
      }
    }

    const dist = calcDistribution(validPrices);
    rows.push({
      incoterm,
      namedPlaces: [...places].slice(0, 6),
      lineCount: list.length,
      poCount: pos.size,
      vendorCount: vendors.size,
      totalSpendUSD,
      totalQuantity,
      avgOrderQty: pos.size > 0 ? totalQuantity / pos.size : 0,
      weightedUnitPriceUSD: validQty > 0 ? validSpend / validQty : 0,
      medianUnitPriceUSD: dist.median,
      onContractPct: totalSpendUSD > 0 ? (onContractSpend / totalSpendUSD) * 100 : 0,
      avgBaselineVariancePct:
        baselineVars.length > 0
          ? baselineVars.reduce((a, b) => a + b, 0) / baselineVars.length
          : null,
    });
  }

  return rows.sort((a, b) => b.totalSpendUSD - a.totalSpendUSD);
}

export function computeMonthlyTrend(records: PORecord[]): MonthlyTrendPoint[] {
  const map = new Map<string, PORecord[]>();
  for (const r of records) {
    const key = r.calendarMonth || "Unknown";
    const arr = map.get(key);
    if (arr) arr.push(r);
    else map.set(key, [r]);
  }

  const points: MonthlyTrendPoint[] = [];
  for (const [month, list] of map.entries()) {
    const pos = new Set<string>();
    let totalSpendUSD = 0;
    let amountWoTaxUSD = 0;
    let totalQuantity = 0;
    let validSpend = 0;
    let validQty = 0;
    let onContractSpendUSD = 0;
    let offContractSpendUSD = 0;
    let totalSavingsUSD = 0;

    for (const r of list) {
      pos.add(r.poDisplayId);
      totalSpendUSD += r.totalSpendUSD;
      amountWoTaxUSD += r.amountWoTaxUSD;
      totalQuantity += r.quantity;
      totalSavingsUSD += r.savingsUSD;
      if (r.onOffContract === "On Contract") onContractSpendUSD += r.totalSpendUSD;
      else offContractSpendUSD += r.totalSpendUSD;
      if (r.isValidUnitPricingRow) {
        validSpend += r.totalSpendUSD;
        validQty += r.quantity;
      }
    }

    points.push({
      month,
      monthIndex: list[0].monthIndex || 99,
      quarter: list[0].calendarQuarter,
      poCount: pos.size,
      lineCount: list.length,
      totalSpendUSD,
      amountWoTaxUSD,
      totalQuantity,
      weightedUnitPriceUSD: validQty > 0 ? validSpend / validQty : 0,
      onContractSpendUSD,
      offContractSpendUSD,
      totalSavingsUSD,
    });
  }

  return points.sort((a, b) => a.monthIndex - b.monthIndex);
}

export function computePOEvaluations(records: PORecord[]): POEvaluationSummary[] {
  const byPO = new Map<string, PORecord[]>();
  for (const r of records) {
    const arr = byPO.get(r.poDisplayId);
    if (arr) arr.push(r);
    else byPO.set(r.poDisplayId, [r]);
  }

  const summaries: POEvaluationSummary[] = [];
  for (const [poDisplayId, lines] of byPO.entries()) {
    const first = lines[0];
    const productNames = [...new Set(lines.map((l) => l.productName))];
    const packingSizes = [...new Set(lines.map((l) => l.packingSize))];
    const materialNumbers = [...new Set(lines.map((l) => l.materialNumber))];
    const contracts = [...new Set(lines.map((l) => l.onOffContract))];

    let totalQuantity = 0;
    let validSpend = 0;
    let validQty = 0;
    let amountWoTaxUSD = 0;
    let taxAmountUSD = 0;
    let totalPOPriceUSD = 0;
    let totalSavingsUSD = 0;
    let hasOutlier = false;
    let hasVarianceOver5Pct = false;
    let hasBaseline = false;

    for (const l of lines) {
      totalQuantity += l.quantity;
      amountWoTaxUSD += l.amountWoTaxUSD;
      taxAmountUSD += l.taxAmountUSD;
      totalPOPriceUSD += l.totalSpendUSD;
      totalSavingsUSD += l.savingsUSD;
      if (l.isValidUnitPricingRow) {
        validSpend += l.totalSpendUSD;
        validQty += l.quantity;
      }
      if (l.isOutlierFlagged) hasOutlier = true;
      if (l.baselineUSD !== null && l.baselineUSD > 0) hasBaseline = true;
      if (l.savingsPercent !== null && l.savingsPercent < -0.05) hasVarianceOver5Pct = true;
    }

    let evaluationStatus: POEvaluationSummary["evaluationStatus"] = "Nominal";
    if (totalPOPriceUSD < 0 || totalQuantity < 0) evaluationStatus = "Credit / Reversal";
    else if (hasOutlier) evaluationStatus = "Outlier";
    else if (totalQuantity === 0) evaluationStatus = "Freight / Zero-Qty";
    else if (hasVarianceOver5Pct) evaluationStatus = "Variance Alert";
    else if (!hasBaseline) evaluationStatus = "No Baseline";

    const weightedUnitPriceUSD = validQty > 0 ? validSpend / validQty : null;
    const avgSavingsPct =
      amountWoTaxUSD > 0 && hasBaseline ? (totalSavingsUSD / totalPOPriceUSD) * 100 : null;

    summaries.push({
      poDisplayId,
      poNumber: first.poNumber,
      isSettlementDoc: poDisplayId.startsWith("CS-"),
      postingDate: first.postingDate,
      postingTimestamp: Math.max(...lines.map((l) => l.postingTimestamp)),
      calendarMonth: first.calendarMonth,
      calendarQuarter: first.calendarQuarter,
      calendarYear: first.calendarYear,
      vendorNumber: first.vendorNumber,
      vendorName: first.vendorName,
      make: first.make,
      country: first.country,
      plant: first.plant,
      plantName: first.plantName,
      plantCity: first.plantCity,
      region: first.region,
      incoterm1: first.incoterm1,
      incoterm2: first.incoterm2,
      incotermFull: first.incotermFull,
      onOffContract: contracts.length === 1 ? contracts[0] : "Mixed",
      docType: first.docType,
      lineCount: lines.length,
      materialsSummary: productNames.join(", "),
      productNames,
      packingSizes,
      materialNumbers,
      totalQuantity,
      uom: [...new Set(lines.map((l) => l.uom))].join("/"),
      weightedUnitPriceUSD,
      amountWoTaxUSD,
      taxAmountUSD,
      totalPOPriceUSD,
      totalSavingsUSD,
      avgSavingsPct,
      evaluationStatus,
      lines: [...lines].sort((a, b) => a.poLineItem.localeCompare(b.poLineItem)),
    });
  }

  return summaries.sort((a, b) => b.totalPOPriceUSD - a.totalPOPriceUSD);
}

export function formatUSD(val: number | null | undefined, decimals = 2): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(val);
}

export function formatCompactUSD(val: number): string {
  if (!Number.isFinite(val)) return "—";
  const abs = Math.abs(val);
  const sign = val < 0 ? "-" : "";
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

export function formatNum(val: number | null | undefined, decimals = 0): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return "—";
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(val);
}

export function buildAIContextSummary(
  records: PORecord[],
  summary: GlobalProcurementSummary,
  products: ProductPricingStats[],
  vendorLocations: VendorLocationComparisonRow[],
  incoterms: IncotermComparisonRow[],
  monthly: MonthlyTrendPoint[]
): string {
  const topProducts = products.slice(0, 18).map((p) => ({
    materialNumber: p.materialNumber,
    productName: p.productName,
    packingSize: p.packingSize,
    makes: p.makeList,
    uom: p.uom,
    lines: p.lineCount,
    totalQty: Math.round(p.totalQuantity * 100) / 100,
    totalSpendUSD: Math.round(p.totalSpendUSD),
    weightedAvgUnitPriceUSD: Math.round(p.weightedAvgUnitPriceUSD * 100) / 100,
    medianUnitPriceUSD: Math.round(p.medianUnitPriceUSD * 100) / 100,
    q1UnitPriceUSD: Math.round(p.q1UnitPriceUSD * 100) / 100,
    q3UnitPriceUSD: Math.round(p.q3UnitPriceUSD * 100) / 100,
    minUnitPriceUSD: Math.round(p.minUnitPriceUSD * 100) / 100,
    maxUnitPriceUSD: Math.round(p.maxUnitPriceUSD * 100) / 100,
    stdDevUSD: Math.round(p.stdDevUnitPriceUSD * 100) / 100,
    avgBaselineUSD: p.avgBaselineUSD ? Math.round(p.avgBaselineUSD * 100) / 100 : null,
    baselineVariancePct:
      p.baselineVariancePct !== null ? Math.round(p.baselineVariancePct * 100) / 100 : null,
    outlierCount: p.outlierCount,
  }));

  const topVendorLocs = vendorLocations.slice(0, 45).map((vl) => ({
    product: vl.productName,
    packing: vl.packingSize,
    uom: vl.uom,
    vendor: vl.vendorName,
    make: vl.make,
    vendorCountry: vl.vendorCountry,
    deliveryCountry: vl.country,
    plant: `${vl.plant} ${vl.plantCity || vl.plantName}`,
    region: vl.region,
    incoterms: vl.incotermsUsed.join("/"),
    contract: vl.onOffContractMix,
    qty: Math.round(vl.totalQuantity * 100) / 100,
    spendUSD: Math.round(vl.totalSpendUSD),
    weightedUnitPriceUSD: Math.round(vl.weightedUnitPriceUSD * 100) / 100,
    vsBaselinePct: vl.vsBaselinePct !== null ? Math.round(vl.vsBaselinePct * 10) / 10 : null,
    rank: `${vl.priceRankInGroup}/${vl.groupVendorCount}`,
  }));

  return JSON.stringify(
    {
      scopeSummary: {
        filteredRows: records.length,
        uniquePOs: summary.uniquePOs,
        uniqueVendors: summary.uniqueVendors,
        uniqueCountries: summary.uniqueCountries,
        totalSpendUSD: Math.round(summary.totalSpendUSD),
        amountWoTaxUSD: Math.round(summary.amountWoTaxUSD),
        totalTaxUSD: Math.round(summary.totalTaxUSD),
        totalSavingsUSD: Math.round(summary.totalSavingsUSD),
        onContractPct: Math.round(summary.onContractPct * 10) / 10,
        outlierLineCount: summary.outlierLineCount,
        creditMemoCount: summary.creditMemoCount,
        zeroQtyCount: summary.zeroQtyCount,
      },
      productPricing2026Stats: topProducts,
      vendorByLocationMatrix: topVendorLocs,
      incotermComparison: incoterms.map((i) => ({
        incoterm: i.incoterm,
        lines: i.lineCount,
        pos: i.poCount,
        spendUSD: Math.round(i.totalSpendUSD),
        avgOrderQty: Math.round(i.avgOrderQty * 10) / 10,
        weightedUnitPriceUSD: Math.round(i.weightedUnitPriceUSD * 100) / 100,
        onContractPct: Math.round(i.onContractPct * 10) / 10,
      })),
      monthly2026Trend: monthly.map((m) => ({
        month: m.month,
        quarter: m.quarter,
        pos: m.poCount,
        spendUSD: Math.round(m.totalSpendUSD),
        weightedUnitPriceUSD: Math.round(m.weightedUnitPriceUSD * 100) / 100,
      })),
    },
    null,
    2
  );
}
