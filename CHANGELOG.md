# Changelog

The version is shown in the app's header, so you can tell which copy is live. Newest first.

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
