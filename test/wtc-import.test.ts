import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, describe, it } from "node:test";
import { buildPlan, findPicture, parseAltFile, parseImportFile, planReplace, youtubeIdOf, YOUTUBE_PLACEHOLDER } from "../public/wtc-import.js";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wtc-import-test-"));
process.env.SOCIAL_SCHEDULER_DATA = dir;
const { get, run, MEDIA_DIR } = await import("../src/db.ts");
const { createTemplate, getTemplate, listTemplates, hasYoutubePlaceholder, YOUTUBE_PLACEHOLDER: serverPlaceholder, WTC_STAGE_KEYS, updateTemplate } = await import("../src/templates.ts");
const { WTC_PHASES } = await import("../src/wtc.ts");
const { placeTarget, publishTarget } = await import("../src/scheduler.ts");
after(() => fs.rmSync(dir, { recursive: true, force: true }));

const future = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
const AT = [future(5), future(30)];
const file = (over: Record<string, unknown> = {}) => ({
  format: "wikitree-challenge-social",
  version: 1,
  challenge: "WTC 2027 01",
  values: { week: "1", guest: "Mark Burdack", dates: "21-28 Jan", date: "21 Jan" },
  posts: [
    { stage: "open", label: "Registration Open", at: AT[0], values: { g2g: "111" } },
    { stage: "kickoff", label: "Kick-Off", at: AT[1], values: {} },
  ],
  ...over,
});
const templates = [
  { id: 1, name: "WTC_Short", active: true, wtcStage: "open", picFile: "RG short", altFile: "RG short", picAlt: "", altAlt: "A photo of {{guest}}.", accountIds: [1, 2, 3], body: "Open {{week}} {{dates}} {{guest}}\nhttps://www.youtube.com/watch?v={{youtube}}\nhttps://www.wikitree.com/g2g/{{G2G}}", title: "Open {{week}}" },
  { id: 2, name: "WTC_KO", active: true, wtcStage: "kickoff", picFile: "KO", altFile: "", picAlt: "Kick-off for {{guest}}", altAlt: "", accountIds: [1], body: "Kick-off {{week}} for {{guest}}\nhttps://www.wikitree.com/g2g/{{G2G}}", title: "" },
];
const accounts = [
  { id: 1, label: "Mastodon", noVideo: null, noImage: null, noText: null },
  { id: 2, label: "Instagram feed", noVideo: "Instagram feed takes pictures", noImage: null, noText: "needs a picture" },
  { id: 3, label: "A text-only channel", noVideo: "no video", noImage: "no pictures", noText: null },
];
const files = [{ name: "RG short.png" }, { name: "RG short.mp4" }, { name: "G2G.png" }, { name: "KO.png" }];
const plan = (over: Record<string, unknown> = {}) => buildPlan({ file: file(), templates, accounts, files, ...over } as never);

describe("reading the Kit's file", () => {
  it("accepts the Kit's file and refuses anything else in plain words", () => {
    assert.equal(parseImportFile(JSON.stringify(file())).challenge, "WTC 2027 01");
    assert.throws(() => parseImportFile("not json"), /not a challenge file/);
    assert.throws(() => parseImportFile("{}"), /not a challenge file/);
    assert.throws(() => parseImportFile(JSON.stringify(file({ version: 2 }))), /newer/);
    assert.throws(() => parseImportFile(JSON.stringify(file({ posts: [] }))), /no posts/);
  });
  it("takes alt text from the pack's social-images.json when there is one, and ignores a broken one", () => {
    assert.deepEqual(parseAltFile(JSON.stringify({ alt: { KO: "Kick-off picture", bad: 3 } })), { ko: "Kick-off picture" });
    assert.deepEqual(parseAltFile("nonsense"), {});
  });
});

describe("matching a template's picture code to the files chosen", () => {
  it("matches the name exactly or after a prefix, and never a longer code that merely contains it", () => {
    const pack = [{ name: "RG open.png" }, { name: "RG.png" }, { name: "RG short.mp4" }, { name: "20270121 KO.png" }, { name: "HI g2g.png" }, { name: "G2G.png" }];
    assert.equal(findPicture(pack, "RG")?.name, "RG.png");
    assert.equal(findPicture(pack, "rg short")?.name, "RG short.mp4");
    assert.equal(findPicture(pack, "KO")?.name, "20270121 KO.png");
    assert.equal(findPicture(pack, "G2G")?.name, "G2G.png");
    assert.equal(findPicture(pack, "WC"), null);
    assert.equal(findPicture(pack, ""), null);
  });
});

