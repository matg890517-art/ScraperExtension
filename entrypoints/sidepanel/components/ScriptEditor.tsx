import { useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, Chip, ListItemText, Menu, MenuItem, Stack, TextField, Typography } from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import { validateScript } from '../automation/engine';
import { ADDABLE_STEPS, STEP_HELP, STEP_SNIPPETS, blockWord, lanesOf, listIsInside, pathKey, type ActionType, type StepPath } from '../automation/stepForms';
import type { Action, SavedScript } from '../automation/types';
import ScriptStepItem, { StepDropEnd } from './ScriptStepItem';
import { StepEditingContext, type MoveTarget, type StepEditing } from './stepEditing';

interface Props {
  script: SavedScript;
  onChangeScript: (script: Action[]) => void;
  activeAction: Action | null;
  disabled: boolean;
}

type AddTarget = { anchor: HTMLElement; listPath: StepPath; index: number };

/** The list of steps at `listPath` inside `root`. A missing "else" list is created on request. */
function listAt(root: Action[], listPath: StepPath, create = false): Action[] {
  let cur: unknown = root;
  for (const part of listPath) {
    const holder = cur as Record<string | number, unknown>;
    if (holder[part] === undefined && create) holder[part] = [];
    cur = holder[part];
  }
  return cur as Action[];
}

/** The step at `path`, or undefined when the path leads nowhere. */
function stepAt(root: Action[], path: StepPath): Action | undefined {
  try {
    return listAt(root, path.slice(0, -1))?.[Number(path[path.length - 1])];
  } catch {
    return undefined;
  }
}

/** Where `target` is inside `list`, searching every block. */
function findPath(list: Action[], target: Action, base: StepPath = []): StepPath | null {
  for (let i = 0; i < list.length; i++) {
    const step = list[i];
    if (!step) continue;
    if (step === target) return [...base, i];
    for (const lane of lanesOf(step)) {
      const found = findPath(lane.steps, target, [...base, i, lane.key]);
      if (found) return found;
    }
  }
  return null;
}

/** Turn the validator's messages ("script[1].steps[0] (select): requires ...") into a map by step key. */
function errorsByStep(messages: string[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const message of messages) {
    const where = message.match(/^script((?:\[\d+\]|\.[A-Za-z]+)*)/);
    if (!where?.[1]) continue;
    const key = where[1].replace(/\[(\d+)\]/g, '.$1').replace(/^\./, '');
    const text = message.slice(where[0].length).replace(/^\s*(\([^)]*\))?:?\s*/, '');
    map.set(key, [...(map.get(key) ?? []), text.charAt(0).toUpperCase() + text.slice(1)]);
  }
  return map;
}

