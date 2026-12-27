# Privacy Policy for TakaGelo

**Last updated:** December 21, 2026

TakaGelo is an offline-first personal finance mobile application. Your privacy and control over your financial data are fundamental to how the app works.

## Data Storage

- All financial data (accounts, categories, transactions, tags, and settings) is stored **locally on your device**.
- TakaGelo does **not** operate any central server and does **not** collect, sell, share, or transmit your personal or financial data to the developer or any third party.

## Voice Input (Optional)

If you use voice input (microphone button) to add a transaction:

- TakaGelo requests the `RECORD_AUDIO` permission and uses your device's speech recognition service (Android/Google speech services, or the browser's Web Speech API on web).
- Your spoken recording may be sent to that service provider over the network for transcription — this is outside TakaGelo's control. The transcription is then parsed into a transaction **on this device**; the parsed text is not sent to any TakaGelo server (there is none).
- Voice input is entirely optional: every feature works without it, and declining the microphone permission or the first-use disclosure simply skips voice entry.
- Speech recognition may not work offline, depending on your device's speech service.

## Google Drive Backup (Optional)

If you choose to connect your Google account for backup:

- TakaGelo requests the **`https://www.googleapis.com/auth/drive.file`** scope, which only allows the app to create and access its own backup folder (`TakaGelo Backup/`) and single backup file (`takagelo-backup.json`) in your personal Google Drive.
- TakaGelo **cannot** view, read, modify, or delete any other files in your Google Drive.
- TakaGelo requests **`https://www.googleapis.com/auth/userinfo.email`** solely to display which Google account is currently connected inside the app settings.
- Your backup data is transferred directly between your device and **your own Google Drive** using Google's APIs. No developer server sits in between.
- You can disconnect your Google account at any time from **Settings → Google Drive Sync → Disconnect**, and you can revoke access anytime from your [Google Account Permissions](https://myaccount.google.com/permissions).

## Data Deletion

- To delete local data, clear app data or uninstall the app on your device.
- To delete cloud backup data, delete the `TakaGelo Backup` folder from your Google Drive.

## Contact

For questions about this Privacy Policy, please open an issue at:
https://github.com/mahamudulhasaankhan/TakaGelo/issues
