# TakaGelo Native

Framework-only native Android rewrite of TakaGelo: Kotlin + Android SDK
framework APIs, **no app dependencies**. UI components live in the
`:framework` module (`framework/`, package `com.takagelo.framework`):
`Ui` (topbar/screen/buttons/prefs), `TkTheme` (design tokens),
`SegmentedControl`, `LabeledInput`, `TkList` rows/cards, `TkChip`,
`TkSheet` bottom sheets, `TkPopover` menus, `TkSearchBar`, `TkSwitch`,
`TkProgressBar`, `TkPullRefresh`, `TkSkeleton`, themes/drawables/icons. The `:app`
module only adds screens, domain logic and data. Full design:
`../NATIVE_APP_PLAN.md`; framework guide: `framework/README.md`.

## Status: Phase 1–4 complete — installable APK

Install `app/build/outputs/apk/release/app-release.apk` (137 KB) on the phone
(Android 8.0+, arm64). Debug build: `app-debug.apk` (1.1 MB).

- SQLite schema v2 (`data/DbHelper.kt`): accounts, categories, transactions,
  tags, tag_groups, transaction_tags, templates, pictures, meta (v1→v2 upgrade keeps data)
- Domain: `Money` (integer poisha), `BalanceCalculator`, `DateRanges`,
  `TransactionFilter` (type/account/amount/tag/picture/search),
  `ScheduleCalculator`, `StatisticsCalculator`, `VoiceParser`, `Csv`,
  `BackupCrypto` (pure Kotlin, unit-tested — 12 tests)
- Home screen: seeds preset accounts (Cash, bKash, Nagad, Bank) + categories
  on first launch, shows total asset, this-month income/expense, per-account
  balances; refreshes on resume; navigation to all screens below
- Transactions: list with search + type/account/tag/amount/picture filters,
  batch select (set category / delete); add/edit with Expense/Income/Transfer,
  category + account pickers, destination amount for transfers, framework
  date/time pickers, comment, soft delete, tags, picture attach
  (system picker → private files + thumbnail), GPS/Network location
- Accounts screen: add (kind, parent sub-account, currency, initial balance),
  hide/show, reorder (▲▼), delete (with its transactions), tap → statement
- Categories screen: add (2-level, by type), hide/show, delete (transactions detach)
- Tags screen: tags + groups, hide/show, delete
- Templates & schedules: save from the edit screen; due schedules auto-create
  transactions on open; tap to reuse, long-press to delete
- Reconciliation statement: opening/closing, running balance, total in/out,
  periods (this month / last 30 days / all time), mark reconciled
- Settings: dark mode, font size, hide amounts, default currency (SharedPreferences)
- Statistics (Phase 3): period/group/chart pickers (bar, pie, monthly trend —
  all hand-drawn Canvas views in `ui/charts/`), breakdown with percentages,
  manual exchange-rate conversion to the default currency
- Calendar: month grid with per-day income/expense, tap a day to list it
- Voice input (`ui/manage/VoiceActivity` + `domain/VoiceParser`): SpeechRecognizer
  (bn-BD) or typed text → type/amount/account/category → prefilled edit form
- PIN lock (Phase 4): 6-digit PBKDF2-hashed PIN in Settings, lock screen at
  launch (`ui/lock/`)
- Data (Phase 4, `ui/manage/DataActivity`): CSV export/import (own parser,
  header mapping, auto-create accounts/categories), encrypted backup/restore
  (PBKDF2 + AES-GCM passphrase files via Storage Access Framework)
- Exchange rates screen: manual rates per currency
- Release APK currently **137 KB**, debug APK **1.1 MB** (grows with features/data)

Not verified on a real device/emulator yet — first phone install is the
physical test. See `../NATIVE_APP_PLAN.md` §9.

## Build

```bash
export JAVA_HOME=/home/pr0xy/android-tools/jdk-21.0.13.1+2   # any JDK 17+
export PATH="$JAVA_HOME/bin:$PATH"
cd native-app
./gradlew :app:testDebugUnitTest :app:assembleDebug :app:assembleRelease
ls -lh app/build/outputs/apk/debug app/build/outputs/apk/release
```

Requires Android SDK 35 + build-tools 35 (`local.properties` next to this
file points at the SDK; it is git-ignored).
