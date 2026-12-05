# Open Password CLI

Zero-knowledge password vaults in your terminal, on Linux, macOS, Windows and WSL. Requires Node.js 22+.

```sh
npm install -g @voilabs/open-password
```

Two commands come with it:

- `open-password` opens the full-screen interface: unlock a vault, browse and copy passwords and 2FA codes, run the sync server.
- `opw` runs one command and exits, for quick use and scripts. `opw` on its own prints every command.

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

Both use the same vaults, in `~/.open-password` by default (`--dir` or `OPEN_PW_DIR` to change it).

Your master password is asked for at a prompt and is never accepted as a command-line argument. For automation, use a restricted `--password-file`. Avoid sharing shell output that contains secrets; plaintext exports contain sensitive data.

`serve` exposes the encrypted desktop sync protocol on loopback for the browser extension. Configure `OPEN_PW_PORT`, `OPEN_PW_DIR` and `OPEN_PW_TOKEN` as needed. On Linux, clipboard operations need `wl-clipboard` or `xclip`.

## From source

From the repository root:

```sh
npm ci
npm run build:cli
node apps/cli/dist/open-password.mjs
node apps/cli/dist/opw.mjs --help
```

Website: https://www.open-password.com · Source: https://github.com/voilabs/open-password
