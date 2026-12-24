// The built-in DareHop presets. They are ordinary scripts: every label and selector below is
// what the DareHop developer console shows, so when the console changes, the step to edit is here
// (or in the Steps list of the side panel).
//
// Console pages these presets drive (routes of the developer console):
//   /console                      the games list, with "Search your games"
//   /console/games/new            the New game form
//   /console/games/:id            a game, with the tabs Versions / Players / Details / Coins
//   /console/games/:id/upload     "Upload new version"
//   /console/versions/:vid        a version: automatic checks, then "Submit for review"
//   /console/uploads              every version, newest first
//
// Preset #4 works in the ops console instead:
//   /reviews                      every studio's builds, with a stage filter and a search
//   /reviews/:versionId           one build: the preview to play it, the conversation and the Review box

import type { Action, SavedScript, Script } from '../automation/types';

export const DEFAULT_UPLOADER_ID = 'default-darehop-new-game';
export const DEFAULT_UPDATER_ID = 'default-darehop-new-version';
export const DEFAULT_REVIEWER_ID = 'default-darehop-insite-reviewer';
export const DEFAULT_REVIEW_ID = 'default-darehop-build-review';

/**
 * Raise this whenever the steps of a built-in preset change. A stored copy the user never edited is
 * then replaced by the new steps; an edited copy is kept, and the side panel offers the update.
 */
export const PRESET_REVISION = 2;

/** The built-in presets in the order of their numbers (#1 to #4) and of the Alt+1..4 hotkeys. */
export const DEFAULT_ORDER = [DEFAULT_UPLOADER_ID, DEFAULT_UPDATER_ID, DEFAULT_REVIEWER_ID, DEFAULT_REVIEW_ID] as const;

const VERSION_PAGE = 'section[aria-label="This version"]';
const COIN_GAME = { var: 'item.details.coinPackages', op: 'contains', value: 'Turn Coins on' } as const;

const ITEM_HEADER: Action = {
  type: 'log',
  message: '── [{{itemNumber}}/{{itemCount}}] {{item.title}} {{item.version}} · developer account: {{item.details.developerFullName}}',
  level: 'info',
};

/**
 * The end of both uploaders, on the version page: wait for the automatic checks, then submit the
 * version for review. A Coin game is never submitted: its Coin packages have to be entered first.
 * @param update The game already has a live version, so the dialog asks how the update goes out.
 */
function checksAndSubmit(update: boolean): Action[] {
  const submit: Action[] = [
    { type: 'click', text: 'Submit for review', match: 'exact', note: 'The button on the version page. It opens a dialog.' },
    { type: 'waitForSelector', selector: 'dialog[open] button.btn.pri', timeout: 10000 },
  ];
  if (update) {
    submit.push({
      type: 'click',
      text: '{{rollout}}',
      match: 'contains',
      optional: true,
      timeout: 2000,
      note: 'How the update goes out. The dialog only asks when the game already has a live version.',
    });
  }
  submit.push(
    { type: 'clickSelector', selector: 'dialog[open] button.btn.pri', note: 'Confirm in the dialog.' },
    { type: 'waitFor', text: 'reviewer is looking at this version', timeout: 30000 },
    { type: 'log', message: 'Submitted {{item.title}} {{item.version}} for review.', level: 'success' },
  );
  return [
    {
      type: 'waitFor',
      text: 'Submit for review',
      timeout: 180000,
      note: 'The automatic checks take a few seconds. This fails when a check fails, or when another version of the game is still in review.',
    },
    {
      type: 'if',
      condition: { ...COIN_GAME },
      note: 'A Coin game: its README has Coin packages to enter.',
      then: [
        {
          type: 'log',
          message: '{{item.title}} {{item.version}}: uploaded and checked, NOT submitted. Turn Coins on in the Coins tab, add the packages from the README, then submit it.',
          level: 'warn',
        },
      ],
      else: [
        {
          type: 'if',
          condition: { var: 'submitForReview', op: 'eq', value: 'yes' },
          then: submit,
          else: [
            { type: 'log', message: '{{item.title}} {{item.version}}: uploaded and checked, not submitted (submitForReview is not "yes").', level: 'warn' },
          ],
        },
      ],
    },
  ];
}

