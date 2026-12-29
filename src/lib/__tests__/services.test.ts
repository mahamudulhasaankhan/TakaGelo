import { describe, expect, it, vi } from 'vitest';

// servicesHttp reads window.location at load time (same stub as stores/__tests__/overview.test.ts)
vi.hoisted(() => {
    const storage = {
        getItem: () => null,
        setItem: () => undefined,
        removeItem: () => undefined,
        clear: () => undefined,
        key: () => null,
        get length() { return 0; }
    };

    Object.assign(globalThis, {
        window: { location: { pathname: '/', origin: 'http://localhost', href: 'http://localhost/' }, localStorage: storage, sessionStorage: storage },
        localStorage: storage,
        sessionStorage: storage
    });
});

import services from '@/lib/services.ts';

describe('services facade (split into feature fragments)', () => {
    it('exposes auth/user methods', () => {
        expect(services.authorize).toBeTypeOf('function');
        expect(services.refreshToken).toBeTypeOf('function');
        expect(services.getProfile).toBeTypeOf('function');
    });

    it('exposes account/transaction/category methods', () => {
        expect(services.getAllAccounts).toBeTypeOf('function');
        expect(services.addTransaction).toBeTypeOf('function');
        expect(services.getAllTransactionCategories).toBeTypeOf('function');
        expect(services.getAllTransactionTemplates).toBeTypeOf('function');
    });

    it('exposes import/explorer/data/misc methods', () => {
        expect(services.importTransactions).toBeTypeOf('function');
        expect(services.getAllExplorations).toBeTypeOf('function');
        expect(services.clearAllData).toBeTypeOf('function');
        expect(services.getLatestExchangeRates).toBeTypeOf('function');
    });

    it('url generators still work', () => {
        expect(services.generateQrCodeUrl('test.png')).toContain('test.png');
        expect(services.cancelRequest).toBeTypeOf('function');
    });
});
