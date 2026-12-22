# Tabgrove

Tabgrove is a Chrome extension for finding, organizing and unloading tabs across windows. It opens a dashboard from the toolbar and leaves your New Tab page unchanged.

## Install

Use desktop Chrome 121 or later. No build step or package installation is needed.

1. Clone this repository with `git clone https://github.com/Sagargiri1707/tabgrove.git`.
2. Open `chrome://extensions/` and turn on **Developer mode**.
3. Click **Load unpacked** and select the cloned folder containing `manifest.json`.
4. Pin Tabgrove in Chrome’s Extensions menu and click its leaf icon.

To update, run `git pull` in the folder, reload Tabgrove on the Extensions page and reopen the dashboard.

## Everyday use

| Goal | How to do it |
| --- | --- |
| Find a tab | Press `/` to search by title or URL. Click a title to switch windows and activate the tab. |
| Reduce clutter | Open **Tab health** to review extra copies, idle tabs and pages you haven't used in a day. |
| Free memory | Choose **Lightweight mode** to review background tabs for sleep. Save edits first. Sleeping pages reload when revisited. |
| Resume a project | Save a workspace and use **Library** to reopen it. Park tabs for later or snooze them until a specific time. Saved pages retain URLs and titles, not unsaved edits. |
| Organize windows | Group by site or topic, merge windows or use **Focus mode** to collapse distracting sites. |
| Check activity | Open **Insights** for system RAM history, daily peak tabs and unload counts. Enable website tracking in Settings for time by domain. |
| Change appearance | Light mode is the default. Use the moon or sun at the top right to switch themes. |

Press **Alt+Shift+K** (Option+Shift+K on Mac) to open commands if Chrome assigned the shortcut. Inside the dashboard, use **Ctrl+K** or **Cmd+K**.

## Privacy and permissions

- Tabgrove uses the tabs, tab groups, sessions and favicon APIs to display and manage pages. The dashboard excludes incognito tabs. Opening times are known only for tabs observed since the extension started.
- The RAM graph covers the entire device. Use Chrome’s Task Manager for process memory. Tab health is a clutter score based on duplicates and inactivity.
- Storage and alarms support saved pages, snoozes and scheduled cleanup. Auto-sleep is off by default. Active, pinned, audible and protected sites are skipped. Memory alerts require optional notification permission.
- Website tracking is optional. It uses idle and focus signals to estimate active time and keeps domain totals and hourly activity locally for up to 30 days. **Clear report data** leaves your library intact.
- On-device AI is optional and may require a Chrome model download. Without it, Tabgrove uses keyword matching and article extracts. Research notes request site access to read selected pages and release the grant after processing.

## Development

The extension uses Manifest V3 and plain JavaScript. The dashboard starts at `index.html`. Background scheduling and storage live in `worker.js`. After editing, reload the unpacked extension, open a few test pages and verify search, sleep, restore and theme switching.
