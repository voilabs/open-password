# Open Password Privacy Policy

Last updated: January 1, 2027

Open Password is a client-side, zero-knowledge password manager. This policy explains how the Open Password browser extension, desktop app, mobile apps and CLI handle your data. It is published at https://www.open-password.com/privacy.

## Summary

- Voi Labs does not receive your vault contents, storage credentials, autofill activity or site-icon requests. The apps do not sell data or send it to a Voi Labs analytics or advertising service.
- There is no developer-operated server, account system, analytics or tracking.
- Your vault is encrypted on your device before it is stored or synced. Some optional features communicate directly with the storage provider or websites you choose, as described below.

## Data the apps handle

**Vault data.** Passwords, usernames, email addresses, notes, passkeys and two-factor (TOTP) secrets that you save. This data is encrypted on your device using AES-256-GCM. New vaults use Argon2id to derive the key from your master password. Older vaults may still use PBKDF2-HMAC-SHA256 (at least 600,000 rounds) for compatibility until their master password is changed. Your master password and encryption keys never leave your device and cannot be recovered by anyone, including the developer.

**Website content.** To offer autofill and to save logins, the extension reads the address of the page you are on and detects sign-in, sign-up and two-factor fields on it. The extension detects fields locally and only fills the selected login into the destination you choose. The developer does not receive page content, browsing history or form data. Optional site-icon requests and Android app-to-website verification are separate features described below.

**Preferences.** Settings such as language, theme and auto-lock time are stored locally on your device.

## Where your data is stored

You choose the storage for each vault. Only encrypted files are written to it:

- this browser's local storage,
- your own private GitHub repository,
- your own GitLab project,
- your own WebDAV server (for example Nextcloud or Synology),
- the Open Password desktop app on your computer.

When you connect GitHub, GitLab or WebDAV, the app communicates directly with the storage service you configure using the repository or project details, access token, or WebDAV username and password you provide. These details are used to authenticate and sync, not to create an Open Password account. Vault files contain encrypted records and the metadata needed for synchronization. The provider may receive the connection metadata and authentication information necessary for its service, and its own privacy and retention policies apply. Voi Labs is not an intermediary. External storage is optional; you can use a local vault instead.

## Screen capture and QR codes

Screen capture is triggered by you to read a 2FA QR code. The desktop app temporarily hides its window, captures the selected display in memory and lets you select a region. The image is processed locally; the app does not save the screenshot to disk or upload it. A valid TOTP configuration fills the editor for your review before saving. You can cancel capture. The operating system may require screen recording permission.

Showing a saved 2FA QR code reveals its authentication secret to anyone who can view that screen. Hide it after use. Mobile camera access is used when you choose to scan a QR code; camera images are not uploaded by the app.

## Site icons

The browser extension uses the browser's local favicon cache. The desktop and mobile apps can download missing icons directly from the public website associated with a saved vault entry. These requests use the site's hostname rather than sending the saved login or vault contents, omit cookies and referrers, and do not use a separate icon service. The destination website (or its icon CDN) can receive ordinary connection information such as your IP address and may keep its own request logs. The downloaded icon is stored in the encrypted vault. You can turn this feature off in Settings.

## Android autofill and network security

If you enable Android's optional Open Password autofill provider, it matches website domains and app identifiers against your vault locally. For a native app without a matching explicit app ID, it can request that app's candidate website's `/.well-known/assetlinks.json` over HTTPS, to verify the association with the Android package and signing certificate locally. The website receives a normal connection request, but not your vault entries, passwords or signing fingerprint. You can disable the autofill provider in Android Settings.

Starting with mobile version 1.2.5, Android's release network security configuration rejects unencrypted HTTP connections to external destinations, including HTTP redirects. The only cleartext exceptions are on-device loopback addresses (localhost and 127.0.0.1); these connections do not leave your device. The vault itself remains encrypted regardless of storage location.

## Permissions

The extension asks only for the permissions it needs to store your encrypted vault, fill forms on the current page, copy values to the clipboard, lock automatically and sync with the storage you chose. Access to additional hosts is requested only when you connect a self-hosted storage at an address you enter.

## Deleting your data

- Remove local data using the reset option in the app settings, or uninstall the app. Be aware that operating-system backup and restore behavior may differ by platform.
- Use **Empty vault** in the app settings to delete the vault contents, including synced contents where the app has write access.
- Data in your own GitHub, GitLab or WebDAV storage can also be deleted directly there.

## Children

Open Password is a general-purpose utility and is not directed at children under 13. The developer has no user account system. Optional external connections and the privacy practices of user-selected providers are described above.

## Changes

If this policy changes, the updated version will be published at https://www.open-password.com/privacy with a new date.

## Contact

Questions about this policy: open an issue at https://github.com/voilabs/open-password/issues. More about the project: https://www.open-password.com.
