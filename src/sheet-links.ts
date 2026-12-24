import { all, getJsonSetting, getSetting, setJsonSetting, setSetting } from "./db.ts";
import { config } from "./config.ts";
import { cellDate, colLetter, easternDate, easternStamp, findColumns, formatDateLike, normalizeHeader, sheetsClient, type CellWrite, type DateStyle } from "./sheets.ts";
import { columnFor, projectFacebook } from "./wiki.ts";
import { listTemplates } from "./templates.ts";
import { HttpError } from "./util.ts";

/**
 * "Send links to the sheet": after a showcase post has gone out, its link on each platform is written to that day's row of the
 * Social Media Post Schedule sheet, so the G2G post page can show them. It only ever happens when a person presses Send on a
 * preview, writes only the "... link" columns and "Links updated", and never replaces a link that is already there unless
 * that is asked for, one cell at a time.
 */

/** The sheet's link columns, found by their header text in row 1. */
export const LINK_COLUMNS = [
  { header: "Facebook link", column: "facebook", label: "Facebook" },
  { header: "X link", column: "twitter", label: "X" },
  { header: "Mastodon link", column: "mastodon", label: "Mastodon" },
  { header: "Bluesky link", column: "bluesky", label: "Bluesky" },
  { header: "LinkedIn link", column: "linkedin", label: "LinkedIn" },
  { header: "Instagram link", column: "instagram", label: "Instagram" },
  { header: "Threads link", column: "threads", label: "Threads" },
  { header: "TikTok link", column: "tiktok", label: "TikTok" },
  { header: "Reddit link", column: "reddit", label: "Reddit" },
  { header: "YouTube link", column: "youtube", label: "YouTube" },
] as const;

export const UPDATED_HEADER = "Links updated";

export interface ShowcaseTab {
  tab: string;
  /** what the showcase is called on the posts page */
  short: string;
  /** the header of the column that holds the date to match */
  dateHeader: string;
  /** how that column's dates look, for adding a row */
  dateStyle: DateStyle;
  /** headers whose first matching column says what the row is about, shown in the preview (the first that has text wins) */
  labelHeaders: string[];
  /** the weekday the showcase goes out on (0 is Sunday), to warn when the date looks wrong */
  weekday: number;
  /** columns that name what the post is about, filled in (only when empty) from the post itself */
  details?: { nameHeader: string; pageHeader: string };
}

export const SHOWCASE_TABS: ShowcaseTab[] = [
  { tab: "Cemetery Showcase", short: "CSH", dateHeader: "Post date (Fri)", dateStyle: "weekday-mdy", labelHeaders: ["Cemetery category name"], weekday: 5 },
  { tab: "ONS Showcase", short: "ONS", dateHeader: "Date of Post", dateStyle: "yyyymmdd-number", labelHeaders: ["ONS"], weekday: 2 },
  { tab: "Project Showcase", short: "PSH", dateHeader: "Post Week", dateStyle: "mdy", labelHeaders: ["Project"], weekday: 4 },
  { tab: "OPS Showcase", short: "OPS", dateHeader: "Date of Post", dateStyle: "yyyymmdd-number", labelHeaders: ["Study", "Place", "One Place Study"], weekday: 3, details: { nameHeader: "Study", pageHeader: "Study Space page" } },
];

const tabInfo = (tab: string) => SHOWCASE_TABS.find((t) => t.tab === tab) ?? null;

// ---------------------------------------------------------------- which template goes to which tab

const MAP_SETTING = "sheet_link_tabs";
type TabMap = Record<string, string>;
const savedMap = () => getJsonSetting<TabMap>(MAP_SETTING, {});

/** The tab a template's posts send their links to, or null when the template has none. */
export function tabForTemplate(templateId: number | null | undefined): string | null {
  if (templateId == null) return null;
  const tab = savedMap()[String(templateId)];
  return tab && tabInfo(tab) ? tab : null;
}

/**
 * The tab a post's links go to. A post made from a template uses the tab chosen for that template in Settings. A post made
 * without a template (a text-only post typed in by hand) has none, so the person picks one when sending: `chosen`.
 */
function tabForPost(templateId: number | null, chosen?: string | null): string | null {
  if (templateId != null) return tabForTemplate(templateId);
  return chosen && tabInfo(chosen) ? chosen : null;
}

