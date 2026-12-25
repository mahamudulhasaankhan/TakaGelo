# Onboarding & Release Regression Checklist

Run through this on a real phone before tagging a release, especially when
setup/onboarding code changed. Record: APK version, device, Android version,
date, tester.

## A. Fresh install — onboarding

- [ ] Install APK on a device with no previous TakaGelo data
- [ ] App opens straight into the Name setup (no blank/home flash)
- [ ] Enter name → lands on Account setup (not Home)
- [ ] Account setup: create an account, pick icon/color, Continue works in one tap (no `[object Object]` error)
- [ ] Default accounts/categories appear; duplicates are rejected
- [ ] Expense category setup: create a category, Continue works
- [ ] Income category setup: create a category, Continue works
- [ ] Transfer category setup step completes
- [ ] Welcome step shows the entered name; Finish goes to Home
- [ ] Skip works on every step and still ends at Home with usable defaults
- [ ] Back navigates to the previous onboarding step

## B. Core smoke test

- [ ] Add an expense, an income, and a transfer; balances update correctly
- [ ] Edit and delete a transaction; totals stay consistent
- [ ] Kill and reopen the app: data is still there (offline-first)
- [ ] Airplane mode: all core flows above still work

## C. Backup & restore

- [ ] Settings → Data Management: export succeeds
- [ ] Clear app data, import the export: accounts/categories/transactions restored
- [ ] (Optional) Settings → Google Drive Sync: connect, back up, disconnect; backup folder `TakaGelo Backup/` appears in Drive

## D. Security settings

- [ ] Settings → Application Lock → Device Screen Lock (biometric/PIN): app locks on relaunch
- [ ] App PIN lock (if used): wrong PIN is rejected, correct PIN unlocks

## E. Upgrade path (critical)

- [ ] Install the previous release, add some data, then install the new APK over it (no uninstall)
- [ ] App updates in place; profile, accounts, and transactions are intact
- [ ] About → App Update: update prompt appears for a newer release; Cancel snoozes it
