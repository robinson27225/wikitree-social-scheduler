import { all, getSetting, run, setSetting } from "./db.ts";

/**
 * The order of the account tick boxes (and every other list of accounts), matched on each account's name. Azure's order, set once:
 * a name that isn't found is skipped, and an account made later goes at the end.
 */
export const ACCOUNT_ORDER = [
  "WikiTree on BlueSky",
  "@wikitreers (Instagram)",
  "Page 1360133 (LinkedIn)",
  "WikiTree on Mastodon",
  "WikiTree on Reddit",
  "@wikitreers (Threads)",
  "WikiTree on Twitter",
  "WikiTree on YouTube", // posted by hand (the Community tab)
  "WikiTree (YouTube)", // the video, posted through YouTube's API
  "WikiTree on TikTok",
  "WikiTree (Facebook)",
  "WT Challenge on Twitter",
  "WikiTree's US Black Heritage Project (Facebook)",
  "WikiTree Day & Symposium (Facebook)",
];

/** Accounts with a place in the order first, in that order; any without one (made since) after them, oldest first. */
export const ACCOUNT_ORDER_SQL = "CASE WHEN sort_order = 0 THEN 1 ELSE 0 END, sort_order, id";

/** One time, on startup: puts the existing accounts in that order. Never again, so a later change is never undone. */
export function seedAccountOrder(): number {
  if (getSetting("account_order_seeded") === "true") return 0;
  setSetting("account_order_seeded", "true");
  const labels = new Set(all("SELECT label FROM accounts").map((a) => String(a.label)));
  let placed = 0;
  ACCOUNT_ORDER.forEach((label, i) => {
    if (!labels.has(label)) return;
    run("UPDATE accounts SET sort_order = ? WHERE label = ?", (i + 1) * 10, label);
    placed++;
  });
  return placed;
}