/** For a post without a template: the tab whose usual day of the week matches the day it went out (Eastern time), or null. */
export function guessTabForDate(scheduledAt: string): string | null {
  const dow = new Date(`${easternDate(scheduledAt)}T12:00:00Z`).getUTCDay();
  return SHOWCASE_TABS.find((t) => t.weekday === dow)?.tab ?? null;
}

export function listSheetLinkSettings() {
  const map = savedMap();
  return {
    tabs: SHOWCASE_TABS.map((t) => ({ tab: t.tab, short: t.short })),
    templates: listTemplates().map((t) => ({ id: t.id, name: t.name, tab: tabForTemplate(t.id) ?? "" })),
    connection: connectionState(),
    mapped: Object.keys(map).length,
  };
}

export function connectionState(): { ok: boolean; message: string } {
  if (config.sheetsProblem) return { ok: false, message: `Not working: ${config.sheetsProblem}` };
  if (!config.sheets) return { ok: false, message: "Not set up yet: the sheet's web app address and secret code haven't been added." };
  return { ok: true, message: "Set up: the Scheduler will ask the sheet's web app to read and write. (This doesn't test the connection; the preview does.)" };
}

export function saveSheetLinkSettings(input: unknown): void {
  if (!input || typeof input !== "object") throw new HttpError(400, "Send the tab for each template.");
  const known = new Set(listTemplates().map((t) => String(t.id)));
  const next: TabMap = {};
  for (const [id, tab] of Object.entries(input as Record<string, unknown>)) {
    if (!known.has(id)) throw new HttpError(400, "That template doesn't exist.");
    if (typeof tab !== "string" || (tab !== "" && !tabInfo(tab))) throw new HttpError(400, "That isn't a tab of the sheet.");
    if (tab) next[id] = tab;
  }
  setJsonSetting(MAP_SETTING, next);
}

const PROPOSED: { match: RegExp; tab: string }[] = [
  { match: /^ONS\b/i, tab: "ONS Showcase" },
  { match: /^OPS\b/i, tab: "OPS Showcase" },
  { match: /^Project Showcase$/i, tab: "Project Showcase" },
  { match: /^CSH\b|cemetery showcase/i, tab: "Cemetery Showcase" },
];

/** One time, on startup: the proposed mapping for the templates that exist, without overriding any choice already made. */
export function seedSheetLinkTabs(): number {
  if (getSetting("sheet_link_tabs_seeded") === "true") return 0;
  setSetting("sheet_link_tabs_seeded", "true");
  const map = savedMap();
  let added = 0;
  for (const t of listTemplates()) {
    if (map[String(t.id)] !== undefined) continue;
    const hit = PROPOSED.find((p) => p.match.test(t.name));
    if (hit) {
      map[String(t.id)] = hit.tab;
      added++;
    }
  }
  if (added) setJsonSetting(MAP_SETTING, map);
  return added;
}

/** Reads each tab (never writes) and says whether it has every heading the feature needs. For the "Check the sheet" button. */
export async function checkSheet(): Promise<{ tab: string; ok: boolean; message: string }[]> {
  const client = sheetsClient();
  const results: { tab: string; ok: boolean; message: string }[] = [];
  for (const info of SHOWCASE_TABS) {
    try {
      const grid = await client.readTab(info.tab);
      const found = findColumns(grid[0] ?? [], [info.dateHeader, ...LINK_COLUMNS.map((c) => c.header), UPDATED_HEADER]);
      if (found.missing.length) results.push({ tab: info.tab, ok: false, message: `No column headed "${found.missing.join('", "')}" in row 1.` });
      else if (found.repeated.length) results.push({ tab: info.tab, ok: false, message: `More than one column headed "${found.repeated.join('", "')}".` });
      else {
        const rows = `${Math.max(0, grid.length - 1)} row${grid.length === 2 ? "" : "s"} below them`;
        let extra = "";
        if (info.details) {
          const d = findColumns(grid[0] ?? [], [info.details.nameHeader, info.details.pageHeader]);
          extra = d.missing.length || d.repeated.length
            ? ` No single column headed "${[...d.missing, ...d.repeated].join('", "')}", so Study and Study Space page won't be filled in.`
            : ` "${info.details.nameHeader}" and "${info.details.pageHeader}" found too.`;
        }
        results.push({ tab: info.tab, ok: true, message: `All headings found. ${rows}.${extra}` });
      }
    } catch (e) {
      results.push({ tab: info.tab, ok: false, message: e instanceof Error ? e.message : String(e) });
    }
  }
  return results;
}

