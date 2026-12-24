# FlowPilot Guide

FlowPilot runs a list of steps on the web page in your active Chrome tab: click this, type that, wait for this text, collect that table. The steps are plain JSON that you can read and edit. FlowPilot uses the account you are already signed in to on the page. It never asks for a password and never calls a site's API.

This guide is also available inside the extension: click the book icon in the top bar of the side panel.

## 1. Install and open

1. Build the extension with `npm install` and then `npm run build`, or unzip a packaged build.
2. Open `chrome://extensions` and turn on Developer mode.
3. Click Load unpacked and pick the folder that contains `manifest.json`. For a local build that is `.output/chrome-mv3`.
4. Click the FlowPilot toolbar icon, or press `Ctrl+Shift+Y`, to open the side panel.

## 2. The side panel

- **Top bar**: the run status, the Guide button (book icon) and the Keyboard shortcuts button.
- **Script switcher**: pick a script, or use New, Duplicate, Import JSON, Export JSON, and Reset Default or Delete.
- **Local folder bar**: appears only when the script reads files from your computer.
- **Steps / JSON tab**: the steps as a list you can edit, and the raw JSON editor.
- **Extracted Data tab**: everything the script collected, with JSON and CSV export.
- **Logs tab**: a timestamped line for each thing the script did.
- **Bottom bar**: Run, Pause or Resume, Stop, the step counter and the elapsed time.

## 3. Run your first script

1. Open any page that has a table and keep that tab active.
2. In the script switcher choose "Sample: Extract a Table".
3. Click Run, or press `Ctrl+Enter`.
4. Open the Extracted Data tab to see the rows, then export them as JSON or CSV.

FlowPilot always works on the tab that was active when you pressed Run. It cannot run on Chrome's own pages such as `chrome://extensions`, the new tab page or the Chrome Web Store.

## 4. Write your own script

Click New. You can build the script in the Steps list, in the JSON view, or switch between the two; they always show the same script.

**In the Steps list.**

- Click **Add step** and choose an action. The new step opens with a form for its values.
- Click any step to open its form and change a value. Changes are saved as you type. Click the step again, or Done, to close it.
- Drag a step by the grip at its left edge to move it anywhere: to another place in its list, into a block, or out of one. A line shows where it will land, and the end of every list has a dashed drop area. Dropping on the lower half of a block's header puts the step first in that block. A block is dragged with everything inside it, and cannot be dropped into itself.
- The buttons under the form move the step up or down, **out of the block** it is in (it lands right after the block), or **into a block** right above or below it. With more than one place to go, a small menu asks which, for example "Into the IF below · ELSE".
- The other buttons duplicate the step, add a step right below it, or delete it. Deleting a block also deletes the steps inside it, so it asks for a second click.
- Every THEN, ELSE and DO lane has its own **Add step**. An `if` without an else has **Add an ELSE branch**.
- A step that is missing something is outlined in red with a `fix` tag, and its form says what is needed.

The list is locked while a script is running.

**In the JSON view.** A script is an array of steps, and each step is an object with a `type`:

```json
[
  { "type": "navigate", "url": "/login" },
  { "type": "waitFor", "text": "Sign in" },
  { "type": "type", "text": "Email", "value": "demo@example.com" },
  { "type": "click", "text": "Continue", "match": "exact" },
  { "type": "log", "message": "Done", "level": "success" }
]
```

The JSON view checks the script as you type and shows what is wrong. A few rarely used settings, such as the `columns` switch of `extractAll`, can only be set there. Two fields work on every step:

- `note`: a comment shown in the Steps list, because JSON has no comments.
- `optional`: when `true`, a failure of the step is logged as a warning and the run continues.

## 5. How FlowPilot finds elements

**By text.** `click` looks for a button, link, tab or similar control by its visible text, its `aria-label` or its title. `match` controls how strict that is:

