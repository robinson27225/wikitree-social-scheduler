import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { makeSheetScript, newFakeSheet, SCRIPT_SECRET, type FakeSheet } from "./fake-sheet-script.ts";

/** The Apps Script's own guards: what it refuses, whatever it is asked. It is the last line of defence for the sheet. */

const HEADERS = ["Post date (Fri)", "Cemetery category name", "Notes", "Facebook link", "X link", "Mastodon link", "Bluesky link", "LinkedIn link", "Instagram link", "Threads link", "TikTok link", "Reddit link", "YouTube link", "Links updated"];
const col = (h: string) => HEADERS.indexOf(h);

function fresh(): { sheet: FakeSheet; script: ReturnType<typeof makeSheetScript> } {
  const sheet = newFakeSheet();
  sheet.tabs.set("Cemetery Showcase", [HEADERS.slice(), ["Fri 12/11/2026", "Mount Pleasant", "keep me"], [new Date(Date.UTC(2026, 11, 18, 5, 0, 0)), "A dated row"]]);
  sheet.tabs.set("Some Other Tab", [["Secret", "stuff"]]);
  return { sheet, script: makeSheetScript(sheet) };
}
const ask = (script: ReturnType<typeof makeSheetScript>, body: Record<string, unknown>) => script.post({ secret: SCRIPT_SECRET, tab: "Cemetery Showcase", ...body });

describe("the sheet script: who may ask", () => {
  it("answers a plain visit with nothing but a hello", () => {
    const { script } = fresh();
    assert.deepEqual(script.doGet(), { ok: true, message: "The Social Scheduler sheet script is running." });
  });

  it("refuses a wrong, missing or empty secret", () => {
    const { script, sheet } = fresh();
    for (const secret of ["wrong", "", undefined, SCRIPT_SECRET + "x", SCRIPT_SECRET.slice(1)]) {
      const r = script.post({ secret, action: "read", tab: "Cemetery Showcase" });
      assert.deepEqual(r, { ok: false, error: "bad_secret" });
    }
    assert.equal(script.post(null, "not json at all").ok, false);
    assert.equal(sheet.formats.size, 0);
  });

  it("refuses everything when no secret has been saved in the script, or a short one", () => {
    for (const secret of [null, "short"]) {
      const sheet = newFakeSheet();
      sheet.tabs.set("Cemetery Showcase", [HEADERS.slice()]);
      const script = makeSheetScript(sheet, { secret });
      assert.equal(script.post({ secret: secret ?? "", action: "read", tab: "Cemetery Showcase" }).error, "bad_secret");
    }
  });

  it("only knows the four showcase tabs", () => {
    const { script } = fresh();
    assert.equal(script.post({ secret: SCRIPT_SECRET, action: "read", tab: "Some Other Tab" }).error, "no_tab");
    assert.equal(script.post({ secret: SCRIPT_SECRET, action: "read", tab: "__proto__" }).error, "no_tab");
    assert.equal(script.post({ secret: SCRIPT_SECRET, action: "read", tab: "OPS Showcase" }).error, "no_tab", "a known name the sheet doesn't have");
    assert.equal(ask(script, { action: "delete" }).error, "bad_request");
  });
});

describe("the sheet script: reading", () => {
  it("gives the rows, with a real date as the number yyyymmdd in the sheet's time zone", () => {
    const { script } = fresh();
    const r = ask(script, { action: "read" });
    assert.equal(r.ok, true);
    assert.deepEqual(r.values[0], HEADERS);
    assert.equal(r.values[1][0], "Fri 12/11/2026");
    assert.equal(r.values[2][0], 20261218, "midnight-ish UTC is still the 18th in New York");
  });
});

