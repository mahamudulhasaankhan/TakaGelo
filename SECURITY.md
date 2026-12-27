# SECURITY.md

## Threat Model
TakaGelo stores Google Drive OAuth credentials (client ID, access token, refresh token, passphrase) and backup settings locally. On Android the tokens are protected by the OS Keychain via `@aparajita/capacitor-secure-storage` (Android Keystore / iOS Keychain). Plaintext localStorage is only used as a transient fallback for the web (non-capacitor) builds and in tests.

## Credentials Handling
- **Access token**: fetched via Google Identity Services / Social Login, never exposed to the app until explicitly sent to Drive APIs. Stored securely in the secure storage backend; only transmitted over HTTPS.
- **Refresh token**: cached in secure storage; rotated automatically when expired.
- **Passphrase**: optional backup passphrase for encrypted snapshots. Encrypted with the passphrase before upload. Stored in secure storage; plaintext removed immediately after encryption.
- **Email**: user-provided, kept in plaintext localStorage only while connecting; never written to Drive.

## Disabled Features
- Auto daily backup disabled unless user enables it manually (toggle in Settings).
- Backup passphrase input is optional ("Leave blank for a plain backup").
- Restore from Drive only performed after explicit confirmation.

## Storage State
- Primary: SQLite database on device (via @capacitor-community/sqlite) for records.
- Secondary: localStorage for snapshot/metadata on web; migrated to secure storage on native.
- Secure storage plugin: `@aparajita/capacitor-secure-storage` (v9.x) — initialized on native platforms; on web it falls back to localStorage.
- Keys namespace: `takagelo_` (set via `SecureStorage.setKeyPrefix`).
- Daily auto-backup interval: 24 hours (DAILY_BACKUP_INTERVAL_MS).

## Security Hardening
- All sensitive keys are read/write through `secureSecrets` which routes through the hardware-backed secure storage on native devices.
- Plaintext localStorage entries for tokens/passphrase are overwritten and deleted upon first read (migration).
- `disconnectGoogleDrive()` now clears both secure storage entries and legacy localStorage keys.
- Dependency `@aparajita/capacitor-secure-storage` v9 installed and actively used; no longer unused.
- CI includes `npm audit --audit-level=high` to detect vulnerable packages.