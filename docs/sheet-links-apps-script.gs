/**
 * WikiTree Social Scheduler: "Send links to the sheet"
 *
 * Paste this whole file into the Social Media Post Schedule sheet's own script (Extensions > Apps Script), then deploy it as a
 * web app (see "Send links to the sheet" in docs/HANDOVER.md). It runs as the sheet's owner, so the Scheduler needs no Google
 * key: it only needs this web app's address and a secret code.
 *
 * What it will do, and nothing else:
 *   - read a whole tab (one of the four showcase tabs), for the preview;
 *   - write plain text into the "... link" columns and "Links updated", on a row the Scheduler names, and write the date of a
 *     new row if the date cell is empty;
 *   - on the OPS Showcase tab only, fill the "Study" and "Study Space page" cells when they are empty (the Space page as a
 *     clickable link to a wikitree.com Space page, like the ones typed in by hand).
 * It refuses an empty value, anything that starts with = + - or @ (so nothing can run as a formula), any other column, any other
 * tab, a link to anywhere but a WikiTree Space page, a cell that already has something in it (dates and those two), and a wrong
 * secret. It writes all of a request's cells or none.
 *
 * The secret code is NOT in this file. It is saved in the script's properties (Project Settings > Script properties, name
 * SECRET), so this file can be shared and kept in git.
 */

const TABS = {
  'Cemetery Showcase': 'Post date (Fri)',
  'ONS Showcase': 'Date of Post',
  'Project Showcase': 'Post Week',
  'OPS Showcase': 'Date of Post',
};

const LINK_HEADERS = [
  'Facebook link', 'X link', 'Mastodon link', 'Bluesky link', 'LinkedIn link',
  'Instagram link', 'Threads link', 'TikTok link', 'Reddit link', 'YouTube link', 'Links updated',
];

/** Columns the script may fill, but only when the cell is empty, and only on the tab named. */
const DETAIL_HEADERS = {
  'OPS Showcase': ['Study', 'Study Space page'],
};

/** The one detail column that is a link, and the only kind of address it may hold. */
const LINKED_HEADER = 'study space page';
const SPACE_LINK = /^https:\/\/www\.wikitree\.com\/wiki\/Space:[^\s"'<>]+$/;

const MAX_CELLS = 40;

/** Opening the web app's address in a browser only says it is alive. It shows no data. */
function doGet() {
  return reply_({ ok: true, message: 'The Social Scheduler sheet script is running.' });
}

function doPost(e) {
  try {
    const request = JSON.parse(e && e.postData && e.postData.contents ? e.postData.contents : '{}');
    const secret = PropertiesService.getScriptProperties().getProperty('SECRET');
    if (!secret || secret.length < 24 || !sameText_(String(request.secret || ''), secret)) {
      return reply_({ ok: false, error: 'bad_secret' });
    }
    const tab = String(request.tab || '');
    if (!Object.prototype.hasOwnProperty.call(TABS, tab)) {
      return reply_({ ok: false, error: 'no_tab', message: 'The script only works with these tabs: ' + Object.keys(TABS).join(', ') + '.' });
    }
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = spreadsheet.getSheetByName(tab);
    if (!sheet) {
      return reply_({ ok: false, error: 'no_tab', message: 'The sheet has no tab named "' + tab + '".' });
    }
    if (request.action === 'read') return read_(spreadsheet, sheet);
    if (request.action === 'write') return write_(sheet, tab, request.cells);
    return reply_({ ok: false, error: 'bad_request', message: 'Unknown action.' });
  } catch (err) {
    return reply_({ ok: false, error: 'script', message: String(err && err.message ? err.message : err).slice(0, 200) });
  }
}

/** Every row of the tab. A date comes back as the number yyyymmdd (in the sheet's own time zone), so no time zone can shift it. */
function read_(spreadsheet, sheet) {
  const zone = spreadsheet.getSpreadsheetTimeZone();
  const values = sheet.getDataRange().getValues().map(function (row) {
    return row.map(function (cell) {
      if (Object.prototype.toString.call(cell) === '[object Date]') {
        return Number(Utilities.formatDate(cell, zone, 'yyyyMMdd'));
      }
      return cell;
    });
  });
  return reply_({ ok: true, values: values });
}

function write_(sheet, tab, cells) {
  if (!Array.isArray(cells) || cells.length === 0 || cells.length > MAX_CELLS) {
    return reply_({ ok: false, error: 'bad_request', message: 'Between 1 and ' + MAX_CELLS + ' cells at a time.' });
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return reply_({ ok: false, error: 'busy' });
  try {
    const dateHeader = TABS[tab];
    const headers = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), 1)).getValues()[0].map(function (h) {
      return String(h).replace(/\s+/g, ' ').trim().replace(/:$/, '').toLowerCase();
    });
    const allowed = LINK_HEADERS.map(lower_);
    const seen = {};

    // Check every cell first, so a refusal writes nothing at all.
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      const problem = checkCell_(c, headers, allowed, lower_(dateHeader), (DETAIL_HEADERS[tab] || []).map(lower_), sheet, seen);
      if (problem) return reply_({ ok: false, error: 'bad_cell', message: 'Cell ' + (i + 1) + ': ' + problem });
    }

    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (c.row > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), c.row - sheet.getMaxRows());
      const range = sheet.getRange(c.row, c.col + 1);
      // Text stays text: no date, number or formula guessing on a link or a typed date.
      if (typeof c.value === 'string') range.setNumberFormat('@');
      if (c.link) {
        // The Space page cell: the page's name, as a link to that page (checked above).
        range.setRichTextValue(SpreadsheetApp.newRichTextValue().setText(c.value).setLinkUrl(c.link).build());
      } else {
        range.setValue(c.value);
      }
    }
    SpreadsheetApp.flush();
    return reply_({ ok: true, written: cells.length });
  } finally {
    lock.releaseLock();
  }
}

