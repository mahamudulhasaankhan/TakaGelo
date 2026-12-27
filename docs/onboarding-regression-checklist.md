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

## F. Voice input

- [ ] Add Transaction → tap amount → mic button visible; first tap shows the
      voice disclosure dialog; OK starts listening, Cancel does not
- [ ] Say "৮০ টাকা লাঞ্চ" (or English equivalent): amount fills in the pad;
      closing the pad shows amount 80, comment set, and (new transaction)
      type/category applied
- [ ] Say something without an amount: toast shows and nothing changes
- [ ] Deny microphone permission: error toast, keyboard entry still works
- [ ] Transfer: destination amount pad mic fills destination amount only
- [ ] Home center-button mic mode and SpeechRecognitionSheet still work
- [ ] Other pads (Account balance, Budget, filters, exchange rate) show the
      hide (⌄) button but no mic button
- [ ] Hide (⌄) button closes the keypad in one tap on every pad

## G. Monthly budget

- [ ] Settings → Monthly Budget: Total Budget row is not tappable/editable
- [ ] Set two category budgets (e.g. 500 + 300): Total shows 800
      (spent / 800, progress bar matches)
- [ ] Edit a category budget via the custom number pad: total updates
- [ ] Delete a category budget (0): total drops by that amount
- [ ] Add an expense in an unbudgeted category: total percent unchanged,
      category rows unchanged, month expense elsewhere still counts it
- [ ] Home Monthly Budget widget and Android home-screen widget show the
      same derived total; kill app, change device date past midnight:
      widget month figures reset (date-change receiver)
- [ ] Account with a foreign currency: budget progress converts amounts
      (or falls back to raw amounts when no rate is available)

## E. Upgrade path (critical)

- [ ] Install the previous release, add some data, then install the new APK over it (no uninstall)
- [ ] App updates in place; profile, accounts, and transactions are intact
- [ ] About → App Update: update prompt appears for a newer release; Cancel snoozes it
