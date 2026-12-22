# TakaGelo Native App — Full Plan (A to Z)

> Goal: Ekta **pura native Android app** banano — shob code nijer lekha,
> kono third-party library nai, APK choto, startup fast.
> Ei plan dekhe jekono developer (ba tumi nije) step-by-step app-ta banate parba.
>
> Reference (purono app): `src/models/*`, `src/lib/local/adapter.ts` (balance logic),
> `src/lib/local/store.ts` (storage/sync), `src/lib/local/voiceParser.ts` (voice),
> `src/router/mobile.ts` (screen list).

---

## 0. Locked decisions (egulo age theke thik kore rakha)

| Jinish | Decision | Karon |
|---|---|---|
| Language | Kotlin (framework API diye) | Android-er nijer language; Java-r cheye kom code |
| Library / dependency | **Ektao na.** Shudhu Android SDK framework API | "Shob amar" — kono Vue/Framework7/Room/Compose nai |
| UI | Android Views + XML layout + ListView | Compose = Google-er library, tai bad. ListView framework-er nijer |
| Database | SQLite (`SQLiteOpenHelper`, framework) | Room = library, tai nijer SQL |
| Chart | Nije lekha custom View (Canvas) | ECharts-type library use hobe na |
| Icon | Nijer vector drawable + system emoji/font | Icon font library nai |
| minSdk | 26 (Android 8.0) | Purono app-er sathe match; beshirbhag phone cover kore |
| ABI | `arm64-v8a` only | Size komanor jonno (onek phone-i arm64) |
| applicationId | `com.takagelo.nativeapp` (notun) | Purono app-er pashe install kore compare kora jabe |
| Taka hisab | **Integer minor unit (poisha)** — jemon `250` = 2.50 taka | Float diye hisab korle bhul hobe (0.1 + 0.2 problem) |
| Internet | Prothome lagbe na (offline-first) | Exchange rate auto-update ar Drive sync pore |

### Size / speed target

- Release APK: **< 3 MB** (purono app-er release APK ekhon 7.5 MB)
- Cold startup: 1 second-er niche (sadharon phone-e)
- Shob list scroll: lag-free — 10,000 transaction thakleo

---

## 1. Architecture (3 layer)

```
┌─────────────────────────────────────────────┐
│  UI layer (Activity + XML + custom Views)   │  screen, button, list, chart
├─────────────────────────────────────────────┤
│  Domain layer (pure Kotlin, test kora jay)  │  BalanceCalculator, Statistics,
│                                             │  VoiceParser, Money, DateUtil
├─────────────────────────────────────────────┤
│  Data layer (SQLiteOpenHelper + Dao)        │  table, query, insert/update
└─────────────────────────────────────────────┘
```

Niyom: UI kokhono sorasori database chhobe na — shob Dao domain-er maddhome.
Domain layer-e Android API nai, tai computer-e (JVM test) porikkha kora jabe.

## 2. Project structure

```
TakaGeloNative/
├── app/
│   ├── build.gradle                  ← no dependencies block (sudhu framework)
│   └── src/main/
│       ├── AndroidManifest.xml
│       ├── java/com/takagelo/nativeapp/
│       │   ├── MainActivity.kt          ← Home (overview dashboard)
│       │   ├── ui/
│       │   │   ├── transactions/        ← list, add/edit, filter
│       │   │   ├── accounts/
│       │   │   ├── categories/
│       │   │   ├── tags/
│       │   │   ├── templates/
│       │   │   ├── statistics/
│       │   │   ├── settings/
│       │   │   ├── backup/              ← export/import, Drive (pore)
│       │   │   └── lock/                ← PIN lock screen
│       │   ├── domain/
│       │   │   ├── model/               ← Account, Tx, Category... (data class)
│       │   │   ├── BalanceCalculator.kt
│       │   │   ├── StatisticsCalculator.kt
│       │   │   ├── VoiceParser.kt
│       │   │   ├── Money.kt             ← poisha ⇄ taka string
│       │   │   └── DateRanges.kt        ← today/week/month/year hisab
│       │   ├── data/
│       │   │   ├── DbHelper.kt          ← SQLiteOpenHelper, schema version
│       │   │   ├── AccountDao.kt
│       │   │   ├── TransactionDao.kt
│       │   │   ├── CategoryDao.kt
│       │   │   ├── TagDao.kt
│       │   │   ├── TemplateDao.kt
│       │   │   ├── SettingsDao.kt       ← key-value table
│       │   │   └── ExchangeRateDao.kt
│       │   ├── widget/                  ← nijer custom View
│       │   │   ├── BarChartView.kt
│       │   │   ├── PieChartView.kt
│       │   │   ├── LineChartView.kt
│       │   │   ├── CalendarView.kt
│       │   │   └── AmountKeypad.kt
│       │   └── util/os/...
│       └── res/
│           ├── layout/                  ← prottek screen-er XML
│           ├── drawable/                ← nijer vector icon
│           ├── values/strings.xml       ← bangla + english
│           └── values/themes.xml
└── test/                                ← JVM unit test (APK-te jay na)
```

