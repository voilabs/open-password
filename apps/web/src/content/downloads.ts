export const REPOSITORY_URL = "https://github.com/voilabs/open-password";
export const REPOSITORY_API = "https://api.github.com/repos/voilabs/open-password";

/* The desktop installers. The page asks GitHub for the latest release when it opens, so new
   releases need no change here. Until that answer arrives, or when there is no published release,
   the button opens the latest release's page instead of guessing a file that may not exist. */
export const DESKTOP_VERSION = "0.2.2";
export const LATEST_RELEASE_API = "https://api.github.com/repos/voilabs/open-password/releases/latest";
const FALLBACK = `${REPOSITORY_URL}/releases/latest`;

/* each system's installer, and how to recognise it among a release's files */
export const DESKTOP_FILES = {
  windows: { name: "Windows", ext: ".exe", match: /-setup\.exe$/, url: FALLBACK },
  macArm: { name: "Mac, Apple silicon", ext: ".dmg", match: /_aarch64\.dmg$/, url: FALLBACK },
  macIntel: { name: "Mac, Intel", ext: ".dmg", match: /_x64\.dmg$/, url: FALLBACK },
  appImage: { name: "Linux", ext: "AppImage", match: /\.AppImage$/, url: FALLBACK },
  deb: { name: "Linux", ext: "deb", match: /\.deb$/, url: FALLBACK },
} as const;
export type DesktopFile = keyof typeof DESKTOP_FILES;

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
