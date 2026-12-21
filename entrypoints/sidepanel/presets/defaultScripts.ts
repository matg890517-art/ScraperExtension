import type { SavedScript, Script } from '../automation/types';

export const DEFAULT_UPLOADER_ID = 'default-darehop-insite-uploader';
export const DEFAULT_REVIEWER_ID = 'default-darehop-insite-reviewer';

export const DEFAULT_UPLOADER_SCRIPT: Script = [
  {
    "type": "log",
    "message": "DareHop In-Site Game Uploader: works in the dev.darehop.com tab you are logged into. Pick the production-upload-104 folder first.",
    "level": "info",
    "note": "No API calls and no password: FlowPilot only clicks and types on the page."
  },
  {
    "type": "forEach",
    "source": "$localFolders",
    "itemVar": "item",
    "indexVar": "index",
    "continueOnError": true,
    "note": "One pass per game subfolder. item.folderName, item.title, item.readmeText, item.coverFile, item.zipFile, item.shortDescription, item.description, item.controls, item.category, item.tags, item.orientation, item.ageRating, item.version",
    "steps": [
      {
        "type": "log",
        "message": "── [{{itemNumber}}/{{itemCount}}] {{item.folderName}}",
        "level": "info"
      },
      {
        "type": "if",
        "condition": {
          "var": "item.zipFile",
          "op": "notExists"
        },
        "then": [
          {
            "type": "log",
            "message": "Skipped {{item.folderName}}: no .zip build in this folder.",
            "level": "warn"
          },
        ],
        "else": [
          {
            "type": "navigate",
            "url": "/console/games/new",
            "note": "Open the New game page on the current DareHop site."
          },
          {
            "type": "waitFor",
            "text": "Game file",
            "timeout": 20000
          },
          {
            "type": "uploadFile",
            "fileVar": "item.zipFile",
            "accept": "zip",
            "note": "Attach the *-darehop.zip build to the hidden \"Game file\" input."
          },
          {
            "type": "waitFor",
            "text": "Version",
            "timeout": 10000,
            "optional": true
          },
          {
            "type": "type",
            "text": "Version",
            "value": "{{item.version}}",
            "optional": true
          },
          {
            "type": "type",
            "text": "Name",
            "value": "{{item.title}}"
          },
          {
            "type": "type",
            "text": "One line about it",
            "value": "{{item.shortDescription}}"
          },
          {
            "type": "select",
            "target": "Main category",
            "value": "{{item.category}}",
            "note": "Custom dropdown: opens it and clicks the matching option."
          },
          {
            "type": "select",
            "target": "Age rating",
            "value": "{{item.ageRating}}",
            "optional": true
          },
          {
            "type": "if",
            "condition": {
              "var": "item.coverFile",
              "op": "exists"
            },
            "then": [
              {
                "type": "uploadFile",
                "fileVar": "item.coverFile",
                "accept": "image",
                "optional": true,
                "note": "Attach cover.png if present."
              }
            ]
          },
          {
            "type": "click",
            "text": "Add the game and upload",
            "match": "exact"
          },
          {
            "type": "waitForSelector",
            "selector": "a[href*=\"tab=store\"]",
            "timeout": 180000,
            "note": "Wait until the build is uploaded and the game page opens."
          },
          {
            "type": "clickSelector",
            "selector": "a[href*=\"tab=store\"]",
            "note": "Open the Store page tab to fill the full metadata."
          },
          {
            "type": "waitFor",
            "text": "Save store page",
            "timeout": 20000
          },
          {
            "type": "type",
            "text": "Description",
            "value": "{{item.description}}",
            "optional": true
          },
          {
            "type": "type",
            "text": "Controls",
            "value": "{{item.controls}}",
            "optional": true
          },
          {
            "type": "type",
            "text": "Tags",
            "value": "{{item.tags}}",
            "optional": true
          },
          {
            "type": "click",
            "text": "{{item.orientation}}",
            "match": "exact",
            "optional": true,
            "note": "Orientation chips: Landscape / Portrait / Both."
          },
          {
            "type": "click",
            "text": "Save store page"
          },
          {
            "type": "wait",
            "ms": 1500
          },
          {
            "type": "clickSelector",
            "selector": "a[href^=\"/console/versions/\"]",
            "note": "Open the uploaded build to watch the automatic checks."
          },
          {
            "type": "waitFor",
            "text": "Submit for review",
            "timeout": 180000,
            "note": "Checks usually finish in seconds. Fails this game if checks fail."
          },
          {
            "type": "click",
            "text": "Submit for review",
            "match": "exact"
          },
          {
            "type": "waitForSelector",
            "selector": "dialog[open], [role=\"dialog\"]",
            "timeout": 10000,
            "optional": true
          },
          {
            "type": "clickSelector",
            "selector": "dialog[open] button.pri, [role=\"dialog\"] button.pri, dialog button.pri",
            "optional": true,
            "note": "Confirm in the \"Submit for review\" dialog."
          },
          {
            "type": "waitFor",
            "text": "reviewer",
            "timeout": 20000,
            "optional": true
          },
          {
            "type": "log",
            "message": "Submitted {{item.title}} for review.",
            "level": "success"
          }
        ]
      }
    ]
  },
  {
    "type": "navigate",
    "url": "/console/uploads",
    "optional": true
  },
  {
    "type": "wait",
    "ms": 1500
  },
  {
    "type": "extractAll",
    "selector": "table tbody tr[data-index]",
    "saveAs": "uploads",
    "note": "Collect the Uploads table (Build, Status, Uploaded, Next step) into Extracted Data.",
    "optional": true
  },
  {
    "type": "log",
    "message": "Uploader finished. See Extracted Data for the Uploads table.",
    "level": "success"
  }
];

