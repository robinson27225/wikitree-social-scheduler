import { config, type SheetsConfig } from "./config.ts";
import { HttpError } from "./util.ts";

/**
 * A small connection to one Google Sheet, through a Google Apps Script web app that lives inside the sheet and runs as its
 * owner. It can read a tab, and write only the cells it is told to (the script itself refuses anything but the link columns).
 * The Scheduler holds no Google key, only the web app's address and a shared secret code. Helpers for headers and dates live
 * here too, so other features that read the sheet can reuse them.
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
  /** make the text a link to this address (only the OPS "Study Space page" cell, and only to a WikiTree Space page) */
  link?: string;
}

interface ScriptReply {
  ok?: boolean;
  error?: string;
  message?: string;
  values?: unknown[][];
  written?: number;
}

export class SheetsClient {
  private readonly cfg: SheetsConfig;

  constructor(cfg: SheetsConfig) {
    this.cfg = cfg;
  }

  /** Asks the web app to do one thing. The secret travels in the body, never in the address (addresses end up in logs). */
  private async call(payload: Record<string, unknown>, timeoutMs: number): Promise<ScriptReply> {
    let res: Response;
    try {
      res = await fetch(this.cfg.url, {
        method: "POST",
        // text/plain keeps Google from treating it as a form; the body is JSON all the same.
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ secret: this.cfg.secret, ...payload }),
        redirect: "follow",
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new HttpError(502, "Couldn't reach the sheet's web app. Try again in a minute.");
    }
    const raw = await res.text();
    let reply: ScriptReply;
    try {
      reply = JSON.parse(raw) as ScriptReply;
    } catch {
      // A web app that isn't open to "Anyone", or that has been deleted or hit an error, answers with a Google web page.
      throw new HttpError(
        502,
        /sign in|accounts\.google|ServiceLogin/i.test(raw)
          ? "Google sent a sign-in page instead of an answer. Deploy the web app again with Execute as: Me and Who has access: Anyone, and use its new address."
          : "The sheet's web app didn't answer properly. Check that it is deployed, and that SHEET_SCRIPT_URL is its current /exec address.",
      );
    }
    if (reply.ok !== true) throw this.explain(reply);
    return reply;
  }

  /** The web app's own complaints, said plainly. */
  private explain(reply: ScriptReply): HttpError {
    switch (reply.error) {
      case "bad_secret":
        return new HttpError(502, "The sheet's web app refused the secret code. The code in the Scheduler (SHEET_SCRIPT_SECRET) must match the one saved in the script's properties.");
      case "no_tab":
        return new HttpError(502, reply.message || "The sheet has no tab of that name. Check the tab's name, or the Sheet links setting.");
      case "busy":
        return new HttpError(502, "The sheet is busy with another update. Try again in a moment.");
      case "bad_cell":
      case "bad_request":
      case "script":
        return new HttpError(502, `The sheet's web app said no${reply.message ? `: ${String(reply.message).slice(0, 200)}` : ""}.`);
      default:
        // None of the script's own answers: the address leads to some other web app (a different Apps Script project, say).
        return new HttpError(
          502,
          `The address in SHEET_SCRIPT_URL answered, but not like the sheet's script${reply.error ? ` (it said: "${String(reply.error).slice(0, 80)}")` : ""}. It is probably another web app's address. ` +
            "Open the sheet's own script (Extensions > Apps Script > Deploy > Manage deployments), copy its Web app URL, and set SHEET_SCRIPT_URL to that.",
        );
    }
  }

  /** Every row of a tab, as the sheet holds them (numbers stay numbers; the web app sends a date as the number yyyymmdd). */
  async readTab(tab: string): Promise<unknown[][]> {
    const reply = await this.call({ action: "read", tab }, 30_000);
    return Array.isArray(reply.values) ? reply.values : [];
  }

  /** Writes exactly these cells, as plain text or numbers (nothing is run as a formula): all of them or none. */
  async writeCells(tab: string, cells: CellWrite[]): Promise<void> {
    if (cells.length === 0) return;
    const reply = await this.call({ action: "write", tab, cells: cells.map((c) => ({ row: c.row, col: c.col, value: typeof c.value === "string" ? plainCell(c.value) : c.value, ...(c.link ? { link: c.link } : {}) })) }, 60_000);
    if (reply.written !== cells.length) throw new HttpError(502, "The sheet's web app didn't confirm every cell. Check the sheet before trying again.");
  }
}

let shared: SheetsClient | null = null;

/** The connection, or a plain explanation of what isn't set up yet. */
export function sheetsClient(): SheetsClient {
  if (config.sheetsProblem) throw new HttpError(400, `The sheet connection isn't working: ${config.sheetsProblem}`);
  if (!config.sheets) {
    throw new HttpError(400, "The sheet connection isn't set up yet. An administrator needs to add the sheet's web app address and secret code (see 'Send links to the sheet' in docs/HANDOVER.md).");
  }
  shared ??= new SheetsClient(config.sheets);
  return shared;
}