// ---------------------------------------------------------------- the links of one post

export interface ChannelLink {
  header: string;
  label: string;
  /** the full address to write, or "" when there is none */
  link: string;
  /** why there is no link, when there is none */
  why: string;
}

/** What a One Place Wednesday post says about its study: the place, and its Space page. */
export interface StudyDetails {
  /** the study's name, as the post's own blank was filled in ("Westminster School"), or "" when it can't be told */
  name: string;
  /** the Space page's name, as it is shown in the sheet ("Porto, Norte One Place Study") */
  pageText: string;
  /** the Space page's address */
  pageUrl: string;
  /** the address in the post ended "One Place Study" more than once, which looks like a typo; the sheet gets it once */
  repaired: boolean;
}

const SPACE_URL = /https:\/\/www\.wikitree\.com\/wiki\/Space:[^\s"'<>]+/;

export function studyDetails(text: string, valuesJson: string | null | undefined): StudyDetails | null {
  const found = SPACE_URL.exec(text)?.[0];
  if (!found) return null;
  let url = found.replace(/[.,;:!?)]+$/, "");
  const single = url.replace(/(_One_Place_Study){2,}$/i, "_One_Place_Study");
  const repaired = single !== url;
  url = single;
  let page = url.slice(url.indexOf("Space:") + "Space:".length);
  try {
    page = decodeURIComponent(page);
  } catch {
    /* keep it as it is */
  }
  page = page.replace(/_/g, " ").trim();
  let name = "";
  try {
    const values = JSON.parse(String(valuesJson ?? "{}")) as Record<string, unknown>;
    const place = Object.entries(values).find(([k]) => k.trim().toLowerCase() === "place")?.[1];
    if (typeof place === "string") name = place.trim();
  } catch {
    /* no saved blanks */
  }
  if (!name) name = /showcase:\s*(.+)$/im.exec(text.split("\n").find((l) => /showcase:/i.test(l)) ?? "")?.[1]?.trim() ?? "";
  return { name, pageText: page, pageUrl: url, repaired };
}

const isUrl = (text: string) => /^https?:\/\/\S+$/i.test(text.trim());

interface PostInfo {
  postId: number;
  scheduledAt: string;
  templateId: number | null;
  channels: ChannelLink[];
  /** channels the post went to without a link (posted by hand and nothing pasted in, or not posted yet) */
  noLink: string[];
  /** the study the post is about, for the tab that has columns for it */
  study: StudyDetails | null;
}

export function postLinks(postId: number): PostInfo {
  const rows = all(
    `SELECT p.id AS post_id, p.scheduled_at, p.template_id, p.text, p.template_values, t.status, t.url, t.external_id, a.id AS account_id, a.kind, a.label
       FROM posts p
       JOIN targets t ON t.post_id = p.id
       JOIN accounts a ON a.id = t.account_id
      WHERE p.id = ?
      ORDER BY t.id`,
    postId,
  );
  if (rows.length === 0) throw new HttpError(404, "No such post.");
  const first = rows[0];
  const byColumn = new Map<string, { link: string; main: boolean; why: string }[]>();
  for (const r of rows) {
    const account = { id: Number(r.account_id), kind: String(r.kind), label: String(r.label) };
    const column = columnFor(account);
    if (!column) continue;
    let link = "";
    let why = "";
    const status = String(r.status);
    const url = String(r.url ?? "").trim();
    if (status !== "posted") why = status === "failed" || status === "missed" ? `didn't post (${status})` : "not posted yet";
    else if (isUrl(url)) link = url;
    else if (account.kind === "youtube" && r.external_id) link = `https://www.youtube.com/watch?v=${String(r.external_id)}`;
    else why = "posted by hand, no link pasted in";
    const list = byColumn.get(column) ?? [];
    list.push({ link, main: !projectFacebook(account) && account.kind !== "manual", why });
    byColumn.set(column, list);
  }
  const channels: ChannelLink[] = [];
  for (const col of LINK_COLUMNS) {
    const list = byColumn.get(col.column);
    if (!list) continue;
    // The first account with a link fills the column. For Facebook, WikiTree's own Page wins over a project or event Page.
    // For YouTube, the video itself wins over a link pasted in for a Community post.
    const withLink = list.filter((l) => l.link);
    const pick = withLink.find((l) => l.main) ?? withLink[0];
    channels.push({ header: col.header, label: col.label, link: pick?.link ?? "", why: pick ? "" : list[0].why });
  }
  return {
    postId: Number(first.post_id),
    scheduledAt: String(first.scheduled_at),
    templateId: first.template_id == null ? null : Number(first.template_id),
    channels,
    noLink: channels.filter((c) => !c.link).map((c) => c.label),
    study: studyDetails(String(first.text ?? ""), first.template_values == null ? null : String(first.template_values)),
  };
}

