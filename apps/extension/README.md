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

## Form detection and autofill

Detection runs locally in the page. No page content or credential is sent to an analysis service.

- **Fields and forms** (`src/content`): each input gets a type and a 0–100 confidence from its attributes, labels, position and form. Forms are told apart as sign-in, sign-up, password change, password reset, one-time code, first step of a multi-step sign-in, and passwordless. Hidden, disabled and honeypot inputs are left out.
- **Filling** needs a click on an account or the shortcut. The form is not submitted unless **submit after filling** is turned on in the settings; it is off by default.
- **Saving** is offered only after a sign-in looks successful, and nothing is written to the vault before you approve it.
- **Frames:** frames of the page's own origin are supported. Cross-origin frames are never filled.
- **Addresses:** each login can match by domain, host, origin, address prefix or exact address. Sites that imitate a saved domain show a warning instead of an account.
- **Messages** (`src/background/sender.ts`, `src/shared/message-schema.ts`): every message from a page is checked for sender, tab, frame, origin and shape. Captured credentials stay in memory, expire after a few minutes and are dropped when the vault locks.

## Larger window

The arrows button in the popup opens the vault in a browser tab, with the vaults, the trash and the tools in a sidebar. The tab empties itself when the vault locks. In the popup the same places are in the menu at the top left.

## Selecting several entries

The button beside the sort order ticks entries (Shift for a range, Ctrl + click to start). They move to the trash together; in the trash they are restored or deleted for good.

## Merging duplicate entries

**Settings → Security → Merge suggestions** (also in the popup's **Security** pane) groups entries of one vault that hold the same account: the same user name or e-mail on one site, the same account name in a passkey, or an exact copy. Entries without any account name are listed separately. Everything is ticked in advance: untick what does not belong, and choose which entry stays by last use, by last change or by hand. **Merge all** covers only the certain groups. The last use (a fill, a passkey sign-in, or a copied password or 2FA code) is remembered on this device only, as an entry id and a time. **Merge** in an entry's menu does the same for any entries of one site. The kept entry gets every password, passkey, 2FA code and note; the others go to the trash.

## Tests

```sh
npm test                                      # unit tests, from apps/extension
npm run build && npx playwright install chromium
npm run test:e2e                              # the built extension in Chromium
```

The browser tests answer every site from memory and use made-up credentials only.

## Publishing

The store listing is pending. See [../../RELEASING.md](../../RELEASING.md) and [../../docs/store-listings.md](../../docs/store-listings.md). Chrome Web Store and other stores have separate submission and review processes. The current release artifacts target Chromium; a Firefox submission needs a separately verified Firefox build and manifest.

Read [the privacy policy](https://www.open-password.com/privacy) and [security notes](../../SECURITY.md).
