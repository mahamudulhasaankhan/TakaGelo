# TakaGelo Changelog

## v1.3.21
- **Fix popover positioning on cached pages:**
  - Updated `HomePage.vue` (`openTransactionTemplatePopover()`) and `transactions/EditPage.vue` (`quickSave()`) to anchor popovers directly to the active button element inside `.page.page-current`, preventing Framework7 global-ID lookups from resolving to stale cached page instances (which placed popovers at the top-left corner)

## v1.3.20
- **Consistent signed total liabilities:**
  - Updated `totalLiabilities` calculation in `src/stores/account.ts` to sum raw signed balances (`add` instead of `subtract`) so the liabilities total matches the signed debt account rows (`Net = Assets + Liabilities(signed)`)

## v1.3.19
- **Fix frozen UI backdrop & stuck pull-to-refresh:**
  - Updated `isModalShowing()` (`src/lib/ui/mobile.ts`) to count only real modals (excluding `.toast.modal-in`), preventing `pageBeforeOut` from leaving an invisible blocking backdrop over the page when navigating while a toast is visible
  - Updated `showToast()` (`src/lib/ui/mobile.ts`) to close any already-visible toast instead of stacking duplicates
  - Added `reloadInFlight` guard and `doneOnce()` completion wrapper in `HomePage.vue` and `transactions/ListPage.vue` so concurrent pull-to-refresh calls never wedge the PTR layer

## v1.3.18
- **Signed balance display for Debt accounts:**
  - Added `isSignedDebtAccount()` in `src/stores/account.ts` so `DebtAccount` accounts display and total their raw signed balance (e.g. `-৳2,000` = `৳2,000` borrowed, `+৳2,000` = `৳2,000` lent), while credit cards and other liabilities keep the positive outstanding-balance convention

## v1.3.17
- **Fix `৳0` balance bug on auto-managed Savings & Loans sub-accounts:**
  - Set `balanceTime: 0` when creating auto-managed loan (`src/lib/loanTransfer.ts`) and savings (`src/lib/savingsTransfer.ts`) sub-accounts so the founding transaction (whose timestamp is earlier than save time) is never dropped
  - Updated `balanceAt()` (`src/lib/local/adapterOutputs.ts`) to always count from `balanceTime: 0` for existing `takagelo-loan-sub` and `takagelo-savings-sub` accounts so previously created sub-accounts show accurate balances immediately
  - Moved `LOAN_SUB_ACCOUNT_COMMENT` / `SAVINGS_SUB_ACCOUNT_COMMENT` into `src/lib/local/adapterHelpers.ts` (re-exported from `loanTransfer.ts` / `savingsTransfer.ts`) to prevent circular imports
  - Added regression coverage in `src/lib/local/__tests__/local.test.ts`

## v1.3.16
- **Sub-account exclusion & clear-data split cascade fixes:**
  - `amountsForRange()` (`src/lib/local/adapter.ts`) now expands `exclude_account_ids` to descendant sub-accounts so excluding a parent account (e.g. `Loans`) also excludes its sub-account transactions
  - `v1/data/clear/transactions.json` now also clears `sharedExpenses` and `settlements` (keeping friends, accounts, and categories)
  - `v1/data/clear/transactions/by_account.json` now expands to descendant sub-accounts and cascade-deletes split-linked transactions cleanly
  - Hidden the **Duplicate** actions on the transaction View screen for split-linked transactions (`EditPage.vue`)
  - Added regression tests covering all three behaviors in `src/lib/local/__tests__/local.test.ts`

## v1.3.15
- **Parent sub-account balances & split-bill lifecycle hardening:**
  - `balanceAt()` (`src/lib/local/adapterOutputs.ts`) now sums descendant sub-account balances into parent accounts (e.g. `Loans` includes `Loans › <Person>`), and `filterTransactions()` expands account IDs to descendants via `expandAccountIds()` (`src/lib/local/adapter.ts`)
  - Deleting an account or category referenced by a split bill now cascade-deletes those split records and linked transactions cleanly
  - Batch transaction updates now explicitly reject split-linked transactions instead of silently skipping them
  - `deleteSharedExpense()` and `deleteSettlement()` (`src/stores/friend.ts`) now also remove orphaned transactions carrying the matching `linkedSplitId`
  - Hidden the **Duplicate** swipe action for split-linked transactions in `transactions/ListPage.vue` (and routed `duplicate()` to the split record as a safeguard)
  - Added/updated regression tests in `src/lib/local/__tests__/local.test.ts`

## v1.3.14
- **Split-bill cascade delete:**
  - Deleting a split-linked transaction from the Transactions list now cascade-deletes the entire split bill (owner `sharedExpenses`/`settlements` record and all sibling linked transactions) via `deleteTransactionCascade()` in `src/lib/local/adapter.ts`
  - Added a clear split-bill deletion warning in the delete action sheet and automatic list reload after deletion in `src/views/mobile/transactions/ListPage.vue`
  - Updated unit tests in `src/lib/local/__tests__/local.test.ts` (keeping `fromFriendSplit: true` single-transaction bypass intact)
  - Synced the new warning translation key across all 29 locale JSON files

## v1.3.13
- **Local Backup UI, Bangla Locale Expansion, and Currency Rounding:**
  - Added **Export Encrypted Backup (`.takagelo`)** and **Import Encrypted Backup (`.takagelo`)** buttons to `DriveSyncSettingsPage.vue`, with file picker + decrypt preview confirmation dialog before merging
  - Expanded `src/locales/bn.json` with 63 additional Bangla translations covering local backup, theme, balances, reconciliation, filters, export/import, splits/friends, loans/savings, and calendar labels
  - Wired currency-aware decimal rounding (`ALL_CURRENCIES[currencyCode]?.fraction`) into `reconciliation_statements.json` in `src/lib/local/adapter.ts` (e.g. KWD 3 decimals, BDT 2 decimals)
  - Synced 7 new local-backup UI translation keys across all 29 locale JSON files

## v1.3.12
- Added **Bengali (`বাংলা` / `bn`)** language support:
  - Created `src/locales/bn.json` with 100% key parity against `en.json` and ~190 core Bangla translations covering Navigation, Home, Accounts, Transactions, Categories, Savings & Loans Transfers, Budget, App Lock / Change PIN / Forgot PIN warning, Google Drive Sync & Backup Preview, App Update, Onboarding, and nested `category.*` Savings labels
  - Registered `'bn'` (`bn-BD`, LTR) in `src/locales/index.ts` so users can select **বাংলা** directly in Language settings

