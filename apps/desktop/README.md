# Open Password desktop and CLI

Two ways to use Open Password outside the browser. Both open the same vaults as the extension and the
phone app: the vault is encrypted on your device, and only ciphertext goes to the storage you choose
(this device, a private GitHub repository, GitLab, a WebDAV server, or the local sync server).

## Desktop app (Tauri)

A small native window (Rust + the system webview), not Electron. Encryption runs with WebCrypto using
the same core as the extension; Rust only opens the window and gives the page an HTTP client that is
not blocked by CORS, so WebDAV and self-hosted GitLab servers work.

On Windows the page runs in Microsoft's WebView2. The Windows installers carry the WebView2 bootstrapper
(`webviewInstallMode: embedBootstrapper` in `tauri.conf.json`): on a machine without Edge or
WebView2 the installer sets up the runtime first (online). `offlineInstaller` works without a
connection but adds about 180 MB. macOS uses the built-in WebKit, and the Linux
packages pull in `webkit2gtk` (the AppImage carries it).

Needs Node 22+ and Rust. On Linux also the webview libraries:

```sh
sudo apt install libwebkit2gtk-4.1-dev build-essential libssl-dev libayatana-appindicator3-dev librsvg2-dev
```

Screen QR capture on Linux also needs the XCap build libraries: `pkg-config libclang-dev
libxcb1-dev libxrandr-dev libdbus-1-dev libpipewire-0.3-dev libwayland-dev libegl-dev`.

```sh
npm --prefix apps/desktop install
npm run desktop          # development window with hot reload
npm run build:desktop    # installers in apps/desktop/src-tauri/target/release/bundle
```

Bundles: `.deb`, `.rpm` and `.AppImage` on Linux, `.msi` and `.exe` on Windows, `.dmg` and `.app` on macOS.
Build each on its own system.

Shortcuts: Ctrl+F search, Ctrl+N new item, Ctrl+L lock. The app locks after 5 minutes without input,
and copied secrets leave the clipboard after 30 seconds.

Tray: right-click opens the mobile view with Vault, Generate, Security and Settings tabs.
Left-click opens the full app. Escape or clicking outside dismisses the mobile view.
On Linux desktops that do not report right-click events, choose Quick access from the native menu.

Settings → Extension sharing server starts or stops the loopback listener and remembers the choice
(off by default). For a vault stored inside the app, Share this vault enables folder-backed sharing
without adding another vault or changing its name. Its encrypted cache remains available offline.
Connect the extension with Existing vault, the server address, pairing token and the same master password.

Automatic sync runs for an unlocked remote vault in every desktop view, including while hidden:
after edits (150ms debounce), every 5 seconds, and when connectivity or window focus returns.
Failures keep the encrypted local edits and show a retry status. The browser extension pushes its
edits immediately and checks for remote updates every 30 seconds while unlocked.

Quick save: `Ctrl+Shift+S` (`Cmd+Shift+S` on macOS) opens a panel at the bottom right from other apps.
Enter the login manually and save; a locked vault must be unlocked first. The tray menu also has
Save a login when the OS cannot register the shortcut. The panel stays open on focus loss to keep
an unfinished draft, and Escape dismisses it.

2FA: Capture 2FA QR from screen hides the app, captures the chosen display in memory, and lets you
drag around a QR code. Escape restores the previous window. A valid TOTP URI fills the form for
review before Save; screenshots are never written to disk or uploaded. Screen recording permission
may be required by the OS. Existing 2FA entries can show a QR for another authenticator on demand.

## Command line

One file, nothing to install but Node 22+. Runs anywhere Node runs: Linux servers, WSL, macOS, Windows.

```sh
npm run build:cli                       # writes apps/cli/dist/open-password.mjs
npm install -g ./apps/cli               # optional: puts `open-password` and `opw` on PATH
```

```sh
opw vault add personal --storage local
opw vault add work --storage github --repo me/vault --token github_pat_... --connect
opw vaults
opw add                                 # asks for title, username, email, url and password
opw list github
opw get github --reveal
opw copy github                         # password to the clipboard, cleared after 30 s
opw copy github --field totp
opw totp github
opw health
opw export --format csv --out backup.csv
opw import bitwarden.json
opw sync --vault work
opw serve                               # local sync server for the extension's "Desktop app" storage
```

`--vault <name>` picks a vault (the first one is the default), `--json` gives machine-readable output and
`--password-file <path>` reads the master password from a file for scripts. The master password is
never accepted as an argument. Data lives in `~/.open-password` (`--dir` or `OPEN_PW_DIR` to change it).
On Linux, `copy` needs `wl-clipboard` (Wayland) or `xclip`.

`serve` keeps the extension's local sync server: `OPEN_PW_PORT` (default 43110), `OPEN_PW_TOKEN` for a
pairing token, and the vault files under `~/.open-password/vault`.
