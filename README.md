# TakaGelo

## Introduction
TakaGelo is an open source, powerful, self-hosted personal finance app that is easy to use. It helps you record daily transactions, import data from various sources, and quickly search and filter your bills. You can analyze historical data using built-in charts or perform custom queries with your own chart dimensions to better understand spending patterns and financial trends. TakaGelo is easy to deploy, and you can start it with just one single Docker command. Designed to be resource-efficient, it runs smoothly on devices such as home servers, NAS and Raspberry Pi.

TakaGelo offers tailored interfaces for mobile and desktop devices. With PWA (Progressive Web Apps) support, you can [add it to your mobile home screen](https://raw.githubusercontent.com/wiki/mayswind/TakaGelo/img/mobile/add_to_home_screen.gif) and use it like a native app.

Live Demo: [https://TakaGelo-demo.mayswind.net](https://TakaGelo-demo.mayswind.net)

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

For a full list of features, visit the [Full Feature List](https://TakaGelo.mayswind.net/features/).

## Screenshots
### Desktop Version
[![TakaGelo](https://raw.githubusercontent.com/wiki/mayswind/TakaGelo/img/desktop/en.png)](https://raw.githubusercontent.com/wiki/mayswind/TakaGelo/img/desktop/en.png)

### Mobile Version
[![TakaGelo](https://raw.githubusercontent.com/wiki/mayswind/TakaGelo/img/mobile/en.png)](https://raw.githubusercontent.com/wiki/mayswind/TakaGelo/img/mobile/en.png)

## Installation
### Run with Docker
Visit [Docker Hub](https://hub.docker.com/r/mayswind/TakaGelo) to see all images and tags.

**Latest Release:**

    $ docker run -p8080:8080 mayswind/TakaGelo

**Latest Daily Build:**

    $ docker run -p8080:8080 mayswind/TakaGelo:latest-snapshot

For production use of TakaGelo, you need to mount a persistent volume when starting the container to prevent data loss. For more information, see [documentation](https://TakaGelo.mayswind.net/installation/installation-docker).

### Install from Binary
Download the latest release: [https://github.com/mayswind/TakaGelo/releases](https://github.com/mayswind/TakaGelo/releases)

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

If you find a bug, please [submit an issue](https://github.com/mayswind/TakaGelo/issues) on GitHub.

If you would like to contribute code, you can fork the repository and open a pull request.

Improvements to documentation, feature suggestions, and other forms of feedback are also appreciated.

You can view existing contributors on the [Contributor Graph](https://github.com/mayswind/TakaGelo/graphs/contributors).

> Before submitting any pull request, issue or security report, you **MUST** personally review all content, including any code included in it. AI-generated content **MUST NOT** be submitted without your review. Contributors found submitting large amounts of AI-generated content within a short period of time will be blocked from this project.

## Translating
Help make TakaGelo accessible to users around the world. We welcome help to improve existing translations or add new ones. If you would like to contribute a translation, please refer to the [translation guide](https://TakaGelo.mayswind.net/translating).

Currently available translations:

| Tag | Language | Contributors |
| --- | --- | --- |
| ar | العربية | [@moamen-ui](https://github.com/moamen-ui) |
| de | Deutsch | [@chrgm](https://github.com/chrgm), [@1270o1](https://github.com/1270o1), [@martinschilliger](https://github.com/martinschilliger), [@marcelweikum](https://github.com/marcelweikum) |
| el | Ελληνικά | [@konet-gr](https://github.com/konet-gr) |
| en | English | / |
| es | Español | [@Miguelonlonlon](https://github.com/Miguelonlonlon), [@abrugues](https://github.com/abrugues), [@AndresTeller](https://github.com/AndresTeller), [@diegofercri](https://github.com/diegofercri), [@rapkyt](https://github.com/rapkyt) |
| fr | Français | [@brieucdlf](https://github.com/brieucdlf) |
| hi | हिन्दी | [@rahul05ranjan](https://github.com/rahul05ranjan) |
| id | Bahasa Indonesia | [@dwipapap](https://github.com/dwipapap) |
| it | Italiano | [@waron97](https://github.com/waron97), [@albanobattistella](https://github.com/albanobattistella), [@mcagl](https://github.com/mcagl), [@BlackShadow77](https://github.com/BlackShadow77) |
| ja | 日本語 | [@tkymmm](https://github.com/tkymmm), [@Mink16](https://github.com/Mink16), [@x0x0b](https://github.com/x0x0b) |
| kn | ಕನ್ನಡ | [@Darshanbm05](https://github.com/Darshanbm05) |
| ko | 한국어 | [@overworks](https://github.com/overworks) |
| nl | Nederlands | [@automagics](https://github.com/automagics) |
| pl | Polski | [@mnowok](https://github.com/mnowok) |
| pt | Português | [@ltfavas](https://github.com/ltfavas) |
| pt-BR | Português (Brasil) | [@thecodergus](https://github.com/thecodergus), [@balaios](https://github.com/balaios), [@alcantaraalexandre](https://github.com/alcantaraalexandre) |
| ro | Română | [@gg64nou](https://github.com/gg64nou) |
| ru | Русский | [@artegoser](https://github.com/artegoser), [@dshemin](https://github.com/dshemin), [@zhugaru](https://github.com/zhugaru) |
| sk | Slovenčina | [@Laybr1990](https://github.com/Laybr1990) |
| sl | Slovenščina | [@thehijacker](https://github.com/thehijacker) |
| sv | Svenska | [@0xNorin](https://github.com/0xNorin) |
| ta | தமிழ் | [@hhharsha36](https://github.com/hhharsha36) |
| th | ไทย | [@natthavat28](https://github.com/natthavat28) |
| tr | Türkçe | [@aydnykn](https://github.com/aydnykn), [@snizamaddinov](https://github.com/snizamaddinov) |
| uk | Українська | [@nktlitvinenko](https://github.com/nktlitvinenko), [@grid-pilot](https://github.com/grid-pilot), [@infinit1ve](https://github.com/infinit1ve) |
| vi | Tiếng Việt | [@f97](https://github.com/f97) |
| zh-Hans | 中文 (简体) | / |
| zh-Hant | 中文 (繁體) | / |

## Documentation
1. [English](https://TakaGelo.mayswind.net)
1. [中文 (简体)](https://TakaGelo.mayswind.net/zh_Hans)

## License
[MIT](LICENSE)
