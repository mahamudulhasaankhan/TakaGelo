// Axios adapter that serves the existing API surface from the local store.
//
// The stores/views only ever talk to `services.ts` (axios). When the app runs
// in local mode (Capacitor native build, or `?local=1` / localStorage flag on
// web) this adapter answers those requests from on-device records instead of
// the network, making the whole existing mobile UI work fully offline.
// Unknown/server-only endpoints fail with a clear offline error.

import type { AxiosAdapter, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { Capacitor } from '@capacitor/core';

import {
    LocalStore,
    LocalStoragePersistenceAdapter,
    SqlitePersistenceAdapter,
    newRecordId,
    toApiRecord,
    type JsonRecord
} from './store.ts';

export const LOCAL_MODE_STORAGE_KEY = 'takagelo_local_mode';
export const LOCAL_TOKEN = 'takagelo-local-token';

export const COLLECTIONS = {
    accounts: 'accounts',
    categories: 'categories',
    tags: 'tags',
    tagGroups: 'tagGroups',
    transactions: 'transactions',
    templates: 'templates',
    pictures: 'pictures',
    explorations: 'explorations',
    importPresets: 'importPresets',
    customIcons: 'customIcons'
} as const;

// Transaction types mirror src/core/transaction.ts
const TX_MODIFY_BALANCE = 1;
const TX_INCOME = 2;
const TX_EXPENSE = 3;
const TX_TRANSFER = 4;

let sharedStore: LocalStore | null = null;

export function isLocalModeEnabled(): boolean {
    try {
        if (new URLSearchParams(window.location.search).get('local') === '1') {
            return true;
        }

        if (localStorage.getItem(LOCAL_MODE_STORAGE_KEY) === '1') {
            return true;
        }
    } catch {
        // storage/location unavailable (tests) — fall through to native check
    }

    return Capacitor.isNativePlatform();
}

export function getLocalStore(): LocalStore {
    if (sharedStore === null) {
        const persistence = Capacitor.isNativePlatform()
            ? new SqlitePersistenceAdapter()
            : new LocalStoragePersistenceAdapter();
        sharedStore = new LocalStore(persistence);
    }

    return sharedStore;
}

function formatAmount(value: number): string {
    const rounded = Math.round(value * 100_000_000) / 100_000_000;
    return Object.is(rounded, -0) ? '0' : String(rounded);
}

function num(value: unknown, fallback: number = 0): number {
    const parsed = typeof value === 'string' ? Number(value) : value;
    return typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : fallback;
}

function str(value: unknown, fallback: string = ''): string {
    return typeof value === 'string' ? value : fallback;
}

function parseBody(config: InternalAxiosRequestConfig): JsonRecord {
    const data = config.data as unknown;

    if (typeof data === 'string') {
        try {
            return JSON.parse(data) as JsonRecord;
        } catch {
            return {};
        }
    }

    if (data && typeof data === 'object' && !Array.isArray(data) && !(data instanceof FormData)) {
        return data as JsonRecord;
    }

    return {};
}

async function formDataFileToDataUrl(data: unknown): Promise<string> {
    if (!(data instanceof FormData)) {
        return '';
    }

    for (const value of data.values()) {
        if (value instanceof Blob) {
            return new Promise((resolve) => {
                const reader = new FileReader();
                reader.onload = () => resolve(str(reader.result));
                reader.onerror = () => resolve('');
                reader.readAsDataURL(value);
            });
        }
    }

    return '';
}

function ok<T>(config: InternalAxiosRequestConfig, result: T): AxiosResponse<{ success: boolean; result: T }> {
    return {
        data: {
            success: true,
            result
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config
    };
}

function offlineError(config: InternalAxiosRequestConfig, message: string): Error {
    const error = new Error(message) as Error & { response?: unknown; config?: InternalAxiosRequestConfig };
    error.config = config;
    error.response = {
        data: {
            success: false,
            errorCode: 0,
            errorMessage: message,
            path: ''
        },
        status: 404,
        statusText: 'Not Found',
        headers: {},
        config
    };
    return error;
}

class LocalApi {
    private readonly store: LocalStore;

    public constructor(store: LocalStore) {
        this.store = store;
    }

    // ---------- current balance ----------

    private transactions(): JsonRecord[] {
        return this.store.getAll(COLLECTIONS.transactions)
            .sort((a, b) => num(a['time']) - num(b['time']));
    }

    private balanceAt(accountId: string, upToTime: number): number {
        const account = this.store.get(COLLECTIONS.accounts, accountId);

        if (!account) {
            return 0;
        }

        let balance = num(account['balance']);
        const balanceTime = num(account['balanceTime']);

        for (const tx of this.transactions()) {
            const time = num(tx['time']);

            if (time > upToTime || time < balanceTime) {
                continue;
            }

            if (tx['sourceAccountId'] === accountId) {
                if (num(tx['type']) === TX_MODIFY_BALANCE) {
                    balance = num(tx['sourceAmount']);
                    continue;
                }

                balance += num(tx['type']) === TX_EXPENSE || num(tx['type']) === TX_TRANSFER
                    ? -num(tx['sourceAmount'])
                    : num(tx['sourceAmount']);
            }

            if (num(tx['type']) === TX_TRANSFER && tx['destinationAccountId'] === accountId) {
                balance += num(tx['destinationAmount']);
            }
        }

        return balance;
    }

    private accountOutput(record: JsonRecord, includeSubAccounts: boolean = true): JsonRecord {
        const output = toApiRecord(record);
        output['balance'] = formatAmount(this.balanceAt(str(record['id']), Number.MAX_SAFE_INTEGER));

        if (includeSubAccounts) {
            const subs = this.store.getAll(COLLECTIONS.accounts)
                .filter(item => item['parentId'] === record['id'])
                .sort((a, b) => num(a['displayOrder']) - num(b['displayOrder']))
                .map(item => this.accountOutput(item, true));

            if (subs.length > 0) {
                output['subAccounts'] = subs;
            }
        }

        return output;
    }

    private categoryOutput(record: JsonRecord, includeSub: boolean = true): JsonRecord {
        const output = toApiRecord(record);

        if (includeSub) {
            const subs = this.store.getAll(COLLECTIONS.categories)
                .filter(item => item['parentId'] === record['id'])
                .sort((a, b) => num(a['displayOrder']) - num(b['displayOrder']))
                .map(item => this.categoryOutput(item, true));

            if (subs.length > 0) {
                output['subCategories'] = subs;
            }
        }

        return output;
    }

    private transactionOutput(record: JsonRecord): JsonRecord {
        const output = toApiRecord(record);
        const categoryId = str(output['categoryId']);
        const category = categoryId ? this.store.get(COLLECTIONS.categories, categoryId) : null;

        if (category) {
            output['category'] = this.categoryOutput(category, false);
        }

        const source = this.store.get(COLLECTIONS.accounts, str(output['sourceAccountId']));

        if (source) {
            output['sourceAccount'] = this.accountOutput(source, false);
        }

        const destinationId = str(output['destinationAccountId']);

        if (destinationId && destinationId !== '0') {
            const destination = this.store.get(COLLECTIONS.accounts, destinationId);

            if (destination) {
                output['destinationAccount'] = this.accountOutput(destination, false);
            }
        }

        const tagIds = Array.isArray(output['tagIds']) ? output['tagIds'] as string[] : [];
        output['tags'] = tagIds
            .map(id => this.store.get(COLLECTIONS.tags, id))
            .filter((tag): tag is JsonRecord => tag !== null)
            .map(tag => toApiRecord(tag));

        const pictureIds = Array.isArray(record['pictureIds']) ? record['pictureIds'] as string[] : [];
        output['pictures'] = pictureIds.map(id => {
            const picture = this.store.get(COLLECTIONS.pictures, id);
            return {
                pictureId: id,
                originalUrl: picture ? str(picture['dataUrl'], `/pictures/${id}`) : `/pictures/${id}`
            };
        });

        return output;
    }

    private nextDisplayOrder(collection: string, parentId?: string): number {
        const records = this.store.getAll(collection)
            .filter(item => parentId === undefined || item['parentId'] === parentId);
        return records.length === 0 ? 1 : Math.max(...records.map(item => num(item['displayOrder']))) + 1;
    }

    // ---------- user / auth ----------

    private async ensureUserProfile(patch: JsonRecord = {}): Promise<JsonRecord> {
        const existing = this.store.getKv<JsonRecord>('userProfile');
        const profile: JsonRecord = {
            username: '',
            email: '',
            nickname: '',
            avatar: '',
            defaultAccountId: '',
            useLastReconciledTime: false,
            transactionEditScope: 1,
            language: '',
            defaultCurrency: 'USD',
            firstDayOfWeek: 0,
            fiscalYearStart: 0,
            calendarDisplayType: 0,
            dateDisplayType: 0,
            longDateFormat: 0,
            shortDateFormat: 0,
            longTimeFormat: 0,
            shortTimeFormat: 0,
            fiscalYearFormat: 0,
            currencyDisplayType: 0,
            numeralSystem: 0,
            decimalSeparator: 0,
            digitGroupingSymbol: 0,
            digitGrouping: 0,
            coordinateDisplayType: 0,
            expenseAmountColor: 0,
            incomeAmountColor: 0,
            emailVerified: true,
            lastLoginAt: 0,
            ...(existing ?? {}),
            ...patch
        };

        await this.store.setKv('userProfile', profile);
        return profile;
    }

    private authResponse(profile: JsonRecord): JsonRecord {
        return {
            token: LOCAL_TOKEN,
            need2FA: false,
            user: profile,
            applicationCloudSettings: this.store.getKv('applicationCloudSettings') ?? []
        };
    }

    // ---------- filters ----------

    private filterTransactions(params: URLSearchParams): JsonRecord[] {
        let items = this.transactions();
        const minTime = params.get('min_time');
        const maxTime = params.get('max_time');
        const type = params.get('type');

        if (minTime) {
            items = items.filter(tx => num(tx['time']) >= Number(minTime));
        }

        if (maxTime) {
            items = items.filter(tx => num(tx['time']) <= Number(maxTime));
        }

        if (type && Number(type) !== 0) {
            items = items.filter(tx => num(tx['type']) === Number(type));
        }

        const categoryIds = params.get('category_ids');

        if (categoryIds) {
            const ids = categoryIds.split(',').filter(Boolean);
            items = items.filter(tx => ids.includes(str(tx['categoryId'])));
        }

        const accountIds = params.get('account_ids');

        if (accountIds) {
            const ids = accountIds.split(',').filter(Boolean);
            items = items.filter(tx => ids.includes(str(tx['sourceAccountId'])) || ids.includes(str(tx['destinationAccountId'])));
        }

        const keyword = params.get('keyword');

        if (keyword) {
            const needle = keyword.toLowerCase();
            items = items.filter(tx => str(tx['comment']).toLowerCase().includes(needle));
        }

        return items;
    }

    private amountsForRange(startTime: number, endTime: number, excludeAccountIds: string[], excludeCategoryIds: string[]): { currency: string; incomeAmount: string; expenseAmount: string }[] {
        const byCurrency = new Map<string, { income: number; expense: number }>();

        for (const tx of this.transactions()) {
            const time = num(tx['time']);

            if (time < startTime || time > endTime) {
                continue;
            }

            const type = num(tx['type']);

            if (type !== TX_INCOME && type !== TX_EXPENSE) {
                continue;
            }

            if (excludeAccountIds.includes(str(tx['sourceAccountId'])) || excludeCategoryIds.includes(str(tx['categoryId']))) {
                continue;
            }

            const account = this.store.get(COLLECTIONS.accounts, str(tx['sourceAccountId']));
            const currency = account ? str(account['currency'], 'USD') : 'USD';
            const entry = byCurrency.get(currency) ?? { income: 0, expense: 0 };

            if (type === TX_INCOME) {
                entry.income += num(tx['sourceAmount']);
            } else {
                entry.expense += num(tx['sourceAmount']);
            }

            byCurrency.set(currency, entry);
        }

        return [...byCurrency.entries()].map(([currency, amounts]) => ({
            currency,
            incomeAmount: formatAmount(amounts.income),
            expenseAmount: formatAmount(amounts.expense)
        }));
    }

    private statisticItems(transactions: JsonRecord[]): JsonRecord[] {
        const groups = new Map<string, JsonRecord>();

        const add = (key: string, item: JsonRecord, amount: number) => {
            const existing = groups.get(key);

            if (existing) {
                existing['amount'] = formatAmount(num(existing['amount']) + amount);
            } else {
                groups.set(key, { ...item, amount: formatAmount(amount) });
            }
        };

        for (const tx of transactions) {
            const type = num(tx['type']);
            const sourceAccountId = str(tx['sourceAccountId']);
            const categoryId = str(tx['categoryId']);

            if (type === TX_INCOME) {
                add(`${categoryId}|${sourceAccountId}`, { categoryId, accountId: sourceAccountId }, num(tx['sourceAmount']));
            } else if (type === TX_EXPENSE) {
                add(`${categoryId}|${sourceAccountId}`, { categoryId, accountId: sourceAccountId }, -num(tx['sourceAmount']));
            } else if (type === TX_TRANSFER) {
                const destinationAccountId = str(tx['destinationAccountId']);
                add(`${categoryId}|${sourceAccountId}|out`, { categoryId, accountId: sourceAccountId, relatedAccountId: destinationAccountId, relatedAccountType: 1 }, -num(tx['sourceAmount']));
                add(`${categoryId}|${destinationAccountId}|in`, { categoryId, accountId: destinationAccountId, relatedAccountId: sourceAccountId, relatedAccountType: 2 }, num(tx['destinationAmount']));
            }
        }

        return [...groups.values()];
    }

    private async nextTimeSequenceId(): Promise<number> {
        const current = this.store.getKv<number>('timeSequenceId') ?? 0;
        const next = current + 1;
        await this.store.setKv('timeSequenceId', next);
        return next;
    }

    private async createTransactionRecord(body: JsonRecord): Promise<JsonRecord> {
        const type = num(body['type']);
        const categoryId = str(body['categoryId']);
        const record: JsonRecord = {
            ...body,
            id: newRecordId(),
            timeSequenceId: await this.nextTimeSequenceId(),
            type,
            categoryId,
            expenseCategoryId: type === TX_EXPENSE ? categoryId : str(body['expenseCategoryId']),
            incomeCategoryId: type === TX_INCOME ? categoryId : str(body['incomeCategoryId']),
            transferCategoryId: type === TX_TRANSFER ? categoryId : str(body['transferCategoryId']),
            destinationAccountId: type === TX_TRANSFER ? str(body['destinationAccountId']) : '0',
            destinationAmount: type === TX_TRANSFER ? num(body['destinationAmount']) : 0,
            hideAmount: body['hideAmount'] === true,
            tagIds: Array.isArray(body['tagIds']) ? body['tagIds'] : [],
            pictureIds: Array.isArray(body['pictureIds']) ? body['pictureIds'] : [],
            comment: str(body['comment']),
            editable: true
        };

        return this.store.put(COLLECTIONS.transactions, record);
    }

    // ---------- generic CRUD helpers ----------

    private async createAccount(body: JsonRecord, parentId: string): Promise<JsonRecord> {
        const record: JsonRecord = {
            id: newRecordId(),
            name: str(body['name']),
            parentId,
            category: num(body['category']),
            type: num(body['type']),
            icon: str(body['icon']),
            iconType: num(body['iconType']),
            color: str(body['color']),
            currency: str(body['currency'], 'USD'),
            balance: str(body['balance'], '0'),
            balanceTime: num(body['balanceTime'], Math.floor(Date.now() / 1000)),
            comment: str(body['comment']),
            creditCardStatementDate: body['creditCardStatementDate'],
            creditCardLimit: body['creditCardLimit'],
            displayOrder: this.nextDisplayOrder(COLLECTIONS.accounts, parentId),
            hidden: false
        };
        const stored = await this.store.put(COLLECTIONS.accounts, record);
        const subAccounts = Array.isArray(body['subAccounts']) ? body['subAccounts'] as JsonRecord[] : [];

        for (const sub of subAccounts) {
            await this.createAccount(sub, str(stored['id']));
        }

        return stored;
    }

    private async createCategory(body: JsonRecord): Promise<JsonRecord> {
        const record: JsonRecord = {
            id: newRecordId(),
            name: str(body['name']),
            parentId: str(body['parentId'], '0'),
            type: num(body['type']),
            icon: str(body['icon']),
            iconType: num(body['iconType']),
            color: str(body['color']),
            comment: str(body['comment']),
            displayOrder: this.nextDisplayOrder(COLLECTIONS.categories, str(body['parentId'], '0')),
            hidden: false
        };
        const stored = await this.store.put(COLLECTIONS.categories, record);
        const subs = Array.isArray(body['subCategories']) ? body['subCategories'] as JsonRecord[] : [];

        for (const sub of subs) {
            await this.createCategory({ ...sub, parentId: str(stored['id']), type: num(body['type']) });
        }

        return stored;
    }

    // ---------- main dispatch ----------

    public async handle(config: InternalAxiosRequestConfig): Promise<AxiosResponse> {
        await this.store.ready();

        const url = new URL(config.url ?? '', 'http://local');
        const path = url.pathname.replace(/^\//, '');
        const params = url.searchParams;
        const body = parseBody(config);
        const method = (config.method ?? 'get').toLowerCase();

        const route = async (): Promise<unknown> => {
            // auth / user
            if (path === 'authorize.json' || path === 'register.json' || path === 'oauth2/authorize.json') {
                const username = str(body['username']) || str(body['email']) || 'user';
                const profile = await this.ensureUserProfile({
                    username,
                    nickname: str(body['nickname'], username)
                });
                return path === 'register.json'
                    ? { ...this.authResponse(profile), needVerifyEmail: false, presetCategoriesSaved: false }
                    : this.authResponse(profile);
            }

            if (path === 'v1/tokens/refresh.json') {
                const profile = await this.ensureUserProfile();
                return {
                    newToken: LOCAL_TOKEN,
                    user: profile,
                    applicationCloudSettings: this.store.getKv('applicationCloudSettings') ?? []
                };
            }

            if (path === 'logout.json' || path === 'v1/tokens/revoke.json' || path === 'v1/tokens/revoke_all.json') {
                return true;
            }

            if (path === 'v1/tokens/list.json') {
                return [{
                    tokenId: 'local-device',
                    tokenType: 2,
                    userAgent: 'TakaGelo Local (Android)',
                    device: '',
                    createdAt: Math.floor(Date.now() / 1000),
                    lastUsedAt: Math.floor(Date.now() / 1000)
                }];
            }

            if (path === 'v1/users/profile/get.json' || path === 'v1/users/avatar/remove.json' || path === 'v1/users/avatar/update.json') {
                return this.ensureUserProfile();
            }

            if (path === 'v1/users/profile/update.json') {
                return {
                    ...await this.ensureUserProfile(body),
                    // server returns the profile again in some flows; harmless extra fields are ignored
                };
            }

            if (path === 'v1/users/settings/cloud/get.json') {
                return this.store.getKv('applicationCloudSettings') ?? false;
            }

            if (path === 'v1/users/settings/cloud/update.json') {
                await this.store.setKv('applicationCloudSettings', body['settings'] ?? body);
                return true;
            }

            if (path === 'v1/users/settings/cloud/disable.json') {
                await this.store.setKv('applicationCloudSettings', []);
                return true;
            }

            if (path === 'v1/users/2fa/status.json') {
                return { enabled: false, isEnabled: false };
            }

            if (path.startsWith('v1/users/2fa/') || path.startsWith('v1/users/external_auth/') || path.startsWith('verify_email') || path.startsWith('forget_password')) {
                return path.endsWith('/list.json') ? [] : true;
            }

            if (path === 'v1/systems/version.json') {
                return { version: 'local', buildTime: '' };
            }

            if (path === 'v1/exchange_rates/latest.json') {
                return {};
            }

            if (path === 'v1/exchange_rates/user_custom/update.json' || path === 'v1/exchange_rates/user_custom/delete.json') {
                return true;
            }

            // accounts
            if (path === 'v1/accounts/list.json') {
                const visibleOnly = params.get('visible_only') === 'true';
                return this.store.getAll(COLLECTIONS.accounts)
                    .filter(account => !visibleOnly || account['hidden'] !== true)
                    .filter(account => {
                        const parentId = str(account['parentId']);

                        return parentId === '0' || parentId === '' || this.store.get(COLLECTIONS.accounts, parentId) !== null;
                    })
                    .sort((a, b) => num(a['displayOrder']) - num(b['displayOrder']))
                    .filter(account => {
                        const parentId = str(account['parentId']);
                        const parent = parentId && parentId !== '0' ? this.store.get(COLLECTIONS.accounts, parentId) : null;
                        return parent === null;
                    })
                    .map(account => this.accountOutput(account));
            }

            if (path === 'v1/accounts/get.json') {
                const account = this.store.get(COLLECTIONS.accounts, params.get('id') ?? '');
                return account ? this.accountOutput(account) : null;
            }

            if (path === 'v1/accounts/add.json' && method === 'post') {
                const created = await this.createAccount(body, '0');
                return this.accountOutput(created);
            }

            if (path === 'v1/accounts/modify.json' && method === 'post') {
                const existing = this.store.get(COLLECTIONS.accounts, str(body['id']));

                if (!existing) {
                    return null;
                }

                const updated = await this.store.put(COLLECTIONS.accounts, {
                    ...existing,
                    ...body,
                    balanceTime: body['balanceTime'] !== undefined ? body['balanceTime'] : existing['balanceTime']
                });
                return this.accountOutput(updated);
            }

            if (path === 'v1/accounts/delete.json' || path === 'v1/accounts/sub_account/delete.json') {
                await this.store.remove(COLLECTIONS.accounts, str(body['id']));
                return true;
            }

            if (path === 'v1/accounts/hide.json') {
                const existing = this.store.get(COLLECTIONS.accounts, str(body['id']));

                if (existing) {
                    await this.store.put(COLLECTIONS.accounts, { ...existing, hidden: body['hidden'] === true });
                }

                return true;
            }

            if (path === 'v1/accounts/move.json') {
                const orders = Array.isArray(body['newDisplayOrders']) ? body['newDisplayOrders'] as JsonRecord[] : [];

                for (const item of orders) {
                    const existing = this.store.get(COLLECTIONS.accounts, str(item['id']));

                    if (existing) {
                        await this.store.put(COLLECTIONS.accounts, { ...existing, displayOrder: num(item['displayOrder']) });
                    }
                }

                return true;
            }

            if (path === 'v1/accounts/update/last_reconciled_time.json') {
                const existing = this.store.get(COLLECTIONS.accounts, str(body['id']));

                if (existing) {
                    await this.store.put(COLLECTIONS.accounts, { ...existing, lastReconciledTime: num(body['lastReconciledTime']) });
                }

                return true;
            }

            // categories
            if (path === 'v1/transaction/categories/list.json') {
                const result: Record<string, JsonRecord[]> = {};

                for (const category of this.store.getAll(COLLECTIONS.categories)) {
                    const type = String(num(category['type']));
                    const parentId = str(category['parentId']);

                    if (parentId === '0' || parentId === '') {
                        (result[type] ??= []).push(this.categoryOutput(category));
                    }
                }

                return result;
            }

            if (path === 'v1/transaction/categories/get.json') {
                const category = this.store.get(COLLECTIONS.categories, params.get('id') ?? '');
                return category ? this.categoryOutput(category) : null;
            }

            if (path === 'v1/transaction/categories/add.json' && method === 'post') {
                return this.categoryOutput(await this.createCategory(body), false);
            }

            if (path === 'v1/transaction/categories/add_batch.json' && method === 'post') {
                const items = Array.isArray(body['categories']) ? body['categories'] as JsonRecord[] : [];

                for (const item of items) {
                    await this.createCategory(item);
                }

                const result: Record<string, JsonRecord[]> = {};

                for (const category of this.store.getAll(COLLECTIONS.categories).filter(item => str(item['parentId']) === '0' || str(item['parentId']) === '')) {
                    (result[String(num(category['type']))] ??= []).push(this.categoryOutput(category));
                }

                return result;
            }

            if (path === 'v1/transaction/categories/modify.json' && method === 'post') {
                const existing = this.store.get(COLLECTIONS.categories, str(body['id']));

                if (!existing) {
                    return null;
                }

                return this.categoryOutput(await this.store.put(COLLECTIONS.categories, { ...existing, ...body }), false);
            }

            if (path === 'v1/transaction/categories/hide.json') {
                const existing = this.store.get(COLLECTIONS.categories, str(body['id']));

                if (existing) {
                    await this.store.put(COLLECTIONS.categories, { ...existing, hidden: body['hidden'] === true });
                }

                return true;
            }

            if (path === 'v1/transaction/categories/delete.json') {
                await this.store.remove(COLLECTIONS.categories, str(body['id']));
                return true;
            }

            if (path === 'v1/transaction/categories/move.json') {
                const orders = Array.isArray(body['newDisplayOrders']) ? body['newDisplayOrders'] as JsonRecord[] : [];

                for (const item of orders) {
                    const existing = this.store.get(COLLECTIONS.categories, str(item['id']));

                    if (existing) {
                        await this.store.put(COLLECTIONS.categories, { ...existing, displayOrder: num(item['displayOrder']) });
                    }
                }

                return true;
            }

            // tags
            if (path === 'v1/transaction/tags/list.json') {
                return this.store.getAll(COLLECTIONS.tags)
                    .sort((a, b) => num(a['displayOrder']) - num(b['displayOrder']))
                    .map(tag => toApiRecord(tag));
            }

            if (path === 'v1/transaction/tags/groups/list.json') {
                return this.store.getAll(COLLECTIONS.tagGroups)
                    .sort((a, b) => num(a['displayOrder']) - num(b['displayOrder']))
                    .map(group => toApiRecord(group));
            }

            const genericCrud = (collection: string, prefix: string): Promise<unknown> | null => {
                if (!path.startsWith(prefix)) {
                    return null;
                }

                const run = async (): Promise<unknown> => {
                    if (path.endsWith('/list.json')) {
                        return this.store.getAll(collection)
                            .sort((a, b) => num(a['displayOrder']) - num(b['displayOrder']))
                            .map(record => toApiRecord(record));
                    }

                    if (path.endsWith('/get.json')) {
                        const record = this.store.get(collection, params.get('id') ?? '');
                        return record ? toApiRecord(record) : null;
                    }

                    if (path.endsWith('/add.json') || path.endsWith('/add_batch.json')) {
                        const items = path.endsWith('/add_batch.json')
                            ? (Array.isArray(body['tags']) ? body['tags'] as JsonRecord[] : Array.isArray(body['items']) ? body['items'] as JsonRecord[] : [body])
                            : [body];
                        const created: JsonRecord[] = [];

                        for (const item of items) {
                            const record = await this.store.put(collection, {
                                ...item,
                                id: newRecordId(),
                                displayOrder: item['displayOrder'] !== undefined ? num(item['displayOrder']) : this.nextDisplayOrder(collection),
                                hidden: item['hidden'] === true
                            });
                            created.push(toApiRecord(record));
                        }

                        return Array.isArray(body['tags']) || Array.isArray(body['items']) ? created : created[0];
                    }

                    if (path.endsWith('/modify.json')) {
                        const existing = this.store.get(collection, str(body['id']));

                        if (!existing) {
                            return null;
                        }

                        return toApiRecord(await this.store.put(collection, { ...existing, ...body }));
                    }

                    if (path.endsWith('/hide.json')) {
                        const existing = this.store.get(collection, str(body['id']));

                        if (existing) {
                            await this.store.put(collection, { ...existing, hidden: body['hidden'] === true });
                        }

                        return true;
                    }

                    if (path.endsWith('/delete.json')) {
                        await this.store.remove(collection, str(body['id']));
                        return true;
                    }

                    if (path.endsWith('/move.json')) {
                        const orders = Array.isArray(body['newDisplayOrders'])
                            ? body['newDisplayOrders'] as JsonRecord[]
                            : Array.isArray(body['items']) ? body['items'] as JsonRecord[] : [];

                        for (const item of orders) {
                            const existing = this.store.get(collection, str(item['id']));

                            if (existing) {
                                await this.store.put(collection, { ...existing, displayOrder: num(item['displayOrder']) });
                            }
                        }

                        return true;
                    }

                    throw offlineError(config, `Endpoint not available offline: ${path}`);
                };

                return run();
            };

            // Order matters: tag groups also matched the broader tags prefix.
            const crudAttempts: [string, string][] = [
                [COLLECTIONS.tagGroups, 'v1/transaction/tags/groups/'],
                [COLLECTIONS.tags, 'v1/transaction/tags/'],
                [COLLECTIONS.templates, 'v1/transaction/templates/'],
                [COLLECTIONS.explorations, 'v1/insights/explorers/'],
                [COLLECTIONS.importPresets, 'v1/import_presets/'],
                [COLLECTIONS.customIcons, 'v1/custom_icons/']
            ];

            for (const [collection, prefix] of crudAttempts) {
                if (path.startsWith(prefix)) {
                    return await genericCrud(collection, prefix);
                }
            }

            // pictures
            if (path === 'v1/transaction/pictures/upload.json') {
                const dataUrl = await formDataFileToDataUrl(config.data);
                const record = await this.store.put(COLLECTIONS.pictures, {
                    id: newRecordId(),
                    dataUrl
                });
                return { pictureId: str(record['id']), originalUrl: dataUrl || `/pictures/${record['id']}` };
            }

            if (path === 'v1/transaction/pictures/remove_unused.json') {
                return true;
            }

            // transactions
            if (path === 'v1/transactions/list.json') {
                const filtered = this.filterTransactions(params)
                    .sort((a, b) => num(b['timeSequenceId']) - num(a['timeSequenceId']));
                const count = num(params.get('count'), 50);
                const page = Math.max(1, num(params.get('page'), 1));
                const items = filtered.slice((page - 1) * count, page * count).map(tx => this.transactionOutput(tx));
                const last = items[items.length - 1] as JsonRecord | undefined;

                return {
                    items,
                    totalCount: params.get('with_count') === 'true' ? filtered.length : undefined,
                    nextTimeSequenceId: last ? num(last['timeSequenceId']) : undefined
                };
            }

            if (path === 'v1/transactions/list/by_month.json') {
                const year = num(params.get('year'));
                const month = num(params.get('month'));
                const items = this.filterTransactions(params)
                    .filter(tx => {
                        const date = new Date(num(tx['time']) * 1000);
                        return date.getFullYear() === year && date.getMonth() + 1 === month;
                    })
                    .sort((a, b) => num(b['time']) - num(a['time']))
                    .map(tx => this.transactionOutput(tx));

                return { items, totalCount: items.length };
            }

            if (path === 'v1/transactions/list/all.json') {
                return this.filterTransactions(params)
                    .sort((a, b) => num(b['time']) - num(a['time']))
                    .map(tx => this.transactionOutput(tx));
            }

            if (path === 'v1/transactions/get.json') {
                const tx = this.store.get(COLLECTIONS.transactions, params.get('id') ?? '');
                return tx ? this.transactionOutput(tx) : null;
            }

            if (path === 'v1/transactions/add.json' && method === 'post') {
                return this.transactionOutput(await this.createTransactionRecord(body));
            }

            if (path === 'v1/transactions/add_batch.json' && method === 'post') {
                const items = Array.isArray(body['transactions']) ? body['transactions'] as JsonRecord[] : [];
                const created: JsonRecord[] = [];

                for (const item of items) {
                    created.push(this.transactionOutput(await this.createTransactionRecord(item)));
                }

                return created;
            }

            if (path === 'v1/transactions/modify.json' && method === 'post') {
                const existing = this.store.get(COLLECTIONS.transactions, str(body['id']));

                if (!existing) {
                    return null;
                }

                const type = num(body['type'], num(existing['type']));
                const updated = await this.store.put(COLLECTIONS.transactions, {
                    ...existing,
                    ...body,
                    destinationAccountId: type === TX_TRANSFER ? str(body['destinationAccountId']) : '0',
                    destinationAmount: type === TX_TRANSFER ? num(body['destinationAmount']) : 0
                });
                return this.transactionOutput(updated);
            }

            if (path === 'v1/transactions/delete.json') {
                await this.store.remove(COLLECTIONS.transactions, str(body['id']));
                return true;
            }

            if (path === 'v1/transactions/batch_delete.json') {
                const ids = Array.isArray(body['ids']) ? body['ids'] as string[] : [];

                for (const id of ids) {
                    await this.store.remove(COLLECTIONS.transactions, id);
                }

                return true;
            }

            if (path === 'v1/transactions/batch_update/category.json' || path === 'v1/transactions/batch_update/account.json' || path === 'v1/transactions/batch_update/tag/add.json' || path === 'v1/transactions/batch_update/tag/remove.json' || path === 'v1/transactions/batch_update/tag/clear.json') {
                const ids = Array.isArray(body['transactionIds']) ? body['transactionIds'] as string[] : [];

                for (const id of ids) {
                    const existing = this.store.get(COLLECTIONS.transactions, id);

                    if (!existing) {
                        continue;
                    }

                    const patch: JsonRecord = {};

                    if (path.endsWith('category.json')) {
                        patch['categoryId'] = str(body['categoryId']);
                    } else if (path.endsWith('account.json')) {
                        patch[body['isDestinationAccount'] === true ? 'destinationAccountId' : 'sourceAccountId'] = str(body['accountId']);
                    } else if (path.endsWith('tag/add.json')) {
                        patch['tagIds'] = [...new Set([...(existing['tagIds'] as string[] ?? []), str(body['tagId'])])];
                    } else if (path.endsWith('tag/remove.json')) {
                        patch['tagIds'] = ((existing['tagIds'] as string[] | undefined) ?? []).filter(tagId => tagId !== str(body['tagId']));
                    } else {
                        patch['tagIds'] = [];
                    }

                    await this.store.put(COLLECTIONS.transactions, { ...existing, ...patch });
                }

                return true;
            }

            if (path === 'v1/transactions/move/all.json') {
                for (const tx of this.store.getAll(COLLECTIONS.transactions)) {
                    if (tx['sourceAccountId'] === str(body['fromAccountId'])) {
                        await this.store.put(COLLECTIONS.transactions, { ...tx, sourceAccountId: str(body['toAccountId']) });
                    }

                    if (tx['destinationAccountId'] === str(body['fromAccountId'])) {
                        await this.store.put(COLLECTIONS.transactions, { ...tx, destinationAccountId: str(body['toAccountId']) });
                    }
                }

                return true;
            }

            if (path === 'v1/transactions/import.json') {
                const items = Array.isArray(body['transactions']) ? body['transactions'] as JsonRecord[] : [];

                for (const item of items) {
                    await this.createTransactionRecord(item);
                }

                return { finished: true, importedCount: items.length, totalCount: items.length };
            }

            if (path === 'v1/transactions/import/process.json') {
                return { finished: true, importedCount: 0, totalCount: 0 };
            }

            if (path === 'v1/transactions/reconciliation_statements.json') {
                const accountId = params.get('account_id') ?? '';
                const items = this.filterTransactions(params)
                    .filter(tx => tx['sourceAccountId'] === accountId || tx['destinationAccountId'] === accountId)
                    .sort((a, b) => num(a['time']) - num(b['time']));
                const enriched = items.map(tx => this.transactionOutput(tx));
                return {
                    transactions: enriched,
                    totalInflows: '0',
                    totalOutflows: '0',
                    openingBalance: formatAmount(this.balanceAt(accountId, num(params.get('start_time')) - 1)),
                    closingBalance: formatAmount(this.balanceAt(accountId, num(params.get('end_time'), Number.MAX_SAFE_INTEGER)))
                };
            }

            if (path === 'v1/transactions/unreconciled_transaction_counts.json') {
                return { items: [] };
            }

            if (path === 'v1/transactions/statistics.json') {
                const start = num(params.get('start_time'));
                const end = num(params.get('end_time'), Number.MAX_SAFE_INTEGER);
                const items = this.filterTransactions(params).filter(tx => num(tx['time']) >= start && num(tx['time']) <= end);
                return {
                    startTime: start,
                    endTime: end === Number.MAX_SAFE_INTEGER ? 0 : end,
                    items: this.statisticItems(items)
                };
            }

            if (path === 'v1/transactions/statistics/trends.json') {
                const startYear = num(params.get('start_year_month')?.slice(0, 4));
                const endYear = num(params.get('end_year_month')?.slice(0, 4));
                const startMonth = num(params.get('start_year_month')?.slice(4));
                const endMonth = num(params.get('end_year_month')?.slice(4));
                const byMonth = new Map<string, JsonRecord[]>();

                for (const tx of this.filterTransactions(params)) {
                    const date = new Date(num(tx['time']) * 1000);
                    const year = date.getFullYear();
                    const month = date.getMonth() + 1;

                    if ((year < startYear || (year === startYear && month < startMonth)) || (year > endYear || (year === endYear && month > endMonth))) {
                        continue;
                    }

                    const key = `${year}-${month}`;
                    const monthItems = byMonth.get(key) ?? [];
                    monthItems.push(tx);
                    byMonth.set(key, monthItems);
                }

                return [...byMonth.entries()].map(([key, items]) => {
                    const [year = 0, month = 1] = key.split('-').map(Number);
                    return { year, month, items: this.statisticItems(items) };
                });
            }

            if (path === 'v1/transactions/statistics/asset_trends.json') {
                const end = num(params.get('end_time'), Number.MAX_SAFE_INTEGER);
                const byDay = new Map<string, JsonRecord[]>();

                for (const tx of this.transactions().filter(item => num(item['time']) <= end)) {
                    const date = new Date(num(tx['time']) * 1000);
                    const key = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
                    const dayItems = byDay.get(key) ?? [];
                    dayItems.push(tx);
                    byDay.set(key, dayItems);
                }

                const accountIds = this.store.getAll(COLLECTIONS.accounts).map(account => str(account['id']));

                return [...byDay.entries()].sort().map(([key]) => {
                    const [year = 0, month = 1, day = 1] = key.split('-').map(Number);
                    const dayEnd = new Date(year, month - 1, day, 23, 59, 59).getTime() / 1000;
                    const dayStart = new Date(year, month - 1, day).getTime() / 1000;

                    return {
                        year,
                        month,
                        day,
                        items: accountIds.map(accountId => ({
                            accountId,
                            accountOpeningBalance: formatAmount(this.balanceAt(accountId, dayStart - 1)),
                            accountClosingBalance: formatAmount(this.balanceAt(accountId, dayEnd))
                        }))
                    };
                });
            }

            if (path === 'v1/transactions/amounts.json') {
                const excludeAccounts = (params.get('exclude_account_ids') ?? '').split(',').filter(Boolean);
                const excludeCategories = (params.get('exclude_category_ids') ?? '').split(',').filter(Boolean);
                const ranges = (params.get('query') ?? '').split('|').filter(Boolean);
                const result: Record<string, unknown> = {};

                for (const range of ranges) {
                    const parts = range.split('_');
                    const key = parts[0];
                    const startTime = Number(parts[1]);
                    const endTime = Number(parts[2]);

                    if (!key || !Number.isFinite(startTime) || !Number.isFinite(endTime)) {
                        continue;
                    }

                    result[key] = {
                        startTime,
                        endTime,
                        amounts: this.amountsForRange(startTime, endTime, excludeAccounts, excludeCategories)
                    };
                }

                return result;
            }

            if (path === 'v1/transactions/amounts/daily.json') {
                const start = num(params.get('start_time'));
                const end = num(params.get('end_time'), Number.MAX_SAFE_INTEGER);
                const excludeAccounts = (params.get('exclude_account_ids') ?? '').split(',').filter(Boolean);
                const excludeCategories = (params.get('exclude_category_ids') ?? '').split(',').filter(Boolean);
                const byDate = new Map<string, { start: number; end: number }>();

                for (const tx of this.transactions()) {
                    const time = num(tx['time']);

                    if (time < start || time > end) {
                        continue;
                    }

                    const date = new Date(time * 1000);
                    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
                    const existing = byDate.get(key);

                    if (!existing) {
                        byDate.set(key, {
                            start: new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() / 1000,
                            end: new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59).getTime() / 1000
                        });
                    }
                }

                return [...byDate.entries()].sort().map(([date, range]) => ({
                    date,
                    amounts: this.amountsForRange(range.start, range.end, excludeAccounts, excludeCategories)
                }));
            }

            // data management
            if (path === 'v1/data/statistics.json') {
                return {
                    totalAccountCount: String(this.store.getAll(COLLECTIONS.accounts).length),
                    totalTransactionCategoryCount: String(this.store.getAll(COLLECTIONS.categories).length),
                    totalTransactionTagCount: String(this.store.getAll(COLLECTIONS.tags).length),
                    totalTransactionCount: String(this.store.getAll(COLLECTIONS.transactions).length),
                    totalTransactionPictureCount: String(this.store.getAll(COLLECTIONS.pictures).length),
                    totalExplorationCount: String(this.store.getAll(COLLECTIONS.explorations).length),
                    totalTransactionTemplateCount: String(this.store.getAll(COLLECTIONS.templates).length),
                    totalScheduledTransactionCount: '0',
                    totalCustomIconCount: String(this.store.getAll(COLLECTIONS.customIcons).length),
                    totalImportPresetCount: String(this.store.getAll(COLLECTIONS.importPresets).length)
                };
            }

            if (path === 'v1/data/clear/all.json') {
                for (const collection of Object.values(COLLECTIONS)) {
                    await this.store.clear(collection);
                }

                return true;
            }

            if (path === 'v1/data/clear/transactions.json') {
                await this.store.clear(COLLECTIONS.transactions);
                return true;
            }

            if (path === 'v1/data/clear/transactions/by_account.json') {
                for (const tx of this.store.getAll(COLLECTIONS.transactions)) {
                    if (tx['sourceAccountId'] === body['accountId'] || tx['destinationAccountId'] === body['accountId']) {
                        await this.store.remove(COLLECTIONS.transactions, str(tx['id']));
                    }
                }

                return true;
            }

            if (path === 'v1/data/export.csv' || path === 'v1/data/export.tsv') {
                const separator = path.endsWith('.tsv') ? '\t' : ',';
                const rows = this.transactions().map(tx => [
                    new Date(num(tx['time']) * 1000).toISOString(),
                    str(tx['type']),
                    str(tx['categoryId']),
                    str(tx['sourceAccountId']),
                    str(tx['destinationAccountId']),
                    formatAmount(num(tx['sourceAmount'])),
                    formatAmount(num(tx['destinationAmount'])),
                    str(tx['comment']).replaceAll(separator, ' ')
                ].join(separator));

                return ['time,type,categoryId,sourceAccountId,destinationAccountId,sourceAmount,destinationAmount,comment'.replaceAll(',', separator), ...rows].join('\n');
            }

            throw offlineError(config, `This feature needs the TakaGelo server and is not available in local mode: ${path}`);
        };

        try {
            const result = await route();

            // Export endpoints return a raw file body on the server, not the JSON envelope.
            if (path === 'v1/data/export.csv' || path === 'v1/data/export.tsv') {
                return {
                    data: result,
                    status: 200,
                    statusText: 'OK',
                    headers: {},
                    config
                } as AxiosResponse;
            }

            return ok(config, result) as AxiosResponse;
        } catch (error) {
            if (error instanceof Error && 'response' in error) {
                throw error;
            }

            throw offlineError(config, error instanceof Error ? error.message : String(error));
        }
    }
}

export function createLocalAdapter(store: LocalStore = getLocalStore()): AxiosAdapter {
    const api = new LocalApi(store);

    return async (config: InternalAxiosRequestConfig) => api.handle(config);
}

// Lazy variant for `services.ts`: that module is evaluated while the bundle
// still has circular chunk dependencies, so constructing LocalApi at module
// init time can hit an uninitialized class binding ("LocalApi is not a
// constructor") in the Capacitor build. Defer construction to the first
// actual request, when every module has been evaluated.
let lazyAdapter: AxiosAdapter | null = null;

export function createLazyLocalAdapter(): AxiosAdapter {
    return async (config: InternalAxiosRequestConfig) => {
        lazyAdapter ??= createLocalAdapter();
        return lazyAdapter(config);
    };
}