UI navigation: prottek screen = ekta `Activity` (framework-er nijer).
Back button Android nije handle korbe. List-er jonno `ListView` + custom
`BaseAdapter` (RecyclerView use kora jabe na — seta library).

---

## 3. Database schema (SQLite)

Shob table-e thakbe: `id TEXT PRIMARY KEY` (UUID), `_updatedAt INTEGER`,
`_deletedAt INTEGER` (0 = nai; delete korle ete time boshe — tombstone, sync-er jonno).

```sql
-- Account: taka jekhane thake (cash, bank, bKash...)
CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  parentId TEXT NOT NULL DEFAULT '0',        -- '0' = root; noy to sub-account
  category INTEGER NOT NULL,                  -- 1 Cash, 2 Checking, 3 CreditCard,
                                              -- 4 Virtual, 5 Debt, 6 Receivables,
                                              -- 7 Investment, 8 Savings, 9 CertificateOfDeposit
  type INTEGER NOT NULL DEFAULT 1,            -- 1 single, 2 multi-sub-account
  icon TEXT, color INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL,                     -- ISO: BDT, USD...
  initialBalanceMinor INTEGER NOT NULL DEFAULT 0,  -- poisha-te
  balanceTime INTEGER NOT NULL DEFAULT 0,     -- epoch ms; er ager tx hisabe dhora hoy na
  creditCardStatementDate INTEGER,            -- credit card hole
  creditCardLimitMinor INTEGER,
  comment TEXT NOT NULL DEFAULT '',
  displayOrder INTEGER NOT NULL DEFAULT 0,
  visible INTEGER NOT NULL DEFAULT 1,
  lastReconciledTime INTEGER,
  _updatedAt INTEGER NOT NULL, _deletedAt INTEGER DEFAULT 0
);

-- Category: 2 level tree
CREATE TABLE categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  parentId TEXT NOT NULL DEFAULT '0',
  type INTEGER NOT NULL,                      -- 1 Expense, 2 Income, 3 Transfer
  icon TEXT, color INTEGER NOT NULL DEFAULT 0,
  comment TEXT NOT NULL DEFAULT '',
  displayOrder INTEGER NOT NULL DEFAULT 0,
  visible INTEGER NOT NULL DEFAULT 1,
  _updatedAt INTEGER NOT NULL, _deletedAt INTEGER DEFAULT 0
);

-- Transaction: main record
CREATE TABLE transactions (
  id TEXT PRIMARY KEY,
  timeSequenceId INTEGER NOT NULL,            -- monotonic number, sorting/paging-er jonno
  type INTEGER NOT NULL,                      -- 1 ModifyBalance, 2 Income, 3 Expense, 4 Transfer
  categoryId TEXT NOT NULL DEFAULT '',        -- type onujayi category
  time INTEGER NOT NULL,                      -- epoch ms
  utcOffsetMinutes INTEGER NOT NULL,
  timeZone TEXT,
  sourceAccountId TEXT NOT NULL,
  destinationAccountId TEXT NOT NULL DEFAULT '0',  -- sudhu Transfer-e
  sourceAmountMinor INTEGER NOT NULL,         -- poisha-te
  destinationAmountMinor INTEGER NOT NULL DEFAULT 0,
  hideAmount INTEGER NOT NULL DEFAULT 0,
  comment TEXT NOT NULL DEFAULT '',
  latitude REAL, longitude REAL,             -- optional
  editable INTEGER NOT NULL DEFAULT 1,
  _updatedAt INTEGER NOT NULL, _deletedAt INTEGER DEFAULT 0
);
CREATE INDEX idx_tx_time ON transactions(time);
CREATE INDEX idx_tx_source ON transactions(sourceAccountId);
CREATE INDEX idx_tx_category ON transactions(categoryId);
CREATE INDEX idx_tx_type ON transactions(type);

-- Tag (group shoho) + transaction-er sathe somporko (join table)
CREATE TABLE tag_groups (id TEXT PRIMARY KEY, name TEXT NOT NULL,
  displayOrder INTEGER NOT NULL DEFAULT 0, _updatedAt INTEGER NOT NULL, _deletedAt INTEGER DEFAULT 0);
CREATE TABLE tags (id TEXT PRIMARY KEY, name TEXT NOT NULL, groupId TEXT NOT NULL DEFAULT '',
  displayOrder INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0,
  _updatedAt INTEGER NOT NULL, _deletedAt INTEGER DEFAULT 0);
CREATE TABLE transaction_tags (
  transactionId TEXT NOT NULL, tagId TEXT NOT NULL,
  PRIMARY KEY (transactionId, tagId));

-- Picture: file app-er private folder-e, ekhane sudhu path
CREATE TABLE pictures (id TEXT PRIMARY KEY, transactionId TEXT NOT NULL,
  filePath TEXT NOT NULL, _updatedAt INTEGER NOT NULL, _deletedAt INTEGER DEFAULT 0);

-- Template / Schedule: ek template = ek save kora transaction ba schedule niyom
CREATE TABLE templates (
  id TEXT PRIMARY KEY, name TEXT NOT NULL,
  templateType INTEGER NOT NULL,              -- 1 Normal, 2 Schedule
  type INTEGER NOT NULL, categoryId TEXT NOT NULL DEFAULT '',
  sourceAccountId TEXT NOT NULL, destinationAccountId TEXT NOT NULL DEFAULT '0',
  sourceAmountMinor INTEGER NOT NULL, destinationAmountMinor INTEGER NOT NULL DEFAULT 0,
  hideAmount INTEGER NOT NULL DEFAULT 0, comment TEXT NOT NULL DEFAULT '',
  tagIds TEXT NOT NULL DEFAULT '',            -- ",tag1,tag2," format (sadharon, pore join table-o hote pare)
  -- schedule hole:
  frequencyType INTEGER, frequencyValue TEXT,   -- jemon EVERY_MONTH / "1"
  scheduledStartDate INTEGER, scheduledEndDate INTEGER,
  scheduledAt INTEGER, nextScheduledTime INTEGER,
  scheduledStatus INTEGER,                     -- 0 active, 1 paused, 2 finished
  timeZone TEXT, utcOffsetMinutes INTEGER,
  displayOrder INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0,
  _updatedAt INTEGER NOT NULL, _deletedAt INTEGER DEFAULT 0
);

-- Exchange rate: default currency-r biporite
CREATE TABLE exchange_rates (
  currency TEXT PRIMARY KEY, rateMinor INTEGER NOT NULL,  -- rate * 10^8 (integer hisab)
  updateTime INTEGER NOT NULL, source TEXT
);

-- Settings: key-value
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, _updatedAt INTEGER NOT NULL);

-- Meta: timeSequenceId counter, schema version, etc.
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
```

