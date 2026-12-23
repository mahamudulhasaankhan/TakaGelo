import { ref, computed } from 'vue';

import { useI18n } from '@/locales/helpers.ts';

import { useSystemsStore } from '@/stores/system.ts';

import type { VersionInfo } from '@/core/version.ts';

import { parseDateTimeFromUnixTime } from '@/lib/datetime.ts';
import { getLicense } from '@/lib/licenses.ts';
import { formatDisplayVersion, getClientDisplayVersion, getClientBuildTime } from '@/lib/version.ts';
import { clearAllBrowserCaches } from '@/lib/cache.ts';

export function useAboutPageBase() {
    const { formatDateTimeToLongDateTime } = useI18n();

    const systemsStore = useSystemsStore();

    const clientVersion = `${getClientDisplayVersion()}`;

    const serverVersion = ref<VersionInfo | null>(null);
    const clientVersionMatchServerVersion = ref<boolean>(true);

    const serverDisplayVersion = computed<string>(() => {
        if (!serverVersion.value) {
            return '';
        }

        return formatDisplayVersion(serverVersion.value);
    });

    const clientBuildTime = computed<string>(() => {
        const time = getClientBuildTime();

        if (!time) {
            return time;
        }

        const buildDateTime = parseDateTimeFromUnixTime(parseInt(time));
        return formatDateTimeToLongDateTime(buildDateTime);
    });

    const licenseLines = computed<string[]>(() => getLicense().replace(/\r/g, '').split('\n'));

    function refreshBrowserCache(): void {
        clearAllBrowserCaches().then(() => {
            location.reload();
        });
    }

    function init(): void {
        systemsStore.checkIfClientVersionMatchServerVersion().then(({ match, version }) => {
            serverVersion.value = version;
            clientVersionMatchServerVersion.value = match;
        });
    }

    return {
        // constants
        clientVersion,
        // states
        clientVersionMatchServerVersion,
        // computed states
        serverDisplayVersion,
        clientBuildTime,
        licenseLines,
        // functions
        refreshBrowserCache,
        init
    };
}