/** The last steps of both uploaders: collect the Uploads list as a record of what happened. */
const UPLOADS_REPORT: Action[] = [
  { type: 'navigate', url: '/console/uploads', optional: true },
  { type: 'waitForSelector', selector: 'table tbody tr[data-index]', timeout: 15000, optional: true, note: 'The list arrives a moment after the page.' },
  {
    type: 'extractAll',
    selector: 'table tbody tr[data-index]',
    saveAs: 'uploads',
    optional: true,
    note: 'The Uploads list (game, version, status, uploaded, next step) goes into Extracted Data.',
  },
];

export const DEFAULT_UPLOADER_SCRIPT: Script = [
  {
    type: 'log',
    message: 'DareHop New Game Uploader: creates a NEW game for every folder. Use preset #2 for a game that is already on DareHop.',
    level: 'info',
    note: 'No API calls and no password: FlowPilot only clicks and types in the DareHop tab you are signed in to.',
  },
  {
    type: 'setVar',
    name: 'submitForReview',
    value: 'yes',
    note: 'Set to "no" to stop after the automatic checks and submit by hand. Coin games are never submitted.',
  },
  {
    type: 'forEach',
    source: '$localFolders',
    itemVar: 'item',
    indexVar: 'index',
    continueOnError: true,
    note: 'One pass per game folder (README.md, cover image, *-darehop.zip). Values come from the README: item.title, item.version, item.shortDescription, item.description, item.controls and item.details.*',
    steps: [
      ITEM_HEADER,
      {
        type: 'if',
        condition: { var: 'item.zipFile', op: 'notExists' },
        then: [{ type: 'log', message: 'Skipped {{item.folderName}}: no .zip build in this folder.', level: 'warn' }],
        else: [
          { type: 'navigate', url: '/console/games/new', note: 'The New game form.' },
          { type: 'waitFor', text: 'Game file', timeout: 20000 },
          { type: 'uploadFile', fileVar: 'item.zipFile', accept: 'zip', note: 'The build goes into the hidden "Game file" input.' },
          { type: 'waitForSelector', selector: 'input[placeholder="0.4.3"]', timeout: 10000, note: 'The Version field appears once a zip is chosen.' },
          { type: 'type', text: 'Version', value: '{{item.version}}' },
          { type: 'type', text: 'Title', value: '{{item.title}}' },
          { type: 'type', text: 'Short description', value: '{{item.shortDescription}}' },
          {
            type: 'select',
            target: 'Main category',
            value: '{{item.details.mainCategory}}',
            note: 'The README line "Main category", exactly as the console names it (for example "Board & Card").',
          },
          {
            type: 'if',
            condition: { var: 'item.coverFile', op: 'exists' },
            then: [{ type: 'uploadFile', fileVar: 'item.coverFile', accept: 'image', note: 'cover.png, into the Cover card.' }],
          },
          { type: 'click', text: 'Add the game and upload', match: 'exact' },
          {
            type: 'waitForSelector',
            selector: VERSION_PAGE,
            timeout: 300000,
            note: 'The game is created and the zip is sent. The version page opens when everything has arrived.',
          },
          {
            type: 'extract',
            selector: 'a[href^="/console/games/"]:not([href$="/upload"]):not([href$="/new"])',
            attribute: 'href',
            saveAs: 'gameUrl',
            label: '{{item.title}}',
            note: 'The link to the new game, from the breadcrumb. It is also kept in Extracted Data.',
          },
          { type: 'navigate', url: '{{gameUrl}}' },
          { type: 'clickSelector', selector: '#tab-store', timeout: 20000, note: 'The Details tab.' },
          { type: 'waitFor', text: 'Title and texts', timeout: 20000 },
          { type: 'type', text: 'Description', value: '{{item.description}}', optional: true },
          { type: 'type', text: 'Controls', value: '{{item.controls}}', optional: true },
          { type: 'type', text: 'Tags', value: '{{item.details.tags}}', optional: true, note: 'Up to 8, with commas between them.' },
          { type: 'select', target: 'Orientation', value: '{{item.details.orientation}}', optional: true, note: 'Chips: Landscape, Portrait, Both.' },
          { type: 'select', target: 'Age rating', value: '{{item.details.ageRating}}', optional: true },
          {
            type: 'if',
            condition: { var: 'item.details.devices', op: 'contains', value: 'Tablet' },
            note: 'A new game starts with Desktop and Mobile switched on.',
            then: [{ type: 'click', text: 'Tablet', match: 'exact', optional: true }],
          },
          { type: 'click', text: 'Save details', match: 'exact' },
          { type: 'waitFor', text: 'Details saved', timeout: 20000, note: 'Fails when the console refuses a field, for example more than 8 tags.' },
          { type: 'clickSelector', selector: '#tab-versions' },
          { type: 'clickSelector', selector: '#tab-panel a[href^="/console/versions/"]', note: 'Back to the uploaded version.' },
          ...checksAndSubmit(false),
        ],
      },
    ],
  },
  ...UPLOADS_REPORT,
  { type: 'log', message: 'New Game Uploader finished. Extracted Data has the Uploads list and any failed game.', level: 'success' },
];