describe("a video and a picture with the same name", () => {
  it("uses the video for the post and the picture as its stand-in, in either order, and never the video for both", () => {
    const pack = [{ name: "WTC 01 2027 RG short.mp4" }, { name: "WTC 01 2027 RG short.png" }];
    for (const chosen of [pack, [...pack].reverse()]) {
      const [open] = plan({ files: chosen });
      assert.equal(open.picture?.name, "WTC 01 2027 RG short.mp4");
      assert.equal(open.altPicture?.name, "WTC 01 2027 RG short.png");
      assert.deepEqual(open.problems, []);
    }
    const [noStill] = plan({ files: [pack[0]] });
    assert.equal(noStill.altPicture, null);
    assert.match(noStill.problems.join(" "), /"RG short" \(for channels that cannot show a video\) is not among/);
  });
});

describe("working out the rows", () => {
  it("fills the template from the file's values, uses the stand-in YouTube id, and keeps the Kit's time", () => {
    const [open] = plan();
    assert.equal(open.templateName, "WTC_Short");
    assert.equal(open.text, `Open 1 21-28 Jan Mark Burdack\nhttps://www.youtube.com/watch?v=${YOUTUBE_PLACEHOLDER}\nhttps://www.wikitree.com/g2g/111`);
    assert.equal(open.title, "Open 1");
    assert.deepEqual(open.problems, []);
    assert.equal(open.scheduledAt, file().posts[0].at);
  });

  it("a video goes with its stand-in picture, and channels that cannot show video use it or leave the media off", () => {
    const [open] = plan();
    assert.equal(open.picture?.name, "RG short.mp4");
    assert.equal(open.altPicture?.name, "RG short.png");
    assert.equal(open.altPictureAlt, "A photo of Mark Burdack.");
    assert.deepEqual(open.overrides, { 2: { useAltImage: true }, 3: { noMedia: true } });
  });

  it("an image carries its alt text: the pack's social-images.json first, then the template's", () => {
    const [, ko] = plan({ file: file({ posts: [{ stage: "open", at: future(5), values: { g2g: "1" } }, { stage: "kickoff", at: future(30), values: { g2g: "2" } }] }) });
    assert.equal(ko.picture?.name, "KO.png");
    assert.equal(ko.pictureAlt, "Kick-off for Mark Burdack");
    const [, ko2] = plan({ file: file({ posts: [{ stage: "open", at: future(5), values: { g2g: "1" } }, { stage: "kickoff", at: future(30), values: { g2g: "2" } }] }), alts: { ko: "From the pack" } });
    assert.equal(ko2.pictureAlt, "From the pack");
  });

  it("a blank the file does not fill is a problem, never a post with {{G2G}} in it", () => {
    const [, ko] = plan();
    assert.match(ko.problems.join(" "), /\{\{G2G\}\}/);
  });

  it("a missing picture, a missing template, a past time, and no accounts are each said in words", () => {
    const missing = plan({ files: [] })[0];
    assert.match(missing.problems.join(" "), /"RG short" is not among the files/);
    const none = buildPlan({ file: file(), templates: [], accounts, files } as never)[0];
    assert.match(none.problems.join(" "), /No template is set for this stage/);
    const past = buildPlan({ file: file({ posts: [{ stage: "open", at: "2020-01-01T00:00:00.000Z", values: { g2g: "1" } }] }), templates, accounts, files } as never)[0];
    assert.match(past.problems.join(" "), /already passed/);
    const noAccounts = buildPlan({ file: file(), templates: [{ ...templates[0], accountIds: [] }], accounts, files } as never)[0];
    assert.match(noAccounts.problems.join(" "), /no accounts ticked/);
  });

  it("a stage already scheduled for this challenge is skipped, so running the import twice cannot double-post", () => {
    const rows = plan({ existing: [{ wtc: { challenge: "WTC 2027 01", phase: "open" } }, { wtc: { challenge: "WTC 12", phase: "kickoff" } }] });
    assert.equal(rows[0].already, true);
    assert.equal(rows[1].already, false, "another challenge's kick-off does not count");
  });

  it("two templates for one stage is a problem", () => {
    const rows = buildPlan({ file: file(), templates: [...templates, { ...templates[1], id: 9, name: "WTC_KO2", wtcStage: "open" }], accounts, files } as never);
    assert.match(rows[0].problems.join(" "), /More than one template/);
  });
});