### Purono app theke ja bodlabe native-e

- Purono app shob data **ekta JSON snapshot** hisabe ek row-te rakhe
  (`src/lib/local/store.ts`). Native-e proper table — query fast hobe, boro data-teo.
- Purono app-e `tagIds` array hisabe thake; native-e join table (`transaction_tags`) — filter query sohoj.
- Purono app-er `categoryId` type onujayi 3-ta column-e (expense/income/transfer);
  native-e **ekta `categoryId`-i jothesto**, karon category-r `type` field thekei bojha jay.

---

## 4. Core logic (sobcheye important 4-ta jinish)

### 4.1 Balance hisab — `BalanceCalculator.kt`

Balance store kora hoy na, **hisab kore ber kora hoy**:

```
fun balanceAt(accountId, upToTime): Long (poisha)
  account = dao.get(accountId) ?: return 0
  balance = account.initialBalanceMinor
  for tx in transactions where time in [account.balanceTime, upToTime] (timeSequenceId order-e):
    if tx.sourceAccountId == accountId:
      when tx.type:
        MODIFY_BALANCE -> balance = tx.sourceAmountMinor      // set kore deya
        EXPENSE, TRANSFER -> balance -= tx.sourceAmountMinor
        INCOME -> balance += tx.sourceAmountMinor
    if tx.type == TRANSFER and tx.destinationAccountId == accountId:
      balance += tx.destinationAmountMinor
  return balance
```

