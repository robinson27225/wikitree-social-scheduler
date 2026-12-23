import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { startFake, type Fake } from "./fake.ts";

/**
 * Runs the real Apps Script file (docs/sheet-links-apps-script.gs) against a sheet held in memory, with stand-ins for the
 * Google services it uses. The script's own checks are what get tested, not a copy of them.
 */

export type Grid = unknown[][];
export const SCRIPT_SECRET = "test-secret-code-0123456789abcdef";

export interface FakeSheet {
  tabs: Map<string, Grid>;
  /** the number format last set on a cell, keyed "Tab!row:col" (1-based), to check text stays text */
  formats: Map<string, string>;
  /** every web request the script handled */
  calls: { action: string; tab: string }[];
  /** the address a cell's text links to, keyed "Tab!row:col" (1-based) */
  links: Map<string, string>;
  /** act like the script from before the Study columns: refuse a write to "Study" or "Study Space page" */
  oldScript?: boolean;
}

const source = fs.readFileSync(path.resolve(import.meta.dirname, "../docs/sheet-links-apps-script.gs"), "utf8");

function yyyymmdd(date: Date, zone: string): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
  return p.replace(/-/g, "");
}

export function makeSheetScript(sheet: FakeSheet, options: { secret?: string | null; zone?: string } = {}) {
  const zone = options.zone ?? "America/New_York";
  const secret = options.secret === undefined ? SCRIPT_SECRET : options.secret;
  let maxRows = 1000;

  const gridOf = (tab: string) => sheet.tabs.get(tab);
  const sheetObject = (tab: string) => {
    const grid = gridOf(tab)!;
    const cellValue = (r: number, c: number) => (grid[r - 1]?.[c - 1] === undefined ? "" : grid[r - 1][c - 1]);
    return {
      getDataRange: () => ({
        getValues: () => {
          const width = Math.max(0, ...grid.map((row) => row.length));
          let last = grid.length;
          while (last > 0 && grid[last - 1].every((v) => v === undefined || v === "")) last--;
          return grid.slice(0, last).map((row) => Array.from({ length: width }, (_, i) => (row[i] === undefined ? "" : row[i])));
        },
      }),
      getLastColumn: () => Math.max(0, ...grid.map((row) => row.length)),
      getMaxRows: () => maxRows,
      insertRowsAfter: (_after: number, count: number) => {
        maxRows += count;
      },
      getRange: (row: number, col: number, _rows?: number, cols?: number) => ({
        getValue: () => cellValue(row, col),
        getValues: () => [Array.from({ length: cols ?? 1 }, (_, i) => cellValue(row, col + i))],
        setNumberFormat(format: string) {
          sheet.formats.set(`${tab}!${row}:${col}`, format);
          return this;
        },
        setValue(value: unknown) {
          while (grid.length < row) grid.push([]);
          grid[row - 1][col - 1] = value;
          sheet.links.delete(`${tab}!${row}:${col}`);
          return this;
        },
        setRichTextValue(rich: { text: string; link: string }) {
          while (grid.length < row) grid.push([]);
          grid[row - 1][col - 1] = rich.text;
          sheet.links.set(`${tab}!${row}:${col}`, rich.link);
          return this;
        },
      }),
    };
  };

  const context: Record<string, unknown> = {
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSheetByName: (name: string) => (sheet.tabs.has(name) ? sheetObject(name) : null),
        getSpreadsheetTimeZone: () => zone,
      }),
      flush: () => undefined,
      newRichTextValue: () => {
        const rich = { text: "", link: "" };
        const builder = {
          setText(t: string) { rich.text = t; return builder; },
          setLinkUrl(u: string) { rich.link = u; return builder; },
          build: () => ({ ...rich }),
        };
        return builder;
      },
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (key: string) => (key === "SECRET" ? secret : null) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => undefined }) },
    Utilities: { formatDate: (date: Date, tz: string) => yyyymmdd(date, tz) },
    ContentService: {
      MimeType: { JSON: "json" },
      createTextOutput: (text: string) => ({ text, setMimeType() { return this; } }),
    },
    Object, JSON, Array, Number, String, Math, isFinite, Date,
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  const doPost = context.doPost as (e: unknown) => { text: string };
  const doGet = context.doGet as () => { text: string };

  return {
    doGet: () => JSON.parse(doGet().text),
    /** What the web app answers to this request body. */
    post(body: unknown, raw?: string): any {
      const contents = raw ?? JSON.stringify(body);
      let asked: { action?: string; tab?: string } = {};
      try {
        asked = JSON.parse(contents) ?? {};
      } catch {
        /* not JSON: the script will say so */
      }
      sheet.calls.push({ action: String(asked.action ?? ""), tab: String(asked.tab ?? "") });
      return JSON.parse(doPost({ postData: { contents } }).text);
    },
  };
}

export function newFakeSheet(): FakeSheet {
  return { tabs: new Map(), formats: new Map(), calls: [], links: new Map() };
}

/** A local web server standing in for the deployed web app, answering with the real script's code. */
export async function startFakeSheetScript(sheet: FakeSheet, options: Parameters<typeof makeSheetScript>[1] = {}): Promise<{ fake: Fake; url: string }> {
  const script = makeSheetScript(sheet, options);
  const fake = await startFake((req) => {
    if (req.method === "GET") return { json: script.doGet() };
    const raw = req.text();
    if (sheet.oldScript) {
      // What the script said before it knew the Study columns.
      try {
        const asked = JSON.parse(raw) as { action?: string; tab?: string; cells?: { col: number; link?: string }[] };
        const header = (c: number) => String(sheet.tabs.get(String(asked.tab))?.[0]?.[c] ?? "").trim().toLowerCase();
        const bad = asked.action === "write" ? asked.cells?.find((c) => ["study", "study space page"].includes(header(c.col))) : undefined;
        if (bad) return { json: { ok: false, error: "bad_cell", message: `Cell 1: the column headed "${header(bad.col)}" is not one the script may write.` } };
      } catch {
        /* the script will say it isn't JSON */
      }
    }
    return { json: script.post(null, raw) };
  });
  return { fake, url: `${fake.base}/macros/s/TEST/exec` };
}
