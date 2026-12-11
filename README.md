<p align="center"><img src="docs/store/chrome-web-store/marquee-1400x560.png" alt="Open Password: your passwords, seen by no one. A free, open-source password manager." width="100%" /></p>

# Open Password

An open-source password manager that encrypts your vault on your device and lets you choose where it lives. Use a local vault, your own GitHub or GitLab repository, a WebDAV server, or the desktop app's local sync server.

No Open Password account is required. There is no developer-operated vault database.

## Apps

| Client | Source and setup | Distribution |
| --- | --- | --- |
| Browser extension | [Chrome, Edge and Brave](apps/extension/README.md) | Load an unpacked build; store listing pending |
| Desktop | [Windows, macOS and Linux](apps/desktop/README.md) | Platform installers from GitHub Releases when published |
| Android | [Mobile app](apps/mobile/README.md) | Google Play listing pending |
| iPhone and iPad | [Mobile app](apps/mobile/README.md) | **App Store: Coming soon** |
| Command line | [CLI](apps/cli/README.md) | Node.js 22+, including Linux and WSL |
| Website | [Web app](apps/web/README.md) | https://www.open-password.com |

Store links will be added after their listings are created and verified. An unpublished store URL is not a download.

## Features

- Passwords, usernames, notes, tags, favorites, custom fields and password history.
- Password generation, vault search, trash and password health checks.
- TOTP codes, including 2FA QR capture in the desktop app and browser extension.
- Browser autofill and passkeys; native mobile autofill requires a native build.
- Multiple vaults and encrypted offline caches.
- Optional sync to storage you control.
- Desktop quick save from other apps with `Ctrl+Shift+S` (`Cmd+Shift+S` on macOS).
- Import and export tools. Plaintext exports must be handled as sensitive files.

Capabilities differ by client; see each app's README for details.

## Quick start

Requires Node.js 22+ and npm. Clone this repository, then:

```sh
npm ci
npm test
npm run typecheck
npm run build
```

Load `apps/extension/dist` through the browser's extension developer page with **Load unpacked**.

The desktop, mobile and website packages install dependencies separately to keep their React and native toolchains independent:

```sh
npm --prefix apps/desktop ci
npm run desktop

npm run build:cli
node apps/cli/dist/opw.mjs --help
```

Desktop development also requires Rust and the platform prerequisites described in [the desktop README](apps/desktop/README.md). Start the website with `bun install` and `bun run dev` in `apps/web`. Use a native Expo build for mobile autofill.

## How storage works

Each shared vault contains `vault/meta.json` and one encrypted `vault/<uuid>.enc` file per entry. The metadata contains key-derivation parameters and an encrypted password verifier. Individual entries are encrypted with AES-256-GCM; the key is derived from the master password with Argon2id (64 MiB, 3 passes). Vaults created before 0.3.2 use PBKDF2-SHA256 (600,000 iterations) and keep opening; changing the master password moves them to Argon2id.

Sync services receive encrypted vault files. Storage credentials are protected locally. An unlocked client still holds decrypted data in memory; protecting your device and master password remains essential. The project has not been independently security audited.

The desktop server listens on loopback (`127.0.0.1`) for the extension on the same computer. It is **not a phone/LAN sync endpoint**. Use GitHub, GitLab or WebDAV to share a vault between a phone and a computer.

In desktop Settings, enable **Extension sharing server**. A vault created with **Inside this app** can be shared without creating another vault identity. Connect the extension using **Desktop app → Existing vault**, the server address, pairing token and the same master password.

Desktop remote vaults sync after edits, periodically while unlocked, and on reconnection. The extension pushes edits and periodically pulls updates. When the server is off, encrypted local edits remain queued.

## Repository layout

```text
src/core/         Shared encryption, vault, TOTP and storage code
apps/extension/  Browser extension
apps/desktop/    Tauri desktop app and shared desktop/CLI engine
apps/cli/        Command-line client, on npm as @voilabs/open-password
apps/mobile/     Expo / React Native app
apps/web/        Next.js website
tests/           Shared core and desktop integration tests
```

## Build and release

See [RELEASING.md](RELEASING.md) for reproducible packaging, signing, store submissions and release checks. The versioned desktop/CLI/extension release is currently `0.3.3`; mobile has its own `1.0.0` version line.

See [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md) and the [privacy policy](https://www.open-password.com/privacy) before contributing or reporting an issue. Do not include passwords, vault contents, access tokens or signing keys in issues.

## License

[MIT](LICENSE). Third-party dependencies retain their own licenses.