export const DEFAULT_UPDATER_SCRIPT: Script = [
  {
    type: 'log',
    message: 'DareHop New Version Uploader: uploads each folder as a new version of the game with the same title. A game that is not in your games list fails and nothing is uploaded for it.',
    level: 'info',
    note: 'No API calls and no password: FlowPilot only clicks and types in the DareHop tab you are signed in to.',
  },
  {
    type: 'setVar',
    name: 'submitForReview',
    value: 'yes',
    note: 'Set to "no" to stop after the automatic checks and submit by hand. Coin games are never submitted.',
  },
  {
    type: 'setVar',
    name: 'rollout',
    value: '5% of players first',
    note: 'How an update goes out after the approval: "5% of players first" or "Everyone at once".',
  },
  {
    type: 'setVar',
    name: 'buildSummary',
    value: '',
    note: 'What the reviewer reads first, for every game in this run. A README section "## Build summary" is used instead when a game has one.',
  },
  {
    type: 'forEach',
    source: '$localFolders',
    itemVar: 'item',
    indexVar: 'index',
    continueOnError: true,
    note: 'One pass per game folder (README.md with the game name and version, *-darehop.zip).',
    steps: [
      ITEM_HEADER,
      {
        type: 'if',
        condition: { var: 'item.zipFile', op: 'notExists' },
        then: [{ type: 'log', message: 'Skipped {{item.folderName}}: no .zip build in this folder.', level: 'warn' }],
        else: [
          { type: 'navigate', url: '/console', note: 'Your games.' },
          { type: 'type', text: 'Search your games', value: '{{item.title}}', timeout: 20000 },
          {
            type: 'click',
            text: '{{item.title}}',
            match: 'exact',
            timeout: 15000,
            note: 'The game with exactly this title. It fails when the game is not in the list of the account you are signed in to.',
          },
          { type: 'waitForSelector', selector: 'section[aria-label="This game"] a[href$="/upload"]', timeout: 20000 },
          { type: 'clickSelector', selector: 'section[aria-label="This game"] a[href$="/upload"]', note: 'The "Upload new version" button of the game.' },
          { type: 'waitFor', text: 'Build summary', timeout: 20000 },
          { type: 'uploadFile', fileVar: 'item.zipFile', accept: 'zip' },
          { type: 'type', text: 'Version', value: '{{item.version}}', note: 'A version number that was uploaded before is refused, and the game fails here.' },
          {
            type: 'if',
            condition: { var: 'item.details.buildSummary', op: 'exists' },
            then: [{ type: 'type', text: 'Build summary', value: '{{item.details.buildSummary}}' }],
            else: [
              {
                type: 'if',
                condition: { var: 'buildSummary', op: 'exists' },
                then: [{ type: 'type', text: 'Build summary', value: '{{buildSummary}}' }],
              },
            ],
          },
          { type: 'click', text: 'Upload', match: 'exact' },
          { type: 'waitForSelector', selector: VERSION_PAGE, timeout: 300000, note: 'The zip is sent. The version page opens when everything has arrived.' },
          ...checksAndSubmit(true),
        ],
      },
    ],
  },
  ...UPLOADS_REPORT,
  { type: 'log', message: 'New Version Uploader finished. Extracted Data has the Uploads list and any failed game.', level: 'success' },
];