describe("the sheet script: writing", () => {
  const write = (script: ReturnType<typeof makeSheetScript>, cells: unknown) => ask(script, { action: "write", cells });

  it("writes link cells and 'Links updated' as text", () => {
    const { script, sheet } = fresh();
    const r = write(script, [
      { row: 2, col: col("Facebook link"), value: "https://www.facebook.com/WikiTreeOfficial/posts/1" },
      { row: 2, col: col("Links updated"), value: "2026-12-11 08:15 ET" },
    ]);
    assert.deepEqual(r, { ok: true, written: 2 });
    const row = sheet.tabs.get("Cemetery Showcase")![1];
    assert.equal(row[col("Facebook link")], "https://www.facebook.com/WikiTreeOfficial/posts/1");
    assert.equal(row[col("Links updated")], "2026-12-11 08:15 ET");
    assert.equal(sheet.formats.get(`Cemetery Showcase!2:${col("Facebook link") + 1}`), "@");
    assert.equal(row[2], "keep me", "nothing else changed");
  });

  it("never touches any other column, or the heading row", () => {
    const { script, sheet } = fresh();
    const before = JSON.stringify([...sheet.tabs]);
    for (const cell of [
      { row: 2, col: col("Notes"), value: "https://x" },
      { row: 2, col: col("Cemetery category name"), value: "https://x" },
      { row: 1, col: col("Facebook link"), value: "https://x" },
      { row: 0, col: col("Facebook link"), value: "https://x" },
      { row: 2, col: 99, value: "https://x" },
      { row: 2, col: -1, value: "https://x" },
      { row: 2.5, col: col("Facebook link"), value: "https://x" },
    ]) {
      const r = write(script, [cell]);
      assert.equal(r.ok, false, JSON.stringify(cell));
      assert.equal(r.error, "bad_cell");
    }
    assert.equal(JSON.stringify([...sheet.tabs]), before);
  });

  it("refuses an empty value, a formula, a number in a link column, and anything odd", () => {
    const { script, sheet } = fresh();
    const before = JSON.stringify([...sheet.tabs]);
    const at = col("X link");
    for (const value of ["", "   ", "=HYPERLINK(\"http://evil\")", "+1", "-1", "@SUM(1)", "\t=1", 5, 0, -3, NaN, null, true, { a: 1 }, ["x"], "x".repeat(2001)]) {
      const r = write(script, [{ row: 2, col: at, value }]);
      assert.equal(r.ok, false, String(JSON.stringify(value)));
    }
    assert.equal(JSON.stringify([...sheet.tabs]), before);
  });

  it("writes all of a request's cells or none", () => {
    const { script, sheet } = fresh();
    const before = JSON.stringify([...sheet.tabs]);
    const r = write(script, [
      { row: 2, col: col("Facebook link"), value: "https://ok.example/1" },
      { row: 2, col: col("Notes"), value: "https://bad.example/2" },
    ]);
    assert.equal(r.ok, false);
    assert.match(r.message, /^Cell 2:/);
    assert.equal(JSON.stringify([...sheet.tabs]), before, "the good cell was not written either");
  });

  it("refuses the same cell twice, an empty request, and too many cells", () => {
    const { script } = fresh();
    const one = { row: 2, col: col("Facebook link"), value: "https://ok.example/1" };
    assert.equal(write(script, [one, one]).ok, false);
    assert.equal(write(script, []).ok, false);
    assert.equal(write(script, "nope").ok, false);
    assert.equal(write(script, Array.from({ length: 41 }, (_, i) => ({ row: 2 + i, col: col("Facebook link"), value: "https://ok.example/" + i })) ).ok, false);
  });

  it("lets the date column be filled only when its cell is empty", () => {
    const { script, sheet } = fresh();
    const grid = sheet.tabs.get("Cemetery Showcase")!;
    const added = write(script, [
      { row: 4, col: col("Post date (Fri)"), value: "Fri 12/25/2026" },
      { row: 4, col: col("Facebook link"), value: "https://ok.example/1" },
    ]);
    assert.equal(added.ok, true);
    assert.equal(grid[3][0], "Fri 12/25/2026");
    assert.equal(sheet.formats.get("Cemetery Showcase!4:1"), "@", "a typed date stays text");
    const again = write(script, [{ row: 4, col: col("Post date (Fri)"), value: "Fri 1/1/2027" }]);
    assert.equal(again.ok, false);
    assert.match(again.message, /already has something/);
    assert.equal(grid[3][0], "Fri 12/25/2026");
    const overwrite = write(script, [{ row: 2, col: col("Post date (Fri)"), value: "Fri 1/1/2027" }]);
    assert.equal(overwrite.ok, false);
    assert.equal(grid[1][0], "Fri 12/11/2026");
  });

  it("takes a number only in the date column (the ONS and OPS tabs write dates as yyyymmdd)", () => {
    const sheet = newFakeSheet();
    sheet.tabs.set("ONS Showcase", [["ONS", "Date of Post", "GOONS?", "ONS", "notes", "", "Facebook link", "X link", "Mastodon link", "Bluesky link", "LinkedIn link", "Instagram link", "Threads link", "TikTok link", "Reddit link", "YouTube link", "Links updated"], ["Peasley", 20220208]]);
    const script = makeSheetScript(sheet);
    const r = script.post({ secret: SCRIPT_SECRET, tab: "ONS Showcase", action: "write", cells: [{ row: 3, col: 1, value: 20261215 }, { row: 3, col: 6, value: "https://ok.example/1" }] });
    assert.deepEqual(r, { ok: true, written: 2 });
    assert.equal(sheet.tabs.get("ONS Showcase")![2][1], 20261215);
    assert.equal(sheet.formats.has("ONS Showcase!3:2"), false, "a number is left as a number");
  });
});