## v1.3.11
- **Security & Reliability Polish + Tech Debt Cleanup:**
  - **Auto-Update SHA-256 CI integration:** `.github/workflows/build-android.yml` now generates and attaches `TakaGelo.apk.sha256` to every Android release, and `src/lib/appUpdate.ts` automatically fetches and passes it to `AppUpdatePlugin` for checksum verification (gracefully skipped for older releases)
  - **Drive Backup Restore Preview:** Added `previewDriveBackup()` (`src/lib/local/drive.ts`) and updated `DriveSyncSettingsPage.vue` to show active transactions/accounts/categories counts and last-updated time in a confirmation dialog before restoring
  - **Local Encrypted `.takagelo` Backup Helper:** Added `src/lib/local/localBackup.ts` (reusing AES-256-GCM + PBKDF2 600k from `crypto.ts`) for exporting and previewing local encrypted `.takagelo` backup files (Android `Documents/TakaGelo/` or web download fallback) with unit tests
  - **Cleanup:** Removed stale unused `@capacitor-community/speech-recognition` entry from `package-lock.json` (kept `voiceParser.ts`/`voiceSplitParser.ts`/`voiceApply.ts`, which power offline quick text entry in `QuickTextEntrySheet.vue` and `HomePage.vue`)
  - Synced 4 new restore-preview translation keys across all 28 locale JSON files

## v1.3.10
- Completed the remaining App Lock UX items on top of **v1.3.9** at-rest encryption:
  - Added an explicit **Forgot PIN = permanent local data loss (unless backed up to Google Drive with passphrase)** warning on the App Lock settings screen and inside the Enable / New PIN sheets (`ApplicationLockPage.vue`)
  - Added a direct **Change PIN** flow (`rewrapTokenWithPin()` in `userstate.ts` + `rewrapAtRestEncryption()`) that re-encrypts the unlocked session token and re-wraps only the 32-byte DEK without rewriting the entire database (and re-wraps DeviceLock when `device+pin` is active)
  - Synced all 8 new App Lock / Change PIN strings across all 28 locale JSON files

## v1.3.9
- Major **stability, money calculation, data integrity, security, and UI/UX polish** release (Batches 0–5):
  - **At-rest encryption (App Lock):** Added envelope DEK encryption (`src/lib/local/storeEncryption.ts`, `src/lib/local/storeLockBridge.ts`, `EncryptedPersistenceAdapter`) — a random 256-bit AES-256-GCM DEK encrypts the local snapshot at rest, wrapped via PBKDF2-HMAC-SHA256 (600,000 iterations) from the unified app-lock secret (PIN, DeviceLock, or WebAuthn), with automatic zero-loss plaintext migration, RAM-only DEK cleared on lock/timeout, and DEK re-wrapping on lock-type change
  - **Crash & transfer fixes:** Fixed reversed month range infinite loop (`datetime.ts`), defaulted omitted `destinationAmount` on transfers to `sourceAmount` (`adapter.ts`), and fixed comma-grouped budget parsing like `1,000` (`budget.ts`)
  - **Money calculation fixes:** Switched savings/loan net calculations to canonical `balanceAt()` (including opening balance), made Single→Multi sub-account upgrades atomic with `store.withLock()`, fixed move-all self-transfer double-put, implemented reconciliation statement inflows/outflows/date filters, aligned budget & spending insights to fixed `Asia/Dhaka` (`UTC+6`) timezone, clamped billing-cycle dates `29–31`, hardened `roundMoney()` half-up rounding, fixed DST daily window bounds, and added `formatAmountWithCurrency()` (KWD 3-decimal support)
  - **Data integrity & sync:** Guarded `persist()` against overwriting data after load failure, added Drive sync single-flight lock and `markSynced()` race fix, converted `clear()` to tombstones for delete propagation, and added remote snapshot collection allowlist + future-timestamp validation
  - **Security hardening:** Blocked plaintext downgrade over encrypted Drive backups, warned on unencrypted Drive uploads and skipped unencrypted auto-backup, logged `secureSecrets` plugin failures, enforced HTTPS-only + APK package check + SHA-256 verification before marking updates complete (`AppUpdatePlugin.java`), fixed `DeviceLockPlugin.java` per-call `AtomicBoolean` settlement race, hid home widget balances when locked, tightened `file_paths.xml`, and upgraded Drive backup PBKDF2 to 600,000 iterations (with 210k legacy compat)
  - **UI/UX & i18n polish:** Fixed `routeBackOnError` watcher leak guard, added missing `:key` on statistics `v-for`, trimmed whitespace-only names, HTML-escaped `showPrompt()` values, added infinite-scroll listener cleanup, fixed transaction comment clear & `tagIds` null-safety, fixed ASCII word-boundary matching in `voiceParser.ts`, and synced 68 missing `tt(...)` keys across all 28 locale files

## v1.3.8
- Fixed missing `category.*` translation lookup for **Savings** preset transfer categories (`Savings`, `General Savings`, `Study Fund`, `Emergency Fund`, `Goal / Purchase`, `Travel`, `Investment`, `Withdraw Savings`) by adding all 8 keys inside the nested `category` object across all 28 locale JSON files

## v1.3.7
- Polished native **Savings** and **Loan & Debt** auto sub-account Transfers to feel effortless:
  - Auto pre-selected **`Loans`** as Destination (`Lending Money` / `Repayment`) or Source (`Borrowing Money` / `Debt Collection`) in `EditPage.vue`
  - Added a live preview helper badge before saving (showing target sub-account, current balance, and **`Will auto-hide at 0`** when emptying)
  - Added polite over-withdraw / over-repay warning (**`Only available: ...`**) and a 1-tap **`Fill remaining`** chip
  - Added 1-tap **`Withdraw`** (Savings sub-accounts) and **`Settle Up`** (Loan sub-accounts) swipe actions in `accounts/ListPage.vue` that open Transfer pre-filled with the exact remaining amount, and hid raw `takagelo-savings-sub` / `takagelo-loan-sub` comments from sub-account footers
  - Added `syncManagedSubAccountVisibility()` in `transactions/ListPage.vue` so deleting a full withdrawal/repayment automatically restores (un-hides) the sub-account
  - Synced 8 new helper keys across all 28 locale JSON files

## v1.3.6
- Added **automatic Loan & Debt sub-account lifecycle** with a dedicated **`Person Name`** field and 1-tap suggestion chips in `EditPage.vue` (`src/lib/loanTransfer.ts` + `src/lib/__tests__/loanTransfer.test.ts`):
  - Selecting any **`Loan & Debt`** Transfer category (`Lending Money`, `Borrowing Money`, `Repayment`, `Debt Collection`) shows a clean **`Person Name`** input + clickable suggestion chips from previous loan names & friends (keeping **Description** completely free for notes)
  - Automatically creates/reuses **`Loans › <Person>`** sub-accounts (safely upgrading single accounts to Multi-sub-accounts with existing balance preserved in `Main`)
  - Automatically hides the person sub-account when its net balance reaches `৳0` on repayment/collection (and automatically restores it if loaned to again)
  - Synced 3 new keys (`Person Name`, `Loan with`, `Settled with`) across all 28 locale JSON files