describe("the YouTube id", () => {
  it("is taken from an id or any of the usual links", () => {
    for (const s of ["dQw4w9WgXcQ", "https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL1", "https://youtu.be/dQw4w9WgXcQ?si=x", "https://www.youtube.com/shorts/dQw4w9WgXcQ", "https://youtube.com/live/dQw4w9WgXcQ"]) {
      assert.equal(youtubeIdOf(s), "dQw4w9WgXcQ", s);
    }
    for (const s of ["", "nope", "https://example.com/watch?v=dQw4w9WgXcQ", "https://www.youtube.com/watch?v=short"]) assert.equal(youtubeIdOf(s), "", s);
  });
  it("the stand-in is the same on the page and on the server", () => {
    assert.equal(YOUTUBE_PLACEHOLDER, serverPlaceholder);
  });
});

describe("replacing text in queued posts", () => {
  const post = (id: number, text: string, targets: object[], wtc: object | null = { challenge: "WTC 2027 01", phase: "open", phaseLabel: "Open" }) => ({ id, text, title: "", wtc, targets });
  const t = (id: number, status: string, over: object = {}) => ({ id, status, text: "", title: "", accountLabel: `ch${id}`, customText: false, customTitle: false, ...over });
  const q = [
    post(1, `watch ${YOUTUBE_PLACEHOLDER}`, [t(10, "scheduled"), t(11, "scheduled", { customText: true, text: `own ${YOUTUBE_PLACEHOLDER}` })]),
    post(2, `watch ${YOUTUBE_PLACEHOLDER}`, [t(20, "posted")]),
    post(3, "no stand-in here", [t(30, "scheduled")]),
    post(4, `watch ${YOUTUBE_PLACEHOLDER}`, [t(40, "scheduled")], { challenge: "WTC 12", phase: "open", phaseLabel: "Open" }),
  ];
  it("changes the post's text and a channel's own text, and never a post that has gone out or has none of it", () => {
    const edits = planReplace(q, YOUTUBE_PLACEHOLDER, "dQw4w9WgXcQ");
    assert.deepEqual(edits.map((e) => e.postId), [1, 4]);
    assert.deepEqual(edits[0].post, { text: "watch dQw4w9WgXcQ" });
    assert.deepEqual(edits[0].targets, [{ id: 11, label: "ch11", text: "own dQw4w9WgXcQ" }]);
  });
  it("can be limited to one challenge, and an empty find changes nothing", () => {
    assert.deepEqual(planReplace(q, YOUTUBE_PLACEHOLDER, "x", "WTC 2027 01").map((e) => e.postId), [1]);
    assert.deepEqual(planReplace(q, "", "x"), []);
  });
});

describe("the Scheduler's side", () => {
  it("the stage keys match the Challenge table's stages", () => {
    assert.deepEqual(WTC_STAGE_KEYS, WTC_PHASES.map((p) => p.key));
  });

  it("a template keeps its stage, picture names, and alt text, and refuses an unknown stage", () => {
    const t = createTemplate({ name: "WTC_Test", body: "x {{a}}", wtcStage: "kickoff", picFile: "KO", picAlt: "alt {{a}}", altFile: "G2G", altAlt: "other" });
    assert.deepEqual([t.wtcStage, t.picFile, t.picAlt, t.altFile, t.altAlt], ["kickoff", "KO", "alt {{a}}", "G2G", "other"]);
    assert.equal(updateTemplate(t.id, { picFile: "WC" }).wtcStage, "kickoff", "left out means kept");
    assert.throws(() => createTemplate({ name: "WTC_Bad", body: "x", wtcStage: "nonsense" }), /not a stage/);
    assert.equal(getTemplate(t.id)?.picFile, "WC");
  });

  it("a post with the stand-in YouTube id is never handed to a platform, and never posted from here", async () => {
    const now = new Date().toISOString();
    const account = Number(run("INSERT INTO accounts (kind, label, config, created_at) VALUES ('dryrun', 'Fake Mastodon', ?, ?)", JSON.stringify({ nativeSchedule: true }), now).lastInsertRowid);
    const mk = (text: string) => {
      const p = run("INSERT INTO posts (text, alt_text, media_file, source_path, scheduled_at, created_at) VALUES (?, '', '', '', ?, ?)", text, new Date(Date.now() + 3 * 3_600_000).toISOString(), now);
      return Number(run("INSERT INTO targets (post_id, account_id) VALUES (?, ?)", p.lastInsertRowid, account).lastInsertRowid);
    };
    const held = mk(`watch https://youtu.be/${serverPlaceholder}`);
    await placeTarget(held);
    assert.equal(get("SELECT mode FROM targets WHERE id = ?", held)!.mode, "local", "not handed to the platform");
    const normal = mk("watch https://youtu.be/dQw4w9WgXcQ");
    await placeTarget(normal);
    assert.equal(get("SELECT mode FROM targets WHERE id = ?", normal)!.mode, "remote", "a normal post still is");
    await publishTarget(held);
    const row = get("SELECT status, error FROM targets WHERE id = ?", held)!;
    assert.equal(row.status, "failed");
    assert.match(String(row.error), /stand-in YouTube id/);
    assert.equal(hasYoutubePlaceholder("a", null, `x ${serverPlaceholder}`), true);
    assert.equal(hasYoutubePlaceholder("a", null), false);
  });
});

