import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

function flattenKeys(value: unknown, prefix = ''): string[] {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return prefix ? [prefix] : [];
    }

    const keys: string[] = [];

    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
        keys.push(...flattenKeys(child, prefix ? `${prefix}.${key}` : key));
    }

    return keys;
}

const localesDir = join(process.cwd(), 'src/locales');
const enMessages = JSON.parse(readFileSync(join(localesDir, 'en.json'), 'utf-8')) as unknown;
const enKeys = new Set(flattenKeys(enMessages));

const localeFiles = readdirSync(localesDir)
    .filter(file => file.endsWith('.json') && file !== 'en.json')
    .sort();

describe('locale parity', () => {
    it('has locale files to check', () => {
        expect(localeFiles.length).toBeGreaterThan(0);
    });

    it.each(localeFiles)('%s has exactly the en.json keys', (file) => {
        const messages = JSON.parse(readFileSync(join(localesDir, file), 'utf-8')) as unknown;
        const keys = new Set(flattenKeys(messages));

        const missing = [...enKeys].filter(key => !keys.has(key)).sort();
        const extra = [...keys].filter(key => !enKeys.has(key)).sort();

        expect({ missing, extra }).toEqual({ missing: [], extra: [] });
    });
});