## v1.3.5
- Fixed duplicate category creation in `categories/PresetPage.vue`: **Add Default Categories** now skips any preset category group whose name already exists (case-insensitive) and shows **`Default categories already added`** if none are missing

## v1.3.4
- Added **automatic Savings sub-account lifecycle** for native Transfers (`src/lib/savingsTransfer.ts` + `src/lib/__tests__/savingsTransfer.test.ts` + `EditPage.vue`):
  - Saving via **Transfer** with any `Savings › <Category>` (e.g. `Study Fund`, `Emergency Fund`, `General Savings`) automatically creates/reuses a matching sub-account inside the chosen destination bank/wallet (safely upgrading single accounts to Multi-sub-accounts with existing balance & history moved to `Main` — zero data loss!)
  - Added **`Withdraw Savings`** sub-category under `Savings` in `src/consts/category.ts`: withdrawing a savings sub-account down to `৳0` automatically hides it from the Accounts list while preserving past history (and automatically restores it if saved to again)
  - Synced 4 new keys (`Withdraw Savings`, `Main`, `Saved to`, `Withdrawn from`) across all 28 locale JSON files

## v1.3.3
- Added **Add Default Categories** to the **`⋮` More** menu in `categories/ListPage.vue` so existing users can add newly introduced default category groups (like **`Savings`**) anytime in 1 tap

## v1.3.2
- Added a default **`Savings`** Transfer category group (between `Loan & Debt` and `Miscellaneous`) in `src/consts/category.ts` with 6 sub-categories: **General Savings**, **Study Fund**, **Emergency Fund**, **Goal / Purchase**, **Travel**, and **Investment** — automatically available in first-install setup and **Add Default Categories**
- Synced 7 new Savings Transfer category keys across all 28 locale JSON files

## v1.3.1
- Removed the separate **Loans (Dhar / Haolat)** and **Savings Goals** modules (8 files, routes, Settings links, `adapterHelpers.ts` collections, `accounts/ListPage.vue` Loan hooks, and 31 unused locale keys across all 28 locales) — keeping the app lightweight and simple using built-in **Accounts + Transfer**
- Renamed the `Receivables` account category (`AccountCategory.Receivables`) directly to **`Split Account`** in `src/core/account.ts` so it consistently displays as **Split Account** everywhere (while keeping the signed net balance `+৳X` / `−৳Y` intact)

## v1.3.0
- Added **Savings Goals** module (`/savings/list`):
  - Added `savingsGoals` and `savingsContributions` collections in `src/lib/local/adapterHelpers.ts`, pure math helpers + unit tests (`src/lib/savingsGoals.ts`, `src/lib/__tests__/savingsGoals.test.ts`), and Pinia store (`src/stores/savingsGoal.ts`)
  - Added `src/views/mobile/savings/ListPage.vue` with dark/light-safe **Total Saved** hero card, per-goal progress bars, `Goal reached!` badge at 100%, deadline/daily-needed offline calculator, color picker, **Add Goal** sheet, **1-tap Add Money / Withdraw** sheet, swipe actions, and collapsible **Archived** section with **Restore**
  - Added **`Savings Goals`** link right next to **`Monthly Budget`** under **User** in `SettingsPage.vue`
  - Synced 18 new Savings Goals UI keys across all 28 locale JSON files

## v1.2.99
- Added **Loans (Dhar / Haolat)** module — completely separate from Split Expense with its own dedicated hidden system account **`Loan Account`** (`AccountCategory.DebtAccount`, `takagelo-loan-system`):
  - Added `loans` and `loanRepayments` collections in `src/lib/local/adapterHelpers.ts`, pure math helpers + unit tests (`src/lib/loans.ts`, `src/lib/__tests__/loans.test.ts`), and Pinia store (`src/stores/loan.ts`)
  - Giving/taking a loan and partial/full repayments record real internal **Transfers** (`wallet ↔ Loan Account`) so wallet balances stay 100% accurate without polluting Income/Expense Statistics
  - Added `src/views/mobile/loans/ListPage.vue` (`/loan/list`) with dark/light-safe Net Balance hero card (`I get` / `They get`), filter tabs (`All | I gave | I took | Settled`), partial repayment progress bars, `Add Loan` sheet, 1-tap `Repay` sheet, and swipe `Delete`
  - Added **`Loans`** link under **User** in `SettingsPage.vue`, and wired **`Loan Account`** header + signed net balance (`+৳X` / `−৳Y`) in `accounts/ListPage.vue` (tap opens `/loan/list`)
  - Synced 13 new Loan UI keys across all 28 locale JSON files

## v1.2.98
- Fixed dark/light mode styling on **Split Expense** (`friends/ListPage.vue`): replaced hardcoded `#fff` fallback on `.split-hero-card` with `var(--f7-block-strong-bg-color)` and added explicit `:global(.dark)` overrides for the hero card and balance pills
- Replaced ambiguous `Owes you` / `You owe` labels with crystal-clear **`I get`** / **`They get`** wording across hero caption, friend row pills, recent bills, and Friend Detail (`friends/DetailPage.vue`)
- Added clear bill math on **Recent Split Bills** (`Bill ৳100 · Rahim paid: ৳0` with `I get ৳50` / `They get ৳50` badge) and **Friend Detail** history rows (`Bill ৳100 · Should pay: ৳50 · Paid: ৳0` / `Bill ৳100 · My share: ৳50 · Paid: ৳100`)
- Synced 7 new keys (`I get`, `They get`, `I paid`, `Should pay`, `Bill`, `Paid`, `My share`) across all 28 locale JSON files

## v1.2.97
- Polished **Split Expense** (`friends/ListPage.vue`) with a calm, polite UX:
  - Added a highlighted **Net Balance** hero summary card with friendly caption (`Owes you` / `You owe` / `Everyone is all settled up`) and `To receive` / `To pay` mini-pills
  - Replaced plain friend balance text with soft colored pill badges (`+৳X` / `−৳Y` / `Settled`) and added a quick **Settle Up** swipe action
  - Collapsed maintenance buttons (`Check records`, `Merge friends`) into a clean **Tools** accordion with friendly status text (`Everything looks balanced!`)
  - Updated **Friend Detail** (`friends/DetailPage.vue`) labels to `Owes you` / `You owe` / `No pending balance` and `Send gentle reminder`
- Showed **`You paid: ৳X`** right next to **`Your share: ৳Y`** on split expense rows in `transactions/ListPage.vue` (and ensured the hint displays even when description/comment is empty)
- Synced 9 new polite Split Expense keys across all 28 locale JSON files

