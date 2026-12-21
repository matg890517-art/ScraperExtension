import {
  COMMAND_MESSAGE,
  PENDING_COMMAND_KEY,
  isHotkeyCommand,
  type HotkeyCommand,
  type PendingCommand,
} from '../utils/commands';

export default defineBackground(() => {
  browser.sidePanel?.setPanelBehavior({ openPanelOnActionClick: true });

  async function deliver(command: HotkeyCommand) {
    try {
      await browser.runtime.sendMessage({ type: COMMAND_MESSAGE, command });
    } catch {
      // No side panel is listening. Pause and Stop have nothing to act on then;
      // a Run is left for the panel to pick up as soon as it has loaded.
      if (command !== 'run-active-preset') return;
      const pending: PendingCommand = { command, at: Date.now() };
      try {
        await browser.storage.session.set({ [PENDING_COMMAND_KEY]: pending });
      } catch {
        // Without session storage the panel still opens; the user presses Run there.
      }
    }
  }

  browser.commands?.onCommand.addListener((command, tab) => {
    if (!isHotkeyCommand(command)) return;
    // sidePanel.open() is only allowed while Chrome still counts this as a user gesture,
    // so it has to be called here, before anything is awaited. It does nothing if the
    // panel is already open.
    if (command === 'run-active-preset' && tab?.windowId != null) {
      browser.sidePanel?.open({ windowId: tab.windowId }).catch(() => undefined);
    }
    void deliver(command);
  });
});