export const DEFAULT_REVIEWER_SCRIPT: Script = [
  {
    type: 'log',
    message: 'DareHop Ops Reviewer: reads the DareHop games/uploads/review page currently open in this tab.',
    level: 'info',
  },
  {
    type: 'waitForSelector',
    selector: 'main, table, [role="table"]',
    timeout: 20000,
  },
  {
    type: 'scroll',
    to: 'bottom',
    times: 4,
    delayMs: 700,
    note: 'Scroll to load lazy / virtualized rows.',
  },
  {
    type: 'scroll',
    to: 'top',
  },
  {
    type: 'extractAll',
    selector: 'table tbody tr[data-index]',
    saveAs: 'rows',
    note: 'Table rows: columns are read by header (Build/Game, Status, Uploaded, Next step, ...). The row link is added as "link".',
  },
  {
    type: 'if',
    condition: {
      var: 'rowsCount',
      op: 'eq',
      value: '0',
    },
    then: [
      {
        type: 'log',
        message: 'No table rows found; trying game/build links instead.',
        level: 'warn',
      },
      {
        type: 'extractAll',
        selector: 'main a[href*="/console/games/"], main a[href*="/console/versions/"], main a[href*="/review"]',
        fields: {
          title: ':scope',
          link: {
            selector: ':scope',
            attribute: 'href',
          },
        },
        columns: false,
        saveAs: 'rows',
      },
    ],
  },
  {
    type: 'log',
    message: 'Collected {{rowsCount}} rows. Open Extracted Data to filter and export JSON/CSV (Alt+E).',
    level: 'success',
  },
];

const WAITING_ROWS = 'table tbody tr[data-index], [role="list"] > [role="listitem"][data-index]';
const SEARCH_BUILDS: Action = { type: 'type', text: 'Search game, developer or reviewer', value: '{{search}}', timeout: 20000 };
/**
 * The review list has arrived: it shows rows, or its "nothing here" note. The page and its search
 * field appear before the builds do, so reading the list straight away would find it empty.
 */
const LIST_LOADED: Action = {
  type: 'waitForSelector',
  selector: WAITING_ROWS + ', .listcard .empty',
  timeout: 30000,
  note: 'Wait until the list has loaded: it shows builds, or says that there are none.',
};

/**
 * Preset #4, for the ops console. It never decides anything itself: for every build that waits for a
 * decision it stops at an "ask" step, and only the button the person presses there is carried out.
 */
