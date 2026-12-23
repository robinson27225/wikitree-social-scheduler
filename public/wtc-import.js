// Importing a WikiTree Challenge: the Challenge Kit's file says which stages go out when and what fills the blanks, Azure's WTC_
// templates (each marked with its stage) give the wording, accounts, picture, and alt text. No browser code in here, so it can
// be tested on its own.
import { fillTemplate, leftoverPlaceholders, placeholdersOf } from "./template-text.js";

export const FILE_FORMAT = "wikitree-challenge-social";
/** Stands in for the Short's YouTube id until it is published. The server never posts, or hands to a platform, a post that still has it. */
export const YOUTUBE_PLACEHOLDER = "YOUTUBE-ID-HERE";
const VIDEO = /\.(mp4|mov|m4v|webm)$/i;
const QUEUED = new Set(["scheduled", "missed", "failed", "ready"]);

export const isVideoName = (name) => VIDEO.test(String(name));

/** The Challenge Kit's file, checked. Throws an Error with a plain-words message. */
export function parseImportFile(text) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error("That file is not a challenge file from the Challenge Kit (its Social posts tab makes one).");
  }
  if (!file || file.format !== FILE_FORMAT) throw new Error("That file is not a challenge file from the Challenge Kit (its Social posts tab makes one).");
  if (file.version !== 1) throw new Error("That challenge file is from a newer Challenge Kit than this screen understands.");
  if (typeof file.challenge !== "string" || !file.challenge.trim()) throw new Error("The challenge file has no challenge name.");
  if (!Array.isArray(file.posts) || file.posts.length === 0) throw new Error("The challenge file has no posts in it.");
  return file;
}

/** The optional social-images.json from the graphics pack: alt text by picture code. Anything unreadable is ignored. */
export function parseAltFile(text) {
  try {
    const raw = JSON.parse(text);
    const alt = raw && typeof raw.alt === "object" && raw.alt ? raw.alt : {};
    return Object.fromEntries(Object.entries(alt).filter(([, v]) => typeof v === "string" && v.trim()).map(([k, v]) => [k.trim().toLowerCase(), v.trim()]));
  } catch {
    return {};
  }
}

const baseOf = (name) => String(name).replace(/\.[^./\\]+$/, "").trim().toLowerCase();

/**
 * The chosen file for a picture code such as "KO": "KO.png" or "20270121 KO.png", but not "KO2.png" or "RG open.png" for "RG".
 * A video and a picture can share a name ("RG short.mp4" and "RG short.png"): the video is preferred, unless only a picture will do.
 */
export function findPicture(files, code, { pictureOnly = false } = {}) {
  const want = String(code).trim().toLowerCase();
  if (!want) return null;
  const hits = files.filter((f) => {
    if (pictureOnly && isVideoName(f.name)) return false;
    const b = baseOf(f.name);
    return b === want || b.endsWith(` ${want}`);
  });
  // Prefer a video, then the shortest name (the plainest match), whatever order the files were chosen in.
  return hits.sort((a, b) => Number(isVideoName(b.name)) - Number(isVideoName(a.name)) || a.name.length - b.name.length)[0] ?? null;
}

const lower = (obj) => Object.fromEntries(Object.entries(obj ?? {}).filter(([, v]) => typeof v === "string").map(([k, v]) => [k.trim().toLowerCase(), v]));

/**
 * One row per post in the file: what it will say, when, to which accounts, with which pictures, and what is wrong with it.
 * @param {{ file: object, templates: object[], accounts: object[], files: {name:string}[], alts?: Record<string,string>, existing?: object[], now?: number }} input
 */
