# Store listing drafts

These texts describe the current source. The owner must review each console's declarations before submission. The repository is initially private; no store release is submitted automatically.

## Google Play

- Application ID: `app.openpassword.mobile`
- Name: **Open Password**
- Short description: **Encrypted passwords and 2FA codes, with storage you control.**
- Intended listing: https://play.google.com/store/apps/details?id=app.openpassword.mobile
- Current state: Draft. Production access and testing tasks are still required.

### Full description

Keep your passwords and two-factor codes in a vault encrypted on your device. Open Password is an open-source password manager with no developer-operated vault database and no required Open Password account.

Choose where to store your vault: on your device, in your own GitHub or GitLab repository, or on a WebDAV server you control. Compatible clients use the same encrypted vault format.

Features include password generation, search, favorites, password history, vault health checks, TOTP codes, 2FA QR scanning, encrypted offline storage and optional biometric unlocking. Native builds can integrate with Android autofill after you enable Open Password as a password provider.

Vault data is encrypted using AES-256-GCM with a key derived from your master password using PBKDF2-SHA256. Keep that password safe: the developer cannot recover it. Plaintext exports contain sensitive data and should be stored securely.

Camera access is used only when you scan a QR code. There are no ads or analytics in the application code. Storage providers operate under their own privacy policies.

The iOS App Store release is coming soon. The project has not been independently security audited.

### Console review notes

- Use actual screenshots from the current native build.
- Public privacy-policy URL: https://www.open-password.com/privacy (deploy the website before submitting).
- No app-managed login is required. Reviewers can create a local test vault with their own password; do not supply a personal vault or storage token.
- Complete Data safety, content rating, target audience and app-access forms from the application's actual behavior. Do not blindly copy browser-extension permission declarations into Play's forms.

## Chrome Web Store

- Existing extension ID: `mgmohjcfpddioogaenbjpcicamopomgi`
- Name: **Open Password**
- Intended listing: https://chromewebstore.google.com/detail/open-password/mgmohjcfpddioogaenbjpcicamopomgi
- Current state: Draft. Do not create another listing or ID.
- Homepage: https://www.open-password.com
- Support: https://www.open-password.com/faq
- Privacy policy: https://www.open-password.com/privacy

### Description

Open Password keeps passwords, passkeys and two-factor codes in a vault encrypted on your device. No Open Password account is required.

Choose local browser storage, your own private GitHub repository, GitLab project, WebDAV server or the desktop app's local server. Use autofill, save/update suggestions, password generation, passkeys, TOTP, screen QR capture, multiple vaults, import/export, password history and trash.

The extension uses AES-256-GCM and PBKDF2-SHA256. Storage services receive encrypted vault files. The extension handles page addresses and login fields locally to offer autofill and save suggestions. No developer-operated vault database, analytics or tracking is included in the project.

Keep your master password safe; the developer cannot recover it. Plaintext exports contain sensitive information. Desktop sharing is local to the same computer. The project has not been independently security audited.

### Permission purpose

| Permission | Purpose |
| --- | --- |
| storage | Encrypted vault cache and preferences |
| activeTab | User-triggered actions on the current tab, including QR capture |
| scripting | Login-field detection, autofill and QR selection |
| alarms | Auto-lock and background synchronization |
| clipboardWrite | Copy user-selected vault values |
| favicon | Read browser-provided site icons |
| host access | Detect/fill sign-in forms and contact user-selected storage services |

## App Store

**Coming soon.** No listing URL is configured and no iOS subscription or submission is requested for this launch.