- Sub-account thakle parent balance = nijer balance + shob visible sub-account-er balance
- Multi-currency: currency onujayi alada total; overview/statistics-e default
  currency-te convert korte hobe (exchange rate diye, `Money.convert()`)
- Reconciliation statement: opening = `balanceAt(start-1)`, closing = `balanceAt(end)`,
  majhe running balance shoho list, total in/out

### 4.2 Statistics — `StatisticsCalculator.kt`

```
fun stats(transactions, groupBy): List<StatItem>
  income/expense alada kore group sum (category ba account onujayi)
  Transfer hole: source theke out (-), destination-e in (+) — relatedAccountId shoho
  currency onujayi alada, tarpor default currency-te convert
```

Period: today / thisWeek / thisMonth / thisYear / lastMonth / last12Months
(from purono app-er `ALL_TRANSACTION_AMOUNTS_REQUEST_TYPE`).
Trend: mas onujayi (year-month group). Asset trend: prottek din-er closing balance.
Ranking: catgeory onujayi total + percent share.

### 4.3 Money — `Money.kt`

- Shob amount `Long` poisha-te (2 decimal)
- `format(minor, currency)`: hazar-comma, currency symbol, negative hole minus
- `parse(input: String)`: user "250.50" likhle → 25050 poisha; bhul input reject
- Digits grouping setting: bangladeshi format (lakh) ba international — setting onujayi

### 4.4 Dates — `DateRanges.kt`

`java.time` (framework, API 26 theke built-in) diye:
startOfDay / startOfWeek / startOfMonth / startOfYear, fiscal year start month setting,
timezone onujayi convert. Purono app-er `useTransactionTimezone` setting ta ekhaneo rakhte paro.

---

## 5. Screen-by-screen spec

| # | Screen (Activity) | Ki ache / ki korbe |
|---|---|---|
| 1 | LockActivity | 6-digit PIN pad; vul hole shake + try count; thik hole Home |
| 2 | HomeActivity (launcher) | Overview dashboard: total asset, ei maser income/expense, baki budget progress, recent 10 transaction, account balance list, category ranking, calendar mini. Widget order setting theke; shob tap korle somporkito screen-e jay |
| 3 | TransactionListActivity | Search box, filter (type/date/account/category/tag/amount), paging (up-to-bottom load), prottek row: icon, category name, account, amount (income +, expense -), date. Swipe ba long-press: edit/delete |
| 4 | TransactionEditActivity | Expense/Income/Transfer tabsegment; amount keypad (nije banano, `+ - × ÷` shoho calculator style); category picker (2 level tree dialog); account picker; transfer-e destination + dest amount; date/time picker (framework); tag multi-select; chobi attach; location button; comment; hide-amount toggle; save |
| 5 | AccountListActivity | Category onujayi section (Cash/Bank/Virtual...), prottekta balance shoho, total footer. Hidden account alada section |
| 6 | AccountEditActivity | Name, category, currency, initial balance + balance time, sub-account add/remove, credit card hole statement date + limit, icon/color picker, comment, visible toggle, delete (confirm) |
| 7 | AccountPresetActivity | Checkbox list: Cash, bKash, Nagad, Rocket, Upay, Bank, Savings, Credit Card, Receivables (Pawna), Debt (Dhar) — jeta select korbe, seta toiri hobe |
| 8 | CategoryListActivity | Income/Expense tab; parent row-e subtotal; long-press: add sub/edit/delete/reorder |
| 9 | CategoryEditActivity | Name, parent picker, icon/color, comment, visible |
| 10 | CategoryPresetActivity | Preset category tree theke select kore add (Food, Housing, Transport...) |
| 11 | TagListActivity + TagGroupActivity | Group onujayi tag, add/edit/delete, reorder |
| 12 | TemplateListActivity | Normal template + schedule list; tap korle transaction form-e boshe jay |
| 13 | ScheduleListActivity | Next due date shoho list; pause/resume/delete |
| 14 | StatisticsActivity | Chart type picker (bar/pie/line), period picker, group-by picker (category/account), niche legend + list |
| 15 | CalendarActivity (Home widget theke) | Mas-er calendar; din-e income/expense rong; tap korle oi din-er list |
| 16 | ReconciliationActivity | Account select + date range; opening/closing balance; running list; "Mark reconciled" |
| 17 | ExchangeRatesActivity | Currency list, rate edit, last update time, auto-update toggle |
| 18 | SettingsActivity | Theme (light/dark/auto), font size, language (bn/en), default currency, timezone, fiscal year start, show/hide amount, app lock on/off, auto-location, photo quality, default filter |
| 19 | DataActivity | Data statistics (koyta account/tx/chobi), Export (CSV/TSV → file share/save), Import (file select + column mapping), Backup (encrypted file), Clear all data (confirm) |
| 20 | AboutActivity | Version, nijer license text, third-party list (native-e khub choto hobe) |