## v1.2.96
- Added **jsDelivr CDN mirror** (`cdn.jsdelivr.net/gh/.../package.json`) fallback in `src/lib/appUpdate.ts` so update checks avoid the 60 req/hr GitHub REST API rate limit when `raw.githubusercontent.com` is unreachable
- Fixed the **Android WebView `HEAD` CORS false-negative** in `src/lib/appUpdate.ts`: only explicit HTTP `404` suppresses an update prompt; CORS/redirect errors on GitHub's S3 download redirect no longer silently hide available updates
- Updated stale cache interval doc comment to match the actual `30 minutes` interval

## v1.2.95
- Updated app tagline and meta description from **"Voice Expense Manager"** to **"Personal Expense Manager"** in `src/mobile.html` and across all 28 locale JSON files
- Removed unused voice/speech locale keys (`speechRecognition` block, `Center: Voice Full Entry (Mic)`, and Center Button voice footer description) across all 28 locale JSON files
- Removed the leftover `Speech Recognition` option from `src/consts/overview_layout.ts`, dead voice CSS from `NumberPadSheet.vue`, and renamed `onSpeechRecognitionConfirm` to `onQuickTextConfirm` in `HomePage.vue`

## v1.2.94
- Upgraded **Split Expense** (`friends/ListPage.vue`):
  - Added **Net Balance** (`+৳X` / `−৳Y`) to Summary and moved **New Split Bill** + **Groups** side-by-side right underneath
  - Added reason subtitles to friend rows (`2 bills · Last: Lunch (৳300)` or `All settled up`)
  - Added a **Recent Split Bills** section (latest 5 bills, tap to open/edit)
  - Moved maintenance buttons (`Check records`, `Merge friends`) into a clean **Tools** section at the bottom
- Upgraded **Friend Detail** (`friends/DetailPage.vue`):
  - Added **Bills / Settled total** breakdown under Balance
  - Rewrote expense history subtitles into plain human-readable text (`You paid ৳300 · Their share: ৳150 · bKash` / `They paid ৳300 · Your share: ৳150`)
  - Made expense history rows **tappable** to open/edit directly (in addition to swipe actions)
- Synced 10 new Split Expense UI keys across all 28 locale JSON files

## v1.2.93
- Renamed the `Receivables` category header to **Split Account** in `accounts/ListPage.vue` when it contains only the system Split Expense account (synced `"Split Account"` across all 28 locale JSON files)
- Displayed the signed net split balance (`+৳X` / `-৳Y` / `৳0.00`) on **both** the **Split Account** category header and the **Split Expense** account row

## v1.2.92
- Removed the leftover `TakaGeloWidgetProvider.QUICK_ACTION_VOICE` reference in `android/app/src/main/java/com/takagelo/personal/MainActivity.java` that broke the `v1.2.91` Android release build

## v1.2.91
- Replaced the bottom `+` button long-press Voice/Quick Text options with 4 clean quick shortcuts (`Expense`, `Income`, `Transfer`, `Split`) in `HomePage.vue`, and added `?tab=split` support in `EditPage.vue`
- Removed the **Center Button** setting from `SettingsPage.vue` and deleted unused `src/lib/quick_action.ts`
- Removed Voice / Mic / Speech Recognition across the entire app:
  - Deleted `SpeechRecognitionSheet.vue` and `src/lib/speech.ts`, unregistered from `mobile-main.ts`, disabled `isTransactionFromSpeechRecognitionEnabled()`
  - Removed the mic button, voice props/emits, and speech handlers from `NumberPadSheet.vue`, `EditPage.vue`, `SplitAddPage.vue`, `AddTransactionButtonWidget.vue`, and `NumberPadSheet.test.ts`
  - Removed `@capacitor-community/speech-recognition` from `package.json`, removed `RECORD_AUDIO` permission & `RecognitionService` query from `AndroidManifest.xml`, and removed the `Voice` button from the Android home widget (`widget_takagelo.xml`, `TakaGeloWidgetProvider.java`) so `+ Expense` and `+ Split` sit cleanly side-by-side

## v1.2.90
- Added two compact text size presets (`XXSmall` `type: -2` and `XSmall` `type: -1`) in `src/core/font.ts`, `src/styles/mobile/font-size-xx-small.scss`, and `src/styles/mobile/font-size-x-small.scss` with tighter row heights, icons, tabbar height, and live preview support
- Added `getAutoDefaultFontSize()` in `src/core/setting.ts` to auto-select the best initial text size based on the phone's effective viewport width (`<320px` `XXSmall`, `<360px` `XSmall`, `<390px` `Small`, `>=390px` `Default`) while keeping full manual slider control
- Updated `TextSizeSettingsPage.vue` slider scale steps (`8`) and `Default` label offset (`37.5%`)
- Removed the footer description text under **Center Button** in `SettingsPage.vue` for a cleaner UI

## v1.2.89
- Moved **Monthly Budget** from the `Application` section into the **User** section in `SettingsPage.vue`
- Moved **Preferences** directly after **Theme** in `SettingsPage.vue`
- Moved **Exchange Rates Data** into the **Exchange Rates Data Page** section inside `PreferencesSettingsPage.vue` (and cleaned up unused exchange-rate imports from `SettingsPage.vue`)

## v1.2.88
- Fixed horizontal touch swipe tab switching in `EditPage.vue` on Android WebView:
  - Added `touch-action: pan-y` on `.editor-tab-swipe-surface`
  - Switched `@touchmove.passive` to non-passive `@touchmove` with `event.preventDefault()` / `event.stopPropagation()` once horizontally locked to prevent WebView `touchcancel` and `mdSwipeBack` clashes
  - Tuned thumb-friendly lock (`8px`, `0.9x` angle) and commit thresholds (`38px` distance or fast flick `24px` at `>= 0.25 px/ms`) plus `touchcancel` recovery
  - Returned `undefined` from `tabSwipeStyle` when idle so inline `transform`/`transition` no longer fights CSS `@keyframes` slide-in animations

## v1.2.87
- Routed split-linked transactions directly to `/friend/split/add?id=<splitId>` (or `/friend/detail?id=<friendId>` for settlements) on tap and swipe **Edit** in `transactions/ListPage.vue` — eliminating the flash through the Expense page
- Added a safe `onPageAfterIn()` fallback redirect in `EditPage.vue` for split-linked transactions opened from any other route
- Kept all 4 tabs (`Expense | Income | Transfer | Split`) visible in both `EditPage.vue` (View/Edit modes) and `SplitAddPage.vue` (Edit mode), with only the active transaction/split tab enabled and the other 3 dimmed/disabled

