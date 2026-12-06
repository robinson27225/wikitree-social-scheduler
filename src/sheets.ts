import crypto from "node:crypto";
import { config, type SheetsConfig } from "./config.ts";
import { HttpError } from "./util.ts";

/**
 * A small connection to one Google Sheet, through a service account (a robot Google account that the sheet's owner adds as
 * an Editor on that one sheet). It can read a tab, and write only the cells it is told to. Helpers for headers and dates
 * live here too, so other features that read the sheet can reuse them.
 */

// ---------------------------------------------------------------- pure helpers (no network)

/** The spreadsheet letters for a column number counted from 0: 0 is A, 25 is Z, 26 is AA. */
export function colLetter(index: number): string {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

/** Headers are matched ignoring case, extra spaces and a trailing colon, so a small tidy-up in the sheet doesn't break anything. */
export const normalizeHeader = (text: unknown) => String(text ?? "").replace(/\s+/g, " ").trim().replace(/:$/, "").toLowerCase();

export interface FoundColumns {
  /** header (as asked for) to column number counted from 0 */
  index: Map<string, number>;
  missing: string[];
  /** headers that appear more than once, which can't be told apart */
  repeated: string[];
}

/** Looks the wanted headers up in a tab's first row. Never by letter: the columns can be moved. */
export function findColumns(headerRow: unknown[], wanted: string[]): FoundColumns {
  const out: FoundColumns = { index: new Map(), missing: [], repeated: [] };
  for (const header of wanted) {
    const key = normalizeHeader(header);
    const hits: number[] = [];
    headerRow.forEach((cell, i) => {
      if (normalizeHeader(cell) === key) hits.push(i);
    });
    if (hits.length === 0) out.missing.push(header);
    else if (hits.length > 1) out.repeated.push(header);
    else out.index.set(header, hits[0]);
  }
  return out;
}

const validDate = (y: number, m: number, d: number): string | null => {
  if (!(y >= 1900 && y <= 2999 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) return null;
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
};

/**
 * The date in a cell as YYYY-MM-DD, whichever way it was typed: a date serial (46002), a number like 20261211, text like
 * "20261211", "12/3/2026", "Fri 12/11/2026" (month first) or "2026-12-11". Null when it isn't a date.
 */
export function cellDate(value: unknown): string | null {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    if (Number.isInteger(value) && value >= 19000101 && value <= 29991231) {
      return validDate(Math.floor(value / 10000), Math.floor((value % 10000) / 100), value % 100);
    }
    if (value >= 1 && value < 100000) {
      const day = new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86_400_000);
      return validDate(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate());
    }
    return null;
  }
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!text) return null;
  if (/^\d+(\.\d+)?$/.test(text)) return cellDate(Number(text));
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:\D|$)/.exec(text);
  if (iso) return validDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const mdy = /(?:^|\D)(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\D|$)/.exec(text);
  if (mdy) return validDate(Number(mdy[3]), Number(mdy[1]), Number(mdy[2]));
  return null;
}

/** How a tab writes its dates, for the rare case of adding a row: the new date should look like the ones above it. */
export type DateStyle = "yyyymmdd-number" | "weekday-mdy" | "mdy";

export function formatDateLike(iso: string, style: DateStyle): string | number {
  const [y, m, d] = iso.split("-").map(Number);
  if (style === "yyyymmdd-number") return y * 10000 + m * 100 + d;
  const mdy = `${m}/${d}/${y}`;
  if (style === "mdy") return mdy;
  const weekday = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
  return `${weekday} ${mdy}`;
}

/** A cell that starts with = + - @ would be run as a formula by a spreadsheet, so make it plain text. */
export const plainCell = (text: string) => (/^[=+\-@\t\r]/.test(text) ? `'${text}` : text);

/** "2026-12-11 08:15 ET": the moment as Eastern time, which is how WikiTree schedules. */
export function easternStamp(at: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")} ET`;
}

/** The calendar date (YYYY-MM-DD) of a moment in Eastern time. */
export function easternDate(iso: string): string {
  const stamp = easternStamp(new Date(iso));
  return stamp.slice(0, 10);
}

// ---------------------------------------------------------------- the connection

export interface CellWrite {
  /** the row number as the sheet shows it (the header row is 1) */
  row: number;
  /** column number counted from 0 */
  col: number;
  value: string | number;
}

const SCOPE = "https://www.googleapis.com/auth/spreadsheets";
const quoteTab = (tab: string) => `'${tab.replace(/'/g, "''")}'`;

interface Token {
  value: string;
  expiresAt: number;
}

export class SheetsClient {
  private token: Token | null = null;
  private readonly cfg: SheetsConfig;

  constructor(cfg: SheetsConfig) {
    this.cfg = cfg;
  }

