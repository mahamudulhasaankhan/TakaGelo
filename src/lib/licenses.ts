export function getLicense(): string {
    return __TAKAGELO_LICENSE__;
}

export function getThirdPartyLicenses(): LicenseInfo[] {
    return __TAKAGELO_THIRD_PARTY_LICENSES__ || [];
}