- `exact`: the whole label must equal the text.
- `contains`: the label only has to include the text. The shortest match wins.
- `auto` (the default): tries `exact` first, then `contains`.

**By label.** `type` and `select` find a field by its `<label>`, `aria-label`, placeholder, `name` or `id`.

**By CSS selector.** `clickSelector`, `typeSelector` and `waitForSelector` take a selector such as `button.primary` or `a[href*="tab=store"]`. Use them when the text is ambiguous or changes.

If several elements match, `index` picks one, counting from 0. Text matching ignores upper and lower case and extra spaces. Hidden elements are skipped.

Each step keeps retrying until its `timeout` runs out, so you rarely need a fixed `wait`. The defaults are 8 seconds for clicking and typing, 10 seconds for `waitFor` and `waitForSelector`, and 30 seconds for `navigate`. Timeouts are in milliseconds.

## 6. Actions

| Action | What it does |
| --- | --- |
| `click` | Clicks a control found by text. Fields: `text`, `match`, `index`, `timeout`. |
| `clickSelector` | Clicks the element matching `selector`. Fields: `selector`, `index`, `timeout`. |
| `type` | Types `value` into the field labelled `text`. Replaces the content unless `clear` is `false`. |
| `typeSelector` | Types `value` into the field matching `selector`. |
| `select` | Picks `value` in the dropdown or chip group named by `target` or `selector`. |
| `uploadFile` | Attaches a file from the picked local folder to a file input. See section 8. |
| `navigate` | Opens `url` in the tab. A path starting with `/` stays on the current site. |
| `wait` | Pauses for `ms` milliseconds. |
| `waitFor` | Waits until the page shows `text`, or no longer shows it with `hidden`. |
| `waitForSelector` | Waits until `selector` appears, or disappears with `hidden`. |
| `scroll` | Scrolls `to` the `top` or `bottom`, by `y` pixels, or to `selector`. `times` repeats it. |
| `pressKey` | Sends `key`, for example `Enter` or `Escape`, to a field or the focused element. |
| `extract` | Saves one element's text or `attribute` into the variable `saveAs`. |
| `extractAll` | Collects a row for every element matching `selector`. See section 9. |
| `setVar` | Sets the variable `name` to `value`. |
| `forEach` | Runs `steps` once for each item. `loop` is the same action. |
| `if` | Runs `then` or `else` depending on `condition`. |
| `group` | A plain block: keeps `steps` together under a `name`. They run one after another. |
| `ask` | Stops and asks you in the side panel. See "Asking the person" in section 7. |
| `log` | Writes `message` to the log with a `level`. |

`httpRequest` and `api` steps are rejected on purpose, so a script can only do what you could do on the page yourself.

## 7. Variables, loops and conditions

Any text field can contain placeholders such as `{{name}}` or `{{item.title}}`. They are filled in when the step runs. `extract` and `setVar` create variables, and `extractAll` creates a list plus a count named after it, for example `rows` and `rowsCount`.

A `forEach` gets its items from one of three places:

- `"source": "$localFolders"` or `"$localFiles"`: the folders or the files in the folder you picked. See section 8.
- `"items": [...]`: a list written in the script.
- `"itemsVar": "rows"`: a list saved earlier.

Inside the loop you can use `{{item}}`, `{{index}}`, `{{itemNumber}}` and `{{itemCount}}`. Set `continueOnError` to `true` to carry on with the next item when one fails.

An `if` tests one variable:

```json
{ "type": "if",
  "condition": { "var": "rowsCount", "op": "gt", "value": 0 },
  "then": [{ "type": "log", "message": "Found {{rowsCount}} rows" }],
  "else": [{ "type": "log", "message": "Nothing found", "level": "warn" }] }
```

The operators are `exists`, `notExists`, `truthy`, `falsy`, `eq`, `neq`, `contains`, `notContains`, `gt` and `lt`. Text comparisons ignore upper and lower case. `gt` and `lt` compare numbers.

