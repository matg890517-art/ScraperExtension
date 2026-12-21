export default defineBackground(() => {
  browser.sidePanel?.setPanelBehavior({ openPanelOnActionClick: true });

  browser.commands?.onCommand.addListener(async (command) => {
    if (
      command === 'run-active-preset' ||
      command === 'toggle-pause' ||
      command === 'stop-run'
    ) {
      try {
        await browser.runtime.sendMessage({
          type: 'SCRAPER_EXT_COMMAND',
          command,
        });
      } catch {
        // Sidepanel may not be open yet; open it on the current window if available
        try {
          const [tab] = await browser.tabs.query({
            active: true,
            currentWindow: true,
          });
          if (tab?.windowId != null) {
            await browser.sidePanel?.open({ windowId: tab.windowId });
          }
        } catch {
          // Ignore if sidePanel.open cannot be called outside user gesture
        }
      }
    }
  });
});
