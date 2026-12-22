# FlowPilot

FlowPilot is a Chrome side-panel extension for **pure in-site browser automation**. Every script is an editable JSON list of DOM actions (`click`, `type`, `select`, `uploadFile`, `extractAll`, ...) that runs on the **active Chrome tab**, using whatever account you are already logged into on that site.

There are **no direct API calls** (`fetch` / `POST /api/...`) and **no password prompts**. FlowPilot only clicks, types, selects, uploads, and reads what is on the page.

Both built-in default presets are ordinary JSON scripts on the same runner, so you can view, edit, run, pause, stop, duplicate, and export them exactly like your own custom scripts.

New to FlowPilot? Read the step-by-step [guide](guide.md). The same guide opens inside the extension from the book icon in the top bar.

## Features

- **One JSON DOM runner** for every script: the two default presets and all custom scripts.
- **Active-tab automation** through `chrome.scripting.executeScript`. Typing uses React-safe native value setters (`HTMLInputElement` / `HTMLTextAreaElement` prototype `value`) and fires `input` and `change` events.
- **Smart element matching** by exact or partial visible text, `<label>`, `aria-label`, `placeholder`, `name`, `id`, or CSS selector. `select` works with native `<select>` elements and custom `role="combobox"` dropdowns and chip groups.
- **Local folder support**: pick a folder with `showDirectoryPicker()`; `forEach` loops over its folders (`"source": "$localFolders"`) or its files (`"$localFiles"`), and `uploadFile` attaches any file from it to `<input type="file">` through `DataTransfer`. Large files are sent to the page in 4 MB parts.
- **Extracted Data** table filled by `extract` / `extractAll`, with one-click JSON and CSV export. Loop items that fail are listed there too.
- **Run controls**: Run, Pause/Resume, Stop, progress (`step X / Y`), and an elapsed timer. Pause and Stop are checked between steps and while waiting. The step total follows the real run: it counts every loop pass and leaves out branches that are not taken.
- **Visual step editor**: add, edit, reorder and delete steps in the Steps list without writing JSON.
- **Script manager**: New, Duplicate, Import JSON, Export JSON, Reset Default. Scripts are saved in `chrome.storage.local`.
- **Hotkeys**: Chrome global commands plus in-panel shortcuts.
- **Built-in guide**: [guide.md](guide.md) is bundled and shown in the side panel.

## Quick Start

### Load the built extension in Chrome

1. Unzip a packaged build into a folder. `npm run zip` creates one at `.output/flowpilot-<version>-chrome.zip`.
2. Open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and pick the unzipped folder (the one containing `manifest.json`).
5. Click the FlowPilot toolbar icon, or press `Ctrl+Shift+Y` (`⌘+Shift+Y` on Mac), to open the side panel.

### Build from source

Requires Node.js 20+.

```bash
npm install
npm run compile   # tsc --noEmit type check
npm run build     # wxt build -> .output/chrome-mv3
npm run zip       # packaged build -> .output/flowpilot-<version>-chrome.zip
```

Then load `.output/chrome-mv3` as an unpacked extension. For development with hot reload, run `npm run dev`.

## Using the side panel

- **Top bar**: the **FlowPilot** title, the run status, the **Guide** book button, and the **Hotkeys** keyboard button.
- **Script switcher**: `#1 DareHop In-Site Game Uploader`, `#2 DareHop In-Site Ops Reviewer`, and your custom scripts, with **New**, **Duplicate**, **Import JSON**, **Export JSON**, and **Reset Default** (restores an edited default preset) or **Delete** (custom scripts).
- **Local folder bar** (shown when the script uses `$localFolders` or `uploadFile`): **Pick Local Folder** and a count of the folders and files found.
- **Steps / JSON** tab: a visual step list where you click a step to edit its values, add steps (also inside `if` and loop blocks), move, duplicate and delete them, and which highlights the active step while running; plus a raw JSON editor with quick-insert action chips and live validation.
- **Extracted Data** tab: everything captured by `extract` / `extractAll`, with **JSON** and **CSV** export.
- **Logs** tab: a color-coded, timestamped step log with export.
- **Bottom controls**: **Run** (`Ctrl+Enter`), **Pause/Resume** (`Alt+P`), **Stop** (`Esc` / `Alt+S`), progress `step X / Y`, and the elapsed timer.

## Default Preset #1: DareHop In-Site Game Uploader

Uploads each game folder through the DareHop pages in the `dev.darehop.com` tab you are logged into.

1. In Chrome, open `https://dev.darehop.com` and make sure you are logged in. Keep that tab active.
2. In FlowPilot, select **#1 DareHop In-Site Game Uploader**.
3. Click **Pick Local Folder** and choose your `production-upload-104` folder. Each game is a subfolder named `<Game Title> 1.1.0` (optionally grouped under a studio folder) containing:
   - `README.md`: title, one-line description, description, controls, category, tags, orientation, age rating, version
   - `cover.png`
   - `<slug>-1.1.0-darehop.zip`: the build
