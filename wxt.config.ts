import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'FlowPilot',
    description: 'FlowPilot: in-site browser automation driven by editable JSON scripts, with hotkeys and three DareHop presets.',
    action: {
      default_title: 'Open FlowPilot',
    },
    permissions: ['sidePanel', 'scripting', 'activeTab', 'tabs', 'storage'],
    // Lets DOM automation run on the active tab of any site the user has open.
    host_permissions: ['<all_urls>'],
    commands: {
      _execute_action: {
        suggested_key: { default: 'Ctrl+Shift+Y', mac: 'Command+Shift+Y' },
        description: 'Open the FlowPilot sidepanel',
      },
      'run-active-preset': {
        suggested_key: { default: 'Alt+Shift+R', mac: 'Alt+Shift+R' },
        description: 'Run the active preset or custom script',
      },
      'toggle-pause': {
        suggested_key: { default: 'Alt+Shift+P', mac: 'Alt+Shift+P' },
        description: 'Pause or resume the current run',
      },
      'stop-run': {
        suggested_key: { default: 'Alt+Shift+S', mac: 'Alt+Shift+S' },
        description: 'Stop the current run',
      },
    },
  },
});
