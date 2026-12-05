export const REPOSITORY_URL = "https://github.com/voilabs/open-password";

// These are verified application/listing identifiers. LIVE flags stay off while listings are drafts.
export const DOWNLOADS = {
  android: {
    label: "Google Play",
    url: "https://play.google.com/store/apps/details?id=app.openpassword.mobile",
    live: process.env.NEXT_PUBLIC_GOOGLE_PLAY_LIVE === "true",
  },
  "browser-extension": {
    label: "Chrome Web Store",
    url: "https://chromewebstore.google.com/detail/open-password/mgmohjcfpddioogaenbjpcicamopomgi",
    live: process.env.NEXT_PUBLIC_CHROME_WEB_STORE_LIVE === "true",
  },
  ios: { label: "App Store", url: "", live: false },
  "desktop-app": {
    label: "GitHub Releases",
    url: `${REPOSITORY_URL}/releases`,
    live: process.env.NEXT_PUBLIC_RELEASES_LIVE === "true",
  },
  cli: {
    label: "npm",
    url: "https://www.npmjs.com/package/@voilabs/open-password",
    live: process.env.NEXT_PUBLIC_NPM_LIVE === "true",
  },
} as const;
