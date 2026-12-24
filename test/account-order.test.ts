import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "account-order-test-"));
process.env.SOCIAL_SCHEDULER_DATA = dir;

const { all, run } = await import("../src/db.ts");
const { ACCOUNT_ORDER, ACCOUNT_ORDER_SQL, seedAccountOrder } = await import("../src/account-order.ts");

after(() => fs.rmSync(dir, { recursive: true, force: true }));

const add = (kind: string, label: string) =>
  run("INSERT INTO accounts (kind, label, config, created_at) VALUES (?, ?, '{}', ?)", kind, label, new Date().toISOString());
const ordered = () => all(`SELECT label FROM accounts WHERE retired = 0 ORDER BY ${ACCOUNT_ORDER_SQL}`).map((r) => String(r.label));

describe("the order of the account tick boxes", () => {
  it("puts the accounts in Azure's order, whatever order they were made in", () => {
    // Made in the order the live server has them (oldest first), with the retired LinkedIn reminder among them.
    for (const [kind, label] of [
      ["mastodon", "WikiTree on Mastodon"], ["bluesky", "WikiTree on BlueSky"],
      ["facebook", "WikiTree Day & Symposium (Facebook)"], ["facebook", "WikiTree's US Black Heritage Project (Facebook)"],
      ["facebook", "WikiTree (Facebook)"], ["instagram", "@wikitreers (Instagram)"], ["threads", "@wikitreers (Threads)"],
      ["manual", "WikiTree on Twitter"], ["manual", "WikiTree on Reddit"], ["manual", "WikiTree on YouTube"],
      ["manual", "WT Challenge on Twitter"], ["youtube", "WikiTree (YouTube)"], ["manual", "WikiTree on TikTok"],
      ["manual", "WikiTree on LinkedIn"], ["linkedin", "Page 1360133 (LinkedIn)"],
    ] as const) add(kind, label);
    run("UPDATE accounts SET retired = 1 WHERE label = 'WikiTree on LinkedIn'");

    assert.equal(seedAccountOrder(), ACCOUNT_ORDER.length);
    assert.deepEqual(ordered(), ACCOUNT_ORDER);
    assert.deepEqual(ordered().slice(0, 3), ["WikiTree on BlueSky", "@wikitreers (Instagram)", "Page 1360133 (LinkedIn)"]);
  });

  it("does it once, so a later change is never undone, and a new account goes last", () => {
    assert.equal(seedAccountOrder(), 0);
    add("manual", "A brand new place");
    assert.equal(ordered().at(-1), "A brand new place");
    assert.equal(ordered().length, ACCOUNT_ORDER.length + 1);
  });
});