// ---------------------------------------------------------------- the preview, and the send

export type CellState = "new" | "same" | "conflict" | "none";

export interface PreviewChannel extends ChannelLink {
  /** what the sheet cell holds now */
  existing: string;
  state: CellState;
}

/** One of the cells that say what the row is about (Study, Study Space page). They are only ever filled when empty. */
export interface DetailCell {
  header: string;
  label: string;
  value: string;
  /** the address the text links to, for the Space page cell */
  link: string;
  /** what the sheet cell holds now */
  existing: string;
  /** new: will be written. same: already there. conflict: the sheet has something else, which is left as it is. */
  state: CellState;
}

export interface SheetLinksPreview {
  postId: number;
  tab: string;
  short: string;
  /** the post's date in Eastern time, YYYY-MM-DD */
  date: string;
  /** null when the sheet has no row for that date */
  row: { number: number; label: string } | null;
  /** the row that would be added at the bottom, when there is none */
  addRowAt: number | null;
  channels: PreviewChannel[];
  /** the Study and Study Space page cells, for a tab that has them and a post that names a study */
  details: DetailCell[];
  noLink: string[];
  warnings: string[];
  /** true when something can be written (a new link, a new Study cell, or a replacement that is asked for) */
  canSend: boolean;
}

interface Located {
  grid: unknown[][];
  headerCols: Map<string, number>;
  dateCol: number;
  /** the Study and Study Space page columns, when the tab has both exactly once */
  detailCols: { name: number; page: number } | null;
  /** why they can't be filled in, when the tab is meant to have them */
  detailProblem: string;
  rowIndex: number; // 0-based in the grid, or -1
  lastUsed: number; // 0-based index of the last row with anything in it
}

const text = (value: unknown) => (value === undefined || value === null ? "" : String(value).trim());

async function locate(info: ShowcaseTab, date: string): Promise<Located> {
  const grid = await sheetsClient().readTab(info.tab);
  const header = grid[0] ?? [];
  const wanted = [info.dateHeader, ...LINK_COLUMNS.map((c) => c.header), UPDATED_HEADER];
  const found = findColumns(header, wanted);
  if (found.missing.length) {
    throw new HttpError(409, `The "${info.tab}" tab has no column headed "${found.missing[0]}" in row 1${found.missing.length > 1 ? ` (or ${found.missing.length - 1} more)` : ""}. Nothing was written.`);
  }
  if (found.repeated.length) {
    throw new HttpError(409, `The "${info.tab}" tab has more than one column headed "${found.repeated[0]}", so the Scheduler can't tell which to use. Nothing was written.`);
  }
  const dateCol = found.index.get(info.dateHeader)!;
  const matches: number[] = [];
  grid.forEach((row, i) => {
    if (i > 0 && cellDate(row[dateCol]) === date) matches.push(i);
  });
  if (matches.length > 1) {
    throw new HttpError(409, `The "${info.tab}" tab has ${matches.length} rows for ${date} (rows ${matches.map((m) => m + 1).join(", ")}). Tidy that up so there is one, then try again. Nothing was written.`);
  }
  let lastUsed = 0;
  grid.forEach((row, i) => {
    if (row.some((c) => text(c) !== "")) lastUsed = i;
  });
  let detailCols: Located["detailCols"] = null;
  let detailProblem = "";
  if (info.details) {
    const d = findColumns(header, [info.details.nameHeader, info.details.pageHeader]);
    if (d.missing.length || d.repeated.length) {
      const which = [...d.missing, ...d.repeated].map((h) => `"${h}"`).join(" and ");
      detailProblem = `The ${info.tab} tab has no single column headed ${which}, so Study and Study Space page are not filled in.`;
    } else detailCols = { name: d.index.get(info.details.nameHeader)!, page: d.index.get(info.details.pageHeader)! };
  }
  return { grid, headerCols: found.index, dateCol, detailCols, detailProblem, rowIndex: matches[0] ?? -1, lastUsed };
}

