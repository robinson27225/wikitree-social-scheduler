# Changelog

The version is shown in the app's header, so you can tell which copy is live. Newest first.

## 1.5.7

**A clear message when SHEET_SCRIPT_URL leads to the wrong web app** (not yet deployed).

- The dialog said only "The sheet's web app said no." when the stored address answered like some other Apps Script (it answered "Please sign in with WikiTree again", which is a Team Tools reply). It now says the address answered but not like the sheet's script, quotes what it said, and tells you to copy the Web app URL from the sheet's own script (Extensions > Apps Script > Deploy > Manage deployments).

## 1.5.6

**Send links to the sheet now shows on a post that wasn't made from a template** (not yet deployed).

- A post typed in with "Text-only post" (or any post with no template) had no button, because the button needed a template linked to a sheet tab. It now shows. The dialog asks "Which tab of the sheet is it for?", starting from the tab for the day the post went out (Tuesday ONS, Wednesday OPS, Thursday PSH, Friday CSH). Nothing is read or written until a tab is chosen, and the preview still comes before Send.
- A post made from a template still uses the tab chosen for that template in Settings, and a template set to "not sent" still has no button.

## 1.5.5

**No more refusing a post for being too long, and the tick boxes are in your order** (not yet deployed).

- A post is never refused for length any more, on any channel, on Schedule, in the channel editor, or when importing a challenge. Places you post by hand (X, Reddit, TikTok, YouTube Community, the manual LinkedIn) have no counter at all, and their old "Character limit" setting is no longer used.
- The character counts stay for the channels the Scheduler posts to itself (Bluesky 300, Threads 500, and the others). A channel that is over shows in red, with a line underneath saying which one to trim. It is only a warning. A channel that is really too long will refuse the post itself when it goes out.
- Draft with Claude only keeps a draft short enough for those channels, not for the hand-posted ones.
- The tick boxes (and the account list in Settings) are now in this order: Bluesky, Instagram, LinkedIn, Mastodon, Reddit, Threads, Twitter (main), YouTube (by hand), YouTube (API), TikTok, Facebook (main), Twitter (WTC), Facebook (USBH), Facebook (WT Days). It is set once, the first time this version starts. An account added later goes at the end.

## 1.5.4

**Send links to the sheet also fills Study and Study Space page** (not yet deployed).

- On the **OPS Showcase** tab, Send now also fills the **Study** cell (the place's name, as typed into the template's blank) and the **Study Space page** cell (the page's name as a link to its Space page, like the ones typed in by hand), both taken from the post. They are shown in the preview first. They are only filled when the cell is empty: something already there is left as it is and the dialog says so. Pressing Send when the links are already in the sheet fills just these two, and does not change "Links updated".
- **The sheet's script must be updated once** (paste the new `docs/sheet-links-apps-script.gs` and deploy a New version; steps in HANDOVER.md). Until then the links are still written, and the dialog says the Study cells were skipped because the script is the older one. The script itself only allows those two cells on the OPS tab, only when empty, and only a link to a wikitree.com Space page.
- If a post's link ends "One Place Study" twice (a typo from typing the full page name into the template's `placeid` blank, which the template already adds), the sheet gets it once and the preview warns. The post itself cannot be changed from here.
- Fixed: after adding a row, the dialog's heading still said "No row for ..." in red while the table below showed the row. It now updates.
- "Check the sheet" also says whether the OPS tab has the two columns.

## 1.5.3

**The Short's still picture** (not yet deployed).

- Import a challenge: a video and a picture can now share a name. With "RG short" in both boxes of the `WTC_Short` template, RG short.mp4 is the video and RG short.png is the picture for channels that cannot show a video. Before, the same name could pick the video for both.
- An existing `WTC_Short` template still says G2G. Change it once: Templates, `WTC_Short`, "Picture for channels that cannot show a video", RG short.

## 1.5.2

**Links to the other team tools** (not yet deployed).