**Asking the person.** An `ask` step stops the run and shows a card above the Run button, with the status "Your turn". The run goes on when you press one of its buttons:

```json
{ "type": "ask",
  "question": "Does the page look right?",
  "options": ["Continue", "Skip"], "saveAs": "answer",
  "input": "Comment", "inputSaveAs": "comment",
  "requireInputFor": ["Skip"] }
```

`options` are the buttons, and `saveAs` gets the text of the one you pressed, so an `if` can act on it. `input` adds a text box whose content goes into `inputSaveAs`. A button listed in `requireInputFor` only works once something is typed. Stop ends the run while it waits.

A `group` is a plain block with no condition: it only keeps steps together under a name, such as "Fill the form". With `"optional": true`, a failure inside it skips the rest of the block and the run goes on after it.

In the Steps list a loop, an `if` and a `group` are drawn as blocks around their steps. A loop is a blue REPEAT block. An `if` is an amber IF block with a green THEN lane and, when there is an `else`, an orange ELSE lane. A `group` is a purple BLOCK. While a script runs, the step being done is highlighted, and so is every block around it.

## 8. Local folders and file uploads

A web page cannot read your disk, so FlowPilot asks you to pick a folder. Click Pick Local Folder and choose the folder that holds what you want to work with. Any kind of file works: documents, images, spreadsheets, archives.

A script can go through that folder in two ways:

- `"source": "$localFiles"`: one pass per file.
- `"source": "$localFolders"`: one pass per folder inside the picked folder. Use this when each folder is one record, for example a product with its photos and a text file of details.

**One pass per file.** Each item offers `{{item.name}}`, `{{item.extension}}` (lower case, without the dot), `{{item.sizeKb}}` and `{{item.folderName}}`, plus the file itself as `item.file`:

```json
{ "type": "forEach", "source": "$localFiles", "steps": [
  { "type": "if",
    "condition": { "var": "item.extension", "op": "eq", "value": "pdf" },
    "then": [
      { "type": "uploadFile", "fileVar": "item.file" },
      { "type": "click", "text": "Upload" },
      { "type": "waitFor", "text": "Upload complete" }
    ] }
] }
```

**One pass per folder.** Each item offers `{{item.folderName}}`, `{{item.fileCount}}` and `{{item.fileNames}}` (the names as one text, for `contains` conditions). Name the file you want with `file`. `*` and `?` are wildcards:

```json
{ "type": "uploadFile", "file": "*.pdf" }
```

Inside a loop FlowPilot looks in the current item's folder. Anywhere else it looks in every folder, unless you add `"folder": "January"`.

**Which folders count.** Every folder inside the picked folder that holds files is one item. A folder that holds only other folders is treated as a group, and the folders inside it become the items. Deeper levels are not read. If the picked folder has no folders with files, the picked folder itself is the one item. Files lying directly in the picked folder are always part of `$localFiles`. System files such as `.DS_Store` and `Thumbs.db` are skipped.

**Details from a README.md.** If a folder contains a `README.md`, FlowPilot reads it so a script can type its values into a form:

```markdown
- **Client:** Acme Ltd
- **Invoice no:** 2026-014

## Notes
Pay within 30 days.
```

Every `- **Label:** value` line and every `## Heading` section becomes `{{item.details.<name>}}`, with the name in camelCase: `{{item.details.client}}`, `{{item.details.invoiceNo}}`, `{{item.details.notes}}`. The whole text is in `{{item.readmeText}}`, and `{{item.title}}` is the README's `Title` line or, without one, the folder name.

**Choosing the file input.** When a page has several file inputs, FlowPilot picks the one whose accepted types fit the file. To decide yourself, add `accept` with a word from that input's list, such as `pdf`, `zip` or `image`, or give a `selector`.

Files larger than 4 MB are sent to the page in parts and joined there, so large files work; the log shows how many parts were sent.

