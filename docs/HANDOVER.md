# Taking over the Social Scheduler

For WikiTree team members. The scheduler runs on a small always-on server (Fly.io), not on anyone's computer, so **most "taking over" is just getting access**. The second half covers the rarer cases: you're the person who now runs the server, or the server has to be rebuilt.

The team's wiki page (Docs:) has the same material with links to where things are kept. This file travels with the program.

- **The app:** <https://wikitree-social-scheduler.fly.dev>
- **Who can use it:** people an administrator has added, signing in with their `@wikitree.com` Google account.

## I just need to use it

1. Ask an administrator to add your `@wikitree.com` address in **Settings > Team**. (They should check you against the [WikiTree Team list](https://www.wikitree.com/wiki/Help:WikiTree_Team) first.)
2. Open the app and press **Sign in with Google**.
3. **Members** can add pictures and videos, schedule posts, edit them per channel, post now, and manage the Queue. **Administrators** can also connect accounts, change settings, and manage who has access.

That's all. There is nothing to install and no computer has to stay on.

## How posts go out

| Channel | Who sends it |
|---|---|
| Facebook (3 Pages), Mastodon | The platform itself holds the schedule |
| Instagram, Threads, Bluesky, LinkedIn | The server, at the scheduled time (it's always running) |
| X, Reddit, YouTube Community tab | **You**: at the scheduled time the post shows as "Ready" in the Queue with Copy text, Download image, Open the page and Mark as posted |

## Every day

- On the **Schedule** tab, **Coming up from your templates** lists the regular posts due in the next 7 days (Question of the Week, One Name Tuesday and so on). Click one, fill in the blanks, add a picture, choose the channels, and schedule. A tick means it is already scheduled. The wording and days are edited in the **Templates** tab.
- If a hand-posted channel (X, Reddit, TikTok, YouTube Community) was marked posted on the wrong post, use **Not posted after all** on that channel's row to put it back as a reminder, or **Edit link** to correct its link.
- For X, Reddit and the YouTube Community tab: if you **Prepare now** and then schedule the post on that site's own tool, press **I've scheduled it there** in the Queue. It stops asking for attention until its time, then asks you to check it went out and mark it posted.
- To record a post on the wiki's social media posts table: in the **Queue**, **Wiki table row** on a posted post (or **Wiki table rows (last 7 days)**) gives the whole row to paste (day, subject, a link per platform, and the YouTube and G2G cell). If it asks for a blank (an image name, a profile id), fill it in. Paste each hand-posted (X, Reddit) link when you mark it posted, or its cell stays empty.
- **Schedule a whole challenge:** in the **Queue**, press **Import a challenge**. Choose the file from the Challenge Kit's Social posts tab, then select all the challenge pack's pictures at once. Check the table (every time can be changed), then press **Schedule**. The wording and channels come from the `WTC_` templates (each template's **For importing a challenge** box says its stage and picture codes). The Short goes in with the stand-in YouTube id `YOUTUBE-ID-HERE` and will not post until you replace it: after publishing the Short on YouTube, press **Replace text in queued posts**, paste the link, and press Replace.
- **Send links to the sheet:** after a showcase post (One Name Tuesday, One Place Wednesday, Project Showcase, Cemetery Showcase) has gone out, press **Send links to the sheet** on it in the **Queue**. It first shows a preview: which tab and row of the Social Media Post Schedule sheet it found (matched on the post's date, Eastern time), and each channel's link or "no link". Press **Send** to write them. Only the `Facebook link`, `X link`, `Mastodon link`, `Bluesky link`, `LinkedIn link`, `Instagram link`, `Threads link`, `TikTok link`, `Reddit link`, `YouTube link` and `Links updated` columns are ever touched, found by their headings in row 1, so the columns can be moved. On the **OPS Showcase** tab it also fills the **Study** and **Study Space page** cells (the place's name, and its Space page as a link, both taken from the post), but only if they are empty; something typed in by hand is never changed. A cell stays empty where the post didn't go. A link already in the sheet is never blanked, and a different link is only replaced if you tick **Replace it**. If the sheet has no row for the date, it says so and offers to add one at the bottom (it never uses a neighbouring row). Paste a hand-posted (X, Reddit, TikTok) link when you mark it posted, or that cell stays empty. Nothing is ever written until you press Send. Setup is under "Send links to the sheet" below.
- **WikiTree Challenge posts:** when scheduling, tick **This is a WikiTree Challenge post**, name the challenge (for example WTC 12) and pick the stage (Open, Week out, Two days, Kick-Off, Chat, Halfway, Winding Down, Wrap-Up, Reveal, Highlights). It can also be set later with **Challenge post…** in the Queue. The Queue's **Challenge table** button gives the whole table for a challenge: channels down the side (Facebook, X, Mastodon, Bluesky, LinkedIn, Instagram, Threads, YouTube and Reddit), stages across, a link where a post went out and the usual blank link where one hasn't. Each row names only WikiTree's own account; a guest's or host's tag can be typed into a row there and is saved. Challenge posts don't appear in the everyday table's rows.
- **Several pictures in one post:** choose the first picture, then press **+ add** on the other pictures in the library (they show their order). Give each its own description. A post is one video or up to 20 pictures, not both. Each channel posts as many as it takes: Bluesky 4, Mastodon usually 4, Facebook 10, Instagram 10 (a carousel), Threads 20, LinkedIn 20. The compose screen says when a channel will post only the first few. Hand-posted channels (X, Reddit, TikTok) get a download button for every picture.
- **Posting any channel by hand:** tick **I'll post this one by hand** under a channel when scheduling, or press **Post by hand instead** on its row in the Queue. The app then sends nothing for that channel (and takes back a copy Facebook, Mastodon or YouTube was holding); at the post time it shows as Ready with Copy text, the download, Open the page and **Mark as posted**. **Let the app post it** hands it back.
- **A picture instead of the video on some channels:** choose the video, then press **+ picture** on a picture in the library. Under each channel that should use it (for example Facebook, while Instagram and YouTube get the video) tick **post the picture instead of the video**. It can also be switched per channel later with that channel's **Edit** in the Queue.
- **Changing a post after some channels have gone out:** **Edit text & time for the rest** changes the text and time only for the channels still waiting. What has already been posted is left as it was.
- Missed a channel when you scheduled a post? In the **Queue**, press **Add channels** on the post and tick the extra ones. They get the same text, picture and time. A channel that can't take a video (Bluesky) is added as text only.
- Weeks differ with what is on the WikiTree calendar: click the small x on an item in **Coming up** to skip it that week.
- The **Stats** tab shows how posts did (views, reach, engagements, link clicks and so on) by channel, by regular post and one by one. The app reads them by itself a day, a week and a month after each post; **Refresh numbers now** does it straight away, and **Export (month)** downloads the month before last (on 5 October, August) as a spreadsheet with one row per day per channel, and then asks an administrator whether to clear that month's numbers from the app. Do it early each month, once the file is saved somewhere safe; the posts themselves are never removed. Once a month, use **Import TikTok file** with the content download from TikTok Studio. If a channel is missing numbers, the tab says which permission to add (usually: press Connect again for that platform in Settings).
- Open the **Queue**. Anything under **Needs attention** is waiting for a person: a failed post, a missed post, a manual post ready to be done by hand, or a title still to add.
- For a plain-English digest, see the daily brief section in `for-claude-and-daily-brief.md`.
- If the team chat webhook is set up, failed posts and failed backups also post there.

## I'm now the person who runs the server

You need:
- **Fly.io access:** the app lives in the `wikitree` organization on Fly. Ask a current owner to invite you (Fly dashboard > Organizations). Install `flyctl` (`brew install flyctl`) and run `fly auth login`.
- **The team password manager:** it holds `DATA_KEY`, `BACKUP_PASSPHRASE`, `BRIEF_TOKEN` and the other logins. Never put these on the wiki, in chat or in email.
- **This package** (`npm run package` makes a zip with no secrets) if code ever needs to change. Deploying is `fly deploy -a wikitree-social-scheduler` from that folder.

The full setup and recovery steps are in `DEPLOY.md`: creating the app, the Google sign-in, secrets, backups and restores.

### Reconnecting a channel

Press **Test** next to each account in Settings. Green means it works. Red means its sign-in no longer works and only that account needs reconnecting.

| Channel | What you need | How |
|---|---|---|
| **Mastodon** (genealysis.social) | Login to the @wikitree account | Preferences > Development > New application (scopes `read:accounts`, `read:statuses`, `write:media`, `write:statuses`). Then Settings > Add by hand > Mastodon |
| **Bluesky** | Login to the account | Settings > Privacy and security > App passwords > Add (never the main password). Then Settings > Add by hand > Bluesky |
| **Facebook Pages, Instagram** | Admin on each Page, plus a role (Admin or Developer) on the team's Meta app | Settings > Connect platforms > Facebook and Instagram. The app now has a real `https` address, so **Connect** should work; add the redirect address shown there to the Meta app's settings first. The older route (a token from Meta's Graph API Explorer, see `SETUP.md`) still works as a fallback |
| **Threads** | The @wikitreers profile added as a Threads Tester, and its login | Settings > Connect platforms > Threads. As above, **Connect** should now work over `https`; Meta's token generator is the fallback |
| **LinkedIn** (the WikiTree Page) | Administrator of the Page, and the team's LinkedIn developer app (approved for the Community Management API) | Settings > Connect platforms > LinkedIn > **Connect**, **about every two months**: LinkedIn sign-ins last 60 days and can't renew themselves. Setup is in `SETUP.md` > LinkedIn |
| **YouTube** (videos) | A Google account that manages the WikiTreers channel (a `@wikitree.com` one) | Settings > Connect platforms > YouTube > **Connect**. The client and API setup are in `SETUP.md` > YouTube. Google may keep API uploads private until it audits the project |
| **TikTok** | Nothing to connect: it's a manual account (a "WikiTree on TikTok" account is already there; Settings > Add by hand > **TikTok (by hand)** re-creates it if removed) | Just be signed in to TikTok. At the post time the Queue has the text and video ready; you post it there and mark it posted, pasting the link |
| **X, Reddit, YouTube Community** | Nothing to connect: these are manual accounts | Just be signed in to those sites |
| **Image host** (Instagram and Threads pictures) | Access to the team's Cloudflare account | Settings > Image host: endpoint, bucket, public address, and an R2 API token. Press **Test** |
| **Claude drafting** (optional) | Your own Anthropic API key | Click **Claude: add API key** at the top of the page and paste it. Each person uses their own key, so nobody's drafts are billed to someone else. Posting works without it |

Tokens made from a person's own Facebook login can stop working if that person leaves the Page, changes their password or is removed from the Meta app. That is the usual reason a Test fails; the fix is to reconnect.

### Send links to the sheet (set up once)

The Scheduler writes to the sheet through a small Google Apps Script web app that lives inside the sheet and runs as you. The Scheduler holds no Google key, only the web app's address and a secret code. The script itself refuses anything except the link columns (and, on the OPS tab, the empty Study and Study Space page cells), so even a mistake in the Scheduler can't change the rest of the sheet. The script's code is in `docs/sheet-links-apps-script.gs`.

1. Open the Social Media Post Schedule sheet, then **Extensions > Apps Script**. Delete the starter code, paste in the whole of `docs/sheet-links-apps-script.gs`, and save.
2. **Deploy > New deployment**, type **Web app**. Set **Execute as: Me** and **Who has access: Anyone** (anyone with the address still needs the secret code, and the script only writes the link columns). Deploy, approve the permissions (Google warns about an unverified app because it is your own script), and copy the **Web app URL** (it ends `/exec`).
3. In your own terminal, set the address as a Fly secret (paste the URL in place of the placeholder):

   ```
   fly secrets set -a wikitree-social-scheduler SHEET_SCRIPT_URL="PASTE-THE-WEB-APP-URL-HERE"
   ```

4. Make the secret code without showing it. The terminal prints nothing, and that is correct:

   ```
   openssl rand -hex 32 | tr -d '\n' | pbcopy
   ```

   In the Apps Script editor open **Project Settings** (the gear), **Script properties**, **Add script property**: name `SECRET` (capitals), value: paste, then save.
5. Without copying anything else (anything copied replaces the code), send the same code to Fly, then clear the clipboard:

   ```
   fly secrets set -a wikitree-social-scheduler SHEET_SCRIPT_SECRET="$(pbpaste)"
   ```

   ```
   pbcopy < /dev/null
   ```

6. In **Settings > Sheet links** (administrators) wait for the restart, then press **Check the sheet**. It reads each tab, writes nothing, and says whether every heading is there. "Refused the secret code" means the two codes differ: repeat steps 4 and 5. Then choose which tab each template sends to. One Name Tuesday, One Place Wednesday and Project Showcase are set up already. When the Cemetery Showcase template exists, pick **Cemetery Showcase (CSH)** for it.

**Version 1.5.4 added Study and Study Space page, so the script in the sheet needs updating once:** open the sheet's Apps Script, replace everything with the current `docs/sheet-links-apps-script.gs`, save, then **Deploy > Manage deployments**, the pencil, **Version: New version**, **Deploy** (as below). Until then, Send still writes the links and says the Study cells were skipped because the script is the older one. Nothing is lost, and sending again after the update fills them.

Changing the script later: **Deploy > Manage deployments**, the pencil, **Version: New version**, **Deploy**. The address stays the same. A brand new deployment gives a new address, so then set `SHEET_SCRIPT_URL` again. To change the secret code, change the `SECRET` property and the Fly secret together. If the secret is ever exposed, change both. Messages in the dialog say plainly what is wrong (missing heading, the secret doesn't match, the web app isn't open to "Anyone", the tab is missing).

### Who can get in if the administrators are all away

`ADMIN_EMAILS` (a Fly secret) lists the people who are always administrators. Change it with `fly secrets set ADMIN_EMAILS="…" -a wikitree-social-scheduler`; on the restart those people become active administrators. Every address must be `@wikitree.com`.

## Backups

- **Automatic:** every night around 03:00 server time, the server makes an encrypted backup and uploads it to a private Cloudflare R2 bucket, keeping the newest 7 (a week of nightly backups). **Settings > Backups and disk** shows the last one and has a **Back up now** button.
- The passphrase (`BACKUP_PASSPHRASE`) is in the password manager. Without it a backup can't be opened.
- A backup carries the accounts and their sign-ins, posts and their state, settings, and the media of posts not yet sent. It does not carry unused library pictures or posted posts' media.
- **Restoring** onto a new or empty server is in `DEPLOY.md` ("Restoring a backup"). A server that already has accounts or posts ignores restore files, so a stray file can't overwrite live work.

## Rules that keep things safe

- **One server only.** The app must run as a single copy. Two copies would post the same things twice. (Fly is set up with exactly one machine and one disk.)
- **Never put passwords, tokens, backup files or the passphrase in the wiki, chat or email.** Use the password manager.
- **Don't share your sign-in.** Everyone uses their own Google account, and the activity log (Settings > Recent activity) records who did what.
- **Turn off access promptly.** When someone leaves the team, administrators press **Turn off** next to their name in Settings > Team. It takes effect at once.

## If something goes wrong

- **A failed post** shows the platform's own error in the Queue, with a **Retry** button. Nothing retries by itself, so nothing posts twice.
- **Can't sign in:** the error on the sign-in page says why. "Isn't on the approved list" means an administrator needs to add you.
- **The app is down:** `fly status -a wikitree-social-scheduler` and `fly logs -a wikitree-social-scheduler`. `fly apps restart wikitree-social-scheduler` is safe. Scheduled posts are saved on the server's disk.
- **Facebook and Mastodon posts** go out on their own even if the server is briefly down. Bluesky, Instagram and Threads posts that fell due during an outage are caught up when it returns, within the grace period in Settings; later ones show as Missed for a person to decide.
