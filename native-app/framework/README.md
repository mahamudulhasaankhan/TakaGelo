# TakaGelo Framework (`:framework`)

Hand-written UI framework for TakaGelo Native, built only on Android
framework APIs — **no AndroidX, no Material Components, no third-party
dependencies** (only the Kotlin standard library, like the app).

It replaces the role Framework7 plays in the web app: reusable native-like
components with one consistent theme, so screens are assembled instead of
hand-styled each time.

## Components

| Component | File | What it does |
|---|---|---|
| `Ui` | `Ui.kt` | Preferences (dark mode, font scale, hide amounts, default currency), `apply()` theme/font at activity start, `installTopBar()` Framework7-style navbar, `screenRoot()` page scaffold, `button()` copper pill button, `field()`/`label()`/`spinner()` builders |
| `TkTheme` | `TkTheme.kt` | Design tokens: primary `#C67E48`, page/card/divider colors (light+dark), summary-card colors, income/expense colors, radii |
| `SegmentedControl` | `SegmentedControl.kt` | Pill segmented selector (Bars/Pie/Trend style), copper when selected |
| `LabeledInput` | `LabeledInput.kt` | Gray uppercase header + input box + error line |

## Resources (moved here from the app)

- Themes: `AppTheme` / `AppThemeDark` (`values/themes.xml`)
- Drawables: `button_primary`, `button_danger`, `card_bg`, `input_bg`,
  `segmented_radio`, `avatar_bg`, `summary_card_bg`, `tab_center_bg`,
  tab icons `ic_tab_*` (outline vectors) + `drawable-night/` dark variants
- Colors: `segmented_text` selector

The app module references these as `@drawable/...` / `@style/...` — Android
merges library resources into the app APK at build time.

## Usage

```kotlin
// In any Activity.onCreate, before setContentView:
Ui.apply(this)
setContentView(...)
Ui.installTopBar(this, "Transactions")   // fixed navbar with back chevron

// Programmatic screen:
val root = Ui.screenRoot(this)
Ui.installTopBar(this, "Settings")
root.addView(Ui.label(this, "Theme"))
val segmented = SegmentedControl(this, listOf("Bars", "Pie")) { refresh() }
root.addView(segmented)
val amount = LabeledInput(this, "Amount", "0.00")
root.addView(amount)
amount.setError("Enter a valid amount")
```

## Rules

- Framework code must not depend on app code or any external library.
- New visual tokens go in `TkTheme`; new repeated widgets become components
  here, not copies inside activities.
- Keep the surface small: if only one screen needs it, it stays in the app.
