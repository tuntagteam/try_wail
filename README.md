# Byte Deck

Byte Deck is a macOS cleanup console for developers, built with Wails 3, Go, and Vite. Its amber buttons and green storage display take their cues from vintage test equipment.

## Run on macOS

With Go 1.26 or newer, Node.js, Xcode command-line tools, and the Wails 3 CLI installed:

```sh
wails3 dev
```

Build and open an ad-hoc signed app bundle with:

```sh
wails3 package
open bin/ByteDeck.app
```

For a browser-only preview using sample data, run `npm --prefix frontend run dev`.

## Cleanup workflow

Use **Clear Caches** to scan and open the developer cache list. **Scan Disk** opens a wider review that also includes diagnostic reports. Select the items you want to move to macOS Trash. The review screen shows each item's path and estimated size. Scan sizes are logical file sizes. Disk space is reclaimed when Trash is emptied.

| Target | Locations |
| --- | --- |
| Xcode Build Data | `~/Library/Developer/Xcode/DerivedData` |
| JavaScript Caches | `~/.npm/_cacache` and `~/Library/Caches/Yarn` |
| Go Build Cache | `~/Library/Caches/go-build` |
| Diagnostic Reports | Crash, hang, and related reports at least seven days old in `~/Library/Logs/DiagnosticReports` |

Byte Deck uses the default paths above. It skips symlinked targets and reports unreadable locations. Cache contents can be rebuilt or downloaded by their tools. Activity is visible for the current session.
