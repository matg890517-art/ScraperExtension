import { createContext } from 'react';
import type { Action } from '../automation/types';
import type { StepPath } from '../automation/stepForms';

/** A place a step can be moved to: the list at `listPath`, at `index`. */
export interface MoveTarget {
  label: string;
  listPath: StepPath;
  index: number;
}

/** What the Steps list can do to a script. Without it the list is read-only. */
export interface StepEditing {
  /** Key of the step whose form is open, if any. */
  openKey: string | null;
  /** What is wrong with each step, by step key. */
  errorsByKey: Map<string, string[]>;
  toggle(path: StepPath): void;
  change(path: StepPath, next: Action): void;
  move(path: StepPath, direction: -1 | 1): void;
  duplicate(path: StepPath): void;
  remove(path: StepPath): void;
  /** Ask which action to add at `index` of the list at `listPath`; the menu opens at `anchor`. */
  add(listPath: StepPath, index: number, anchor: HTMLElement): void;

  /** Move a step to any list of the script: another place in its own list, into a block, or out of one. */
  moveTo(path: StepPath, listPath: StepPath, index: number): void;
  /** Where the step lands when it leaves the block it is in, or null when it is in no block. */
  moveOutTarget(path: StepPath): MoveTarget | null;
  /** The lanes of the blocks right above and below the step, which it can move into. */
  moveInTargets(path: StepPath): MoveTarget[];

  /** Key of the step being dragged, if any. Only for how the list looks meanwhile. */
  dragKey: string | null;
  startDrag(path: StepPath): void;
  endDrag(): void;
}

export const StepEditingContext = createContext<StepEditing | null>(null);