describe("opening a database that has the older templates table", () => {
  it("adds the new columns and marks only the existing WTC_ templates, once, leaving anything already set alone", () => {
    const old = fs.mkdtempSync(path.join(os.tmpdir(), "wtc-migrate-"));
    try {
      const before = new DatabaseSync(path.join(old, "scheduler.db"));
      before.exec(`CREATE TABLE templates (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, body TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', rules TEXT NOT NULL DEFAULT '[]', account_ids TEXT NOT NULL DEFAULT '[]', active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`);
      const add = before.prepare("INSERT INTO templates (name, body, created_at, updated_at) VALUES (?, 'x', 'now', 'now')");
      for (const n of ["WTC_Short", "WTC_Open", "WTC_Reg", "WTC_KO", "WTC_WC", "WTC_HW", "WTC_WD", "WTC_WU", "WTC_Rvl", "WTC_HI", "Saturday Roundup"]) add.run(n);
      before.close();
      const script = `const { all } = await import("./src/db.ts"); console.log(JSON.stringify(all("SELECT name, wtc_stage, pic_file, alt_file FROM templates ORDER BY id")));`;
      const run1 = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script], { cwd: path.resolve(import.meta.dirname, ".."), env: { ...process.env, SOCIAL_SCHEDULER_DATA: old }, encoding: "utf8" });
      assert.equal(run1.status, 0, run1.stderr);
      const rows = JSON.parse(run1.stdout.trim().split("\n").at(-1)!) as { name: string; wtc_stage: string; pic_file: string; alt_file: string }[];
      const by = Object.fromEntries(rows.map((r) => [r.name, r]));
      assert.deepEqual([by.WTC_Short.wtc_stage, by.WTC_Short.pic_file, by.WTC_Short.alt_file], ["open", "RG short", "RG short"]);
      assert.deepEqual([by.WTC_Open.wtc_stage, by.WTC_Open.pic_file], ["week_out", "RG open"]);
      assert.deepEqual([by.WTC_Reg.wtc_stage, by.WTC_Reg.pic_file], ["two_days", "RG"]);
      assert.deepEqual([by.WTC_Rvl.wtc_stage, by.WTC_Rvl.pic_file], ["reveal", "RV"]);
      assert.deepEqual(rows.filter((r) => r.wtc_stage).map((r) => r.wtc_stage).sort(), [...WTC_STAGE_KEYS].sort(), "ten stages, each once");
      assert.equal(by["Saturday Roundup"].wtc_stage, "", "other templates are not touched");
      // Azure changes one and clears another, and the next start does not put them back.
      const mid = new DatabaseSync(path.join(old, "scheduler.db"));
      mid.prepare("UPDATE templates SET pic_file = 'KO2' WHERE name = 'WTC_KO'").run();
      mid.prepare("UPDATE templates SET wtc_stage = '' WHERE name = 'WTC_WC'").run();
      mid.close();
      const run2 = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script], { cwd: path.resolve(import.meta.dirname, ".."), env: { ...process.env, SOCIAL_SCHEDULER_DATA: old }, encoding: "utf8" });
      const again = JSON.parse(run2.stdout.trim().split("\n").at(-1)!) as { name: string; pic_file: string; wtc_stage: string }[];
      assert.equal(again.find((r) => r.name === "WTC_KO")!.pic_file, "KO2");
      assert.equal(again.find((r) => r.name === "WTC_WC")!.wtc_stage, "");
    } finally {
      fs.rmSync(old, { recursive: true, force: true });
    }
  });
});
