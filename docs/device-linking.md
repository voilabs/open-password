# Setting up more devices without new tokens

Two ways to connect a device to a synced vault without creating a new GitHub token each time.

## Sign in with GitHub (OAuth device flow)

`src/core/storage/github-auth.ts`. The app asks GitHub for a short code, the user enters it at
github.com/login/device, and the app receives an OAuth token (`gho_…`) that does not expire. If the
repository field is empty, the app uses (or creates, as **private**) `<login>/open-password-vault`.
A public repository is refused.

- Scope: `repo` (read and write private repositories, create the vault repository).
- github.com's OAuth endpoints send no CORS headers, so the requests run where CORS does not apply:
  the extension's background service worker (after asking for the optional `https://github.com/*`
  permission), the desktop app's Tauri HTTP plugin, and React Native's `fetch` on mobile. The desktop
  build running in a plain browser hides the button.
- The extension popup closes when the user switches to the GitHub tab, so the background keeps polling
  and keeps the result in session storage (memory only) until setup stores it in the encrypted settings.

**Setup (once):** create an OAuth App (GitHub → Settings → Developer settings → OAuth Apps → New, or the
organization's settings). Homepage `https://www.open-password.com`, callback URL the same (unused),
tick **Enable Device Flow**. Put its Client ID in `GITHUB_OAUTH_CLIENT_ID`. The Client ID is public;
the device flow uses no client secret. While it is empty, the button is hidden everywhere.

A user can revoke the token at any time under GitHub → Settings → Applications → Authorized OAuth Apps.

## Device link code

`src/core/link.ts`. On a device that is already set up, Settings → Link a new device asks for the
master password and shows a code (and a QR code on desktop and in the extension):

```
opw-link:1.<base64url(salt[16] | iv[12] | AES-256-GCM(JSON { v, name, storage }))>
```

The key is PBKDF2-SHA256 (600,000 iterations) of the master password with a fresh salt; the AAD is
`opw-link:1`. The new device needs the master password anyway to open the vault, so the code is useless
without it. It carries the storage settings (repository, token, branch, or GitLab / WebDAV / desktop
settings) and the vault's name, not the vault key or any entries.

On the new device: setup → "I have a link code" → paste the code (or scan the QR in the phone app) →
master password → connect. The phone app shows its own code as text with Copy and Share.
