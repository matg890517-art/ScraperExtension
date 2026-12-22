import { createContext } from 'react';
import type { Action } from '../automation/types';
import type { StepPath } from '../automation/stepForms';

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
}

export const StepEditingContext = createContext<StepEditing | null>(null);