export const DEFAULT_REVIEWER_SCRIPT: Script = [
  {
    "type": "log",
    "message": "DareHop In-Site Ops Reviewer: reads the DareHop games/uploads/review page currently open in this tab.",
    "level": "info"
  },
  {
    "type": "waitForSelector",
    "selector": "main, table, [role=\"table\"]",
    "timeout": 20000
  },
  {
    "type": "scroll",
    "to": "bottom",
    "times": 4,
    "delayMs": 700,
    "note": "Scroll to load lazy / virtualized rows."
  },
  {
    "type": "scroll",
    "to": "top"
  },
  {
    "type": "extractAll",
    "selector": "table tbody tr[data-index]",
    "saveAs": "rows",
    "note": "Table rows: columns are read by header (Build/Game, Status, Uploaded, Next step, ...). The row link is added as \"link\"."
  },
  {
    "type": "if",
    "condition": {
      "var": "rowsCount",
      "op": "eq",
      "value": "0"
    },
    "then": [
      {
        "type": "log",
        "message": "No table rows found; trying game/build links instead.",
        "level": "warn"
      },
      {
        "type": "extractAll",
        "selector": "main a[href*=\"/console/games/\"], main a[href*=\"/console/versions/\"], main a[href*=\"/review\"]",
        "fields": {
          "title": ":scope",
          "link": {
            "selector": ":scope",
            "attribute": "href"
          }
        },
        "columns": false,
        "saveAs": "rows"
      }
    ]
  },
  {
    "type": "log",
    "message": "Collected {{rowsCount}} rows. Open Extracted Data to filter and export JSON/CSV (Alt+E).",
    "level": "success"
  }
];

export function defaultScripts(): SavedScript[] {
  return [
    {
      id: DEFAULT_UPLOADER_ID,
      name: '#1 DareHop In-Site Game Uploader',
      description: 'Uploads each game folder through the DareHop pages in the logged-in tab.',
      kind: 'default-uploader',
      script: structuredClone(DEFAULT_UPLOADER_SCRIPT),
      updatedAt: 0,
    },
    {
      id: DEFAULT_REVIEWER_ID,
      name: '#2 DareHop In-Site Ops Reviewer',
      description: 'Reads the open DareHop list page and collects rows into Extracted Data.',
      kind: 'default-reviewer',
      script: structuredClone(DEFAULT_REVIEWER_SCRIPT),
      updatedAt: 0,
    },
  ];
}

export function defaultScriptFor(id: string): SavedScript | undefined {
  return defaultScripts().find((s) => s.id === id);
}
