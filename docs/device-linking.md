# Setting up more devices without new tokens

Connect a device to a synced vault without creating a new GitHub (or GitLab) token each time.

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

GitHub OAuth tokens (`gho_…`, for example from `gh auth token`) are accepted as well as personal access
tokens.

On the new device: setup → "I have a link code" → paste the code (or scan the QR in the phone app) →
master password → connect. The phone app shows its own code as text with Copy and Share.
