// Shared between the background service worker and the side panel.

/** Type of the runtime message that carries a global hotkey to the side panel. */
export const COMMAND_MESSAGE = 'FLOWPILOT_COMMAND';

/** storage.session key holding a Run that was requested before the side panel was open. */
export const PENDING_COMMAND_KEY = 'flowpilot_pending_command';

/** A pending Run older than this is dropped instead of starting unexpectedly. */
export const PENDING_COMMAND_MAX_AGE_MS = 15000;

export type HotkeyCommand = 'run-active-preset' | 'toggle-pause' | 'stop-run';

export interface PendingCommand {
  command: HotkeyCommand;
  at: number;
}

export function isHotkeyCommand(value: unknown): value is HotkeyCommand {
  return value === 'run-active-preset' || value === 'toggle-pause' || value === 'stop-run';
}
