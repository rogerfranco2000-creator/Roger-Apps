import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in the environment.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

async function extractDocxText(buffer: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const docXmlFile = zip.file("word/document.xml");
  if (!docXmlFile) {
    throw new Error("Invalid DOCX archive: missing word/document.xml");
  }
  const xml = await docXmlFile.async("string");
  const paragraphs = xml.split(/<\/w:p>/g);
  const lines: string[] = [];
  for (const p of paragraphs) {
    const tokens: string[] = [];
    const regex = /<w:t[^>]*>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(p)) !== null) {
      if (match[1] !== undefined) {
        tokens.push(decodeXmlEntities(match[1]));
      } else if (match[0].includes("w:tab")) {
        tokens.push("\t");
      } else {
        tokens.push("\n");
      }
    }
    const line = tokens.join("").trim();
    if (line) lines.push(line);
  }
  return lines.join("\n");
}

async function extractPptxText(buffer: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const slidePaths = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const na = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] ?? "0", 10);
      const nb = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] ?? "0", 10);
      return na - nb;
    });

  if (slidePaths.length === 0) {
    throw new Error("Invalid PPTX archive: no slides found.");
  }

  const sections: string[] = [];
  for (const sp of slidePaths) {
    const file = zip.file(sp);
    if (!file) continue;
    const xml = await file.async("string");
    const slideNum = sp.match(/slide(\d+)\.xml/i)?.[1] ?? "?";
    const texts: string[] = [];
    const regex = /<a:t[^>]*>([\s\S]*?)<\/a:t>/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(xml)) !== null) {
      const t = decodeXmlEntities(match[1]).trim();
      if (t) texts.push(t);
    }
    if (texts.length > 0) {
      sections.push(`--- Slide ${slideNum} ---\n${texts.join("\n")}`);
    }
  }
  return sections.join("\n\n");
}

function extractXlsxText(buffer: Buffer): string {
  const workbook = XLSX.read(buffer, { type: "buffer" });
  const parts: string[] = [];
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false });
    const lines = csv.split(/\r?\n/).slice(0, 450);
    parts.push(`--- Sheet: ${sheetName} (showing up to 450 rows) ---\n${lines.join("\n")}`);
  }
  return parts.join("\n\n");
}