4. Click **Run** (`Ctrl+Enter`). For each game folder that contains a `.zip` (folders without one are skipped with a warning), the script:
   1. `navigate` to `/console/games/new` and `waitFor` the **Game file** form.
   2. `uploadFile` the `*-darehop.zip` build.
   3. `type` **Version**, **Name**, and **One line about it** from the README.
   4. `select` **Main category** and **Age rating** (custom dropdowns).
   5. `uploadFile` `cover.png` when present.
   6. `click` **Add the game and upload**, then `waitForSelector` the **Store page** link.
   7. Open the Store page and `type` **Description**, **Controls**, and **Tags**, `click` the orientation chip, and `click` **Save store page**.
   8. Open the uploaded build, `waitFor` **Submit for review**, `click` it, and confirm in the dialog.
   9. `log` that the game was submitted.
5. At the end it opens `/console/uploads` and runs `extractAll` on the Uploads table, so the result appears in **Extracted Data**. A game that failed part-way keeps its own row there, with `result` set to `failed` and the reason in `detail`.

Every button label, field label, and selector is written in the JSON with a `note`, so if the DareHop UI changes you can edit the step in the **JSON** view in seconds. Use **Reset Default** to restore the original.

## Default Preset #2: DareHop In-Site Ops Reviewer

Reads whatever DareHop games, uploads, or review list page is open in the active tab. No login step, no password, no API calls.

1. Open the DareHop list page you want to review and keep that tab active.
2. Select **#2 DareHop In-Site Ops Reviewer** and click **Run**.
3. The script waits for the page content, scrolls to the bottom a few times to load lazy rows, scrolls back to the top, and runs `extractAll` on the table rows. Columns are read by their header (for example title/build, studio, version, status, checks badge, next step), and each row's link is added as `link`. If no table rows are found, it falls back to collecting game, build, and review links.
4. It logs the number of collected rows. Open **Extracted Data** and export **JSON** or **CSV** (`Alt+E` exports JSON).

## JSON Actions

A script is a JSON array of action objects. Any string can use `{{variable}}` or `{{object.field}}` placeholders. Any step can carry `"note"` (shown in the Steps list, since JSON has no comments) and `"optional": true` (a failure is logged as a warning and the run continues).

| Action | Fields | Description |
| --- | --- | --- |
| `click` | `text`, `match?` (`auto`, `exact`, `contains`), `index?`, `timeout?` | Click a button, link, or element by its visible text, label, or aria-label. |
| `clickSelector` | `selector`, `index?`, `timeout?` | Click the element matching a CSS selector. |
| `type` | `text`, `value`, `clear?`, `timeout?` | Type into a field found by label, aria-label, placeholder, name, or id. React-safe. |
| `typeSelector` | `selector`, `value`, `clear?`, `timeout?` | Type into the input or textarea matching a CSS selector. |
| `select` | `target?` or `selector?`, `value`, `timeout?` | Choose an option in a native `<select>`, a custom combobox dropdown, or a chip group. |
| `uploadFile` | `fileVar?` (e.g. `"item.file"`) or `file?` (a name, `*` and `?` are wildcards) + `folder?`, `selector?`, `accept?` (e.g. `pdf`, `zip`, `image`), `timeout?` | Attach a file from the picked local folder to an `<input type="file">`. |
| `navigate` | `url`, `timeout?` | Navigate the active tab. A path starting with `/` is resolved against the current site. |
| `wait` | `ms` | Pause for a number of milliseconds. |
| `waitFor` | `text`, `timeout?`, `hidden?` | Wait until the page contains the text (or no longer contains it with `hidden`). |
| `waitForSelector` | `selector`, `timeout?`, `hidden?` | Wait until a CSS selector appears (or disappears with `hidden`). |
| `extract` | `selector?` or `text?`, `attribute?`, `saveAs`, `label?` | Save one element's text, value, or attribute into a variable and the Extracted Data table. |
| `extractAll` | `selector`, `fields?`, `columns?`, `saveAs?`, `append?`, `limit?` | Extract structured rows from repeated elements (table rows, cards, links) into Extracted Data. Also sets `<saveAs>Count`. Running it again with the same `saveAs` replaces its earlier rows unless `append` is `true`. |
| `scroll` | `to?` (`top` or `bottom`), `selector?`, `y?`, `times?`, `delayMs?` | Scroll the page or an element, optionally repeated for lazy lists. |
| `pressKey` | `key`, `selector?` or `text?` | Send a key (for example `Enter`, `Escape`, `Tab`) to an element or the focused element. |
| `setVar` | `name`, `value` | Set a variable. |
| `forEach` / `loop` | `source?` (`"$localFolders"` or `"$localFiles"`), `items?` (inline array), `itemsVar?` (a variable holding a list), `itemVar?`, `indexVar?`, `steps`, `continueOnError?` | Run `steps` for each item. Inside the loop: `{{item}}`, `{{index}}`, `{{itemNumber}}`, `{{itemCount}}`. With `continueOnError`, a failed item is logged, added to Extracted Data as `failed`, and the loop moves on. |
| `if` | `condition` (`var`, `op`: `exists`, `notExists`, `eq`, `neq`, `contains`, `notContains`, `gt`, `lt`, `truthy`, `falsy`; `value?`), `then`, `else?` | Run a branch based on a variable. |
| `log` | `message`, `level?` (`info`, `success`, `warn`, `error`) | Write a line to the log. |