describe("the sheet script: the Study cells of the OPS tab", () => {
  const OPS = ["Study", "Date of Post", "Study Space page", "Notes", "", "Facebook link", "X link", "Links updated"];
  const fresh = () => {
    const sheet = newFakeSheet();
    sheet.tabs.set("OPS Showcase", [OPS.slice(), ["Porto, Norte", 20261209, "Porto, Norte One Place Study"], ["", 20261216]]);
    sheet.tabs.set("ONS Showcase", [["ONS", "Date of Post", "Study", "Facebook link", "Links updated"], ["Reilly", 20261215]]);
    return { sheet, script: makeSheetScript(sheet) };
  };
  const put = (script: ReturnType<typeof makeSheetScript>, cells: unknown, tab = "OPS Showcase") => script.post({ secret: SCRIPT_SECRET, tab, action: "write", cells });
  const PAGE = "https://www.wikitree.com/wiki/Space:Fort_Randolph,_West_Virginia_One_Place_Study";

  it("fills Study and the Space page link when they are empty, with the page's name as the link's text", () => {
    const { script, sheet } = fresh();
    const r = put(script, [
      { row: 3, col: 0, value: "Fort Randolph, West Virginia" },
      { row: 3, col: 2, value: "Fort Randolph, West Virginia One Place Study", link: PAGE },
    ]);
    assert.deepEqual(r, { ok: true, written: 2 });
    const grid = sheet.tabs.get("OPS Showcase")!;
    assert.equal(grid[2][0], "Fort Randolph, West Virginia");
    assert.equal(grid[2][2], "Fort Randolph, West Virginia One Place Study");
    assert.equal(sheet.links.get("OPS Showcase!3:3"), PAGE);
    assert.equal(sheet.links.has("OPS Showcase!3:1"), false, "the name is plain text");
  });

  it("never changes a Study cell that already has something in it", () => {
    const { script, sheet } = fresh();
    const before = JSON.stringify([...sheet.tabs]);
    for (const cell of [{ row: 2, col: 0, value: "Other" }, { row: 2, col: 2, value: "Other page", link: PAGE }]) {
      const r = put(script, [cell]);
      assert.equal(r.ok, false);
      assert.match(r.message, /already has something/);
    }
    assert.equal(JSON.stringify([...sheet.tabs]), before);
  });

  it("allows a link only in the Study Space page cell, only to a WikiTree Space page, and only as text with a link", () => {
    const { script, sheet } = fresh();
    const before = JSON.stringify([...sheet.tabs]);
    for (const link of ["http://www.wikitree.com/wiki/Space:X", "https://evil.example/wiki/Space:X", "https://www.wikitree.com/wiki/Profile-1", "javascript:alert(1)", "https://www.wikitree.com/wiki/Space:X Y", "", 5, null]) {
      assert.equal(put(script, [{ row: 3, col: 2, value: "Page", link }]).ok, false, String(link));
    }
    assert.equal(put(script, [{ row: 3, col: 0, value: "Name", link: PAGE }]).ok, false, "not on the Study cell");
    assert.equal(put(script, [{ row: 3, col: 5, value: "https://ok.example/1", link: PAGE }]).ok, false, "not on a link column");
    assert.equal(put(script, [{ row: 3, col: 2, value: 5 }]).ok, false, "text only");
    assert.equal(put(script, [{ row: 3, col: 2, value: "=HYPERLINK(\"http://evil\")", link: PAGE }]).ok, false, "no formulas");
    assert.equal(JSON.stringify([...sheet.tabs]), before);
  });

  it("does not open those columns on any other tab", () => {
    const { script, sheet } = fresh();
    const before = JSON.stringify([...sheet.tabs]);
    const r = put(script, [{ row: 3, col: 2, value: "Anything" }], "ONS Showcase");
    assert.equal(r.ok, false);
    assert.match(r.message, /not one the script may write/);
    assert.equal(JSON.stringify([...sheet.tabs]), before);
  });
});

