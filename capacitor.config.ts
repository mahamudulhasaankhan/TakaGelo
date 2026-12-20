import type { CapacitorConfig } from '@capacitor/cli';

// Android-only, offline-first build. The web assets are staged into
// `capacitor-www` by scripts/prepare-capacitor.mjs (mobile.html becomes the
// entry index.html), then `npx cap sync android` copies them into the
// Android project.
const config: CapacitorConfig = {
    appId: 'com.takagelo.personal',
    appName: 'TakaGelo',
    webDir: 'capacitor-www',
    android: {
        allowMixedContent: false
    },
    server: {
        androidScheme: 'https'
    }
};

export default config;