The folder is only read after you pick it, and you have to pick it again each time you reopen the side panel.

## 9. Extracted Data

`extract` adds one row with a field name and its value. `extractAll` adds one row per matching element:

- For table rows, the columns are named after the table's header cells.
- The first link inside each row is added as `link`.
- `fields` lets you choose your own columns, each with a selector inside the row, an `attribute` or a table `column` name.
- `limit` stops after that many rows.

When an `extractAll` step runs again with the same `saveAs`, it replaces the rows it saved before. Add `"append": true` to keep them and add the new rows, for example when you collect one page per loop pass. Rows from other steps are never removed.

When a loop item fails and the loop has `continueOnError`, a row with `result` set to `failed` and the reason in `detail` is added, so you can see what needs another try.

Use the JSON and CSV buttons to export the table. `Alt+E` exports it as JSON, or exports the logs when the table is empty.

## 10. Running a script

- **Run** starts the selected script on the active tab.
- **Pause** holds the run between steps and during waits. **Resume** continues from the same place.
- **Stop** ends the run. Steps already done are not undone.

The counter shows steps done out of steps expected. The expected number grows when a loop finds out how many items it has, and shrinks when a branch or a failed item skips steps, so it may change during a run.

## 11. Hotkeys

These work anywhere in Chrome. You can change them at `chrome://extensions/shortcuts`.

| Shortcut | Action |
| --- | --- |
| `Ctrl+Shift+Y` | Open the side panel |
| `Alt+Shift+R` | Run the selected script. Opens the side panel first if it is closed. |
| `Alt+Shift+P` | Pause or resume |
| `Alt+Shift+S` | Stop |

These work while the side panel has focus:

| Shortcut | Action |
| --- | --- |
| `Ctrl+Enter` | Run the selected script |
| `Alt+P` | Pause or resume |
| `Esc` or `Alt+S` | Stop |
| `Alt+1` | Switch to preset #1, the New Game Uploader |
| `Alt+2` | Switch to preset #2, the New Version Uploader |
| `Alt+3` | Switch to preset #3, the Ops Reviewer |
| `Alt+4` | Switch to preset #4, the Build Review |
| `Alt+5` | Switch to the first custom script |
| `Alt+E` | Export extracted data, or logs, as JSON |

On a Mac use `⌘` in place of `Ctrl`.

## 12. The four DareHop presets

Presets #1 to #3 work in the DareHop developer console tab you are signed in to. A game belongs to one developer account, so sign in to that account first. Preset #4 works in the ops console.

**#1 DareHop New Game Uploader.** Creates a new game for every game folder. Use it only for a game that is not on DareHop yet: a second run makes a second copy. For each folder it:

1. Opens New game, attaches the zip, and fills Version, Title, Short description and Main category.
2. Attaches the cover and clicks "Add the game and upload".
3. Opens the Details tab and fills Description, Controls, Tags, Orientation and Age rating, then saves.
4. Opens the version, waits for the automatic checks and submits it for review.

**#2 DareHop New Version Uploader.** Uploads each folder as a new version of the game that already has the same title. For each folder it:

1. Searches your games and opens the one with exactly that title.
2. Opens "Upload new version", attaches the zip, and fills Version and Build summary.
3. Waits for the automatic checks and submits the version for review.

A game that is not in the list of the account you are signed in to fails, and nothing is uploaded for it. So does a version number that was uploaded before.

**#3 DareHop Ops Reviewer.** Open a DareHop games, uploads or review list and press Run. It scrolls to load every row and collects the table into Extracted Data.

**#4 DareHop Build Review.** For ops staff, in the ops console. It never decides anything itself: it brings each waiting build in front of you, and carries out only the button you press.

1. Asks which build you want. Type a game or developer name, or leave it empty for every build that waits for a decision.
2. Collects the matching builds from the Submitted and In review stages, longest wait first.
3. Opens the first one and waits. Play the build in the preview on the page.
4. In the side panel, write the message and press **Request changes**, **Approve and publish** or **Skip**.
5. Opens the Review box on the page, picks your decision, enters your message and submits it.
6. Goes on to the next build, and returns to the review list at the end.