/** A short way to say which row it is: its date and what the row is about. */
function rowLabel(info: ShowcaseTab, located: Located, date: string): string {
  const row = located.grid[located.rowIndex] ?? [];
  const dateText = String(formatDateLike(date, "weekday-mdy"));
  const header = located.grid[0] ?? [];
  let about = "";
  for (const wantedHeader of info.labelHeaders) {
    const i = header.findIndex((h) => normalizeHeader(h) === normalizeHeader(wantedHeader));
    if (i >= 0 && text(row[i])) {
      about = text(row[i]);
      break;
    }
  }
  return [dateText, about].filter(Boolean).join(", ");
}

/** The Study and Study Space page cells for this post and row, and what the sheet holds in them now. */
function planDetails(info: ShowcaseTab, located: Located, links: PostInfo, row: unknown[] | null): { cells: DetailCell[]; cols: Map<string, number>; warnings: string[] } {
  const cols = new Map<string, number>();
  const warnings: string[] = [];
  if (!info.details || !links.study) return { cells: [], cols, warnings };
  if (!located.detailCols) return { cells: [], cols, warnings: located.detailProblem ? [located.detailProblem] : [] };
  const study = links.study;
  if (study.repaired) {
    warnings.push(`The link in this post ends "One Place Study" more than once, which looks like a typo, so the sheet gets it once. The post itself can't be changed from here.`);
  }
  const wanted = [
    { header: info.details.nameHeader, label: "Study", value: study.name, link: "", col: located.detailCols.name },
    { header: info.details.pageHeader, label: "Study Space page", value: study.pageText, link: study.pageUrl, col: located.detailCols.page },
  ].filter((w) => w.value);
  const cells = wanted.map((w) => {
    cols.set(w.header, w.col);
    const existing = row ? text(row[w.col]) : "";
    const state: CellState = !existing ? "new" : existing === w.value ? "same" : "conflict";
    return { header: w.header, label: w.label, value: w.value, link: w.link, existing, state };
  });
  return { cells, cols, warnings };
}

const weekdayName = (n: number) => ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][n];

export async function previewSheetLinks(postId: number, chosenTab?: string | null): Promise<SheetLinksPreview> {
  const links = postLinks(postId);
  const tab = tabForPost(links.templateId, chosenTab);
  const info = tab ? tabInfo(tab) : null;
  if (!tab || !info) {
    throw new HttpError(400, links.templateId == null
      ? "This post wasn't made from a template, so choose which tab of the sheet it belongs to."
      : "This post's template isn't connected to a tab of the sheet. An administrator can do that in Settings, under Sheet links.");
  }
  const date = easternDate(links.scheduledAt);
  const located = await locate(info, date);

  const warnings: string[] = [];
  const dayOfWeek = new Date(`${date}T12:00:00Z`).getUTCDay();
  if (dayOfWeek !== info.weekday) warnings.push(`${date} is a ${weekdayName(dayOfWeek)}, but ${info.tab} posts go out on ${weekdayName(info.weekday)}s. Check this is the right date.`);

  const row = located.rowIndex >= 0 ? located.grid[located.rowIndex] : null;
  const channels: PreviewChannel[] = links.channels.map((c) => {
    const existing = row ? text(row[located.headerCols.get(c.header)!]) : "";
    let state: CellState = "none";
    if (c.link) state = !existing ? "new" : existing === c.link ? "same" : "conflict";
    return { ...c, existing, state };
  });
  const planned = planDetails(info, located, links, row);
  warnings.push(...planned.warnings);
  const canSend = channels.some((c) => c.state === "new" || c.state === "conflict") || planned.cells.some((c) => c.state === "new");
  return {
    postId,
    tab,
    short: info.short,
    date,
    row: row ? { number: located.rowIndex + 1, label: rowLabel(info, located, date) } : null,
    addRowAt: row ? null : located.lastUsed + 2,
    channels,
    details: planned.cells,
    noLink: links.noLink,
    warnings,
    canSend,
  };
}

export interface SendOptions {
  /** the headers of differing cells the person agreed to replace */
  replace?: string[];
  /** add a row at the bottom for this date when the sheet has none */
  addRow?: boolean;
  /** the tab picked by the person, used only for a post that wasn't made from a template */
  tab?: string;
  now?: Date;
}

