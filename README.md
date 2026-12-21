# FlowPilot

FlowPilot is a Chrome side-panel extension for deterministic browser automation. It runs scripts written in a small JSON automation language, with no AI in the loop, and ships two built-in presets for DareHop developer operations on `dev.darehop.com`.

## Features

- **Zero-AI automation engine**: scripts are plain JSON action lists that run step by step on the active tab or against HTTP APIs. Results are repeatable.
- **Two built-in DareHop presets**
  - **Default #1: DareHop Bulk Game Uploader** uploads game builds from a local folder to each studio account and submits them for review.
  - **Default #2: DareHop Ops Status Reviewer** audits studio accounts (read-only) and shows what is uploaded, in review, stuck, or missing.
- **Custom scripts**: create, duplicate, rename, delete, and import or export JSON scripts. They are saved in `chrome.storage.local`.
- **Run controls**: Run, Pause/Resume, and Stop. Pause and stop are checked between every step and every request.
- **Live telemetry**: a progress bar (`done / total`), an elapsed timer, a color-coded timestamped log, and a countdown banner while waiting out HTTP 429 rate limits.
- **Reports**: filterable result tables with one-click JSON and CSV export.
- **Hotkeys**: Chrome global commands plus in-panel keyboard shortcuts.

## Quick Start

### Load the built extension in Chrome

1. Unzip the FlowPilot build (`flowpilot-chrome-mv3.zip`) into a folder.
2. Open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and pick the unzipped folder (the one containing `manifest.json`).
5. Click the FlowPilot toolbar icon, or press `Ctrl+Shift+Y` (`⌘+Shift+Y` on Mac), to open the side panel.

If you had the older build loaded under a different extension ID, your saved custom scripts will not carry over, because Chrome storage is per extension ID.

### Build from source

Requires Node.js 20+.

```bash
npm install
npm run compile   # tsc --noEmit type check
npm run build     # wxt build -> .output/chrome-mv3
```

Then load `.output/chrome-mv3` as an unpacked extension as described above. For development with hot reload, run `npm run dev`.

## Default Preset #1: DareHop Bulk Game Uploader

Uploads every expected game for the selected studios to `https://dev.darehop.com/api`. The catalog covers 71 studios and 109 games. Five games are marked dropped and skipped by default, which leaves **104 active games**.

1. Open the side panel and select **#1 Uploader** (or press `Alt+1`).
2. On **Configure**, click **Pick Local Folder** and choose your `production-upload-104` directory. Each game lives in a subfolder named `<Game Title> 1.1.0` containing:
   - `README.md` (game metadata)
   - `cover.png`
   - `<slug>-1.1.0-darehop.zip` (the build)

   Subfolders are matched to catalog titles without regard to case or punctuation, and the version suffix is ignored. The panel shows how many subfolders it indexed.