function extractThoughtSummary(steps: unknown): string {
  if (!Array.isArray(steps)) return "";
  const chunks: string[] = [];
  for (const step of steps) {
    if (
      step &&
      typeof step === "object" &&
      "type" in step &&
      (step as { type?: string }).type === "thought" &&
      "summary" in step &&
      Array.isArray((step as { summary?: unknown[] }).summary)
    ) {
      const summaryArr = (step as { summary: Array<{ type?: string; text?: string }> }).summary;
      const text = summaryArr
        .filter((c) => c && c.type === "text" && typeof c.text === "string")
        .map((c) => c.text)
        .join("");
      if (text) chunks.push(text);
    }
  }
  return chunks.join("\n\n");
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: "35mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.post("/api/analyze-document", async (req, res) => {
    try {
      const { fileName, mimeType, base64Data, question, poContextSummary } = req.body as {
        fileName?: string;
        mimeType?: string;
        base64Data?: string;
        question?: string;
        poContextSummary?: string;
      };

      if (!fileName || !base64Data) {
        res.status(400).json({ error: "fileName and base64Data are required." });
        return;
      }

      const ai = getAiClient();
      const lowerName = fileName.toLowerCase();
      const cleanBase64 = base64Data.includes(",") ? base64Data.split(",")[1] : base64Data;
      const fileBuffer = Buffer.from(cleanBase64, "base64");

      const promptText = [
        `Document Filename: ${fileName}`,
        question ? `User Question / Task: ${question}` : "Task: Summarize key points, extract commercial/pricing/PO line items, packing sizes, incoterms, vendors, and compare against our 2026 procurement context.",
        poContextSummary ? `\n2026 PO Dataset Benchmark Context:\n${poContextSummary}` : "",
      ]
        .filter(Boolean)
        .join("\n\n");

      const isPdf = mimeType === "application/pdf" || lowerName.endsWith(".pdf");
      let inputBlocks: Array<
        | { type: "document"; mime_type: string; data: string }
        | { type: "text"; text: string }
      >;

      if (isPdf) {
        inputBlocks = [
          {
            type: "document",
            mime_type: "application/pdf",
            data: cleanBase64,
          },
          {
            type: "text",
            text: promptText,
          },
        ];
      } else {
        let extractedText = "";
        if (
          lowerName.endsWith(".xlsx") ||
          lowerName.endsWith(".xls") ||
          mimeType === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        ) {
          extractedText = extractXlsxText(fileBuffer);
        } else if (
          lowerName.endsWith(".docx") ||
          mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        ) {
          extractedText = await extractDocxText(fileBuffer);
        } else if (
          lowerName.endsWith(".pptx") ||
          mimeType === "application/vnd.openxmlformats-officedocument.presentationml.presentation"
        ) {
          extractedText = await extractPptxText(fileBuffer);
        } else {
          extractedText = fileBuffer.toString("utf8");
        }

        const clippedText = extractedText.slice(0, 120000);
        inputBlocks = [
          {
            type: "text",
            text: `${promptText}\n\n--- Extracted Document Contents ---\n${clippedText}`,
          },
        ];
      }

      const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        system_instruction:
          "You are a senior procurement and commercial contract analyst specializing in chemical and drilling fluid purchase orders, pricing benchmarks, incoterms, and supplier evaluations. Be precise, cite exact numbers, packing sizes, currencies, and vendors found in the uploaded file, and never fabricate figures.",
        input: inputBlocks,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              summary: {
                type: "string",
                description: "Concise executive summary of the uploaded document.",
              },
              keyPoints: {
                type: "array",
                items: { type: "string" },
                description: "Key commercial, pricing, incoterm, location, or contract takeaways.",
              },
              extractedRecords: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    item: { type: "string" },
                    packingOrUom: { type: "string" },
                    vendorOrParty: { type: "string" },
                    locationOrIncoterm: { type: "string" },
                    priceOrValue: { type: "string" },
                    notes: { type: "string" },
                  },
                  required: ["item", "priceOrValue"],
                },
                description: "Structured commercial line items, quotes, or terms extracted from the file.",
              },
              benchmarkComparison: {
                type: "string",
                description: "How the document compares against the provided 2026 PO pricing and baseline context.",
              },
              answer: {
                type: "string",
                description: "Direct grounded answer to the user's question about this file.",
              },
            },
            required: ["summary", "keyPoints", "extractedRecords", "benchmarkComparison", "answer"],
          },
        },
      });

      const rawText = interaction.output_text ?? "{}";
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        parsed = {
          summary: rawText,
          keyPoints: [],
          extractedRecords: [],
          benchmarkComparison: "",
          answer: rawText,
        };
      }

      res.json({
        fileName,
        result: parsed,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to analyze document.";
      res.status(500).json({ error: message });
    }
  });

  app.post("/api/deep-thinking", async (req, res) => {
    try {
      const { question, datasetContext, focusScope } = req.body as {
        question?: string;
        datasetContext?: string;
        focusScope?: string;
      };

      if (!question || !datasetContext) {
        res.status(400).json({ error: "question and datasetContext are required." });
        return;
      }

      const ai = getAiClient();
      const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        system_instruction:
          "You are a principal procurement strategist and pricing statistician. Analyze the provided 2026 Purchase Order statistical tables, vendor-by-location unit pricing, packing sizes, incoterms, contract compliance, and savings outliers. Perform rigorous quantitative cross-comparisons using only figures present in the context. Format your response cleanly with crisp section headings, exact USD/quantity figures, and actionable sourcing recommendations.",
        input: [
          {
            type: "text",
            text: [
              focusScope ? `Analysis Scope: ${focusScope}` : "",
              `Procurement Query:\n${question}`,
              `2026 Grounded PO Statistical & Vendor Context:\n${datasetContext}`,
            ]
              .filter(Boolean)
              .join("\n\n"),
          },
        ],
        generation_config: {
          thinking_level: "high",
        },
        store: false,
      });

      const answer = interaction.output_text ?? "No analysis output returned.";
      const thinkingSummary = extractThoughtSummary(interaction.steps);

      res.json({
        answer,
        thinkingSummary,
        modelUsed: "gemini-4-hydrogen (thinking_level: high)",
        generatedAt: new Date().toISOString(),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to run deep procurement analysis.";
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*all", (_req, res) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Stratagem PO server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
