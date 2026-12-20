declare module 'vuetify/styles';
declare module 'framework7-icons';

declare const __TAKAGELO_IS_PRODUCTION__: boolean;
declare const __TAKAGELO_VERSION__: string;
declare const __TAKAGELO_BUILD_UNIX_TIME__: string;
declare const __TAKAGELO_BUILD_COMMIT_HASH__: string;
declare const __TAKAGELO_LICENSE__: string;
declare const __TAKAGELO_CONTRIBUTORS__: ContributorInfo;
declare const __TAKAGELO_THIRD_PARTY_LICENSES__: LicenseInfo[];

declare interface ContributorInfo {
    code: string[];
    translators: Record<string, string[]>;
}

declare interface LicenseInfo {
    name: string;
    copyright?: string;
    url?: string;
    license?: string;
    licenseUrl?: string;
}

interface Window {
    TAKAGELO_SERVER_SETTINGS?: {
        [key: string]: string | number | boolean | undefined | null;
    };
}

interface Navigator {
    browserLanguage?: string;
}

interface Credential {
    rawId: ArrayBuffer;
    response: {
        clientDataJSON: ArrayBuffer;
        attestationObject: ArrayBuffer;
        userHandle: ArrayBuffer;
    };
}