Request changes needs a message; for an approval it is optional. Approving publishes the build right away, as it does in the console. Reject is left out on purpose: do that one by hand. A build you may read but not decide on is logged as failed and skipped. Press Stop to end the review early.

**Settings.** The uploaders start with a few `setVar` steps. Click one in the Steps list to change its value:

- `submitForReview`: `yes` submits after the checks. `no` stops there, so you can look first and submit by hand.
- `rollout` (preset #2): how an update goes out after the approval, `5% of players first` or `Everyone at once`.
- `buildSummary` (preset #2): what the reviewer reads first, for every game in the run.

**Coin games are never submitted.** When a game's README has Coin packages to enter, the uploaders stop after the checks and say so in the log. Turn Coins on in the game's Coins tab, add the packages, then submit it.

**What each game folder holds.** A `README.md`, a cover image named `cover.png`, `cover.jpg` or `cover.webp`, and a `.zip` build. With several `.zip` files, the one with `darehop` in its name is used. The uploaders read these parts of the README:

```markdown
- **Game name:** Sky Hopper
- **One line about it:** Hop between clouds and dodge the birds.
- **Main category:** Arcade
- **Tags:** jump, casual, endless
- **Orientation:** Portrait
- **Devices:** Desktop, Mobile, Tablet
- **Age rating:** Everyone
- **Version:** 1.1.0

### Description
A longer description. It can run over several lines.

### Controls
Tap or press Space to hop.

## Coin packages
Turn Coins on in the game's Coins tab, then add these packages.
```

- `Main category` has to be written as the console names it, for example `Board & Card`.
- A game counts as a Coin game when its `Coin packages` section contains "Turn Coins on".
- A `## Build summary` section, when a README has one, is used in place of the `buildSummary` setting.

**What the uploaders leave to you.** Coin packages, More categories and Languages are not filled in. Of the devices, only Tablet is added to the Desktop and Mobile a new game starts with.

**When a game fails.** The log names the step and Extracted Data gets a `failed` row, then the run goes on with the next folder. In preset #1, a failure before "Add the game and upload" means nothing was created. After it, the game exists on DareHop: finish it by hand, because another run would create a second copy.

All four are ordinary scripts. If DareHop renames a button or field, click that step and change it. Reset Default brings the original back.

**When a preset is improved.** A new version of the extension can bring better steps for a preset. A preset you never changed gets them by itself. One you changed keeps your steps and shows "This preset has newer built-in steps" with an **Update** button; Update replaces your copy, so note your own changes first.

## 13. Troubleshooting

- **"Could not find clickable element"**: check the exact text on the page, try `"match": "contains"`, or switch to `clickSelector`.
- **A step runs before the page is ready**: put a `waitFor` or `waitForSelector` before it, or raise its `timeout`.
- **Typing has no effect**: target the field with `typeSelector`, and check the field is not inside an iframe. FlowPilot works in the top page only.
- **"This script uses the local folder"**: click Pick Local Folder. The folder has to be picked again after the side panel is reopened.
- **A dropdown does not change**: use `select` with `target` set to the dropdown's label, and `value` set to the option text as shown.
- **Nothing happens on Run**: the active tab may be a Chrome page, where extensions cannot run. Switch to a normal web page.
- **"File not found for uploadFile"**: check the name against the folder's files, or use a wildcard such as `*.pdf`. Outside a loop, add `folder`.
- **One item failed in a loop**: look for its `failed` row in Extracted Data, fix the cause and run again with only that folder. For the DareHop uploaders, read section 12 first.
- **A preset is named "(old console)"**: it was written for an earlier DareHop console and was kept so your edits are not lost. Use the numbered presets; delete the old one when you no longer need it.