## v1.2.86
- Added smooth damped rubber-band horizontal swipe drag (`±52px`) and `220ms cubic-bezier(0.22, 1, 0.36, 1)` directional slide-in animations for both swipe and tap tab switching in `EditPage.vue`
- Displayed the real net balance (`totalReceivable - totalPayable`) and `Receivable: ... · Payable: ...` footer on the `Split Expense` system account in `accounts/ListPage.vue` (tapping opens `/friend/list`), replacing `0` and the raw `takagelo-split-system` comment
- Renamed `Friend Split` / `Friends & Splits` to `Split Expense` (and short `Split` where space is tight) across UI, widgets, error messages, and all 28 locale JSON files, with automatic migration of existing stored `'Friend Split'` system account names

## v1.2.85
- Hid internal split `Transfer` rows in `transactions/ListPage.vue` (keeping them intact in the database so wallet and split balances stay 100% accurate, and keeping settlement transfers visible)
- Displayed the **full shared bill amount** (e.g., `৳100.00`) on split expense rows in `transactions/ListPage.vue` alongside a `Your share` hint, while Statistics/Budgets continue to count only the user's real share

## v1.2.84
- Added horizontal touch swipe tab switching (`Expense ↔ Income ↔ Transfer ↔ Split` in Add mode, `Expense ↔ Income ↔ Transfer` in Edit mode) with subtle haptic feedback (`navigator.vibrate(10)`) in `EditPage.vue`
- Added guards to ignore vertical scrolling, left-edge swipe-back gestures (`<= 30px`), text inputs, and open modals/sheets/popovers

## v1.2.83
- Extracted Split-only UI and math into a reusable `src/components/mobile/SplitExpenseSection.vue` component
- Made **`Split`** a true **in-place 4th tab** inside `EditPage.vue` (`Expense | Income | Transfer | Split`) — zero page navigation, zero animation, zero reload, identical top card (Amount, Voice mic, Category, Account, Date/Time, Location, Tags, Description), and shared Post-Save Summary sheet
- Kept `SplitAddPage.vue` intact for existing `/friend/split/add?id=...`, `?duplicateId=...`, and `?friendId=...` routes

## v1.2.82
- Added **`Split`** as the 4th tab in the top segmented bar (`Expense | Income | Transfer | Split`) in both `EditPage.vue` and `SplitAddPage.vue` (Add mode), so `+`, Voice, and Quick Text all show all 4 options and allow seamless tab switching
- Updated `openSplitFromExpense()` in `EditPage.vue` to work even when `amount === 0` (prefilling draft data when present)
- Added `"Split"` key across all 28 locale JSON files

## v1.2.81
- Matched `SplitAddPage.vue`'s top card to `EditPage.vue`: added `text-expense` color on the Total Amount row, enabled the voice mic button on the number pad (`onVoiceResult` fills amount, title, account, and category), and rendered categories with the `Primary > Secondary` chevron separator

## v1.2.80
- Added the `"Relock After"` translation key (English fallback) across all 27 non-English locale files to restore locale parity

## v1.2.79
- Extracted data-category/amount-range helpers (`buildInsightsExplorerMatchContext`, `calculateAmountRanges`, `getDataCategoryInfo`, `addTransactionToFilteredList`, `addTransactionToCategoriedDataMap`, `buildAllAmountRanges`) from `src/stores/explorer.ts` into `src/stores/explorerHelpers.ts`; store now passes an `ExplorerHelpersDeps` object (incl. current exploration) to the helpers

## v1.2.78
- Added Expense/Income/Transfer shortcuts and Split Bill to the add-transaction popover in `AddTransactionButtonWidget.vue`; replaced Split Bill with type shortcuts in the HomePage tabbar long-press popover
- Made the application-lock relock timeout configurable (1/5/15/30 minutes) via `appLockRelockAfterMinutes` setting (`core/setting.ts`, `lib/settings.ts`, `stores/setting.ts`), with a segmented selector on `ApplicationLockPage.vue`

## v1.2.77
- Split `src/models/transaction.ts` into focused modules (`transactionCore.ts`, `transactionAmounts.ts`, `transactionRequests.ts`, `transactionResponses.ts`, `transactionStatistics.ts`)
- Extracted linked-transaction creation/rollback/deletion helpers from `src/stores/friend.ts` into `src/stores/friendTransactions.ts`