3. Enter the **DareHop Studio Password**. It is kept only in memory by default (see [Security](#security)).
4. Choose a **Studio Range** with the start and end numbers, or use a quick range: **All 1–71**, **Part 1 (1–33)**, or **Part 2 (34–71)**.
5. Set the toggles (all on by default except Dry-Run):
   - **Upload cover.png**: uploads the cover image when the file is present.
   - **Full README metadata**: fills in description, controls, extra categories, tags, orientation, devices, and age rating from `README.md`. When off, only the title, short description, and main category are set.
   - **Skip already submitted**: skips a game that already exists with an `in_review`, approved, live, or staged version. If a game exists without a version, the uploader reuses it.
   - **Include 5 dropped/missing games**: uploads the dropped titles too.
   - **Dry-Run**: checks local folders, build zips, and README parsing without signing in or writing anything to DareHop. Use it first to catch missing folders.
6. Click **Run Uploader** (`Ctrl+Enter`). For each studio, the uploader:
   1. Signs in with `POST /api/auth/sign-in/email`.
   2. Lists existing games with `GET /api/dev/games?limit=100`.
   3. Creates the game with `POST /api/dev/games`, if needed.
   4. Uploads the cover with `POST /api/dev/games/{gameId}/cover`, if enabled.
   5. Uploads the build with `POST /api/dev/games/{gameId}/versions` (version `1.1.0`).
   6. Polls `GET /api/dev/versions/{versionId}` until the status is `ready`, or the version fails or times out after 3 minutes.
   7. Submits with `POST /api/dev/versions/{versionId}/submit` (`releaseMode: "staged"`).
7. Watch the **Results** tab. Each game shows `uploaded`, `skipped`, `failed`, or `dry_run`, along with elapsed time, a note, and a preview link when one is available. Filter by status or search by title, then export **JSON** or **CSV** (`Alt+E` exports JSON).

**Rate limits (HTTP 429):** sign-in is rate limited. When DareHop returns 429, FlowPilot waits for the `Retry-After` period, or about 30 seconds if none is given, and shows a live countdown in the log. It retries automatically, so a long pause during a run is normal. Use **Pause** or **Stop** at any time.

## Default Preset #2: DareHop Ops Status Reviewer

Checks studio accounts against the expected catalog without changing anything.

1. Select **#2 Ops Audit** (or press `Alt+2`).
2. Enter the studio password and choose the studio range (default **1–71**). Optionally include the dropped games.
3. Click **Run Audit**. For each studio, the reviewer signs in, lists games, and reads each game's details and latest version, including its automatic checks.
4. Open the **Dashboard** tab:
   - **KPIs**: Uploaded vs active games, In Review, Draft / Stuck (games with no build or still in draft), Missing Covers, Checks pass / warn / fail, and Studios OK / failed.
   - **Filters**: All, In Review, Missing, Draft / Stuck, No Cover, and Check Warn/Fail, plus a text search across studio, game, and status.
   - **Export**: **JSON** or **CSV** (`Alt+E` exports JSON).

## Custom Scripts & Automation DSL

Select **Custom** (or press `Alt+3`) to open the script editor. A script is a JSON array of action objects. The editor validates the JSON and the action schema as you type, and it has quick-insert chips for each action, a step list view, sample scripts, and JSON import and export. Strings can reference variables with `{{name}}` or `{{object.field}}`.

The original actions (`click`, `type`, `wait`, `waitFor`) still work unchanged. Typing uses React-safe native value setters and fires `input` and `change` events. Fields are matched by `<label>`, `aria-label`, `placeholder`, `name`, `id`, or CSS selector.

| Action | Fields | Description |
| --- | --- | --- |
| `click` | `text` | Click a button or link by its visible text. |
| `type` | `text`, `value` | Type into a field found by label, aria-label, placeholder, name, or selector. |
| `wait` | `ms` | Pause for a number of milliseconds. |
| `waitFor` | `text`, `timeout?` | Wait until the page contains the text (default timeout 10 s). |
| `navigate` | `url`, `waitUntil?`, `timeout?` | Navigate the active tab. |
| `clickSelector` | `selector` | Click the element matching a CSS selector. |
| `typeSelector` | `selector`, `value` | Type into the input matching a CSS selector. |
| `waitForSelector` | `selector`, `timeout?` | Wait until a CSS selector appears. |
| `select` | `target`, `value`, `by?` (`label` or `selector`) | Choose a `<select>` option by its text or value. |
| `uploadFile` | `selector`, `fileVar`, `fileName?`, `mimeType?` | Attach a `File` or `Blob` variable to an `<input type="file">`. |
| `httpRequest` / `api` | `method`, `url`, `headers?`, `body?`, `formData?`, `credentials?`, `retryOn429?`, `maxRetries?`, `saveAs?` | Send an authenticated `fetch` with a JSON body or multipart `FormData`. Retries HTTP 429 using `Retry-After` or a 30 s backoff. Stores the response in `saveAs` and the status in `saveAsStatus`. |
| `extract` | `selector`, `attribute?`, `saveAs` | Save an element's text, value, or attribute into a variable. |
| `setVar` | `name`, `value` | Set a variable. |
| `forEach` / `loop` | `itemsVar`, `itemVar?`, `indexVar?`, `steps` | Run `steps` for each item in an array variable. |
| `if` | `condition` (`var`, `op`: `exists`, `notExists`, `eq`, `neq`, `contains`, `value?`), `then`, `else?` | Run a branch based on a variable. |
| `log` | `message`, `level?` (`info`, `success`, `warn`, `error`) | Write a line to the live log. |

Example:

```json
[
  { "type": "navigate", "url": "https://dev.darehop.com" },
  { "type": "extract", "selector": "h1", "saveAs": "heading" },
  { "type": "log", "message": "Page H1: {{heading}}", "level": "info" },
  {
    "type": "httpRequest",
    "method": "GET",
    "url": "https://dev.darehop.com/api/dev/me",
    "credentials": "include",
    "retryOn429": true,
    "saveAs": "me"
  },
  {
    "type": "if",
    "condition": { "var": "meStatus", "op": "eq", "value": "200" },
    "then": [{ "type": "log", "message": "Signed in", "level": "success" }],
    "else": [{ "type": "log", "message": "Not signed in", "level": "warn" }]
  }
]
```

## Hotkeys

### Chrome global commands (work anywhere in Chrome)

| Shortcut | Action |
| --- | --- |
| `Ctrl+Shift+Y` (`⌘+Shift+Y` on Mac) | Open the FlowPilot side panel |
| `Alt+Shift+R` | Run the active preset or script |
| `Alt+Shift+P` | Pause or resume the current run |
| `Alt+Shift+S` | Stop the current run |

To change these, open `chrome://extensions/shortcuts`. The keyboard icon in the panel's top bar lists every shortcut and has a **Customize in Chrome** button that opens that page. Global run, pause, and stop commands reach the panel only while it is open.

### Side-panel shortcuts (while the panel is focused)

| Shortcut | Action |
| --- | --- |
| `Ctrl+Enter` / `⌘+Enter` | Run the active preset or script |
| `Alt+P` | Pause or resume |
| `Esc` or `Alt+S` | Stop the active run |
| `Alt+1` | Switch to Default #1 (Bulk Uploader) |
| `Alt+2` | Switch to Default #2 (Ops Reviewer) |
| `Alt+3` | Switch to the Custom Script Editor |
| `Alt+E` | Export the report or logs as JSON |

While you are typing in an input or textarea, plain-key shortcuts are ignored. `Ctrl/⌘+Enter` and `Esc` still work.

## Security

- No passwords or secrets are stored in the source code or the built extension.
- The DareHop studio password is entered at runtime and kept only in the panel's memory. It is discarded when the panel closes.
- If you turn on **Keep password in browser session storage**, the password is held in `chrome.storage.session` and cleared when the browser closes. It is never written to `chrome.storage.local`.
- Exported reports contain studio names, emails, game statuses, and notes, but never the password.