- A **Team Tools ↗** link at the top of every page, next to the tabs, opens the Team Tools page (https://apps.wikitree.com/apps/robinson27225/team-tools/) in a new tab.
- The Stats tab has a **Social Stats page ↗** button that opens the Social Stats app (https://wikitree-social-stats.streamlit.app/) in a new tab.
- Both are plain links. Nothing is sent to either page, and no WikiTree data or account is used.

## 1.5.1

**Character count in the template editor** (not yet deployed).

- Under the **Post text** box in Templates (new and edit), a count shows how long the text is, and updates as you type. For each channel ticked under "Usually posted to" it also shows that channel's own count against its limit (for example X 214/280), in red when over. Channels count the way each platform does (X counts a link as 23, Threads counts emoji as 4).
- Blanks count as their default text, an optional blank counts as nothing, and a blank with no default counts as its `{{marker}}`, so the number is a close guide, not the final length. Check the length when you use the template.

## 1.5.0

**Schedule a whole WikiTree Challenge in one go** (not yet deployed).

- New button **Import a challenge** in the Queue. Choose the file the Challenge Kit makes (its Social posts tab) and select all of the challenge pack's pictures at once (a `social-images.json` with alt text is optional). The Scheduler shows a table of the posts with the date and time, which pictures go with each, the channels, the finished text, and a check for each. Each time can be changed. Nothing is saved until you press Schedule, and every ticked post must pass the checks first (unfilled blanks, too long, a time in the past, no channels, a missing picture). A stage already scheduled for the challenge is left unticked, so importing twice cannot double up. A post the file cannot fill yet (for example the collaboration G2G number, which does not exist until later) is shown and unticked; import again once the Kit's file has it.
- The wording and the channels come from your `WTC_` templates; the Kit only supplies the values and the times. Each template now says which stage it is for and which picture codes it uses (new **For importing a challenge** box in the template form: stage, picture, and a second picture for channels that cannot show a video, with alt text). The ten `WTC_` templates were set up on first start of this version (Short = Open, Open = Week out, Reg = Two days, KO, WC, HW, WD, WU, Rvl, HI); anything you change afterwards is never put back.
- A video with a stand-in picture (the Short) puts the picture on the channels that cannot show video; channels that can show neither get text only.
- The Short is scheduled with the stand-in YouTube id `YOUTUBE-ID-HERE`. A post that still has it is never handed to Facebook, Mastodon or YouTube to hold, and never posts from here: it is marked failed with a plain message. 
- New button **Replace text in queued posts** in the Queue: swaps text in every post still waiting (a channel that has posted is never changed; a channel's own text is changed only if it has its own). Paste the Short's YouTube link and it is turned into the video id. It shows what would change before you press Replace, and can be limited to one challenge.
- Posting a post with `dryRun` only checks it and saves nothing (used by the import's check).
- Tested: the import logic (picture matching, stand-in id, alt text, the missing-picture and past-time messages, no double scheduling), the check saving nothing, the stand-in guard, the template fields, the one-time template setup on an older database, and a browser run with test accounts (import, then re-import, then replace). Not tested: real posting, real Facebook and Mastodon holding of posts about 45 days out, Instagram and Threads picture hosting.

## 1.4.0

**Send links to the sheet** (not yet deployed).

- New button **Send links to the sheet** on a posted showcase post in the Queue. It shows a preview (the tab and row it found, and each channel's link or "no link"), and writes only when you press **Send**.
- Writes the post's links into that day's row of the Social Media Post Schedule sheet, under the columns headed `Facebook link`, `X link`, `Mastodon link`, `Bluesky link`, `LinkedIn link`, `Instagram link`, `Threads link`, `TikTok link`, `Reddit link`, `YouTube link`, and sets `Links updated` (for example `2026-12-11 08:15 ET`). Columns are found by their headings in row 1, so they can be moved. Nothing else in the sheet is touched.
- The row is matched on the post's date in Eastern time, on the Cemetery Showcase, ONS Showcase, Project Showcase and OPS Showcase tabs (each tab writes its dates differently; all are understood). With no row for the date it says so and offers to add one at the bottom. It never uses a neighbouring row.
- A cell stays empty where a post did not go (no placeholder). An empty value never replaces a link already in the sheet, and a different existing link is replaced only if you tick **Replace it**. Sending twice changes nothing.
- WikiTree's own Facebook Page's link is used when a post also went to a project or event Page; a project Page's link is used when it is the only one.
- New **Settings > Sheet links** card (administrators): which tab each template sends to. One Name Tuesday, One Place Wednesday and Project Showcase are set up on first start; Cemetery Showcase is chosen once that template exists.
- The Scheduler talks to the sheet through a Google Apps Script web app inside it (code in `docs/sheet-links-apps-script.gs`), so it holds no Google key: only the Fly secrets `SHEET_SCRIPT_URL` and `SHEET_SCRIPT_SECRET` (setup in `docs/HANDOVER.md`). The script refuses any column except the link columns, any tab but the four showcase tabs, empty values, formula-looking text and a wrong secret, and writes all of a request's cells or none. Without the secrets the button explains what is missing; a wrong value never stops the app starting.
- Settings > Sheet links has **Check the sheet**, which reads each tab and checks its headings without writing.
- Tested by running the real script code over a sheet held in memory (never the real sheet): all four date styles, no matching row, missing and repeated headings, empty values never overwriting, differing links asking first, formula-looking text, hand-posted channels with no link, project versus main Facebook Page, adding a row, a wrong secret, a sign-in page instead of an answer, and every refusal the script makes.

## 1.3.4

- Wiki table subject cells for One Name Tuesday, Member Q&A and Saturday Roundup, and the Question of the Week and Connection Checkers row colors, now match the live Social Media Posts page (a one-time startup migration).

## 1.3.3

- Nightly backups keep the newest 7 instead of 14 (`BACKUP_KEEP` changes it).

## 1.3.2 and 1.3.1

- Wiki table row: a post that went only to a project or event Facebook Page (US Black Heritage) gets its link in the Facebook cell. Settings saves only choices that differ from the built-in ones.

## 1.3.0 and earlier

See the git history.