export interface SendResult {
  tab: string;
  row: number;
  addedRow: boolean;
  written: { header: string; label: string; link: string }[];
  kept: { header: string; label: string; existing: string; link: string }[];
  unchanged: string[];
  noLink: string[];
  updatedAt: string | null;
  /** the Study and Study Space page cells */
  details: {
    written: { header: string; label: string; value: string }[];
    /** the sheet already had something different, so it was left as it is */
    kept: { header: string; label: string; existing: string; value: string }[];
    unchanged: string[];
    /** set when the sheet's script is the older one that can't fill them: the links were still written */
    skipped: string;
  };
}

/**
 * Writes the chosen links. It reads the sheet again first, so what is written is judged against what is there now, not
 * against what the preview showed a minute ago.
 */
export async function sendSheetLinks(postId: number, options: SendOptions = {}): Promise<SendResult> {
  const links = postLinks(postId);
  const tab = tabForPost(links.templateId, options.tab);
  const info = tab ? tabInfo(tab) : null;
  if (!tab || !info) throw new HttpError(400, "This post's template isn't connected to a tab of the sheet.");
  const date = easternDate(links.scheduledAt);
  const located = await locate(info, date);
  const replace = new Set((options.replace ?? []).map(String));

  let rowNumber: number;
  const writes: CellWrite[] = [];
  let addedRow = false;
  if (located.rowIndex >= 0) {
    rowNumber = located.rowIndex + 1;
  } else if (options.addRow) {
    rowNumber = located.lastUsed + 2;
    addedRow = true;
    writes.push({ row: rowNumber, col: located.dateCol, value: formatDateLike(date, info.dateStyle) });
  } else {
    throw new HttpError(409, `No row for ${date} in ${info.tab}. Nothing was written.`);
  }
  const row = located.grid[rowNumber - 1] ?? [];

  const result: SendResult = {
    tab, row: rowNumber, addedRow, written: [], kept: [], unchanged: [], noLink: links.noLink, updatedAt: null,
    details: { written: [], kept: [], unchanged: [], skipped: "" },
  };
  for (const c of links.channels) {
    if (!c.link) continue; // nothing to say for this channel: its cell is left exactly as it is
    const col = located.headerCols.get(c.header)!;
    const existing = text(row[col]);
    if (existing === c.link) {
      result.unchanged.push(c.label);
    } else if (existing && !replace.has(c.header)) {
      result.kept.push({ header: c.header, label: c.label, existing, link: c.link });
    } else {
      writes.push({ row: rowNumber, col, value: c.link });
      result.written.push({ header: c.header, label: c.label, link: c.link });
    }
  }

  // Study and Study Space page: only into empty cells, never over something typed in by hand.
  const planned = planDetails(info, located, links, row);
  const detailWrites: CellWrite[] = [];
  for (const d of planned.cells) {
    if (d.state === "same") result.details.unchanged.push(d.label);
    else if (d.state === "conflict") result.details.kept.push({ header: d.header, label: d.label, existing: d.existing, value: d.value });
    else {
      detailWrites.push({ row: rowNumber, col: planned.cols.get(d.header)!, value: d.value, ...(d.link ? { link: d.link } : {}) });
      result.details.written.push({ header: d.header, label: d.label, value: d.value });
    }
  }

  if (result.written.length === 0 && detailWrites.length === 0) {
    // Nothing to put in. Do not even stamp "Links updated", and if a row was to be added, do not add an empty one.
    return { ...result, addedRow: false };
  }
  if (result.written.length > 0) {
    result.updatedAt = easternStamp(options.now ?? new Date());
    writes.push({ row: rowNumber, col: located.headerCols.get(UPDATED_HEADER)!, value: result.updatedAt });
  }
  try {
    await sheetsClient().writeCells(tab, [...writes, ...detailWrites]);
  } catch (e) {
    // A sheet script from before these two columns existed refuses them. Write the rest and say so, rather than lose the links.
    if (detailWrites.length && e instanceof HttpError && /the script may write/.test(e.message)) {
      result.details.skipped = "The sheet's script is the older version, which can't fill Study and Study Space page. Paste in the newer script (see Send links to the sheet in HANDOVER.md) and send again.";
      result.details.written = [];
      if (result.written.length > 0) await sheetsClient().writeCells(tab, writes);
      else result.addedRow = false; // only the date of a new row was left, and an empty dated row is not worth adding
    } else throw e;
  }
  return result;
}

export { colLetter };
