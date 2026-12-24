import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { newFakeSheet, SCRIPT_SECRET, startFakeSheetScript } from "./fake-sheet-script.ts";

/**
 * "Send links to the sheet", against the real Apps Script code running over a sheet held in memory (see
 * fake-sheet-script.ts). Nothing here ever talks to the real sheet.
 */

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sheet-links-test-"));
process.env.SOCIAL_SCHEDULER_DATA = dir;

const fakeSheet = newFakeSheet();
const tabs = fakeSheet.tabs;
const { fake, url } = await startFakeSheetScript(fakeSheet);
process.env.SHEET_SCRIPT_URL = url;
process.env.SHEET_SCRIPT_SECRET = SCRIPT_SECRET;

const sheets = await import("../src/sheets.ts");
const links = await import("../src/sheet-links.ts");
const { run } = await import("../src/db.ts");
const { createTemplate } = await import("../src/templates.ts");
const { saveColumnSettings } = await import("../src/wiki.ts");

after(() => {
  fake.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

// ---- helpers for building the tabs and the posts
const LINK_HEADERS = ["Facebook link", "X link", "Mastodon link", "Bluesky link", "LinkedIn link", "Instagram link", "Threads link", "TikTok link", "Reddit link", "YouTube link", "Links updated"];
const blank = (n: number) => Array.from({ length: n }, () => "");

/** A tab: some of the sheet's own columns first, then the link columns, with another column of the sheet's in between. */
function tab(name: string, before: string[], after: string[] = []): { headers: string[]; col: (h: string) => number } {
  const headers = [...before, ...LINK_HEADERS.slice(0, 5), "Notes", ...LINK_HEADERS.slice(5), ...after];
  tabs.set(name, [headers]);
  return { headers, col: (h) => headers.indexOf(h) };
}

const now = new Date().toISOString();
const account = (kind: string, label: string) => Number(run("INSERT INTO accounts (kind, label, config, created_at) VALUES (?, ?, '{}', ?)", kind, label, now).lastInsertRowid);
const fb = account("facebook", "WikiTree (Facebook)");
const fbProject = account("facebook", "WikiTree's Cemeterist Project (Facebook)");
const mast = account("mastodon", "WikiTree on Mastodon");
const bsky = account("bluesky", "WikiTree on BlueSky");
const li = account("linkedin", "WikiTree on LinkedIn");
const ig = account("instagram", "@wikitreers (Instagram)");
const th = account("threads", "@wikitreers (Threads)");
const tw = account("manual", "WikiTree on Twitter");
const rd = account("manual", "WikiTree on Reddit");
const tk = account("manual", "WikiTree on TikTok");
const yt = account("youtube", "WikiTreers (YouTube)");

const csh = createTemplate({ name: "CSH: Cemetery Showcase", body: "x" }).id;
const ons = createTemplate({ name: "ONS: One Name Tuesday showcase", body: "x" }).id;
const ops = createTemplate({ name: "OPS: One Place Wednesday showcase", body: "x" }).id;
const psh = createTemplate({ name: "Project Showcase", body: "x" }).id;
const qow = createTemplate({ name: "QoW: Question of the Week", body: "x" }).id;

type Link = [number, string | null, string?];
function post(templateId: number | null, at: string, targets: Link[]): number {
  const id = Number(
    run("INSERT INTO posts (text, title, alt_text, media_file, source_path, scheduled_at, created_at, template_id) VALUES ('x', '', '', '', '', ?, ?, ?)", at, now, templateId).lastInsertRowid,
  );
  for (const [acct, url, status] of targets) {
    run("INSERT INTO targets (post_id, account_id, status, url, posted_at, external_id) VALUES (?, ?, ?, ?, ?, NULL)", id, acct, status ?? "posted", url, at);
  }
  return id;
}

const FRIDAY = "2026-12-11T13:15:00.000Z"; // 8:15 AM Eastern
const serial = (iso: string) => Math.round((Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 86_400_000);

describe("the small helpers", () => {
  it("reads a date however the sheet holds it", () => {
    const { cellDate } = sheets;
    assert.equal(cellDate("Fri 12/11/2026"), "2026-12-11");
    assert.equal(cellDate("12/10/2026"), "2026-12-10");
    assert.equal(cellDate("1/5/2027"), "2027-01-05");
    assert.equal(cellDate(20261215), "2026-12-15");
    assert.equal(cellDate("20261215"), "2026-12-15");
    assert.equal(cellDate(serial("2026-12-08")), "2026-12-08");
    assert.equal(cellDate("2026-12-11 08:15 ET"), "2026-12-11");
    assert.equal(cellDate("13/45/2026"), null);
    assert.equal(cellDate("Shaw"), null);
    assert.equal(cellDate(""), null);
    assert.equal(cellDate(undefined), null);
  });

  it("finds columns by header text, ignoring case and spacing, and reports what is missing or repeated", () => {
    const found = sheets.findColumns(["Date", " facebook  LINK ", "Notes", "Notes", "X link:"], ["Facebook link", "X link", "Notes", "Reddit link"]);
    assert.equal(found.index.get("Facebook link"), 1);
    assert.equal(found.index.get("X link"), 4);
    assert.deepEqual(found.repeated, ["Notes"]);
    assert.deepEqual(found.missing, ["Reddit link"]);
  });

  it("names columns like a spreadsheet", () => {
    assert.deepEqual([0, 25, 26, 27, 51, 52].map(sheets.colLetter), ["A", "Z", "AA", "AB", "AZ", "BA"]);
  });

  it("writes a new date the way the tab's own dates look", () => {
    assert.equal(sheets.formatDateLike("2026-12-09", "yyyymmdd-number"), 20261209);
    assert.equal(sheets.formatDateLike("2026-12-11", "weekday-mdy"), "Fri 12/11/2026");
    assert.equal(sheets.formatDateLike("2026-12-10", "mdy"), "12/10/2026");
  });

  it("makes anything that looks like a formula plain text", () => {
    assert.equal(sheets.plainCell("=HYPERLINK(1)"), "'=HYPERLINK(1)");
    assert.equal(sheets.plainCell("+1"), "'+1");
    assert.equal(sheets.plainCell("@x"), "'@x");
    assert.equal(sheets.plainCell("https://example.com"), "https://example.com");
  });

  it("gives Eastern time, and the Eastern date of a late-evening post", () => {
    assert.equal(sheets.easternStamp(new Date("2026-12-11T13:15:00Z")), "2026-12-11 08:15 ET");
    assert.equal(sheets.easternStamp(new Date("2026-07-11T12:05:00Z")), "2026-07-11 08:05 ET", "daylight time");
    assert.equal(sheets.easternDate("2026-12-12T03:00:00Z"), "2026-12-11", "10 PM on Friday in Eastern");
  });
});

describe("which tab each template sends to", () => {
  it("proposes the mapping once, for the templates that exist, and leaves the others alone", () => {
    assert.equal(links.seedSheetLinkTabs(), 4);
    assert.equal(links.tabForTemplate(csh), "Cemetery Showcase");
    assert.equal(links.tabForTemplate(ons), "ONS Showcase");
    assert.equal(links.tabForTemplate(ops), "OPS Showcase");
    assert.equal(links.tabForTemplate(psh), "Project Showcase");
    assert.equal(links.tabForTemplate(qow), null);
    assert.equal(links.tabForTemplate(null), null);
    assert.equal(links.seedSheetLinkTabs(), 0, "only ever once");
  });

  it("lets an administrator change it, and refuses what isn't a template or a tab", () => {
    links.saveSheetLinkSettings({ [csh]: "Project Showcase" });
    assert.equal(links.tabForTemplate(csh), "Project Showcase");
    links.saveSheetLinkSettings({ [csh]: "Cemetery Showcase", [ons]: "ONS Showcase", [ops]: "OPS Showcase", [psh]: "Project Showcase", [qow]: "" });
    assert.equal(links.tabForTemplate(qow), null);
    assert.throws(() => links.saveSheetLinkSettings({ [qow]: "Somewhere Else" }), /isn't a tab/);
    assert.throws(() => links.saveSheetLinkSettings({ 999999: "ONS Showcase" }), /doesn't exist/);
    assert.throws(() => links.saveSheetLinkSettings("nope"), /Send the tab/);
    const shown = links.listSheetLinkSettings();
    assert.equal(shown.connection.ok, true);
    assert.equal(shown.templates.find((t) => t.id === csh)?.tab, "Cemetery Showcase");
  });
});

let firstId = 0;

describe("the preview and the send", () => {
  it("finds the Friday row of the Cemetery tab by its text date, and writes only the link columns", async () => {
    const t = tab("Cemetery Showcase", ["Post date (Fri)", "Cemetery category name", "Status"]);
    const grid = tabs.get("Cemetery Showcase")!;
    grid.push(["Fri 12/4/2026", "Elsewhere Cemetery", "done"]);
    grid.push(["Fri 12/11/2026", "Mount Pleasant Cemetery, Toronto, Ontario", "scheduled", ...blank(t.headers.length - 3)]);
    grid.push(["Fri 12/18/2026", "Later Cemetery", "idea"]);
    const id = post(csh, FRIDAY, [
      [fb, "https://www.facebook.com/WikiTreeOfficial/posts/999"],
      [fbProject, "https://www.facebook.com/CemeteristProject/posts/1"],
      [mast, "https://wikitree.social/@WikiTree/111"],
      [bsky, "https://bsky.app/profile/wikitree.com/post/abc"],
      [ig, "https://www.instagram.com/p/XYZ/"],
      [tw, null],
      [yt, "https://www.youtube.com/watch?v=abcdefghijk"],
    ]);

    firstId = id;
    const preview = await links.previewSheetLinks(id);
    assert.equal(preview.tab, "Cemetery Showcase");
    assert.equal(preview.date, "2026-12-11");
    assert.equal(preview.row?.number, 3);
    assert.match(preview.row!.label, /Fri 12\/11\/2026, Mount Pleasant Cemetery, Toronto, Ontario/);
    assert.deepEqual(preview.warnings, []);
    const by = Object.fromEntries(preview.channels.map((c) => [c.label, c]));
    assert.equal(by.Facebook.link, "https://www.facebook.com/WikiTreeOfficial/posts/999", "WikiTree's own Page wins over a project Page");
    assert.equal(by.Facebook.state, "new");
    assert.equal(by.X.link, "");
    assert.match(by.X.why, /by hand/);
    assert.equal(by.YouTube.link, "https://www.youtube.com/watch?v=abcdefghijk");
    assert.deepEqual(preview.noLink, ["X"]);
    assert.equal(preview.canSend, true);
    assert.ok(grid[2].slice(t.col("Facebook link")).every((c) => c === ""), "previewing wrote nothing");
    assert.equal(fakeSheet.calls.filter((c) => c.action === "write").length, 0, "a preview never writes");

    const result = await links.sendSheetLinks(id, { now: new Date("2026-12-11T13:20:00Z") });
    assert.equal(result.row, 3);
    assert.deepEqual(result.written.map((w) => w.label), ["Facebook", "Mastodon", "Bluesky", "Instagram", "YouTube"]);
    assert.equal(result.updatedAt, "2026-12-11 08:20 ET");
    const row = tabs.get("Cemetery Showcase")![2];
    assert.equal(row[t.col("Facebook link")], "https://www.facebook.com/WikiTreeOfficial/posts/999");
    assert.equal(row[t.col("Mastodon link")], "https://wikitree.social/@WikiTree/111");
    assert.equal(row[t.col("Instagram link")], "https://www.instagram.com/p/XYZ/");
    assert.equal(row[t.col("YouTube link")], "https://www.youtube.com/watch?v=abcdefghijk");
    assert.equal(row[t.col("X link")] ?? "", "", "no placeholder where the post did not go");
    assert.equal(row[t.col("Links updated")], "2026-12-11 08:20 ET");
    // everything else in the tab is exactly as it was
    assert.deepEqual(tabs.get("Cemetery Showcase")![1], ["Fri 12/4/2026", "Elsewhere Cemetery", "done"]);
    assert.deepEqual(tabs.get("Cemetery Showcase")![3], ["Fri 12/18/2026", "Later Cemetery", "idea"]);
    assert.deepEqual(row.slice(0, 3), ["Fri 12/11/2026", "Mount Pleasant Cemetery, Toronto, Ontario", "scheduled"]);
    assert.equal(row[t.col("Notes")] ?? "", "");
  });

  it("sending again changes nothing and does not stamp the time again", async () => {
    const id = firstId;
    const before = JSON.stringify(tabs.get("Cemetery Showcase"));
    const writesBefore = fakeSheet.calls.filter((c) => c.action === "write").length;
    const again = await links.sendSheetLinks(id, { now: new Date("2026-12-11T15:00:00Z") });
    assert.equal(again.written.length, 0);
    assert.ok(again.unchanged.includes("Facebook"));
    assert.equal(JSON.stringify(tabs.get("Cemetery Showcase")), before);
    assert.equal(fakeSheet.calls.filter((c) => c.action === "write").length, writesBefore, "no write request was made");
    const preview = await links.previewSheetLinks(id);
    assert.equal(preview.canSend, false);
  });

  it("matches the ONS tab whether the date is a yyyymmdd number or a date serial", async () => {
    // the real tab has two columns headed "ONS" (the surname, then the study), and its own columns before the links
    const t = tab("ONS Showcase", ["ONS", "Date of Post", "GOONS?", "ONS"]);
    const grid = tabs.get("ONS Showcase")!;
    grid.push(["Smith", 20261208]);
    grid.push(["Shaw", serial("2026-12-15")]);
    grid.push(["Jones", 20261222]);
    const tuesday = post(ons, "2026-12-15T14:00:00.000Z", [[fb, "https://www.facebook.com/WikiTreeOfficial/posts/5"]]);
    const preview = await links.previewSheetLinks(tuesday);
    assert.equal(preview.row?.number, 3);
    assert.equal(preview.row!.label, "Tue 12/15/2026, Shaw");
    await links.sendSheetLinks(tuesday);
    assert.equal(grid[2][t.col("Facebook link")], "https://www.facebook.com/WikiTreeOfficial/posts/5");
    const earlier = post(ons, "2026-12-08T14:00:00.000Z", [[fb, "https://www.facebook.com/WikiTreeOfficial/posts/4"]]);
    assert.equal((await links.previewSheetLinks(earlier)).row?.number, 2);
  });

  it("matches the Project tab by its m/d/yyyy text", async () => {
    const t = tab("Project Showcase", ["Post Week", "Project"]);
    const grid = tabs.get("Project Showcase")!;
    grid.push(["12/3/2026", "Other Project"]);
    grid.push(["12/10/2026", "Cemeterist Project"]);
    const thursday = post(psh, "2026-12-10T14:00:00.000Z", [[li, "https://www.linkedin.com/feed/update/urn:li:share:1"]]);
    const preview = await links.previewSheetLinks(thursday);
    assert.equal(preview.row?.number, 3);
    await links.sendSheetLinks(thursday);
    assert.equal(grid[2][t.col("LinkedIn link")], "https://www.linkedin.com/feed/update/urn:li:share:1");
  });

  it("lets a post made without a template choose its tab, starting from the day it went out", async () => {
    const t = tab("Project Showcase", ["Post Week", "Project"]);
    const grid = tabs.get("Project Showcase")!;
    grid.push(["12/24/2026", "England Project"]);
    const typedIn = post(null, "2026-12-24T14:42:00.000Z", [[li, "https://www.linkedin.com/feed/update/urn:li:share:77"]]);

    assert.equal(links.guessTabForDate("2026-12-24T14:42:00.000Z"), "Project Showcase", "a Thursday is the Project Showcase day");
    assert.equal(links.guessTabForDate("2026-12-23T11:30:00.000Z"), "OPS Showcase");
    assert.equal(links.guessTabForDate("2026-12-21T15:00:00.000Z"), null, "a Monday has no showcase");

    await assert.rejects(links.previewSheetLinks(typedIn), /choose which tab/);
    await assert.rejects(links.previewSheetLinks(typedIn, "Not A Tab"), /choose which tab/);
    const preview = await links.previewSheetLinks(typedIn, "Project Showcase");
    assert.equal(preview.row?.number, 2);
    await assert.rejects(links.sendSheetLinks(typedIn), /isn't connected/);
    await links.sendSheetLinks(typedIn, { tab: "Project Showcase" });
    assert.equal(grid[1][t.col("LinkedIn link")], "https://www.linkedin.com/feed/update/urn:li:share:77");
  });

  it("ignores a chosen tab for a post whose template has none (that choice stays in Settings)", async () => {
    const plain = post(qow, FRIDAY, [[fb, "https://www.facebook.com/WikiTreeOfficial/posts/21"]]);
    await assert.rejects(links.previewSheetLinks(plain, "Project Showcase"), /isn't connected to a tab/);
  });

  it("says there is no row, never guesses a neighbour, and adds one at the bottom only when asked", async () => {
    const t = tab("OPS Showcase", ["Date of Post", "Study"]);
    const grid = tabs.get("OPS Showcase")!;
    const wednesday = post(ops, "2026-12-09T14:00:00.000Z", [[th, "https://www.threads.net/@wikitreers/post/ABC"], [rd, "https://www.reddit.com/r/wikitree/comments/1x/"]]);
    const preview = await links.previewSheetLinks(wednesday);
    assert.equal(preview.row, null);
    assert.equal(preview.addRowAt, 2);
    await assert.rejects(links.sendSheetLinks(wednesday), /No row for 2026-12-09 in OPS Showcase/);
    assert.equal(grid.length, 1, "nothing was written");

    const added = await links.sendSheetLinks(wednesday, { addRow: true, now: new Date("2026-12-09T14:05:00Z") });
    assert.equal(added.addedRow, true);
    assert.equal(added.row, 2);
    assert.equal(grid[1][t.col("Date of Post")], 20261209, "the date looks like the ONS tab's");
    assert.equal(grid[1][t.col("Threads link")], "https://www.threads.net/@wikitreers/post/ABC");
    assert.equal(grid[1][t.col("Reddit link")], "https://www.reddit.com/r/wikitree/comments/1x/");
    assert.equal((await links.previewSheetLinks(wednesday)).row?.number, 2, "the new row is found next time");
  });

  it("never writes an empty value over a link already there, and asks before replacing a different one", async () => {
    const t = tab("Cemetery Showcase", ["Post date (Fri)", "Cemetery category name", "Status"]);
    const grid = tabs.get("Cemetery Showcase")!;
    const old = "https://www.facebook.com/WikiTreeOfficial/posts/OLD";
    const xOld = "https://twitter.com/WikiTreers/status/77";
    const row = ["Fri 12/18/2026", "Later Cemetery", "idea", ...blank(t.headers.length - 3)];
    row[t.col("Facebook link")] = old;
    row[t.col("X link")] = xOld;
    grid.push(row);
    const id = post(csh, "2026-12-18T13:00:00.000Z", [
      [fb, "https://www.facebook.com/WikiTreeOfficial/posts/NEW"],
      [tw, null], // posted by hand, no link pasted in: must not blank the X cell
      [mast, "https://wikitree.social/@WikiTree/222"],
    ]);
    const preview = await links.previewSheetLinks(id);
    const by = Object.fromEntries(preview.channels.map((c) => [c.label, c]));
    assert.equal(by.Facebook.state, "conflict");
    assert.equal(by.Facebook.existing, old);
    assert.equal(by.X.state, "none");
    assert.equal(by.Mastodon.state, "new");

    const kept = await links.sendSheetLinks(id);
    assert.deepEqual(kept.written.map((w) => w.label), ["Mastodon"]);
    assert.deepEqual(kept.kept.map((k) => k.label), ["Facebook"]);
    assert.equal(grid[1][t.col("Facebook link")], old, "the different link is left alone unless asked");
    assert.equal(grid[1][t.col("X link")], xOld, "an empty value never replaces a link");

    const replaced = await links.sendSheetLinks(id, { replace: ["Facebook link"] });
    assert.deepEqual(replaced.written.map((w) => w.label), ["Facebook"]);
    assert.equal(grid[1][t.col("Facebook link")], "https://www.facebook.com/WikiTreeOfficial/posts/NEW");
    assert.equal(grid[1][t.col("X link")], xOld);
  });

  it("uses a project Page's link when the post went to no other Facebook Page, and ignores posts that did not go out", async () => {
    const t = tab("Cemetery Showcase", ["Post date (Fri)", "Cemetery category name", "Status"]);
    const grid = tabs.get("Cemetery Showcase")!;
    grid.push(["Fri 12/25/2026", "Another Cemetery", "idea", ...blank(t.headers.length - 3)]);
    const id = post(csh, "2026-12-25T13:00:00.000Z", [
      [fbProject, "https://www.facebook.com/CemeteristProject/posts/2"],
      [bsky, null, "failed"],
      [ig, null, "scheduled"],
    ]);
    const preview = await links.previewSheetLinks(id);
    const by = Object.fromEntries(preview.channels.map((c) => [c.label, c]));
    assert.equal(by.Facebook.link, "https://www.facebook.com/CemeteristProject/posts/2");
    assert.match(by.Bluesky.why, /didn't post/);
    assert.match(by.Instagram.why, /not posted yet/);
    await links.sendSheetLinks(id);
    assert.equal(grid[1][t.col("Facebook link")], "https://www.facebook.com/CemeteristProject/posts/2");
    assert.equal(grid[1][t.col("Bluesky link")] ?? "", "");
  });

  it("puts a link that looks like a formula in as plain text", async () => {
    const t = tab("Cemetery Showcase", ["Post date (Fri)", "Cemetery category name", "Status"]);
    const grid = tabs.get("Cemetery Showcase")!;
    grid.push(["Fri 1/1/2027", "Formula Cemetery", "idea", ...blank(t.headers.length - 3)]);
    // Tab-less, but a pasted "link" of a hand-posted channel could be anything; only http(s) addresses are used at all.
    const id = post(csh, "2027-01-01T13:00:00.000Z", [[tw, "=HYPERLINK(\"http://evil\")"], [rd, "https://www.reddit.com/r/wikitree/comments/2/"]]);
    const preview = await links.previewSheetLinks(id);
    assert.equal(preview.channels.find((c) => c.label === "X")?.link, "");
    await links.sendSheetLinks(id);
    assert.equal(grid[1][t.col("X link")] ?? "", "");
    assert.equal(grid[1][t.col("Reddit link")], "https://www.reddit.com/r/wikitree/comments/2/");
    assert.equal(sheets.plainCell("=1+1"), "'=1+1", "and anything that did slip through is made plain text on its way out");
  });

  it("warns when the date is the wrong weekday for the showcase", async () => {
    const t = tab("Cemetery Showcase", ["Post date (Fri)", "Cemetery category name"]);
    tabs.get("Cemetery Showcase")!.push(["Sat 1/2/2027", "Odd Cemetery", ...blank(t.headers.length - 2)]);
    const id = post(csh, "2027-01-02T15:00:00.000Z", [[fb, "https://www.facebook.com/WikiTreeOfficial/posts/8"]]);
    const preview = await links.previewSheetLinks(id);
    assert.match(preview.warnings[0], /Saturday.*Fridays/);
  });

  it("names the missing header and the tab, and writes nothing", async () => {
    tabs.set("Cemetery Showcase", [["Post date (Fri)", "Cemetery category name", "Facebook link"]]);
    const id = post(csh, "2027-01-08T13:00:00.000Z", [[fb, "https://www.facebook.com/WikiTreeOfficial/posts/9"]]);
    await assert.rejects(links.previewSheetLinks(id), /"Cemetery Showcase" tab has no column headed "X link"/);
    await assert.rejects(links.sendSheetLinks(id), /X link/);
  });

  it("refuses when a header appears twice, or two rows have the same date", async () => {
    const t = tab("Cemetery Showcase", ["Post date (Fri)", "Cemetery category name"], ["Facebook link"]);
    const id = post(csh, "2027-01-15T13:00:00.000Z", [[fb, "https://www.facebook.com/WikiTreeOfficial/posts/10"]]);
    await assert.rejects(links.previewSheetLinks(id), /more than one column headed "Facebook link"/);
    tab("Cemetery Showcase", ["Post date (Fri)", "Cemetery category name"]);
    tabs.get("Cemetery Showcase")!.push(["Fri 1/15/2027", "A", ...blank(t.headers.length)], ["Fri 1/15/2027", "B", ...blank(t.headers.length)]);
    await assert.rejects(links.previewSheetLinks(id), /2 rows for 2027-01-15/);
  });

  it("says plainly when the address leads to some other web app, instead of a bare 'said no'", async () => {
    const { startFake } = await import("./fake.ts");
    const other = await startFake(() => ({ json: { ok: false, signedOut: true, error: "Please sign in with WikiTree again." } }));
    try {
      const client = new sheets.SheetsClient({ url: `${other.base}/exec`, secret: SCRIPT_SECRET });
      await assert.rejects(client.readTab("Project Showcase"), /not like the sheet's script.*Please sign in with WikiTree again.*SHEET_SCRIPT_URL/s);
    } finally {
      other.close();
    }
  });

  it("says plainly when the template has no tab, the post is unknown, or the tab does not exist", async () => {
    const plain = post(qow, FRIDAY, [[fb, "https://www.facebook.com/WikiTreeOfficial/posts/11"]]);
    await assert.rejects(links.previewSheetLinks(plain), /isn't connected to a tab/);
    await assert.rejects(links.previewSheetLinks(987654), /No such post/);
    tabs.delete("Cemetery Showcase");
    const id = post(csh, "2027-01-22T13:00:00.000Z", [[fb, "https://www.facebook.com/WikiTreeOfficial/posts/12"]]);
    await assert.rejects(links.previewSheetLinks(id), /no tab named "Cemetery Showcase"/);
  });

  it("reads the sheet again at send time, so a heading changed after the preview stops the send", async () => {
    const t = tab("Cemetery Showcase", ["Post date (Fri)", "Cemetery category name"]);
    tabs.get("Cemetery Showcase")!.push(["Fri 1/29/2027", "Guarded Cemetery", ...blank(t.headers.length - 2)]);
    const id = post(csh, "2027-01-29T13:00:00.000Z", [[fb, "https://www.facebook.com/WikiTreeOfficial/posts/13"]]);
    // Someone renames the "Facebook link" column between the preview and the send.
    const original = tabs.get("Cemetery Showcase")![0].slice();
    const grid = tabs.get("Cemetery Showcase")!;
    await links.previewSheetLinks(id);
    grid[0][t.col("Facebook link")] = "Facebook (old)";
    await assert.rejects(links.sendSheetLinks(id), /Facebook link/);
    grid[0] = original;
    assert.equal(grid[1][t.col("Facebook link")] ?? "", "");
  });
});

describe("the Study and Study Space page cells of the OPS tab", () => {
  const WEDNESDAY = "2026-12-23T11:30:00.000Z"; // 6:30 AM Eastern
  const PAGE = "https://www.wikitree.com/wiki/Space:Westminster_School,_Westminster,_Middlesex_One_Place_Study";
  const textFor = (place: string, url: string) => `#OnePlaceWednesday showcase: ${place}\n\nExplore the lives & stories of residents in this community through #CollaborativeGenealogy research!\n📍 ${url}\n\n#OnePlaceStudy`;

  /** An OPS post made from the template, as the Scheduler saves it: the text, and the blanks that were typed. */
  function opsPost(place: string | null, url: string, targets: Link[], at = WEDNESDAY): number {
    const id = post(ops, at, targets);
    run("UPDATE posts SET text = ?, template_values = ? WHERE id = ?", textFor(place ?? "", url), place === null ? "{}" : JSON.stringify({ place, placeid: "x" }), id);
    return id;
  }
  const opsTab = () => {
    const t = tab("OPS Showcase", ["Study", "Date of Post", "Study Space page", "Notes"]);
    fakeSheet.links.clear();
    return { t, grid: tabs.get("OPS Showcase")!, rowOf: (g: unknown[][], i: number) => g[i] };
  };

  it("works out the study's name and Space page from the post", () => {
    const d = links.studyDetails(textFor("Porto, Norte", "https://www.wikitree.com/wiki/Space:Porto,_Norte_One_Place_Study"), JSON.stringify({ place: "Porto, Norte" }));
    assert.deepEqual(d, { name: "Porto, Norte", pageText: "Porto, Norte One Place Study", pageUrl: "https://www.wikitree.com/wiki/Space:Porto,_Norte_One_Place_Study", repaired: false });
    // no saved blanks: the name comes from the headline
    assert.equal(links.studyDetails(textFor("Fort Randolph, West Virginia", "https://www.wikitree.com/wiki/Space:Fort_Randolph,_West_Virginia_One_Place_Study"), "{}")?.name, "Fort Randolph, West Virginia");
    assert.equal(links.studyDetails(textFor("Porto, Norte", "https://www.wikitree.com/wiki/Space:Porto,_Norte_One_Place_Study"), "not json")?.name, "Porto, Norte");
    // a sentence ending right after the address, and an address with a percent-code
    assert.equal(links.studyDetails("Read https://www.wikitree.com/wiki/Space:Caf%C3%A9_One_Place_Study.", "{}")?.pageText, "Café One Place Study");
    assert.equal(links.studyDetails("Read https://www.wikitree.com/wiki/Space:Caf%C3%A9_One_Place_Study.", "{}")?.pageUrl, "https://www.wikitree.com/wiki/Space:Caf%C3%A9_One_Place_Study");
    // nothing to say when the post has no Space page
    assert.equal(links.studyDetails("Just some text https://www.wikitree.com/genealogy/PEASLEY", "{}"), null);
    assert.equal(links.studyDetails("x", null), null);
  });

  it("writes them to an empty row with the links, the Space page as a link, and shows them in the preview first", async () => {
    const { t, grid } = opsTab();
    grid.push(["", 20261223]);
    const id = opsPost("Westminster School", PAGE, [[fb, "https://www.facebook.com/1770475545082372/posts/1"], [yt, "https://www.youtube.com/watch?v=mxVcTVWwHos"]]);
    const preview = await links.previewSheetLinks(id);
    assert.deepEqual(preview.details.map((d) => [d.label, d.value, d.state]), [["Study", "Westminster School", "new"], ["Study Space page", "Westminster School, Westminster, Middlesex One Place Study", "new"]]);
    assert.equal(preview.details[1].link, PAGE);
    assert.equal(grid[1][t.col("Study")], "", "a preview writes nothing");

    const sent = await links.sendSheetLinks(id, { now: new Date("2026-12-23T14:54:00Z") });
    assert.deepEqual(sent.details.written.map((d) => d.label), ["Study", "Study Space page"]);
    assert.equal(grid[1][t.col("Study")], "Westminster School");
    assert.equal(grid[1][t.col("Study Space page")], "Westminster School, Westminster, Middlesex One Place Study");
    assert.equal(fakeSheet.links.get(`OPS Showcase!2:${t.col("Study Space page") + 1}`), PAGE);
    assert.equal(fakeSheet.links.has(`OPS Showcase!2:${t.col("Study") + 1}`), false);
    assert.equal(grid[1][t.col("Links updated")], "2026-12-23 09:54 ET");
    assert.equal(grid[1][t.col("Notes")] ?? "", "", "the Notes column is not touched");
  });

  it("fills them when the links are already in the sheet, without stamping 'Links updated' again", async () => {
    const { t, grid } = opsTab();
    const row = Array.from({ length: t.headers.length }, () => "") as unknown[];
    row[t.col("Date of Post")] = 20261223;
    row[t.col("Facebook link")] = "https://www.facebook.com/1/posts/1";
    row[t.col("Links updated")] = "2026-12-23 09:54 ET";
    grid.push(row);
    const id = opsPost("Westminster School", PAGE, [[fb, "https://www.facebook.com/1/posts/1"]]);
    const preview = await links.previewSheetLinks(id);
    assert.equal(preview.canSend, true, "the study cells are new even though no link is");
    const sent = await links.sendSheetLinks(id, { now: new Date("2026-12-24T01:00:00Z") });
    assert.deepEqual(sent.written, []);
    assert.equal(sent.updatedAt, null);
    assert.equal(sent.details.written.length, 2);
    assert.equal(grid[1][t.col("Study")], "Westminster School");
    assert.equal(grid[1][t.col("Links updated")], "2026-12-23 09:54 ET", "only link changes stamp the time");
    // and once they are there, there is nothing left to send
    const again = await links.previewSheetLinks(id);
    assert.equal(again.canSend, false);
    assert.deepEqual(again.details.map((d) => d.state), ["same", "same"]);
  });

  it("leaves a Study or Space page typed in by hand exactly as it is, and says so", async () => {
    const { t, grid } = opsTab();
    const row = Array.from({ length: t.headers.length }, () => "") as unknown[];
    row[t.col("Study")] = "Westminster";
    row[t.col("Date of Post")] = 20261223;
    grid.push(row);
    const id = opsPost("Westminster School", PAGE, [[fb, "https://www.facebook.com/1/posts/1"]]);
    const preview = await links.previewSheetLinks(id);
    assert.deepEqual(preview.details.map((d) => d.state), ["conflict", "new"]);
    const sent = await links.sendSheetLinks(id);
    assert.deepEqual(sent.details.kept.map((d) => [d.label, d.existing]), [["Study", "Westminster"]]);
    assert.deepEqual(sent.details.written.map((d) => d.label), ["Study Space page"]);
    assert.equal(grid[1][t.col("Study")], "Westminster");
  });

  it("adds them to a new row too, and the other showcases are left alone", async () => {
    const { t, grid } = opsTab();
    const id = opsPost("Westminster School", PAGE, [[fb, "https://www.facebook.com/1/posts/1"]]);
    const sent = await links.sendSheetLinks(id, { addRow: true });
    assert.equal(sent.addedRow, true);
    assert.equal(grid[1][t.col("Date of Post")], 20261223);
    assert.equal(grid[1][t.col("Study")], "Westminster School");

    // the ONS tab has no such columns configured: a post's own text is never copied there
    tab("ONS Showcase", ["ONS", "Date of Post", "GOONS?", "ONS"]);
    const onsGrid = tabs.get("ONS Showcase")!;
    onsGrid.push(["", 20261222]);
    const onsId = post(ons, "2026-12-22T14:00:00.000Z", [[fb, "https://www.facebook.com/2/posts/2"]]);
    run("UPDATE posts SET text = ? WHERE id = ?", textFor("England", "https://www.wikitree.com/wiki/Space:England_Name_Study"), onsId);
    assert.deepEqual((await links.previewSheetLinks(onsId)).details, []);
  });

  it("writes the address once when the post's own link repeats 'One Place Study', and warns", async () => {
    const { t, grid } = opsTab();
    grid.push(["", 20261223]);
    const id = opsPost("Westminster School", `${PAGE}_One_Place_Study`, [[fb, "https://www.facebook.com/1/posts/1"]]);
    const preview = await links.previewSheetLinks(id);
    assert.match(preview.warnings.join(" "), /more than once/);
    await links.sendSheetLinks(id);
    assert.equal(fakeSheet.links.get(`OPS Showcase!2:${t.col("Study Space page") + 1}`), PAGE);
    assert.equal(grid[1][t.col("Study Space page")], "Westminster School, Westminster, Middlesex One Place Study");
  });

  it("still writes the links, and says why, when the sheet's script is the older one", async () => {
    const { t, grid } = opsTab();
    grid.push(["", 20261223]);
    const id = opsPost("Westminster School", PAGE, [[fb, "https://www.facebook.com/1/posts/1"]]);
    fakeSheet.oldScript = true;
    try {
      const sent = await links.sendSheetLinks(id);
      assert.deepEqual(sent.written.map((w) => w.label), ["Facebook"]);
      assert.deepEqual(sent.details.written, []);
      assert.match(sent.details.skipped, /older version/);
      assert.equal(grid[1][t.col("Facebook link")], "https://www.facebook.com/1/posts/1");
      assert.equal(grid[1][t.col("Study")], "");
    } finally {
      fakeSheet.oldScript = false;
    }
    const later = await links.sendSheetLinks(id);
    assert.equal(later.details.written.length, 2, "once the script is updated, sending again fills them");
  });

  it("explains, and still writes the links, when the tab has no Study columns", async () => {
    const t = tab("OPS Showcase", ["Date of Post", "Study"]); // no "Study Space page"
    const grid = tabs.get("OPS Showcase")!;
    grid.push([20261223]);
    const id = opsPost("Westminster School", PAGE, [[fb, "https://www.facebook.com/1/posts/1"]]);
    const preview = await links.previewSheetLinks(id);
    assert.deepEqual(preview.details, []);
    assert.match(preview.warnings.join(" "), /Study Space page/);
    const sent = await links.sendSheetLinks(id);
    assert.equal(sent.written.length, 1);
    assert.equal(grid[1][t.col("Facebook link")], "https://www.facebook.com/1/posts/1");
  });

  it("'Check the sheet' mentions whether the two columns are there", async () => {
    opsTab();
    for (const name of ["Cemetery Showcase", "ONS Showcase", "Project Showcase"]) tabs.delete(name);
    tab("Cemetery Showcase", ["Post date (Fri)"]);
    tab("ONS Showcase", ["Date of Post"]);
    tab("Project Showcase", ["Post Week"]);
    const result = await links.checkSheet();
    assert.match(result.find((r) => r.tab === "OPS Showcase")!.message, /"Study" and "Study Space page" found too/);
  });
});

describe("checking the sheet", () => {
  it("reads every tab and reports which headings are missing, without writing", async () => {
    tab("Cemetery Showcase", ["Post date (Fri)", "Cemetery category name"]);
    tab("ONS Showcase", ["ONS", "Date of Post", "GOONS?", "ONS"]);
    tabs.set("Project Showcase", [["Type", "Project", "Post Week", "Facebook link"]]);
    tabs.delete("OPS Showcase");
    const writesBefore = fakeSheet.calls.filter((c) => c.action === "write").length;
    const result = await links.checkSheet();
    assert.deepEqual(result.map((r) => [r.tab, r.ok]), [["Cemetery Showcase", true], ["ONS Showcase", true], ["Project Showcase", false], ["OPS Showcase", false]]);
    assert.match(result[2].message, /No column headed "X link"/);
    assert.match(result[3].message, /no tab named "OPS Showcase"|has no tab/);
    assert.equal(fakeSheet.calls.filter((c) => c.action === "write").length, writesBefore);
  });
});

describe("the connection when the web app misbehaves", () => {
  it("explains a wrong secret, a sign-in page and a page that isn't the script", async () => {
    const { SheetsClient } = sheets;
    const { fake: wrongSecret, url: wrongUrl } = await startFakeSheetScript(fakeSheet, { secret: "a-different-secret-code-0123456789" });
    const bad = new SheetsClient({ url: wrongUrl, secret: SCRIPT_SECRET });
    await assert.rejects(bad.readTab("Cemetery Showcase"), /refused the secret code/);
    wrongSecret.close();

    const { startFake } = await import("./fake.ts");
    const signIn = await startFake(() => ({ raw: "<html><title>Sign in - Google Accounts</title></html>", headers: { "Content-Type": "text/html" } }));
    await assert.rejects(new SheetsClient({ url: `${signIn.base}/x`, secret: SCRIPT_SECRET }).readTab("Cemetery Showcase"), /sign-in page.*Anyone/);
    signIn.close();

    const other = await startFake(() => ({ raw: "<html>Oops</html>" }));
    await assert.rejects(new SheetsClient({ url: `${other.base}/x`, secret: SCRIPT_SECRET }).readTab("Cemetery Showcase"), /didn't answer properly/);
    other.close();

    const down = await startFake(() => ({ raw: "" }));
    const base = down.base;
    down.close();
    await assert.rejects(new SheetsClient({ url: `${base}/x`, secret: SCRIPT_SECRET }).readTab("Cemetery Showcase"), /Couldn't reach/);
  });

  it("says the tab is missing when the sheet has no such tab", async () => {
    tabs.delete("Cemetery Showcase");
    const id = post(csh, "2027-02-05T13:00:00.000Z", [[fb, "https://www.facebook.com/WikiTreeOfficial/posts/20"]]);
    await assert.rejects(links.previewSheetLinks(id), /no tab named "Cemetery Showcase"/);
  });
});

describe("the connection", () => {
  it("only ever sends the secret in the request body, never in the address", () => {
    assert.ok(fake.requests.length > 0);
    for (const r of fake.requests) {
      assert.ok(!r.url.includes(SCRIPT_SECRET), "the secret is not in the address");
      assert.equal(r.method, "POST");
    }
  });

  it("only ever asks the script to read or write", () => {
    assert.ok(fakeSheet.calls.every((c) => c.action === "read" || c.action === "write"));
  });

  it("keeps typed dates and links as text in the sheet", () => {
    const formats = [...fakeSheet.formats.values()];
    assert.ok(formats.length > 0);
    assert.ok(formats.every((f) => f === "@"));
  });
});