/** Why this cell may not be written, or '' when it may. */
function checkCell_(c, headers, allowed, dateHeaderLower, detailHeaders, sheet, seen) {
  if (!c || typeof c !== 'object') return 'not a cell.';
  if (!Number.isInteger(c.row) || c.row < 2 || c.row > 100000) return 'that row can\'t be written (the heading row is never touched).';
  if (!Number.isInteger(c.col) || c.col < 0 || c.col >= headers.length) return 'that column is outside the sheet\'s headings.';
  const header = headers[c.col];
  const isLink = allowed.indexOf(header) >= 0;
  const isDate = header === dateHeaderLower;
  const isDetail = detailHeaders.indexOf(header) >= 0;
  if (!isLink && !isDate && !isDetail) return 'the column headed "' + header + '" is not one the script may write.';
  const key = c.row + ':' + c.col;
  if (seen[key]) return 'the same cell twice.';
  seen[key] = true;
  const v = c.value;
  if (typeof v === 'string') {
    const text = v.trim();
    if (text === '') return 'an empty value is never written.';
    if (text.length > 2000) return 'too long.';
    if (/^[=+\-@\t\r]/.test(text)) return 'text that could run as a formula is refused.';
  } else if (typeof v === 'number') {
    if (!isFinite(v) || v <= 0) return 'not a usable number.';
    if (!isDate) return 'only the date column takes a number.';
    if (c.link !== undefined) return 'a link needs text to show.';
  } else {
    return 'a value must be text or a number.';
  }
  if (c.link !== undefined) {
    if (header !== LINKED_HEADER || !isDetail) return 'only the Study Space page cell may be a link.';
    if (typeof c.link !== 'string' || c.link.length > 500 || !SPACE_LINK.test(c.link)) return 'that link is not a WikiTree Space page.';
  }
  if (isDetail && typeof v !== 'string') return 'that cell takes text.';
  if ((isDate || isDetail) && sheet.getRange(c.row, c.col + 1).getValue() !== '') {
    return 'the ' + (isDate ? 'date' : '"' + header + '"') + ' cell already has something in it, so it is not changed.';
  }
  return '';
}

function lower_(text) {
  return String(text).replace(/\s+/g, ' ').trim().replace(/:$/, '').toLowerCase();
}

/** Compares two codes without stopping at the first difference. */
function sameText_(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function reply_(object) {
  return ContentService.createTextOutput(JSON.stringify(object)).setMimeType(ContentService.MimeType.JSON);
}
