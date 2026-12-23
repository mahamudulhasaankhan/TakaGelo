# TakaGelo

## Introduction
TakaGelo is an open source, powerful, self-hosted personal finance app that is easy to use. It helps you record daily transactions, import data from various sources, and quickly search and filter your bills. You can analyze historical data using built-in charts or perform custom queries with your own chart dimensions to better understand spending patterns and financial trends. TakaGelo is easy to deploy, and you can start it with just one single Docker command. Designed to be resource-efficient, it runs smoothly on devices such as home servers, NAS and Raspberry Pi.

TakaGelo offers tailored interfaces for mobile and desktop devices. With PWA (Progressive Web Apps) support, you can add it to your mobile home screen and use it like a native app.

This repository is a customized build for personal use in Bangladesh: the Android app ships with a native shell, in-app updates, device screen lock (fingerprint/face), and Bangladesh Standard Time (Asia/Dhaka, GMT+06:00) applied throughout — no timezone selection needed.

## Features
- **Open Source & Self-Hosted**
    - Built for privacy and control
- **Lightweight & Fast**
    - Minimal resource usage, suitable for home servers, NAS and Raspberry Pi
- **Easy Installation**
    - Docker support
    - SQLite, MySQL and PostgreSQL support
    - Cross-platform (Windows, macOS, Linux, FreeBSD)
    - Works on x86, amd64, ARM architectures
- **User-Friendly Interface**
    - UI optimized for both mobile and desktop
    - PWA support for native-like mobile experience
    - Customizable overview layouts
    - Dark mode
- **AI-Powered Features**
    - Text and receipt image recognition
    - AI custom chart generation
    - MCP (Model Context Protocol) for AI integration
    - Agent Skill and API command-line script tools for AI integration
- **Powerful Bookkeeping**
    - Two-level accounts and categories
    - Image attachments for transactions
    - Location tracking with maps
    - Scheduled transactions
    - Advanced filtering, search, visualization and analysis
- **Localization & Internationalization**
    - Multi-language and multi-currency support
    - Multiple exchange rate sources with automatic updates
    - Bangladesh Standard Time (Asia/Dhaka, GMT+06:00) in the Android app
    - Custom formats for dates, numbers and currencies
- **Security**
    - Two-factor authentication (2FA)
    - OIDC external authentication
    - Login rate limiting
    - Application lock with your choice of: Device Screen Lock (fingerprint / face / phone PIN or pattern), a separate app PIN, or both (WebAuthn on web)
- **Android App**
    - Native Android app (Capacitor) with an offline local profile
    - In-app updates: checked once a day on startup, with a badge on the About row, a "Later" snooze (3 days) and optional automatic download
    - Updates install in place over the previous version (fixed release signing key); Android still shows its standard installer confirmation
- **Data Import & Export**
    - Import CSV, Excel, OFX, QFX, QIF, IIF, Camt.052, Camt.053, MT940, GnuCash, Firefly III, Beancount and more
    - Custom column mapping, rules and scripts for CSV / Excel imports

## Installation
### Android App (APK)
Download `TakaGelo.apk` from the [latest release](https://github.com/mahamudulhasaankhan/TakaGelo/releases/latest) and install it (allow "install unknown apps" for your browser/file manager if Android asks).

The app checks for updates on startup (at most once a day). When a new version is available you will see a red badge on **Settings → About** and an **Update Available** prompt — tap **Update** to download and install in place, or **Cancel** to snooze for 3 days. You can also check manually anytime in **About → App Update**, and turn on **Auto Update** there to download new versions automatically in the background (Android still asks you to confirm the install).

> Note for existing users: builds before 1.1.6 were signed with ephemeral debug keys. Installing 1.1.6 over them will be refused by Android ("App not installed") — uninstall the old app first (back up your data via Settings → Data Management export or Drive sync), then install 1.1.6. Every release after that updates in place.

### Run with Docker
Visit [Docker Hub](https://hub.docker.com/r/mahamudulhasaankhan/TakaGelo) to see all images and tags.

**Latest Release:**

    $ docker run -p8080:8080 mahamudulhasaankhan/TakaGelo

**Latest Daily Build:**

    $ docker run -p8080:8080 mahamudulhasaankhan/TakaGelo:latest-snapshot

For production use of TakaGelo, you need to mount a persistent volume when starting the container to prevent data loss.

### Install from Binary
Download the latest release: [https://github.com/mahamudulhasaankhan/TakaGelo/releases](https://github.com/mahamudulhasaankhan/TakaGelo/releases)

**Linux / macOS / FreeBSD**

    $ ./TakaGelo server run

**Windows**

    > .\TakaGelo.exe server run

By default, TakaGelo listens on port 8080. You can then visit `http://{YOUR_HOST_ADDRESS}:8080/` .

### Build from Source
Make sure you have [Node.js](https://nodejs.org/) and [NPM](https://www.npmjs.com/) installed. Then download the source code, and follow these steps:

**Web (frontend)**

    $ npm ci
    $ npm run build

The production web build is output to `dist/`. For development:

    $ npm run serve

**Android (APK)**

Building the APK additionally requires a JDK and the Android SDK. Then run:

    $ npm run android:apk

Release APKs in CI are signed with a fixed personal release keystore (supplied via GitHub Secrets: `KEYSTORE_BASE64`, `KEY_ALIAS`, `KEY_PASSWORD`, `STORE_PASSWORD`) so updates install in place. Without those secrets, local release builds fall back to the debug key and will not update a store-signed install — that is expected for local builds only; never distribute debug-signed builds as updates.

## Contributing
We welcome contributions of all kinds.

If you find a bug, please [submit an issue](https://github.com/mahamudulhasaankhan/TakaGelo/issues) on GitHub.

If you would like to contribute code, you can fork the repository and open a pull request.

Improvements to documentation, feature suggestions, and other forms of feedback are also appreciated.

You can view existing contributors on the [Contributor Graph](https://github.com/mahamudulhasaankhan/TakaGelo/graphs/contributors).

> Before submitting any pull request, issue or security report, you **MUST** personally review all content, including any code included in it. AI-generated content **MUST NOT** be submitted without your review. Contributors found submitting large amounts of AI-generated content within a short period of time will be blocked from this project.

## Translating
Help make TakaGelo accessible to users around the world. We welcome help to improve existing translations or add new ones. If you would like to contribute a translation, please refer to the [translation guide](https://github.com/mahamudulhasaankhan/TakaGelo).

Currently available translations:

| Tag | Language | Contributors |
| --- | --- | --- |
| ar | العربية | / |
| de | Deutsch | / |
| el | Ελληνικά | / |
| en | English | / |
| es | Español | / |
| fr | Français | / |
| hi | हिन्दी | / |
| id | Bahasa Indonesia | / |
| it | Italiano | / |
| ja | 日本語 | / |
| kn | ಕನ್ನಡ | / |
| ko | 한국어 | / |
| nl | Nederlands | / |
| pl | Polski | / |
| pt | Português | / |
| pt-BR | Português (Brasil) | / |
| ro | Română | / |
| ru | Русский | / |
| sk | Slovenčina | / |
| sl | Slovenščina | / |
| sv | Svenska | / |
| ta | தமிழ் | / |
| th | ไทย | / |
| tr | Türkçe | / |
| uk | Українська | / |
| vi | Tiếng Việt | / |
| zh-Hans | 中文 (简体) | / |
| zh-Hant | 中文 (繁體) | / |

## License
[GPL-3.0](LICENSE)

Third-party notices and attributions are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