Prottek screen-er jonno: loading khali na (data choto, tarpor-o), khali list hole
"ekhono kichu nai" text, ar bhul hole shohoj Bangla/English message.

---

## 6. Voice input (Phase 3)

`VoiceParser.kt` — purono `src/lib/local/voiceParser.ts`-er niyom (offline, kono AI na):

1. **Digit normalize:** ০-৯ → 0-9
2. **Amount ber koro:** number word khujho — ek/dui/tin...sheesh porjonto bangla
   songkhya word table, ar multiplier: `sho/shoto = 100`, `hazar/thousand = 1000`,
   `lakh/lakkho = 100000`
3. **Type thik koro (keyword diye):**
   - Income: pelam, paisi, salary, beton, bonus, received, credited...
   - Transfer: pathalam, cash out, cash in, send money, transfer...
   - Baki shob → Expense (default)
4. **Account hint:** bikash → bKash account, nagad/rocket/upay/bank/card/cash
5. **Category hint:** khabar/cha/bhat → Food, rickshaw/bus/cng → Transport,
   oshudh/doctor → Health, bazar/shopping → Shopping, bill/recharge → Utilities,
   "basha vara" → Rent, beton/salary → Salary (income), boi/tuition → Education
6. Bakita comment hisabe rakho, ar TransactionEdit screen-e confirm korte dao
   (kokhono direct save koro na)

Shona-r kaj: Android framework `SpeechRecognizer` + `RecognizerIntent`
(language `bn-BD`), permission `RECORD_AUDIO`. Internet chara kaj korbe
(phone-er voice model-er upor nirvor). Na hole manual type korar option rakho.

Example: **"bikash theke 500 taka pathalam"** → Transfer, 500.00, bKash → Cash(bank)
**"bazar theke 2 sho taka khoroch"** → Expense, 200.00, Shopping

---

## 7. PIN lock, chobi, location — framework diye

| Feature | Framework API (kon library na) |
|---|---|
| PIN lock | 6-digit PIN → PBKDF2WithHmacSHA256 (javax.crypto) diye hash + salt, settings table-e. App khulle / background-er por (timeout setting) lock screen. Chaile `BiometricPrompt` (API 28+) |
| Chobi | `ACTION_PICK`/camera intent → `BitmapFactory` diye choto koro → app-private folder-e save, DB-te path |
| Location | `LocationManager` (framework) — onno app-er moto boro permission service lagbe na; na pele transaction save-e badha dibe na |
| Share/Export file | `ACTION_SEND` intent / Storage Access Framework (`ACTION_CREATE_DOCUMENT`) |
| Voice | `SpeechRecognizer` |
| Notification (schedule reminder) | `AlarmManager` + `NotificationCompat` nai — framework `Notification.Builder` diye |

---

## 8. Backup plan (Phase 4, optional)

Pore korte chaile:

1. **File backup (age):** shob data ekta JSON file-e export, chaile passphrase
   diye encrypt (PBKDF2 + AES/GCM, framework `javax.crypto` — purono app-er
   `src/lib/local/crypto.ts`-er moto). Usernije file ta Drive/pendrive-e rakhbe.
2. **Google Drive sync (pore):** OAuth setup lage (Google Cloud Console-e
   package + SHA-1), onek kaj. File backup diyei shuru koro.