## v1.2.76
- Added 5-minute background auto-relock (`markAppBackgrounded` / `relockAppIfBackgroundTooLong` in `userstate.ts`, wired into `MobileApp.vue`'s `appStateChange` listener) with unit tests in `deviceLock.test.ts` and `userstateRelock.test.ts`
- Split large modules into focused files: `datetimeNative.ts`, `explorerConditions.ts`, `explorerInfo.ts`, `explorerQuery.ts`, and `explorerTypes.ts`
- Added loading skeleton placeholder to `exchangerates/ListPage.vue` and accessibility fixes on `AboutPage.vue` and `UserProfilePage.vue`
- Added `rollup-plugin-visualizer` and `npm run build:analyze` (`ANALYZE=1 vite build` → `dist/stats.html`) in `vite.config.mts`

## v1.2.75
- Lazy-loaded heavy mobile components (`MapView`, charts, `MapSheet`, AI/Speech sheets) via `defineAsyncComponent` with `LoadingSkeleton.vue` in `src/mobile-main.ts` to shrink the initial bundle and speed up startup
- Split `src/lib/services.ts` into focused domain modules (`servicesHttp`, `servicesAuth`, `servicesAccount`, `servicesCategory`, `servicesTransaction`, `servicesExplorer`, `servicesImport`, `servicesData`, `servicesMisc`) with unit tests in `src/lib/__tests__/services.test.ts`
- Extracted shared `TypeAndNameRegistry` helper in `src/core/base.ts` and reused it across `color.ts`, `image.ts`, `template.ts`, and `transaction.ts` with unit tests in `src/core/__tests__/typeAndName.test.ts`

## v1.2.74
- Synced the `"Edit Settlement"` translation key across all 28 locale JSON files to maintain locale parity

## v1.2.73
- Fixed Framework7 router freeze/crash when editing a split-linked transaction from `EditPage.vue` by moving the auto-redirect out of the `{ immediate: true }` setup watcher into `onPageAfterIn()` (deferred via `setTimeout(..., 0)` so the page transition finishes first)

## v1.2.72
- Updated split-linked transactions in `EditPage.vue` to track the exact `linkedSplitId` and route directly to `/friend/split/add?id=<splitId>` for shared expenses or `/friend/detail?id=<friendId>` for settlements
- Changed the warning banner button to `Edit Split Bill` and added automatic redirect (`reloadCurrent: true`) when opening a split-linked transaction in `Edit` mode

## v1.2.71
- Added standalone `authenticate()` method to `DeviceLockPlugin.java` and `authenticateWithDeviceLock()` helper in `src/lib/deviceLock.ts` (`BIOMETRIC_STRONG | DEVICE_CREDENTIAL`)
- Updated transaction deletion in `ListPage.vue` to always try Device Lock (biometric / screen lock) first when available on the phone — even if Device Lock isn't toggled on inside Application Lock — and fall back cleanly to App PIN with error logging

## v1.2.70
- Added `<queries>` declaration for `android.speech.RecognitionService` in `AndroidManifest.xml` so voice recognition is visible on Android 11+ (API 30+)
- Added automatic fallback from headless (`popup: false`) to native Android speech dialog (`popup: true`) in `src/lib/speech.ts`
- Fixed duplicate speech listener accumulation on repeated mic taps in `NumberPadSheet.vue`

## v1.2.69
- Removed the App PIN re-entry prompt when saving/editing transactions in `EditPage.vue` (once unlocked, saving is immediate)
- Added a post-save Summary sheet in `EditPage.vue` showing the saved amount, category, and account with `Add Another` and `Back to Home` buttons (dismissing also returns to Home)
- Updated transaction deletion lock in `ListPage.vue` to accept either **Device Lock** (biometric / screen lock) or **App PIN** fallback, and to allow direct deletion when Application Lock is disabled
- Added `"Add Another"` and `"Back to Home"` keys across all 28 locale files

## v1.2.68
- Permanently fixed `Multiple` payer panel placement in `SplitAddPage.vue` by wrapping `Single` and `Multiple` panels inside a stable `<div class="payer-mode-panel">` container and moving `<f7-actions>` to the bottom of the page
- Removed the redundant `50/50`, `You paid all`, and `Friend paid all` preset button row and its unused helper functions from `SplitAddPage.vue`

## v1.2.67
- Polished `Multiple` payer mode in `SplitAddPage.vue`: added visible rounded input borders, moved `Paid remaining` directly beneath the `Multiple` paid list (with a `Select a friend` hint when empty), kept `Share remaining` under `How to split?`, and scoped quick-fill presets to `Single` mode

## v1.2.66
- Added optional **Smart Offline Spending Insights** Home Screen Layout widget (`spendingInsights.ts`, `SpendingInsightsWidget.vue`, `OverviewWidgetType.SpendingInsights`) showing month-over-month category trend, budget pacing, and top shared-bill friend (with unit tests in `spendingInsights.test.ts` and `"Spending Insights"` across all 28 locales)
- Upgraded the native **Android Home Screen Widget** to a standard resizable 4×2 rounded frame with 3 one-tap quick action buttons (`+ Expense`, `Voice`, `+ Split`) bridged cleanly through `TakaGeloWidgetProvider.java`, `MainActivity.java`, and `HomePage.vue`

## v1.2.65
- Added swipe `Duplicate` action + pull-to-refresh on `DetailPage.vue` and `?duplicateId=` prefill support in `SplitAddPage.vue`
- Added pull-to-refresh and `Clear` filter button for empty search/filter results in `ListPage.vue`
- Added offline **Bangla Voice Split** parser (`voiceSplitParser.ts`) wired into `HomePage.vue` to detect mentioned friends, amount, category, account, and payer from speech and open `SplitAddPage.vue` prefilled
- Added **Groups / Trips** (`splitGroups.ts`, `GroupListPage.vue`, `/friend/groups`) with Drive-sync-ready `splitGroups` collection and greedy debt simplification (minimal transfers to settle group balances)
- Added `"Groups"` key across all 28 locale files and unit tests (`voiceSplitParser.test.ts`, `splitGroups.test.ts`)

## v1.2.64
- Simplified `SplitAddPage.vue` by removing the extra bottom `Add Payment` / `Paid From Accounts` section and its unused helpers (`addMyPayment`, `removeMyPayment`, `extraPaymentEntries`)

## v1.2.63
- Added inline live widget preview in Home Page Layout → Add Widget (`LayoutEditorPage.vue`): tapping a widget expands a live Home-screen preview (only one open at a time) with `Cancel` and `Add` buttons

## v1.2.62
- Added `saveBlockReasons` validation summary box with haptic feedback and last-used account memory (`takagelo_last_split_account_id`) in `SplitAddPage.vue` (plus fixed template `.value` unwrap bug on `saveBlockReasons` / `canSave`)
- Added `Share Statement` export and completion toasts (`Settled with`, `Split bill deleted`) in `DetailPage.vue`
- Added `Search friends` bar and `All` / `Receivable` / `Payable` balance filter chips in `ListPage.vue`
- Added `hideWhenEmpty` switch setting and quick `+ New Split Bill` button to `FriendSplitsWidget.vue`
- Added missing translation keys (`Single`, `Multiple`, `Save disabled`, `Share Statement`, `Receivable`, `Payable`, and toast messages) across all 28 locale files

## v1.2.61
- Fixed `SplitAddPage.vue` so the single-account payment row stays synced with `myPaidAmount` (including after presets or transaction drafts) and hides the redundant inline amount box when paying from one account
- Added a `Single` / `Multiple` payer mode toggle in `SplitAddPage.vue` with clean per-participant `Paid` inputs and automatic remainder fill for 2-person splits (e.g., entering 20 auto-fills 80 for the friend on a 100 bill)

## v1.2.60
- Removed the hardcoded Friends & Splits summary card from `HomePage.vue`
- Converted it into an optional Home Screen Layout widget (`OverviewWidgetType.FriendSplits` / `FriendSplitsWidget.vue`) that only appears when added from Preferences → Home Screen Layout

## v1.2.59
- Polished Split Bill editor (`SplitAddPage.vue`) to match the native transaction editor UX with a navbar checkmark save icon, primary Account row grouped with Category and Date/Time, Action Sheet picker for Paid By, round segmented control, extra-payment cleanup with delete icon, and live `canSave` validation

## v1.2.58
- Upgraded Split Bill page (`SplitAddPage.vue`) to match the native transaction editor UI with number pad sheet, icon-based category/account pickers, date/time picker, tags selector, multi-account payments (`myPayments`), and edit mode
- Protected split-linked transactions with `linkedSplitId`, hid/locked the `Friend Split` system account, prevented editing split transactions in `transactions/EditPage.vue` with a warning banner, and blocked deleting referenced accounts/categories
- Added Friend Split integrity check & one-tap repair (missing/orphan/legacy unmarked transactions and system account balance drift) and duplicate friend merge in `ListPage.vue`
- Added receivable/payable summary card on Home and showed payment account names, Edit action, and advance-payment confirmation on `DetailPage.vue`
- Updated all 28 locale files and expanded unit tests in `friends.test.ts` and `local.test.ts`

## v1.2.57
- Added Friends & Split Bills ledger (`friends`, `sharedExpenses`, `settlements` local collections with Google Drive sync support)
- Added Split Bill shortcut to the Home `+` button long-press menu and Friends & Splits entry in Settings
- Supported equal and exact-amount splits, single or multiple payers, per-friend net balance tracking (receivable/payable), timeline history with delete confirmation, and Settle Up transfers
- Kept personal expense statistics accurate by booking only the user's own share as expense and mirroring net split position in a single `Friend Split` system account (using minor units across all transactions and UI formatting)
- Added unique per-transaction `clientSessionId` generation and partial-failure rollback when creating linked split transactions or settlements
- Added i18n keys across all locale files and unit tests in `src/lib/__tests__/friends.test.ts`

## v1.2.56
- Lowered app update check cache from 24 hours to 30 minutes and skipped caching while a release APK is still building
- Added `downloadFailed` event listener and shortened update download timeout from 10 to 5 minutes for faster error reporting
- Awaited `secureSecrets.init()` before running startup auto-backup to prevent prefix initialization races
- Fixed `setDriveAutoBackupEnabled()` to persist via `secureSecrets` asynchronously so the toggle persists properly on Android

## v1.2.55
- Moved Google Drive tokens, email, and backup passphrase into OS-backed secure storage (`@aparajita/capacitor-secure-storage`) on native devices with automatic legacy plaintext migration
- Initialized secure storage prefix (`takagelo_`) before startup auto-backup runs
- Added `npm audit --audit-level=high` security check to CI and documented threat model in `SECURITY.md`
- Enabled `happy-dom` environment for `local.test.ts` so secure storage migration tests run cleanly

## v1.2.54
- Fixed duplicate `numpad-value` element IDs when multiple amount pads are mounted on one page (paste popover now targets the correct pad)
- Speech recognition listeners are now independent per consumer (no more callback overwriting between the voice sheet and the amount pad), and a one-time voice disclosure is shown before first microphone use
- Voice input on amount pads now also works for templates and the transfer destination amount; account/category hint matching is shared between Home voice entry and the transaction form
- Monthly budget progress now bases percent and remaining on budgeted categories only, converts foreign-currency expenses using exchange rates when available, and the budget editor uses the shared number pad instead of the system keyboard
- Android home-screen widget resets its month figures at the day/month rollover via a native date-change receiver
- Filled missing locale keys in all languages (English fallback where untranslated) with a parity test in CI
- Clarified the Home center-button actions in Settings and how they differ from the amount-pad microphone

## v1.2.53
- Fixed Android double-back-to-exit being swallowed by the "Press back again to exit" toast (Framework7 marks toasts with `.modal-in`)

## v1.2.52
- Updated all app icons using dedicated shapes: rounded-square squircle for in-app/web logos, full-bleed square for Android adaptive/launcher icons, and circular artwork for round launcher icons
- Matched Android adaptive icon background color (`#325750`) to the emerald leather texture

## v1.2.51
- Unified the new emerald-and-gold TakaGelo app icon across Android launcher icons (all densities, round and adaptive), Lock screen, Welcome page, setup popup, PWA icons, and favicon
- Removed the default Capacitor placeholder launcher icon and updated adaptive icon background color to match the new logo

## v1.2.50
- Derived Total Monthly Budget automatically as the sum of all category budgets instead of manual entry
- Added `calculateTotalBudget()` helper and updated budget sanitization, progress calculation, and tests

## v1.2.49
- Added inline voice input mic button and one-tap hide keypad button in the NumberPadSheet display row
- Auto-filled transaction amount, type, account, category, and comment from Bangla/English voice input in Add Transaction (amount and comment in Edit mode)
- Kept the clean 4x3 keypad layout with `.`, `0`, and backspace intact

## v1.2.48
- Fixed Monthly Budget progress bar displaying at half width instead of full card width
- Redesigned Monthly Budget edit sheet with balanced Cancel/Title/Save header, swipe handle, outline amount input, safe-area padding, and auto-focus

## v1.2.47
- Fixed HTTP 404 errors during in-app update downloads by verifying the published GitHub Release APK exists before showing Update Available

## v1.2.46
- Fixed Monthly Budget rows hiding the budget name and amount after setting a budget (switched progress bar slot from `#inner` to `#footer`)

## v1.2.45
- Unified Monthly Budget widget and settings with shared green/orange/red progress colors
- Fixed Monthly Budget widget Remaining row visibility, added "+N more" indicator, and enabled tap-to-open Budget page
- Fixed Monthly Budget settings stale data on return, replaced hardcoded currency symbol with dynamic currency, and added locale-safe amount parsing
- Fixed Monthly Expense Progress widget elapsed percentage refresh and guarded early-month forecast estimates
- Added shared slim modern list styling across Settings, Preferences, Accounts, Categories, Tags, Templates, and Schedules pages
- Added progress bar accessibility labels (aria-label)
- Expanded budget unit tests and enabled Vite treeshaking while removing duplicate vendor-mobile chunk config

## v1.2.44
- Refined Monthly Budget page UI with slimmer cards, tighter rows, pill-shaped progress bars, tabular numerals, and rounded edit sheet

## v1.2.43
- Fixed monthly budget scaling bug where entering 1000 showed as 10
- Redesigned Monthly Budget page with tap-to-edit rows and Save/Cancel sheet
- Removed duplicate budget display on Total and Category rows
- Shown English release notes inside the Update Available prompt
- Attached CHANGELOG release notes automatically in GitHub Releases

## v1.2.42
- feat(numpad): নাম্বার প্যাডে `:backdrop="false"` ও smart auto-close যোগ করা হয়েছে — এখন কিপ্যাড খোলা থাকা অবস্থাতেই Category/Account/Date/Save এক ট্যাপেই কাজ করবে এবং নিচে scroll padding থাকায় সব ফিল্ড দেখা যাবে

## v1.2.41
- feat(numpad): `×`, `−`, `+` ও `OK`/`Done` বাটন সরিয়ে clean 4×3 কিপ্যাড (`1-2-3 / 4-5-6 / 7-8-9 / . 0 ⌫`) করা হয়েছে এবং ডিজিট চাপার সাথে সাথেই live amount আপডেট হবে

## v1.2.40
- ui(numpad): নাম্বার প্যাডে `1 2 3` প্রথম সারিতে ও `7 8 9` তৃতীয় সারিতে আনা হয়েছে (Expense, Income, Transfer সহ সব জায়গায় প্রযোজ্য)

## v1.2.39
- fix(transactions): Local adapter-এ `min_time`/`max_time`-এর seconds vs milliseconds মিলমিশ, `"All Time"` (`0`) truthy বাগ, এবং `timeSequenceId` pagination ফিক্স করা হয়েছে — এখন Details পেজে সব ট্রানজেকশন সঠিকভাবে দেখা যাবে

## v1.2.38
- feat(budget): Monthly Budget এখন Home Page Layout editor থেকে add/remove করা যাবে এমন dashboard widget; আগের hardcoded card ও card-এর pin button সরানো হয়েছে

## v1.2.37
- feat(widget): Home-এর Monthly Budget card থেকেই সরাসরি home screen widget pin করা যাবে

## v1.2.36
- feat(widget): Preferences থেকে সরাসরি home screen widget pin করা যাবে ("Add Monthly Expense Widget"); widget picker-এ নাম এখন "Monthly Expense"

## v1.2.35
- fix(budget): budget input-এর পাশে ৳ symbol যোগ করা হয়েছে; Home-এ Monthly Budget card এখন শুধু total budget set থাকলেই দেখাবে
- fix(widget): widget picker compatibility উন্নত করা হয়েছে (preview image, cell size, home_screen category)

## v1.2.34
- feat(budget): Monthly Budget যোগ করা হয়েছে — Settings থেকে total ও category-wise monthly budget set করা যাবে, Home-এ progress card দেখাবে (80%+ orange, 100%+ red)
- feat(widget): Android home-screen widget যোগ করা হয়েছে — আজকের খরচ, এই মাসের খরচ ও balance/budget left দেখায়

## v1.2.33
- fix(update): in-app update download এখন Android DownloadManager ছেড়ে সরাসরি streaming download করে; progress ও completion signal নির্ভরযোগ্য করা হয়েছে (আগে 0%-এ আটকে থাকতে পারত)

## v1.2.32
- fix(icons): fixed icon এখন শুধু built-in SVG allowlist থেকে render হয়, বাইরের markup `v-html`-এ যাবে না
- chore(vite): `TAKAGELO_SKIP_TYPECHECK` ও `TAKAGELO_SKIP_MINIFY` আলাদা flag করা হয়েছে
- chore(deps): vite, vue-router ও chardet-এর patch version update
- refactor(local): adapter-এর helpers ও output mappers আলাদা module-এ ভাগ করা (behavior অপরিবর্তিত), unit test যোগ করা হয়েছে
- docs(changelog): পুরনো typo ঠিক ও missing v1.2.23–v1.2.26 entry যোগ করা হয়েছে

## v1.2.31
- ci: push ও pull request-এ auto lint/test/build CI যোগ করা হয়েছে
- fix(android): `allowBackup` বন্ধ করা হয়েছে, তাই অ্যাপ ডেটা backup দিয়ে বের হবে না
- fix(android): release build এখন fixed release key ছাড়া fail হবে, debug key fallback সরানো হয়েছে

## v1.2.30
- fix(accounts): Account Setup ও Default Accounts পেজে `loadAllAccounts({ force: true })`-এর `isUpToDate` রিজেকশনের কারণে `[object Object]` দেখানো ফিক্স করা হয়েছে, এখন একবার Next দিলেই পরের ধাপে যাবে
- fix(setup): Category Setup পেজেও `isUpToDate` ও এরর মেসেজ হ্যান্ডলিং ঠিক করা হয়েছে

## v1.2.29
- fix(setup): HomePage-এর পুরোনো `/user/setup` রিডাইরেক্ট সরানো হয়েছে, তাই ফ্রেশ ইনস্টলে সরাসরি Name পপ-আপ আসবে এবং মাঝের Account/Category/Welcome ধাপগুলো আর স্কিপ হবে না
- fix(setup): UserPersonalInfoSetupPage থেকে নাম সেভ করার পর হোমে না গিয়ে Account সেটআপ ধাপে পাঠানো হচ্ছে

## v1.2.28
- feat(setup): প্রথমবারের onboarding ফ্লো আলাদা আলাদা ধাপে ভাগ করা (Name → Account → Expense → Income → Transfer → Welcome → Home)
- feat(setup): প্রতিটা ধাপে স্টেপ ইন্ডিকেটর, প্রগ্রেস বার, Back ও Skip বাটন এবং Welcome পেজে অ্যানিমেটেড বড় নাম যোগ করা
- fix(setup): Account ও Category সেটআপে সঠিক আইকন/কালার, CategoryType ম্যাপিং, duplicate চেক এবং স্টোর সিঙ্ক ঠিক করা

## v1.2.27
- fix(setup): নামের পপ-আপ আকর্ষণীয় মোডালে রূপান্তর, লোগো + বড় টাইটেল + সেন্টারাইজড লেআউট, পেছনে কিছুই দেখাবে না
- fix(setup): ফ্রেশ ইনস্টলেশনে Skip বাটন কার্যকরী করা, লোকাল মোডে onboarding ফ্লো আরও মজবুত করা
- fix(setup): সেটআপ উইজার্ডে fetch-এর বদলে লোকাল SQLite-store ব্যবহার করা, তাই ফ্রেশ ইনস্টলেশনে অ্যাকাউন্ট ও ক্যাটাগরি সঠিকভাবে সেভ হবে
- fix(setup): প্রথমবারের টাইমে নাম → অ্যাকাউন্ট → ক্যাটাগরি সেটআপ উইজার্ড যোগ করা; ওয়েলকাম পেজে বড় নাম দেখানো
- fix(profile): প্রথমবারের টাইমে অ্যাপ খোললে নাম সেটআপ পপ-আপ আসবে (হোম পেজের ভিতরে ব্লারড ব্যাকগ্রাউন্ডসহ), শুধু নাম দিলে পপ-আপ বন্ধ হবে

## v1.2.26
- fix(setup): Skip বাটন কাজ করা ও local mode-এ onboarding flow শক্তিশালী করা হয়েছে

## v1.2.25
- fix(setup): onboarding-এ account/category সেভ করতে fetch-এর বদলে local SQLite store ব্যবহার করা হয়েছে

## v1.2.24
- feat(setup): প্রথমবারের জন্য onboarding wizard যোগ করা (name → account → categories → welcome)

## v1.2.23
- fix(profile): প্রথমবার অ্যাপ চালু হলে নাম এন্ট্রির জন্য setup popup দেখানো হয়েছে

## v1.2.22
- fix(profile): User Profile পেজে নামের পাশে Edit বাটন (পেন্সিল আইকন) যোগ করা; শুধু বাটন ক্লিক করলে নাম পরিবর্তন করা যাবে, নামের টেক্সটে ক্লিক করলেই আর কিছু হবে না

## v1.2.21
- fix(profile): setup পেজে শুধু Name ফিল্ড, Username/Email সরি ফেলা
- fix(profile): User Profile পেজে Edit Name পপআপ যোগ করা
- fix(drive): accessToken expire হলে অটো-রিফ্রেশ, সাইলেন্ট ডেইলি ব্যাকআপ স্কিপ হবে না

## v1.1.1 (Unreleased)
- App Update এবং Update Logs ফিচার যোগ করা
- বাগ ফিক্স এবং পারফরম্যান্স উন্নতি

## v1.1.0
- নতুন ফিচার এবং উন্নতির সাথে বড় রিলিজ
- UI/UX উন্নতি

## v1.0.0
- প্রথম স্টেবল রিলিজ
- essential ফিন্যান্সিয়াল ম্যানেজমেন্ট ফিচার