`httpRequest` / `api` actions are not supported: the validator rejects them so scripts stay purely in-site.

### Local folders: `$localFolders` and `$localFiles`

When you pick a folder, FlowPilot indexes the files in it and in the folders inside it (a folder that holds only folders is a group, so one more level is read). Any file type works.

A `forEach` with `"source": "$localFiles"` runs once per file and exposes:

- `{{item.name}}`, `{{item.extension}}`, `{{item.sizeKb}}`, `{{item.folderName}}`
- `item.file`: the file, for `"fileVar": "item.file"`

A `forEach` with `"source": "$localFolders"` runs once per folder and exposes:

- `{{item.folderName}}`, `{{item.fileCount}}`, `{{item.fileNames}}`, `item.files` (a list you can loop over with `itemsVar`)
- `{{item.readmeText}}`, `{{item.title}}` and `{{item.details.<name>}}`: every `- **Label:** value` line and `## Heading` section of the folder's `README.md`, keyed in camelCase (`Invoice no` is `item.details.invoiceNo`)
- For the DareHop preset: `item.zipFile`, `item.coverFile`, `{{item.zipName}}`, `{{item.coverName}}`, `{{item.shortDescription}}`, `{{item.description}}`, `{{item.controls}}`, `{{item.category}}`, `{{item.tags}}`, `{{item.orientation}}`, `{{item.ageRating}}`, `{{item.version}}`

`uploadFile` takes either `fileVar` or a `file` name. Inside a loop the name is looked up in the current item's folder; elsewhere every folder is searched unless `folder` is given. With several file inputs on the page, the one whose `accept` list fits the file is used; `accept` or `selector` overrides that.

`uploadFile` passes the file bytes into the page, builds a real `File`, puts it on the `<input type="file">` with `DataTransfer`, and fires `input` and `change`. The bytes travel in 4 MB parts that are joined in the page, so a file is not limited by the size of a single extension message. If the page reloads while the parts are being sent, the step fails instead of attaching an incomplete file.

Example, uploading every PDF in the picked folder:

```json
[
  { "type": "forEach", "source": "$localFiles", "continueOnError": true, "steps": [
    { "type": "if", "condition": { "var": "item.extension", "op": "eq", "value": "pdf" },
      "then": [
        { "type": "navigate", "url": "/documents/new" },
        { "type": "uploadFile", "fileVar": "item.file" },
        { "type": "type", "text": "Title", "value": "{{item.name}}" },
        { "type": "click", "text": "Save", "match": "exact" },
        { "type": "waitFor", "text": "Saved" }
      ] }
  ] },
  { "type": "extractAll", "selector": "table tbody tr", "saveAs": "rows" },
  { "type": "log", "message": "Collected {{rowsCount}} rows", "level": "success" }
]
```

The [guide](guide.md) has more examples, and lists the `README.md` lines the DareHop preset reads.

## Hotkeys

### Chrome global commands (work anywhere in Chrome)

| Shortcut | Action |
| --- | --- |
| `Ctrl+Shift+Y` (`⌘+Shift+Y` on Mac) | Open the FlowPilot side panel |
| `Alt+Shift+R` | Run the active preset or script. If the side panel is closed, it opens and the run starts once it has loaded. |
| `Alt+Shift+P` | Pause or resume the current run |
| `Alt+Shift+S` | Stop the current run |

To change these, open `chrome://extensions/shortcuts`. The keyboard icon in the top bar lists every shortcut.

### Side-panel shortcuts (while the panel is focused)

| Shortcut | Action |
| --- | --- |
| `Ctrl+Enter` / `⌘+Enter` | Run the active preset or script |
| `Alt+P` | Pause or resume |
| `Esc` or `Alt+S` | Stop the active run |
| `Alt+1` | Switch to Default #1 (In-Site Game Uploader) |
| `Alt+2` | Switch to Default #2 (In-Site Ops Reviewer) |
| `Alt+3` | Switch to the first custom script |
| `Alt+E` | Export extracted data as JSON, or the logs when there is no data |

## Permissions and privacy

- Permissions: `sidePanel`, `scripting`, `activeTab`, `tabs`, `storage`, plus host access to all sites (`<all_urls>`). FlowPilot is a general automation tool, so scripts can run on whichever site is open in the active tab and keep working after a `navigate`. It injects nothing into a page until you run a script.
- FlowPilot never asks for or stores passwords. It acts only on pages in the tab you already have open and logged into.
- Local folders are read only after you pick them, and only to supply files and README metadata to the running script.