Sync merge niyom (jodi kokhono duto device): prottek record-er `_updatedAt`
dekhe boro-tai rakho (last-write-wins), delete = `_deletedAt` tombstone.
Purono app-er `store.ts` te ei logic ache, porte paro.

---

## 9. Build order — ki age, ki pore (milestone checklist)

### Phase 1 — MVP (core, egulo chara app hobe na)
- [ ] Project setup: empty app, ekta HomeActivity, theme
- [ ] `DbHelper` + shob table + Dao
- [ ] `Money`, `DateRanges` (unit test shoho)
- [ ] Account CRUD + preset account
- [ ] Category CRUD + preset category
- [ ] Transaction CRUD (Expense/Income/Transfer/ModifyBalance), amount keypad
- [ ] `BalanceCalculator` + test (golden test: haat diye hisab kora case)
- [ ] Home overview (total asset, maser income/expense)
- [ ] Transaction list + search + basic filter (type, date)
- [ ] Release build diye size check (< 3 MB?)

### Phase 2 — Daily use er jonno
- [ ] Tag + group, tag filter
- [ ] Template (normal) + Schedule (auto tx toiri + calendar widget)
- [ ] Chobi attach, location
- [ ] Advanced filter (amount range, category tree, account, picture-only)
- [ ] Batch operation (category/account bodlano, tag add/remove, delete)
- [ ] Reconciliation statement + unreconciled count
- [ ] Hide amount, hidden account/category, reorder (up/down button)
- [ ] Settings screen (theme, font size, default currency...)

### Phase 3 — Chart ar voice
- [ ] Custom chart View: bar, pie, line (Canvas)
- [ ] Statistics screen (trend, asset trend, ranking)
- [ ] Calendar screen
- [ ] Voice input: SpeechRecognizer + `VoiceParser` (+ test)
- [ ] CSV export/import (column mapping shoho)

### Phase 4 — Polish
- [ ] PIN lock (+ biometric)
- [ ] Exchange rate auto-update (HttpURLConnection) + manual rate
- [ ] File backup + encrypted export/import
- [ ] Bangla translation shob screen-e (prothom thekei bn+en strings)
- [ ] Dark mode perfect kora, font-size setting
- [ ] Google Drive sync (oita chaile)

**Time estimate:** nijer pace-e 2-4 mash mone rakho. Phase 1 sesh holei app
use kora jabe; baki gulo pore jog korlei hobe.

---

## 10. Pitfall — jekhane beshi bhul hobe, sabdhan

1. **Balance hisab:** ModifyBalance special case; transfer-e duto account-e
   duto amount. Phase 1-ei test likhe rakho.
2. **Ghon version:** purono app-e amount `number`/`string` dutoi chilo —
   native-e shuru thekei poisha `Long`, shesh.
3. **Sub-account + multi-currency:** parent total, currency convert —
   duitai vul howar jayga beshi. Account list-e currency onujayi total dekhao.
4. **ListView adapter:** `convertView` recycle na korle scroll lag hobe.
   Prothomei thik kore likho.
5. **Delete niyom:** Account delete → or tx gulo-o delete.
   Category delete → tx-er category khali hoye jabe, tx thakbe.
6. **Time/timezone:** `time` epoch ms hisabe rakho; statistics-e
   transaction-er nijer timezone use korbe naki phone-er — settings-e thik koro.
7. **Schedule auto-tx:** app khulle check koro `nextScheduledTime` par hoyeche kina;
   phone bondho thakle miss hole next open-e toiri koro — AlarmManager pore.

---

## 11. Size komanor checklist (build-er somoy)

- [ ] `minifyEnabled true` + `shrinkResources true` (release)
- [ ] `abiFilters 'arm64-v8a'`
- [ ] Kono asset font na — system font use koro
- [ ] Icon: vector drawable (PNG theke choto)
- [ ] `dependencies` block khali (test-only junit chara kichu na)
- [ ] APK Analyzer diye check koro ki boro hocche

---

## 12. Shesh kotha

Purono app-er shobchay boro shompod holo **logic** — balance hisab,
statistics, voice parser. Screen ar library bodlano shohoj, logic ta pochondo
kore port koro: age `adapter.ts`-er `balanceAt()` ar `statisticItems()`,
tarpor `voiceParser.ts` poro, tarpor kaj shuru koro.

Ei plan onujayi banale app-ta hobe **tumar lekha, choto, ar offline**.