export const DEFAULT_REVIEW_SCRIPT: Script = [
  {
    type: 'log',
    message: 'DareHop Build Review: opens the builds that wait for a decision in the ops console and asks you about each one. Nothing is approved or sent back without your click.',
    level: 'info',
    note: 'Run it in the ops console tab you are signed in to.',
  },
  {
    type: 'ask',
    question: 'Which build do you want to review?\nType a game or developer name. Leave it empty to go through every build that waits for a decision.',
    input: 'Game or developer',
    inputSaveAs: 'search',
    options: ['Find'],
  },
  { type: 'navigate', url: '/reviews?stage=submitted', note: 'Builds sent to review that no reviewer has yet, longest wait first.' },
  LIST_LOADED,
  SEARCH_BUILDS,
  { type: 'wait', ms: 800, note: 'The list follows the search a moment after typing stops.' },
  { type: 'extractAll', selector: WAITING_ROWS, saveAs: 'builds' },
  { type: 'navigate', url: '/reviews?stage=in_review', note: 'Builds a reviewer already has, longest wait first.' },
  LIST_LOADED,
  SEARCH_BUILDS,
  { type: 'wait', ms: 800 },
  { type: 'extractAll', selector: WAITING_ROWS, saveAs: 'builds', append: true },
  {
    type: 'if',
    condition: { var: 'buildsCount', op: 'eq', value: '0' },
    then: [{ type: 'log', message: 'No build that waits for a decision matches "{{search}}".', level: 'warn' }],
  },
  {
    type: 'forEach',
    itemsVar: 'builds',
    itemVar: 'build',
    continueOnError: true,
    note: 'One pass per waiting build. Press Stop to end the review early.',
    steps: [
      { type: 'navigate', url: '{{build.link}}' },
      { type: 'waitFor', text: 'Conversation on', timeout: 20000 },
      {
        type: 'waitFor',
        text: 'Press Review on the conversation',
        timeout: 10000,
        note: 'Only shown when you may decide on this build. It fails for a build you can read but not decide on.',
      },
      { type: 'extract', selector: 'header .h3', saveAs: 'buildName', label: 'Opened', note: 'The title in the top bar, for example "Review · Sky Hopper 1.1.0".' },
      {
        type: 'ask',
        question: '{{buildName}}\nPlay it in the preview on the page, then decide.',
        // The same order as the console's own Review box.
        options: ['Request changes', 'Approve and publish', 'Skip'],
        saveAs: 'decision',
        input: 'Message to the studio',
        inputSaveAs: 'message',
        requireInputFor: ['Request changes'],
        note: 'The run waits here for you. "Request changes" needs a message; for an approval it is optional.',
      },
      {
        type: 'if',
        condition: { var: 'decision', op: 'eq', value: 'Skip' },
        then: [{ type: 'log', message: 'Skipped: {{buildName}}', level: 'warn' }],
        else: [
          { type: 'click', text: 'Review', match: 'exact', note: 'The Review button above the conversation. It opens the Review box.' },
          { type: 'waitForSelector', selector: 'dialog[open] textarea', timeout: 10000 },
          { type: 'click', text: '{{decision}}', match: 'contains', note: 'The decision you chose, in the Review box.' },
          {
            type: 'if',
            condition: { var: 'message', op: 'exists' },
            then: [{ type: 'typeSelector', selector: 'dialog[open] textarea', value: '{{message}}' }],
          },
          { type: 'click', text: 'Submit review', match: 'exact' },
          { type: 'waitForSelector', selector: 'dialog[open]', hidden: true, timeout: 30000, note: 'The Review box closes when the decision is saved.' },
          { type: 'log', message: '{{decision}}: {{buildName}}', level: 'success' },
        ],
      },
    ],
  },
  { type: 'navigate', url: '/reviews', note: 'Back to the list.' },
  { type: 'log', message: 'Build Review finished.', level: 'success' },
];

export function defaultScripts(): SavedScript[] {
  return [
    {
      id: DEFAULT_UPLOADER_ID,
      name: '#1 DareHop New Game Uploader',
      description: 'Creates a new game from each game folder, fills its details and submits the build.',
      kind: 'default-uploader',
      script: structuredClone(DEFAULT_UPLOADER_SCRIPT),
      updatedAt: 0,
      revision: PRESET_REVISION,
      edited: false,
    },
    {
      id: DEFAULT_UPDATER_ID,
      name: '#2 DareHop New Version Uploader',
      description: 'Uploads each game folder as a new version of the game with the same title.',
      kind: 'default-updater',
      script: structuredClone(DEFAULT_UPDATER_SCRIPT),
      updatedAt: 0,
      revision: PRESET_REVISION,
      edited: false,
    },
    {
      id: DEFAULT_REVIEWER_ID,
      name: '#3 DareHop Ops Reviewer',
      description: 'Reads the open DareHop list page and collects rows into Extracted Data.',
      kind: 'default-reviewer',
      script: structuredClone(DEFAULT_REVIEWER_SCRIPT),
      updatedAt: 0,
      revision: PRESET_REVISION,
      edited: false,
    },
    {
      id: DEFAULT_REVIEW_ID,
      name: '#4 DareHop Build Review',
      description: 'Ops console: opens each build that waits for a decision, asks you, then approves it or requests changes.',
      kind: 'default-review',
      script: structuredClone(DEFAULT_REVIEW_SCRIPT),
      updatedAt: 0,
      revision: PRESET_REVISION,
      edited: false,
    },
  ];
}

export function defaultScriptFor(id: string): SavedScript | undefined {
  return defaultScripts().find((s) => s.id === id);
}