export function buildPlan({ file, templates, accounts, files, alts = {}, existing = [], now = Date.now() }) {
  const shared = lower(file.values);
  const done = new Set(existing.filter((p) => p.wtc && p.wtc.challenge === file.challenge).map((p) => p.wtc.phase));
  const usable = accounts.filter((a) => !a.retired);
  return file.posts.map((post) => {
    const problems = [];
    const notes = [];
    const row = { stage: post.stage, label: post.label ?? post.stage, templateId: null, templateName: "", text: "", title: "", scheduledAt: post.at, accountIds: [], overrides: {}, picture: null, pictureAlt: "", altPicture: null, altPictureAlt: "", problems, notes, already: done.has(post.stage) };
    const matches = templates.filter((t) => t.active !== false && t.wtcStage === post.stage);
    if (matches.length === 0) {
      problems.push("No template is set for this stage. Open the template and choose its stage under 'For importing a challenge'.");
      return row;
    }
    if (matches.length > 1) problems.push(`More than one template is set for this stage (${matches.map((t) => t.name).join(", ")}). Only one can be.`);
    const tpl = matches[0];
    row.templateId = tpl.id;
    row.templateName = tpl.name;

    const values = { ...shared, ...lower(post.values) };
    // The Short is scheduled before it is published, so its YouTube id is a stand-in until then.
    if (!values.youtube && placeholdersOf(`${tpl.body}\n${tpl.title}`).some((p) => p.key === "youtube")) values.youtube = YOUTUBE_PLACEHOLDER;
    row.values = values;
    row.text = fillTemplate(tpl.body, values);
    row.title = fillTemplate(tpl.title ?? "", values);
    const blanks = [...new Set(leftoverPlaceholders(`${row.text}\n${row.title}`))];
    if (blanks.length) problems.push(`Still has ${blanks.join(", ")} to fill in. The Kit's file does not have it yet.`);

    const ms = Date.parse(row.scheduledAt);
    if (Number.isNaN(ms)) problems.push("It has no time.");
    else if (ms < now + 60_000) problems.push("That time has already passed.");

    row.accountIds = (tpl.accountIds ?? []).filter((id) => usable.some((a) => a.id === id));
    if (row.accountIds.length === 0) problems.push("The template has no accounts ticked under 'Usually posted to'.");

    // The picture: the file for the template's code, with alt text from the graphics pack if given, else from the template.
    const code = String(tpl.picFile ?? "").trim();
    if (code) {
      const hit = findPicture(files, code);
      if (!hit) problems.push(`The picture "${code}" is not among the files you chose.`);
      else {
        row.picture = hit;
        const video = isVideoName(hit.name);
        const alt = alts[code.toLowerCase()] || fillTemplate(tpl.picAlt ?? "", values);
        if (video) row.pictureAlt = "";
        else {
          row.pictureAlt = alt;
          if (!alt) notes.push(`No alt text for ${hit.name}. Add it to the template, or choose the pack's social-images.json too.`);
          if (leftoverPlaceholders(alt).length) problems.push(`The alt text still has ${leftoverPlaceholders(alt).join(", ")} to fill in.`);
        }
        if (video) {
          const altCode = String(tpl.altFile ?? "").trim();
          const altHit = altCode ? findPicture(files, altCode, { pictureOnly: true }) : null;
          if (altCode && !altHit) problems.push(`The picture "${altCode}" (for channels that cannot show a video) is not among the files you chose.`);
          if (!altCode) notes.push("No picture is set for channels that cannot show a video. Any of them in the template will be refused.");
          if (altHit) {
            row.altPicture = altHit;
            row.altPictureAlt = alts[altCode.toLowerCase()] || fillTemplate(tpl.altAlt ?? "", values);
            if (!row.altPictureAlt) notes.push(`No alt text for ${altHit.name}.`);
          }
          // Channels that cannot show a video: the picture instead, or no media at all (the same choices the post form makes).
          for (const id of row.accountIds) {
            const a = usable.find((x) => x.id === id);
            if (a && a.noVideo) {
              if (row.altPicture && !a.noImage) row.overrides[id] = { useAltImage: true };
              else if (!a.noText) row.overrides[id] = { noMedia: true };
            }
          }
        }
      }
    }
    if (row.already) notes.push("Already scheduled for this challenge. It is skipped.");
    return row;
  });
}

/** A video id from what Azure pastes: the 11-character id, or a watch, youtu.be, shorts, or live link. "" when it is neither. */
export function youtubeIdOf(input) {
  const s = String(input ?? "").trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s);
    const host = u.hostname.replace(/^www\./, "");
    let id = "";
    if (host === "youtu.be") id = u.pathname.split("/")[1] ?? "";
    else if (/(^|\.)youtube\.com$/.test(host)) id = u.searchParams.get("v") || (u.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]{11})/)?.[1] ?? "");
    return /^[\w-]{11}$/.test(id) ? id : "";
  } catch {
    return "";
  }
}

/**
 * The edits that swap `find` for `replace` in every post still waiting to go out (and in a channel's own text, if it has one).
 * A channel that has already posted is never touched. `challenge` (optional) limits it to one challenge's posts.
 * @returns {{ postId: number, label: string, post: {text?: string, title?: string} | null, targets: {id: number, label: string, text?: string, title?: string}[], count: number }[]}
 */
export function planReplace(posts, find, replace, challenge = "") {
  if (!find) return [];
  const swap = (s) => (typeof s === "string" && s.includes(find) ? s.split(find).join(replace) : null);
  const edits = [];
  for (const p of posts) {
    if (challenge && p.wtc?.challenge !== challenge) continue;
    const waiting = p.targets.filter((t) => QUEUED.has(t.status));
    if (waiting.length === 0) continue;
    const edit = { postId: p.id, label: p.wtc ? `${p.wtc.challenge}, ${p.wtc.phaseLabel}` : p.text.slice(0, 40), post: null, targets: [], count: 0 };
    const text = swap(p.text);
    const title = swap(p.title);
    if (text !== null || title !== null) {
      edit.post = {};
      if (text !== null) edit.post.text = text;
      if (title !== null) edit.post.title = title;
    }
    for (const t of waiting) {
      // Only a channel with text of its own needs its own edit; the others follow the post's text.
      const own = {};
      const tt = t.customText ? swap(t.text) : null;
      const ti = t.customTitle ? swap(t.title) : null;
      if (tt !== null) own.text = tt;
      if (ti !== null) own.title = ti;
      if (Object.keys(own).length) edit.targets.push({ id: t.id, label: t.accountLabel, ...own });
    }
    edit.count = (edit.post ? 1 : 0) + edit.targets.length;
    if (edit.count) edits.push(edit);
  }
  return edits;
}