  get email() {
    return this.cfg.clientEmail;
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now() + 60_000) return this.token.value;
    const now = Math.floor(Date.now() / 1000);
    const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iss: this.cfg.clientEmail, scope: SCOPE, aud: this.cfg.tokenUri, iat: now, exp: now + 3600 })}`;
    let signature: string;
    try {
      signature = crypto.sign("RSA-SHA256", Buffer.from(unsigned), this.cfg.privateKey).toString("base64url");
    } catch {
      throw new HttpError(502, "The Scheduler's Google key couldn't be read. Make a new key for the service account and set it again.");
    }
    let res: Response;
    try {
      res = await fetch(this.cfg.tokenUri, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${signature}` }),
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new HttpError(502, "Couldn't reach Google to sign in to the sheet. Try again in a minute.");
    }
    const body = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
    if (!res.ok || !body.access_token) {
      throw new HttpError(502, `Google didn't accept the Scheduler's sheet key (${body.error ?? res.status}). The key may have been deleted or turned off: make a new one and set it again.`);
    }
    this.token = { value: body.access_token, expiresAt: Date.now() + Number(body.expires_in ?? 3600) * 1000 };
    return this.token.value;
  }

  private async call<T>(method: string, route: string, body?: unknown, tab?: string): Promise<T> {
    const token = await this.accessToken();
    let res: Response;
    try {
      res = await fetch(`${this.cfg.apiBase}/v4/spreadsheets/${this.cfg.sheetId}${route}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new HttpError(502, "Couldn't reach Google Sheets. Try again in a minute.");
    }
    const json = (await res.json().catch(() => ({}))) as { error?: { message?: string; status?: string } } & T;
    if (!res.ok) throw this.explain(res.status, json?.error?.message ?? "", tab);
    return json;
  }

  /** Google's complaints, said plainly. */
  private explain(status: number, message: string, tab?: string): HttpError {
    if (status === 429) return new HttpError(502, "Google asked the Scheduler to slow down. Try again in a minute.");
    if (status === 404) return new HttpError(502, `Google couldn't find the sheet. Check that SOCIAL_SHEET_ID is the Social Media Post Schedule and that ${this.cfg.clientEmail} has been added to it.`);
    if (status === 400 && /unable to parse range|not found/i.test(message)) {
      return new HttpError(502, `The sheet has no tab named "${tab ?? "that"}". Check the tab's name, or the Sheet links setting.`);
    }
    if (status === 403) {
      if (/protected/i.test(message)) return new HttpError(502, `Those cells are protected. Ask the sheet's owner to let ${this.cfg.clientEmail} edit them.`);
      if (/has not been used|is disabled|SERVICE_DISABLED/i.test(message)) {
        return new HttpError(502, "The Google Sheets API isn't turned on for the Scheduler's Google Cloud project. Turn it on in the Google Cloud console (APIs and services), then try again.");
      }
      return new HttpError(502, `Google says the Scheduler isn't allowed to edit the sheet. Share the sheet with ${this.cfg.clientEmail} as an Editor.`);
    }
    return new HttpError(502, `Google Sheets said no (${status}${message ? `: ${message.slice(0, 160)}` : ""}).`);
  }

  /** Every row of a tab, as the sheet holds them (numbers stay numbers, dates come as date serials). */
  async readTab(tab: string): Promise<unknown[][]> {
    const range = encodeURIComponent(quoteTab(tab));
    const data = await this.call<{ values?: unknown[][] }>("GET", `/values/${range}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER`, undefined, tab);
    return data.values ?? [];
  }

  /** Writes exactly these cells, as plain values (nothing is run as a formula), in one request: all of them or none. */
  async writeCells(tab: string, cells: CellWrite[]): Promise<void> {
    if (cells.length === 0) return;
    await this.call(
      "POST",
      "/values:batchUpdate",
      {
        valueInputOption: "RAW",
        data: cells.map((c) => ({ range: `${quoteTab(tab)}!${colLetter(c.col)}${c.row}`, values: [[typeof c.value === "string" ? plainCell(c.value) : c.value]] })),
      },
      tab,
    );
  }
}

let shared: SheetsClient | null = null;

/** The connection, or a plain explanation of what isn't set up yet. */
export function sheetsClient(): SheetsClient {
  if (config.sheetsProblem) throw new HttpError(400, `The sheet connection isn't working: ${config.sheetsProblem}`);
  if (!config.sheets) {
    throw new HttpError(400, "The sheet connection isn't set up yet. An administrator needs to add the Google service account key (see 'Send links to the sheet' in docs/HANDOVER.md).");
  }
  shared ??= new SheetsClient(config.sheets);
  return shared;
}
