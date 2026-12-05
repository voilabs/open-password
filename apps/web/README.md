# Open Password website

The Next.js website for Open Password, with localized product pages, documentation, blog content and browser-only password/security tools.

## Development

Requires Bun (see packageManager in package.json).

```sh
cd apps/web
bun install --frozen-lockfile
bun run dev
```

```sh
bun run build
bun run start
```

## Release links

Copy .env.example to .env.local and configure the public site URL before production. Download configuration is centralized in src/content/downloads.ts. Google Play and Chrome Web Store IDs are known but their listings are drafts. Their buttons remain Coming soon until the corresponding NEXT_PUBLIC_*_LIVE flag is explicitly enabled after publication.

App Store is always Coming soon for this launch. Do not invent an Apple numeric app ID or add a placeholder store link. The GitHub repository is https://github.com/voilabs/open-password and is initially private.

Public environment values are baked into the client bundle; do not put credentials in NEXT_PUBLIC_* variables.

## Content and design

Product copy lives under content/site/<locale>; blog posts live under content/blog. Turkish routes are served at the root, and other locales use their language prefix. The shared design source is src/styles/globals.css with Instrument Sans, Bricolage Grotesque and JetBrains Mono.

Follow [the project design skill](../../.agents/skills/open-password-design/SKILL.md). Read the version-matching Next.js documentation bundled under node_modules/next/dist/docs before changing routing or configuration. No secret vault material belongs in website assets or examples.
