# TakaGelo

## Introduction
TakaGelo is an open source, powerful, self-hosted personal finance app that is easy to use. It helps you record daily transactions, import data from various sources, and quickly search and filter your bills. You can analyze historical data using built-in charts or perform custom queries with your own chart dimensions to better understand spending patterns and financial trends. TakaGelo is easy to deploy, and you can start it with just one single Docker command. Designed to be resource-efficient, it runs smoothly on devices such as home servers, NAS and Raspberry Pi.

TakaGelo offers tailored interfaces for mobile and desktop devices. With PWA (Progressive Web Apps) support, you can add it to your mobile home screen and use it like a native app.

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
    - Multi-timezone support
    - Custom formats for dates, numbers and currencies
- **Security**
    - Two-factor authentication (2FA)
    - OIDC external authentication
    - Login rate limiting
    - Application lock (PIN code / WebAuthn)
- **Data Import & Export**
    - Import CSV, Excel, OFX, QFX, QIF, IIF, Camt.052, Camt.053, MT940, GnuCash, Firefly III, Beancount and more
    - Custom column mapping, rules and scripts for CSV / Excel imports

## Installation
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
Make sure you have [Golang](https://golang.org/), [GCC](https://gcc.gnu.org/), [Node.js](https://nodejs.org/) and [NPM](https://www.npmjs.com/) installed. Then download the source code, and follow these steps:

**Linux / macOS / FreeBSD**

    $ ./build.sh package -o TakaGelo.tar.gz

All the files will be packaged in `TakaGelo.tar.gz`.

**Windows**

    > .\build.bat package -o TakaGelo.zip

or

    PS > .\build.ps1 package -Output TakaGelo.zip

All the files will be packaged in `TakaGelo.zip`.

You can also build a Docker image. Make sure you have [Docker](https://www.docker.com/) installed, then follow these steps:

**Linux**

    $ ./build.sh docker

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
