# Contributing

Use Node.js 22+ for the shared core, extension and CLI. Install app-specific dependencies separately with `npm ci` in `apps/desktop` or `apps/mobile`; use Bun in `apps/web`.

Before submitting a change:

```sh
npm test
npm run typecheck
npm run build
npm run build:cli
```

For desktop changes, also run its TypeScript check, production frontend build and `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml --lib`. For mobile changes, run `npm run typecheck` and the relevant native checks in `apps/mobile`.

Keep cryptography and vault-format behavior in `src/core`. Never commit real credentials, vault data, signing material, device backups or environment files. Use synthetic test data. Explain the changed behavior and how it was checked in your pull request.

For UI changes, follow `.agents/skills/open-password-design/SKILL.md` and include screenshots where useful. Security issues belong in the private reporting process described in [SECURITY.md](SECURITY.md).