export default function ScriptEditor({ script, onChangeScript, activeAction, disabled }: Props) {
  const [view, setView] = useState<'steps' | 'json'>('steps');
  const [raw, setRaw] = useState(() => JSON.stringify(script.script, null, 2));
  const [errors, setErrors] = useState<string[]>([]);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [addTarget, setAddTarget] = useState<AddTarget | null>(null);
  /** The step being dragged in the Steps list. */
  const [dragPath, setDragPath] = useState<StepPath | null>(null);

  useEffect(() => {
    setRaw(JSON.stringify(script.script, null, 2));
    setErrors([]);
    setOpenKey(null);
    setAddTarget(null);
    setDragPath(null);
  }, [script.id]);

  // Keep the JSON view in sync when steps change elsewhere (the Steps list, reset).
  useEffect(() => {
    if (view === 'steps') setRaw(JSON.stringify(script.script, null, 2));
  }, [script.script, view]);

  const onJson = (text: string) => {
    setRaw(text);
    try {
      const parsed = JSON.parse(text);
      const check = validateScript(parsed);
      if (check.valid && check.script) {
        setErrors([]);
        onChangeScript(check.script);
      } else {
        setErrors(check.errors);
      }
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Invalid JSON']);
    }
  };

  const steps = script.script;
  const stepErrors = useMemo(() => errorsByStep(validateScript(steps).errors), [steps]);

  const editing = useMemo<StepEditing>(() => {
    const apply = (mutate: (draft: Action[]) => void) => {
      const draft = structuredClone(steps);
      mutate(draft);
      onChangeScript(draft);
    };
    const api: StepEditing = {
      openKey,
      errorsByKey: stepErrors,
      toggle: (path) => setOpenKey((cur) => (cur === pathKey(path) ? null : pathKey(path))),
      change: (path, next) =>
        apply((draft) => {
          listAt(draft, path.slice(0, -1))[Number(path[path.length - 1])] = next;
        }),
      move: (path, direction) => {
        const listPath = path.slice(0, -1);
        const from = Number(path[path.length - 1]);
        const to = from + direction;
        if (to < 0 || to >= listAt(steps, listPath).length) return;
        apply((draft) => {
          const list = listAt(draft, listPath);
          const [step] = list.splice(from, 1);
          if (step) list.splice(to, 0, step);
        });
        setOpenKey(pathKey([...listPath, to]));
      },
      duplicate: (path) => {
        const listPath = path.slice(0, -1);
        const index = Number(path[path.length - 1]);
        apply((draft) => {
          const list = listAt(draft, listPath);
          const step = list[index];
          if (step) list.splice(index + 1, 0, structuredClone(step));
        });
        setOpenKey(pathKey([...listPath, index + 1]));
      },
      remove: (path) => {
        const listPath = path.slice(0, -1);
        apply((draft) => {
          const list = listAt(draft, listPath);
          list.splice(Number(path[path.length - 1]), 1);
          // An "else" with nothing left in it goes away with its last step.
          if (list.length === 0 && listPath[listPath.length - 1] === 'else') {
            const owner = listAt(draft, listPath.slice(0, -2))[Number(listPath[listPath.length - 2])];
            if (owner?.type === 'if') delete owner.else;
          }
        });
        setOpenKey(null);
      },
      add: (listPath, index, anchor) => setAddTarget({ anchor, listPath, index }),

      moveTo: (path, listPath, index) => {
        // A block cannot be put into itself.
        if (listIsInside(listPath, path)) return;
        const draft = structuredClone(steps);
        const source = listAt(draft, path.slice(0, -1));
        const from = Number(path[path.length - 1]);
        const moving = source?.[from];
        if (!moving) return;
        // Everything is looked up before anything moves, so that no index shifts under us.
        const owner = path.length >= 3 ? stepAt(draft, path.slice(0, -2)) : undefined;
        const wasOpen = openKey ? stepAt(draft, openKey.split('.').map((p) => (/^\d+$/.test(p) ? Number(p) : p))) : undefined;
        const target = listAt(draft, listPath, true);
        let at = Math.max(0, Math.min(index, target.length));
        source.splice(from, 1);
        if (target === source && at > from) at -= 1;
        target.splice(at, 0, moving);
        // An "else" with nothing left in it goes away with its last step.
        if (source.length === 0 && target !== source && path[path.length - 2] === 'else' && owner?.type === 'if') delete owner.else;
        onChangeScript(draft);
        // The open form stays with its step, wherever that step is now.
        const openPath = wasOpen ? findPath(draft, wasOpen) : null;
        setOpenKey(openPath ? pathKey(openPath) : null);
      },
      moveOutTarget: (path) => {
        if (path.length < 3) return null;
        const ownerPath = path.slice(0, -2);
        const owner = stepAt(steps, ownerPath);
        if (!owner) return null;
        return { label: 'Out of the ' + blockWord(owner) + ' block', listPath: ownerPath.slice(0, -1), index: Number(ownerPath[ownerPath.length - 1]) + 1 };
      },
      moveInTargets: (path) => {
        const listPath = path.slice(0, -1);
        const list = listAt(steps, listPath) ?? [];
        const index = Number(path[path.length - 1]);
        const targets: MoveTarget[] = [];
        const lanesAt = (at: number, where: 'above' | 'below') => {
          const block = list[at];
          if (!block) return;
          for (const lane of lanesOf(block)) {
            targets.push({
              label: 'Into the ' + blockWord(block) + ' ' + where + (lane.label ? ' · ' + lane.label : ''),
              listPath: [...listPath, at, lane.key],
              // The end of a block above, the start of a block below: the place next to where the step is now.
              index: where === 'above' ? lane.steps.length : 0,
            });
          }
        };
        lanesAt(index - 1, 'above');
        lanesAt(index + 1, 'below');
        return targets;
      },

      dragKey: dragPath ? pathKey(dragPath) : null,
      startDrag: (path) => setDragPath(path),
      endDrag: () => setDragPath(null),
    };
    return api;
  }, [steps, stepErrors, openKey, dragPath, onChangeScript]);

  const addStep = (type: ActionType) => {
    if (!addTarget) return;
    const { listPath, index } = addTarget;
    const draft = structuredClone(steps);
    listAt(draft, listPath, true).splice(index, 0, structuredClone(STEP_SNIPPETS[type]));
    onChangeScript(draft);
    setOpenKey(pathKey([...listPath, index]));
    setAddTarget(null);
  };

  const insert = (type: ActionType) => onChangeScript([...steps, structuredClone(STEP_SNIPPETS[type])]);

  return (
    <Stack spacing={1}>
      <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
        <Chip clickable label={'Steps (' + steps.length + ')'} color={view === 'steps' ? 'primary' : 'default'} variant={view === 'steps' ? 'filled' : 'outlined'} onClick={() => setView('steps')} />
        <Chip clickable label="JSON" color={view === 'json' ? 'primary' : 'default'} variant={view === 'json' ? 'filled' : 'outlined'} onClick={() => setView('json')} />
        {view === 'steps' && !disabled && steps.length > 0 && (
          <Typography variant="hint" color="text.secondary" sx={{ pl: 0.5 }}>
            Click a step to edit it, drag ⠿ to move it.
          </Typography>
        )}
      </Stack>

      {view === 'json' && (
        <Box>
          <Typography variant="hint" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>
            Quick-insert action (added at the end):
          </Typography>
          <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
            {ADDABLE_STEPS.map((type) => (
              <Chip key={type} size="small" clickable disabled={disabled} variant="outlined" label={'+ ' + type} onClick={() => insert(type)} />
            ))}
          </Stack>
        </Box>
      )}

      {view === 'json' && errors.length > 0 && (
        <Alert severity="error">
          {errors.slice(0, 4).map((e, i) => (
            <div key={i}>{e}</div>
          ))}
        </Alert>
      )}

      {view === 'json' ? (
        <TextField
          multiline
          minRows={12}
          maxRows={26}
          fullWidth
          disabled={disabled}
          value={raw}
          onChange={(e) => onJson(e.target.value)}
          slotProps={{
            input: {
              sx: { typography: 'code', bgcolor: 'background.sunken' },
            },
          }}
        />
      ) : (
        <StepEditingContext.Provider value={disabled ? null : editing}>
          <Stack spacing={0.6}>
            {steps.length === 0 && (
              <Typography variant="caption" color="text.secondary">
                This script has no steps yet.
              </Typography>
            )}
            {steps.map((action, idx) => (
              <ScriptStepItem key={idx} action={action} index={idx} path={[idx]} siblings={steps.length} activeAction={activeAction} />
            ))}
            {!disabled && (
              <StepDropEnd listPath={[]} index={steps.length}>
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<AddRoundedIcon />}
                  onClick={(e) => setAddTarget({ anchor: e.currentTarget, listPath: [], index: steps.length })}
                  sx={{ alignSelf: 'flex-start' }}
                >
                  Add step
                </Button>
              </StepDropEnd>
            )}
          </Stack>
        </StepEditingContext.Provider>
      )}

      <Menu
        anchorEl={addTarget?.anchor ?? null}
        open={Boolean(addTarget) && !disabled}
        onClose={() => setAddTarget(null)}
        slotProps={{ paper: { sx: { maxHeight: 340, width: 280 } }, list: { dense: true } }}
      >
        {ADDABLE_STEPS.map((type) => (
          <MenuItem key={type} onClick={() => addStep(type)} sx={{ py: 0.4 }}>
            <ListItemText
              primary={type}
              secondary={STEP_HELP[type]}
              slotProps={{
                primary: { variant: 'compact', sx: { fontWeight: 700 } },
                secondary: { variant: 'hint', sx: { whiteSpace: 'normal' } },
              }}
            />
          </MenuItem>
        ))}
      </Menu>
    </Stack>
  );
}
