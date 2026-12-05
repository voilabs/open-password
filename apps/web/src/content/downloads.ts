export const REPOSITORY_URL = "https://github.com/voilabs/open-password";

// Where each platform is installed from. iOS and Android show "Coming soon" until they are live.
export const DOWNLOADS = {
  android: {
    label: "Google Play",
    url: "https://play.google.com/store/apps/details?id=app.openpassword.mobile",
    live: false,
  },
  "browser-extension": {
    label: "Chrome Web Store",
    url: "https://chromewebstore.google.com/detail/open-password/mgmohjcfpddioogaenbjpcicamopomgi",
    live: true,
  },
  ios: { label: "App Store", url: "", live: false },
  "desktop-app": {
    label: "GitHub Releases",
    url: `${REPOSITORY_URL}/releases/latest`,
    live: true,
  },
  cli: {
    label: "npm",
    url: "https://www.npmjs.com/package/@voilabs/open-password",
    live: true,
  },
} as const;
