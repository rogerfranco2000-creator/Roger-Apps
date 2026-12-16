import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from "firebase/auth";
import firebaseConfig from "../../firebase-applet-config.json";

export const WORKSPACE_SCOPES = [
  "https://www.googleapis.com/auth/spreadsheets",
  "https://www.googleapis.com/auth/drive.readonly",
];

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;

// Strictly in-memory OAuth access token cache (never persisted to localStorage/sessionStorage)
let inMemoryAccessToken: string | null = null;

export function getFirebaseAuth(): Auth {
  if (!appInstance) {
    const existing = getApps();
    appInstance = existing.length > 0 ? existing[0] : initializeApp(firebaseConfig);
  }
  if (!authInstance) {
    authInstance = getAuth(appInstance);
  }
  return authInstance;
}

export function getInMemoryAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function clearInMemoryAccessToken(): void {
  inMemoryAccessToken = null;
}

export async function signInWithGoogleWorkspace(): Promise<{
  user: User;
  accessToken: string;
}> {
  const auth = getFirebaseAuth();
  const provider = new GoogleAuthProvider();
  for (const scope of WORKSPACE_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({
    prompt: "consent",
    access_type: "online",
  });

  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const token = credential?.accessToken;
  if (!token) {
    throw new Error("Google Sheets permission token was not returned. Please grant access in the sign-in popup.");
  }
  inMemoryAccessToken = token;
  return { user: result.user, accessToken: token };
}

export async function signOutGoogleWorkspace(): Promise<void> {
  clearInMemoryAccessToken();
  const auth = getFirebaseAuth();
  await signOut(auth);
}

export interface DriveSpreadsheetItem {
  id: string;
  name: string;
  modifiedTime: string;
  webViewLink?: string;
}

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  sheets: Array<{ sheetId: number; title: string; rowCount: number; columnCount: number }>;
}

async function workspaceFetch<T>(url: string, accessToken: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const errText = await res.text();
    let message = `Google API request failed (${res.status})`;
    try {
      const parsed = JSON.parse(errText) as { error?: { message?: string } };
      if (parsed.error?.message) message = parsed.error.message;
    } catch {
      if (errText) message = errText.slice(0, 240);
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export async function listGoogleSpreadsheets(accessToken: string): Promise<DriveSpreadsheetItem[]> {
  const params = new URLSearchParams({
    q: "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false",
    fields: "files(id,name,modifiedTime,webViewLink)",
    orderBy: "modifiedTime desc",
    pageSize: "25",
  });
  const data = await workspaceFetch<{ files?: DriveSpreadsheetItem[] }>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );
  return data.files ?? [];
}

export async function fetchSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetMetadata> {
  const fields = "spreadsheetId,properties.title,sheets.properties(sheetId,title,gridProperties)";
  const data = await workspaceFetch<{
    spreadsheetId: string;
    properties?: { title?: string };
    sheets?: Array<{
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }>;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=${encodeURIComponent(fields)}`,
    accessToken
  );

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title ?? "Untitled Spreadsheet",
    sheets: (data.sheets ?? []).map((s) => ({
      sheetId: s.properties?.sheetId ?? 0,
      title: s.properties?.title ?? "Sheet",
      rowCount: s.properties?.gridProperties?.rowCount ?? 1000,
      columnCount: s.properties?.gridProperties?.columnCount ?? 26,
    })),
  };
}

export async function readSpreadsheetTabValues(
  accessToken: string,
  spreadsheetId: string,
  tabTitle: string
): Promise<string[][]> {
  const safeRange = `'${tabTitle.replace(/'/g, "''")}'!A1:ZZ2000`;
  const data = await workspaceFetch<{ values?: string[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(safeRange)}`,
    accessToken
  );
  return data.values ?? [];
}

export async function createGoogleSpreadsheetWithData(
  accessToken: string,
  title: string,
  tabTitle: string,
  rows: Array<Array<string | number>>
): Promise<{ spreadsheetId: string; spreadsheetUrl: string }> {
  const created = await workspaceFetch<{
    spreadsheetId: string;
    spreadsheetUrl: string;
  }>("https://sheets.googleapis.com/v4/spreadsheets", accessToken, {
    method: "POST",
    body: JSON.stringify({
      properties: { title },
      sheets: [{ properties: { title: tabTitle } }],
    }),
  });

  await writeValuesToSpreadsheetTab(accessToken, created.spreadsheetId, tabTitle, rows);
  return created;
}

export async function writeValuesToSpreadsheetTab(
  accessToken: string,
  spreadsheetId: string,
  tabTitle: string,
  rows: Array<Array<string | number>>
): Promise<{ updatedCells: number; updatedRows: number }> {
  const clearRange = `'${tabTitle.replace(/'/g, "''")}'!A1:ZZ5000`;
  await workspaceFetch<unknown>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(clearRange)}:clear`,
    accessToken,
    { method: "POST", body: JSON.stringify({}) }
  );

  const writeRange = `'${tabTitle.replace(/'/g, "''")}'!A1`;
  const result = await workspaceFetch<{
    updatedCells?: number;
    updatedRows?: number;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(writeRange)}?valueInputOption=USER_ENTERED`,
    accessToken,
    {
      method: "PUT",
      body: JSON.stringify({
        range: writeRange,
        majorDimension: "ROWS",
        values: rows,
      }),
    }
  );

  return {
    updatedCells: result.updatedCells ?? 0,
    updatedRows: result.updatedRows ?? rows.length,
  };
}
