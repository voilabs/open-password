export const REPOSITORY_URL = "https://github.com/voilabs/open-password";

// The desktop release the site links to. Bump with each GitHub release (the tag is v<version>).
export const DESKTOP_VERSION = "0.2.0";
const asset = (file: string) => `${REPOSITORY_URL}/releases/download/v${DESKTOP_VERSION}/${file}`;

/* the installers attached to the desktop release, by system */
export const DESKTOP_FILES = {
  windows: { name: "Windows", ext: ".exe", url: asset(`Open.Password_${DESKTOP_VERSION}_x64-setup.exe`) },
  macArm: { name: "Mac, Apple silicon", ext: ".dmg", url: asset(`Open.Password_${DESKTOP_VERSION}_aarch64.dmg`) },
  macIntel: { name: "Mac, Intel", ext: ".dmg", url: asset(`Open.Password_${DESKTOP_VERSION}_x64.dmg`) },
  appImage: { name: "Linux", ext: "AppImage", url: asset(`Open.Password_${DESKTOP_VERSION}_amd64.AppImage`) },
  deb: { name: "Linux", ext: "deb", url: asset(`Open.Password_${DESKTOP_VERSION}_amd64.deb`) },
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
