# Open Password CLI

Use your encrypted vault from a terminal on Linux, macOS, Windows or WSL. Requires Node.js 22+.

Build from the repository root:

```sh
npm ci
npm run build:cli
node apps/cli/dist/open-password.mjs --help
```

For a local PATH installation:

```sh
npm install -g ./apps/cli
opw --help
```

Example commands:

```sh
opw vault add personal --storage local
opw vaults
opw add
opw list
opw get example --reveal
opw copy example
opw totp example
opw health
opw sync
opw serve
```

The interactive prompts collect your master password; it is not accepted as a command-line argument. For automation, use a restricted `--password-file`. Avoid sharing shell output containing secrets. Plaintext exports contain sensitive data.

`serve` exposes the encrypted desktop sync protocol on loopback. Configure `OPEN_PW_PORT`, `OPEN_PW_DIR` and `OPEN_PW_TOKEN` as needed. On Linux, clipboard operations require `wl-clipboard` or `xclip`.

The distributable bundle is `dist/open-password.mjs`. The npm package includes this file and exposes both `open-password` and `opw`. See the root [README](../../README.md) and [release guide](../../RELEASING.md).
