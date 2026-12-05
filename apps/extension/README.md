# Open Password browser extension

A Manifest V3 password manager for Chrome, Edge and Brave. It uses the shared core in `../../src/core` for encryption, vaults, TOTP and synchronization.

From the repository root:

```sh
npm ci
npm run dev
npm run build
```

The production output is `apps/extension/dist`. Open the browser's extension management page, enable developer mode, select **Load unpacked**, and choose that directory. For a store upload, ZIP the **contents** of `dist` so `manifest.json` is at the archive root. `npm run package:release` creates that archive after the build.

## Storage and desktop pairing

Create a vault in this browser, GitHub, GitLab, WebDAV or the desktop app's loopback server. To use an existing desktop vault, enable its sharing server and select **Desktop app → Existing vault** in the extension. Enter the server address, pairing token and the same master password. The server and extension must run on the same computer.

## Capabilities

Autofill, save/update suggestions, password generation, passkeys, TOTP, screen QR capture, multiple vaults, import/export, encrypted offline storage and automatic sync. The extension syncs immediately after edits and periodically while unlocked; the browser may delay background alarms.

Shortcuts: `Ctrl+Shift+U` opens the extension and `Ctrl+Shift+L` requests autofill. On macOS use Command instead of Ctrl. Configure conflicts through the browser's extension-shortcut settings.

## Publishing

The store listing is pending. See [../../RELEASING.md](../../RELEASING.md) and [../../docs/store-listings.md](../../docs/store-listings.md). Chrome Web Store and other stores have separate submission and review processes. The current release artifacts target Chromium; a Firefox submission needs a separately verified Firefox build and manifest.

Read [the privacy policy](https://www.open-password.com/privacy) and [security notes](../../SECURITY.md).
