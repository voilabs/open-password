# Open Password Privacy Policy

Last updated: December 5, 2026

Open Password is a client-side, zero-knowledge password manager. This policy explains what the browser extension (and its companion apps) does with your data. It is published at https://www.open-password.com/privacy.

## Summary

- The developer does not collect, receive, sell or share any of your data.
- There is no developer-operated server, account system, analytics or tracking.
- Your vault is encrypted on your device before it is stored or synced anywhere.

## Data the extension handles

**Vault data.** Passwords, usernames, email addresses, notes, passkeys and two-factor (TOTP) secrets that you save. This data is encrypted on your device with AES-GCM, using a key derived from your master password with PBKDF2 (600,000 rounds). Your master password and encryption keys never leave your device and cannot be recovered by anyone, including the developer.

**Website content.** To offer autofill and to save logins, the extension reads the address of the page you are on and detects sign-in, sign-up and two-factor fields on it. This happens only on your device. Page content, browsing history and form data are never sent to the developer or to any third party.

**Preferences.** Settings such as language, theme and auto-lock time are stored locally in your browser.

## Where your data is stored

You choose the storage for each vault. Only encrypted files are written to it:

- this browser's local storage,
- your own private GitHub repository,
- your own GitLab project,
- your own WebDAV server (for example Nextcloud or Synology),
- the Open Password desktop app on your computer.

When you connect GitHub, GitLab or WebDAV, the extension talks directly to that service using the access token you provide. The token is stored encrypted on your device. Those services are operated by third parties under their own privacy policies; they only ever receive encrypted vault files.

## Screen capture and QR codes

Screen capture is triggered by you to read a 2FA QR code. The desktop app temporarily hides its window, captures the selected display in memory and lets you select a region. The image is processed locally; the app does not save the screenshot to disk or upload it. A valid TOTP configuration fills the editor for your review before saving. You can cancel capture. The operating system may require screen recording permission.

Showing a saved 2FA QR code reveals its authentication secret to anyone who can view that screen. Hide it after use. Mobile camera access is used when you choose to scan a QR code; camera images are not uploaded by the app.

## Site icons

Site icons are read from your browser's own favicon cache. No third-party icon service is contacted.

## Permissions

The extension asks only for the permissions it needs to store your encrypted vault, fill forms on the current page, copy values to the clipboard, lock automatically and sync with the storage you chose. Access to additional hosts is requested only when you connect a self-hosted storage at an address you enter.

## Deleting your data

- Remove all local data from **Settings → Device → Reset this device**, or by uninstalling the extension.
- Empty a vault, including its remote storage, from **Settings → Device → Empty vault**.
- Data in your own GitHub, GitLab or WebDAV storage can also be deleted directly there.

## Children

Open Password is not directed at children and does not knowingly collect any data from anyone.

## Changes

If this policy changes, the updated version will be published at https://www.open-password.com/privacy with a new date.

## Contact

Questions about this policy: open an issue at https://github.com/voilabs/open-password/issues. More about the project: https://www.open-password.com.
