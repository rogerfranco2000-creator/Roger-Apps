import React, { useRef, useState } from "react";
import { BrainCircuit, FileText, Loader2, Sparkles, Upload } from "lucide-react";

interface AIAnalystPanelProps {
  poContextSummary: string;
}

interface AnalyzedDocResult {
  summary: string;
  keyPoints: string[];
  extractedRecords: Array<{
    item: string;
    packingOrUom?: string;
    vendorOrParty?: string;
    locationOrIncoterm?: string;
    priceOrValue: string;
    notes?: string;
  }>;
  benchmarkComparison: string;
  answer: string;
}

const PRESET_QUERIES = [
  "Evaluate 2026 pricing outliers, off-contract spend leakage, and which vendor-location combinations offer the lowest unit pricing by packing size.",
  "Compare Calcium Bromide (1700 KG IBC, 500 KG BAG, 25 KG BAG, Brine M3 1.71 SG) and Sodium Bromide pricing across Norway, Brunei, Abu Dhabi, UK, India, and USA.",
  "Analyze how Incoterms (FCA vs FOB vs Unspecified) and order quantity affect unit prices and baseline variance across 2026 purchase orders.",
];

export const AIAnalystPanel: React.FC<AIAnalystPanelProps> = ({ poContextSummary }) => {
  // Document Analyzer state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [docQuestion, setDocQuestion] = useState<string>(
    "Summarize key commercial points, extract material prices, packing sizes, incoterms, and compare against our 2026 PO baseline."
  );
  const [docBusy, setDocBusy] = useState(false);
  const [docError, setDocError] = useState<string>("");
  const [docResult, setDocResult] = useState<{
    fileName: string;
    result: AnalyzedDocResult;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Deep Thinking Strategist state
  const [deepQuestion, setDeepQuestion] = useState<string>(PRESET_QUERIES[0]);
  const [deepBusy, setDeepBusy] = useState(false);
  const [deepError, setDeepError] = useState<string>("");
  const [deepResult, setDeepResult] = useState<{
    answer: string;
    thinkingSummary: string;
    modelUsed: string;
    generatedAt: string;
  } | null>(null);
  const [showThoughts, setShowThoughts] = useState(false);

  const fileToBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ""));
      reader.onerror = () => reject(new Error("Could not read file in browser."));
      reader.readAsDataURL(file);
    });

  const handleAnalyzeDocument = async () => {
    if (!selectedFile) return;
    setDocBusy(true);
    setDocError("");
    try {
      const base64Data = await fileToBase64(selectedFile);
      const res = await fetch("/api/analyze-document", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: selectedFile.name,
          mimeType: selectedFile.type || "application/octet-stream",
          base64Data,
          question: docQuestion,
          poContextSummary: poContextSummary.slice(0, 18000),
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        fileName?: string;
        result?: AnalyzedDocResult;
      };
      if (!res.ok || data.error) {
        throw new Error(data.error ?? `Document analysis failed (${res.status}).`);
      }
      if (data.result && data.fileName) {
        setDocResult({ fileName: data.fileName, result: data.result });
      }
    } catch (err) {
      setDocError(err instanceof Error ? err.message : "Failed to analyze uploaded document.");
    } finally {
      setDocBusy(false);
    }
  };

  const handleRunDeepThinking = async () => {
    if (!deepQuestion.trim()) return;
    setDeepBusy(true);
    setDeepError("");
    try {
      const res = await fetch("/api/deep-thinking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: deepQuestion,
          datasetContext: poContextSummary.slice(0, 45000),
          focusScope: "2026 Filtered Purchase Order & Vendor Pricing Context",
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        answer?: string;
        thinkingSummary?: string;
        modelUsed?: string;
        generatedAt?: string;
      };
      if (!res.ok || data.error) {
        throw new Error(data.error ?? `Deep reasoning request failed (${res.status}).`);
      }
      setDeepResult({
        answer: data.answer ?? "",
        thinkingSummary: data.thinkingSummary ?? "",
        modelUsed: data.modelUsed ?? "gemini-4-hydrogen (thinking_level: high)",
        generatedAt: data.generatedAt ?? new Date().toISOString(),
      });
    } catch (err) {
      setDeepError(err instanceof Error ? err.message : "Failed to run deep procurement analysis.");
    } finally {
      setDeepBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      {/* Document & File Analyzer */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <FileText className="w-4 h-4 text-blue-700" />
            Analyze Procurement Docs &amp; Files (.pdf, .docx, .xlsx, .pptx, .csv)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Upload vendor quotes, contracts, spreadsheets, or presentations to extract pricing, packing sizes, and benchmark them against 2026 POs
          </p>
        </div>

        <div className="border border-dashed border-slate-300 bg-slate-50 rounded-lg p-4 text-center space-y-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.xlsx,.xls,.pptx,.csv,.txt"
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              setSelectedFile(file);
              setDocError("");
            }}
            className="hidden"
          />
          <Upload className="w-6 h-6 text-slate-400 mx-auto" />
          <div className="text-xs text-slate-700">
            {selectedFile ? (
              <span className="font-mono font-semibold text-slate-900">
                {selectedFile.name} ({(selectedFile.size / 1024).toFixed(1)} KB)
              </span>
            ) : (
              "Select a PDF contract, DOCX quote, XLSX price sheet, or PPTX supplier deck"
            )}
          </div>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="h-8 px-3 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded"
          >
            {selectedFile ? "Choose Different File" : "Select Document File"}
          </button>
        </div>

        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
            Question / Extraction Focus
          </label>
          <textarea
            rows={2}
            value={docQuestion}
            onChange={(e) => setDocQuestion(e.target.value)}
            className="w-full p-2.5 text-xs border border-slate-200 rounded bg-slate-50 focus:bg-white focus:outline-none focus:border-blue-600"
          />
        </div>

        <button
          type="button"
          disabled={!selectedFile || docBusy}
          onClick={handleAnalyzeDocument}
          className="h-9 px-4 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded disabled:opacity-50 inline-flex items-center gap-2"
        >
          {docBusy ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Analyzing Document...
            </>
          ) : (
            <>
              <Sparkles className="w-3.5 h-3.5" />
              Analyze Document Against 2026 POs
            </>
          )}
        </button>

        {docError && (
          <div className="p-2.5 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded">
            {docError}
          </div>
        )}

        {docResult && (
          <div className="border border-slate-200 rounded-lg divide-y divide-slate-200 text-xs">
            <div className="p-3 bg-slate-50 font-semibold text-slate-900">
              Analysis: {docResult.fileName}
            </div>
            <div className="p-3 space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Executive Summary
              </div>
              <p className="text-slate-800 leading-relaxed">{docResult.result.summary}</p>
            </div>
            {docResult.result.keyPoints?.length > 0 && (
              <div className="p-3 space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Key Points
                </div>
                <ul className="list-disc pl-4 space-y-1 text-slate-700">
                  {docResult.result.keyPoints.map((pt, i) => (
                    <li key={i}>{pt}</li>
                  ))}
                </ul>
              </div>
            )}
            {docResult.result.extractedRecords?.length > 0 && (
              <div className="p-3 space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Extracted Commercial Items
                </div>
                <div className="overflow-x-auto border border-slate-200 rounded">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="py-1.5 px-2">Item</th>
                        <th className="py-1.5 px-2">Pack / UOM</th>
                        <th className="py-1.5 px-2">Vendor</th>
                        <th className="py-1.5 px-2">Location / Term</th>
                        <th className="py-1.5 px-2 text-right">Price / Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {docResult.result.extractedRecords.map((rec, idx) => (
                        <tr key={idx}>
                          <td className="py-1.5 px-2 font-medium text-slate-900">{rec.item}</td>
                          <td className="py-1.5 px-2 font-mono text-slate-600">{rec.packingOrUom || "—"}</td>
                          <td className="py-1.5 px-2 text-slate-700">{rec.vendorOrParty || "—"}</td>
                          <td className="py-1.5 px-2 text-slate-600">{rec.locationOrIncoterm || "—"}</td>
                          <td className="py-1.5 px-2 text-right font-mono font-semibold text-slate-900">
                            {rec.priceOrValue}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            <div className="p-3 space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                2026 Benchmark Comparison &amp; Answer
              </div>
              <p className="text-slate-800 leading-relaxed whitespace-pre-wrap">
                {docResult.result.benchmarkComparison}
              </p>
              {docResult.result.answer && (
                <p className="text-slate-800 leading-relaxed whitespace-pre-wrap pt-1.5 border-t border-slate-100 mt-1.5">
                  {docResult.result.answer}
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      {/* High-Thinking Procurement Strategist */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <BrainCircuit className="w-4 h-4 text-blue-700" />
            Deep Procurement Reasoning (High Thinking)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Runs high-depth multi-dimensional evaluation across your currently filtered 2026 POs, vendor-location spreads, packing sizes, and incoterms
          </p>
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Quick Evaluation Prompts
          </div>
          <div className="flex flex-col gap-1.5">
            {PRESET_QUERIES.map((q, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setDeepQuestion(q)}
                className="text-left text-xs px-2.5 py-2 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700"
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
            Deep Analysis Query
          </label>
          <textarea
            rows={3}
            value={deepQuestion}
            onChange={(e) => setDeepQuestion(e.target.value)}
            placeholder="Ask a complex question comparing 2026 unit prices, vendors across locations, packing sizes, or incoterms..."
            className="w-full p-2.5 text-xs border border-slate-200 rounded bg-slate-50 focus:bg-white focus:outline-none focus:border-blue-600"
          />
        </div>

        <button
          type="button"
          disabled={!deepQuestion.trim() || deepBusy}
          onClick={handleRunDeepThinking}
          className="h-9 px-4 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded disabled:opacity-50 inline-flex items-center gap-2"
        >
          {deepBusy ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Running Deep Evaluation...
            </>
          ) : (
            <>
              <BrainCircuit className="w-3.5 h-3.5" />
              Run High-Thinking Evaluation
            </>
          )}
        </button>

        {deepError && (
          <div className="p-2.5 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded">
            {deepError}
          </div>
        )}

        {deepResult && (
          <div className="border border-slate-200 rounded-lg overflow-hidden text-xs">
            <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="font-semibold text-slate-900">Procurement Evaluation Output</span>
              {deepResult.thinkingSummary && (
                <button
                  type="button"
                  onClick={() => setShowThoughts((v) => !v)}
                  className="text-[11px] font-medium text-blue-700 hover:underline"
                >
                  {showThoughts ? "Hide Reasoning Trace" : "View Reasoning Trace"}
                </button>
              )}
            </div>

            {showThoughts && deepResult.thinkingSummary && (
              <div className="p-3 bg-slate-50/70 border-b border-slate-200 text-[11px] text-slate-600 whitespace-pre-wrap max-h-48 overflow-y-auto font-mono">
                {deepResult.thinkingSummary}
              </div>
            )}

            <div className="p-3.5 text-slate-800 whitespace-pre-wrap leading-relaxed max-h-[460px] overflow-y-auto">
              {deepResult.answer}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
