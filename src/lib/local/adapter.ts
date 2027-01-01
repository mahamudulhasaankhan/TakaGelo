// Axios adapter that serves the existing API surface from the local store.
//
// The stores/views only ever talk to `services.ts` (axios). When the app runs
// in local mode (Capacitor native build, or `?local=1` / localStorage flag on
// web) this adapter answers those requests from on-device records instead of
// the network, making the whole existing mobile UI work fully offline.
// Unknown/server-only endpoints fail with a clear offline error.

import type { AxiosAdapter, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { Capacitor } from '@capacitor/core';
import { ALL_CURRENCIES } from '@/consts/currency.ts';

import {
    EncryptedPersistenceAdapter,
    FallbackPersistenceAdapter,
    LocalStore,
    LocalStoragePersistenceAdapter,
    SqlitePersistenceAdapter,
    newRecordId,
    toApiRecord,
    type JsonRecord
} from './store.ts';
import { bindStoreForAtRestEncryption } from './storeLockBridge.ts';
import {
    COLLECTIONS,
    LOCAL_TOKEN,
    TX_EXPENSE,
    TX_INCOME,
    TX_MODIFY_BALANCE,
    TX_TRANSFER,
    formatAmount,
    formDataFileToDataUrl,
    num,
    offlineError,
    ok,
    parseBody,
    str
} from './adapterHelpers.ts';
import {
    accountOutput as accountOutputRecord,
    balanceAt as balanceAtRecord,
    categoryOutput as categoryOutputRecord,
    nextDisplayOrder as nextDisplayOrderFor,
    transactionOutput as transactionOutputRecord
} from './adapterOutputs.ts';
import { SPLIT_SYSTEM_ACCOUNT_COMMENT } from '../friends.ts';

export { COLLECTIONS, LOCAL_TOKEN } from './adapterHelpers.ts';

export const LOCAL_MODE_STORAGE_KEY = 'takagelo_local_mode';

let sharedStore: LocalStore | null = null;

export function isLocalModeEnabled(): boolean {
    try {
        if (new URLSearchParams(window.location.search).get('local') === '0') {
            return false;
        }

        if (localStorage.getItem(LOCAL_MODE_STORAGE_KEY) === '0') {
            return false;
        }
    } catch {
        // storage/location unavailable (tests) — default to local mode
    }

    return true;
}

export function getLocalStore(): LocalStore {
    if (sharedStore === null) {
        const rawPersistence = Capacitor.isNativePlatform()
            ? new FallbackPersistenceAdapter(new SqlitePersistenceAdapter(), new LocalStoragePersistenceAdapter())
            : new LocalStoragePersistenceAdapter();
        sharedStore = new LocalStore(new EncryptedPersistenceAdapter(rawPersistence));
        bindStoreForAtRestEncryption(sharedStore);
    }

    return sharedStore;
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

    /** Calendar fields of a transaction in its own timezone (utcOffset is in minutes). */
    private txDateParts(tx: JsonRecord): { year: number; month: number; day: number } {
        const shifted = new Date((num(tx['time']) + num(tx['utcOffset']) * 60) * 1000);
        return {
            year: shifted.getUTCFullYear(),
            month: shifted.getUTCMonth() + 1,
            day: shifted.getUTCDate()
        };
    }

    /** Parse a `TextualYearMonth` like `2026-12` (also tolerates `202612`). */
    private parseTextualYearMonth(value: string | null | undefined): { year: number; month: number } | null {
        if (!value) {
            return null;
        }

        const match = /^(\d{4})-?(\d{1,2})$/.exec(value.trim());

        if (!match) {
            return null;
        }

        const month = Number(match[2]);

        if (month < 1 || month > 12) {
            return null;
        }

        return {
            year: Number(match[1]),
            month
        };
    }

    private async formFileText(data: unknown): Promise<string> {
        if (!(data instanceof FormData)) {
            return '';
        }

        const file = data.get('file');

        if (file instanceof Blob) {
            return file.text();
        }

        return '';
    }

    /** Minimal quote-aware delimited-text parser for CSV/TSV import files. */
    private splitDelimited(text: string, delimiter: string): string[][] {
        const rows: string[][] = [];
        let row: string[] = [];
        let field = '';
        let inQuotes = false;

        for (let i = 0; i < text.length; i++) {
            const ch = text[i] as string;

            if (inQuotes) {
                if (ch === '"') {
                    if (text[i + 1] === '"') {
                        field += '"';
                        i++;
                    } else {
                        inQuotes = false;
                    }
                } else {
                    field += ch;
                }
                continue;
            }

            if (ch === '"') {
                inQuotes = true;
            } else if (ch === delimiter) {
                row.push(field);
                field = '';
            } else if (ch === '\n' || ch === '\r') {
                if (ch === '\r' && text[i + 1] === '\n') {
                    i++;
                }
                row.push(field);
                field = '';
                rows.push(row);
                row = [];
            } else {
                field += ch;
            }
        }

        if (field.length > 0 || row.length > 0) {
            row.push(field);
            rows.push(row);
        }

        return rows;
    }

    private balanceAt(accountId: string, upToTime: number): number {
        return balanceAtRecord(this.store, accountId, upToTime);
    }

    private accountOutput(record: JsonRecord, includeSubAccounts: boolean = true): JsonRecord {
        return accountOutputRecord(this.store, record, includeSubAccounts);
    }

    private categoryOutput(record: JsonRecord, includeSub: boolean = true): JsonRecord {
        return categoryOutputRecord(this.store, record, includeSub);
    }

    private transactionOutput(record: JsonRecord): JsonRecord {
        return transactionOutputRecord(this.store, record);
    }

    private nextDisplayOrder(collection: string, parentId?: string): number {
        return nextDisplayOrderFor(this.store, collection, parentId);
    }

    // ---------- user / auth ----------

    private async ensureUserProfile(patch: JsonRecord = {}): Promise<JsonRecord> {
        const existing = this.store.getKv<JsonRecord>('userProfile');
        const profile: JsonRecord = {
            username: 'user',
            email: '',
            nickname: '',
            avatar: '',
            defaultAccountId: '',
            useLastReconciledTime: false,
            transactionEditScope: 1,
            language: '',
            defaultCurrency: 'BDT',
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

    // Expands account ids to include all descendant sub-accounts, so a
    // parent account (e.g. Loans) matches transactions booked on its
    // sub-accounts (e.g. Loans › Rahim).
    private expandAccountIds(ids: string[]): string[] {
        const expanded = new Set(ids);
        const queue = [...ids];
        while (queue.length > 0) {
            const currentId = queue.pop() as string;
            for (const account of this.store.getAll(COLLECTIONS.accounts)) {
                const accountId = str(account['id']);
                if (accountId && str(account['parentId']) === currentId && !expanded.has(accountId)) {
                    expanded.add(accountId);
                    queue.push(accountId);
                }
            }
        }
        return [...expanded];
    }

    private filterTransactions(params: URLSearchParams): JsonRecord[] {
        let items = this.transactions();
        const minTime = params.get('min_time');
        const maxTime = params.get('max_time');
        const type = params.get('type');

        // min_time / max_time may be Unix timestamps (seconds or milliseconds)
        // or timeSequenceId values when pagination is active.  We distinguish by
        // magnitude: milliseconds are > 1_000_000_000_000, seconds are
        // > 1_000_000_000, while sequence IDs are small positive integers.
        const MS_THRESHOLD = 1_000_000_000_000;
        const SEC_THRESHOLD = 1_000_000_000;

        if (minTime) {
            const min = Number(minTime);
            if (min > 0) {
                if (min > MS_THRESHOLD) {
                    items = items.filter(tx =>
                        num(tx['time']) * 1000 >= min
                    );
                } else if (min > SEC_THRESHOLD) {
                    items = items.filter(tx =>
                        num(tx['time']) >= min
                    );
                } else {
                    items = items.filter(tx =>
                        num(tx['timeSequenceId'] ?? 0) >= min
                    );
                }
            }
        }

        if (maxTime) {
            const max = Number(maxTime);
            if (max > 0) {
                if (max > MS_THRESHOLD) {
                    items = items.filter(tx =>
                        num(tx['time']) * 1000 <= max
                    );
                } else if (max > SEC_THRESHOLD) {
                    items = items.filter(tx =>
                        num(tx['time']) <= max
                    );
                } else {
                    items = items.filter(tx =>
                        num(tx['timeSequenceId'] ?? 0) < max
                    );
                }
            }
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
            const ids = this.expandAccountIds(accountIds.split(',').filter(Boolean));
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
        // Excluding a parent account must also exclude its sub-accounts
        // (transactions are booked on the sub-accounts).
        const expandedExcludeAccountIds = this.expandAccountIds(excludeAccountIds);

        for (const tx of this.transactions()) {
            const time = num(tx['time']);

            if (time < startTime || time > endTime) {
                continue;
            }

            const type = num(tx['type']);

            if (type !== TX_INCOME && type !== TX_EXPENSE) {
                continue;
            }

            if (expandedExcludeAccountIds.includes(str(tx['sourceAccountId'])) || excludeCategoryIds.includes(str(tx['categoryId']))) {
                continue;
            }

            const account = this.store.get(COLLECTIONS.accounts, str(tx['sourceAccountId']));
            const currency = account ? str(account['currency'], 'BDT') : 'BDT';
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

    // Split-bill linked transactions are owned by the friends ledger. They
    // must not be edited/deleted/moved from the normal transaction UI, or
    // wallet balances desync from split balances. The friends store passes
    // `fromFriendSplit: true` when it legitimately rewrites them.
    private isSplitLinked(tx: JsonRecord | null): boolean {
        return !!tx && typeof tx['linkedSplitId'] === 'string' && tx['linkedSplitId'] !== '';
    }

    private isSplitSystemAccount(account: JsonRecord | null): boolean {
        return !!account && account['comment'] === SPLIT_SYSTEM_ACCOUNT_COMMENT;
    }

    private assertTransactionEditable(tx: JsonRecord | null, body: JsonRecord): void {
        if (this.isSplitLinked(tx) && body['fromFriendSplit'] !== true) {
            throw new Error('This transaction belongs to a split bill. Edit it from Split Expense instead.');
        }
    }

    // Deleting a split-linked transaction from the normal UI removes the
    // whole split (owner record + every linked transaction), so no orphan
    // rows or desynced balances are left behind. The friends store passes
    // `fromFriendSplit: true` and deletes linked transactions one by one,
    // managing the owner record itself.
    private async deleteTransactionCascade(tx: JsonRecord | null): Promise<void> {
        if (!tx) {
            return;
        }
        const txId = str(tx['id']);
        if (!this.isSplitLinked(tx)) {
            await this.store.remove(COLLECTIONS.transactions, txId);
            return;
        }
        const ownerId = str(tx['linkedSplitId']);
        const linkedIds = new Set<string>([txId]);
        for (const candidate of this.store.getAll(COLLECTIONS.transactions)) {
            if (str(candidate['linkedSplitId']) === ownerId && typeof candidate['id'] === 'string') {
                linkedIds.add(candidate['id']);
            }
        }
        const expense = this.store.get(COLLECTIONS.sharedExpenses, ownerId);
        const settlement = expense ? null : this.store.get(COLLECTIONS.settlements, ownerId);
        const ownerLinkedIds = expense?.['linkedTransactionIds'] ?? settlement?.['linkedTransactionId'];
        if (Array.isArray(ownerLinkedIds)) {
            for (const id of ownerLinkedIds) {
                if (typeof id === 'string' && id) {
                    linkedIds.add(id);
                }
            }
        } else if (typeof ownerLinkedIds === 'string' && ownerLinkedIds) {
            linkedIds.add(ownerLinkedIds);
        }
        for (const id of linkedIds) {
            await this.store.remove(COLLECTIONS.transactions, id);
        }
        if (expense) {
            await this.store.remove(COLLECTIONS.sharedExpenses, ownerId);
        } else if (settlement) {
            await this.store.remove(COLLECTIONS.settlements, ownerId);
        }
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
            // Omitted destinationAmount on a transfer means same-amount (not 0,
            // which would credit the destination nothing while debiting the source).
            destinationAmount: type === TX_TRANSFER ? num(body['destinationAmount'], num(body['sourceAmount'])) : 0,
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
            currency: str(body['currency'], 'BDT'),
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
                // Only patch fields the caller actually provided. Defaulting
                // nickname/username here would overwrite saved values on
                // every launch (nickname back to 'user', breaking
                // first-install detection; a chosen username back to 'user').
                // ensureUserProfile already defaults username to 'user' and
                // nickname to '' for a brand-new profile.
                const providedUsername = str(body['username']) || str(body['email']);
                const nickname = str(body['nickname']);
                const patch: JsonRecord = {};

                if (providedUsername) {
                    patch['username'] = providedUsername;
                }

                if (nickname) {
                    patch['nickname'] = nickname;
                }

                const profile = await this.ensureUserProfile(patch);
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
                    user: await this.ensureUserProfile(body)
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
                return { enable: false };
            }

            if (path.startsWith('v1/users/2fa/') || path.startsWith('v1/users/external_auth/') || path.startsWith('verify_email') || path.startsWith('forget_password')) {
                return path.endsWith('/list.json') ? [] : true;
            }

            if (path === 'v1/systems/version.json') {
                return { version: 'local', buildTime: '' };
            }

            if (path === 'v1/exchange_rates/latest.json') {
                const profile = await this.ensureUserProfile();
                const rates = this.store.getKv<JsonRecord[]>('customExchangeRates') ?? [];
                return {
                    dataSource: 'local',
                    referenceUrl: '',
                    updateTime: this.store.getKv<number>('customExchangeRatesUpdatedAt') ?? 0,
                    baseCurrency: str(profile['defaultCurrency'], 'BDT'),
                    exchangeRates: rates
                };
            }

            if (path === 'v1/exchange_rates/user_custom/update.json') {
                const currency = str(body['currency']);
                const rate = str(body['rate'], '1');
                const rates = this.store.getKv<JsonRecord[]>('customExchangeRates') ?? [];
                const existingIndex = rates.findIndex(item => item['currency'] === currency);
                const entry: JsonRecord = { currency, rate };

                if (existingIndex >= 0) {
                    rates[existingIndex] = entry;
                } else {
                    rates.push(entry);
                }

                const updateTime = Math.floor(Date.now() / 1000);
                await this.store.setKv('customExchangeRates', rates);
                await this.store.setKv('customExchangeRatesUpdatedAt', updateTime);
                return { currency, rate, updateTime };
            }

            if (path === 'v1/exchange_rates/user_custom/delete.json') {
                const rates = (this.store.getKv<JsonRecord[]>('customExchangeRates') ?? [])
                    .filter(item => item['currency'] !== str(body['currency']));
                await this.store.setKv('customExchangeRates', rates);
                await this.store.setKv('customExchangeRatesUpdatedAt', Math.floor(Date.now() / 1000));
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

                if (this.isSplitSystemAccount(existing)) {
                    throw new Error('The Split Expense system account cannot be modified.');
                }

                const updated = await this.store.put(COLLECTIONS.accounts, {
                    ...existing,
                    ...body,
                    balanceTime: body['balanceTime'] !== undefined ? body['balanceTime'] : existing['balanceTime']
                });
                return this.accountOutput(updated);
            }

            if (path === 'v1/accounts/delete.json' || path === 'v1/accounts/sub_account/delete.json') {
                const accountId = str(body['id']);

                if (this.isSplitSystemAccount(this.store.get(COLLECTIONS.accounts, accountId))) {
                    throw new Error('The Split Expense system account cannot be deleted.');
                }

                // Deleting an account used by a split bill cascade-deletes
                // those splits (owner record + all linked transactions),
                // same as deleting a split transaction from the list.
                const splitLinkedTxs = this.store.getAll(COLLECTIONS.transactions)
                    .filter(tx => this.isSplitLinked(tx) && (tx['sourceAccountId'] === accountId || tx['destinationAccountId'] === accountId));
                for (const tx of splitLinkedTxs) {
                    await this.deleteTransactionCascade(this.store.get(COLLECTIONS.transactions, str(tx['id'])));
                }

                await this.store.remove(COLLECTIONS.accounts, accountId);

                // Remove transactions tied to the deleted account so they
                // cannot become orphans with a dangling account reference.
                for (const tx of this.store.getAll(COLLECTIONS.transactions)) {
                    if (tx['sourceAccountId'] === accountId || tx['destinationAccountId'] === accountId) {
                        await this.store.remove(COLLECTIONS.transactions, str(tx['id']));
                    }
                }

                return true;
            }

            if (path === 'v1/accounts/hide.json') {
                const existing = this.store.get(COLLECTIONS.accounts, str(body['id']));

                if (this.isSplitSystemAccount(existing) && body['hidden'] !== true) {
                    throw new Error('The Split Expense system account cannot be shown.');
                }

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
                const categoryId = str(body['id']);

                // Deleting a category used by a split bill cascade-deletes
                // those splits (owner record + all linked transactions).
                const splitLinkedTxs = this.store.getAll(COLLECTIONS.transactions)
                    .filter(tx => this.isSplitLinked(tx) && tx['categoryId'] === categoryId);
                for (const tx of splitLinkedTxs) {
                    await this.deleteTransactionCascade(this.store.get(COLLECTIONS.transactions, str(tx['id'])));
                }

                await this.store.remove(COLLECTIONS.categories, categoryId);

                // Detach the category from transactions instead of leaving
                // a dangling category id behind.
                for (const tx of this.store.getAll(COLLECTIONS.transactions)) {
                    if (tx['categoryId'] === categoryId) {
                        await this.store.put(COLLECTIONS.transactions, {
                            ...tx,
                            categoryId: '',
                            expenseCategoryId: tx['expenseCategoryId'] === categoryId ? '' : tx['expenseCategoryId'],
                            incomeCategoryId: tx['incomeCategoryId'] === categoryId ? '' : tx['incomeCategoryId'],
                            transferCategoryId: tx['transferCategoryId'] === categoryId ? '' : tx['transferCategoryId']
                        });
                    }
                }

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
                const maxTimeParam = Number(params.get('max_time') ?? 0);
                const isSequenceCursor = maxTimeParam > 0 && maxTimeParam <= 1_000_000_000;
                const startIndex = isSequenceCursor ? 0 : (page - 1) * count;
                const pageSlice = filtered.slice(startIndex, startIndex + count);
                const items = pageSlice.map(tx => this.transactionOutput(tx));
                const last = items[items.length - 1] as JsonRecord | undefined;
                const hasMore = startIndex + count < filtered.length;

                return {
                    items,
                    totalCount: params.get('with_count') === 'true' ? filtered.length : undefined,
                    nextTimeSequenceId: hasMore && last ? num(last['timeSequenceId']) : undefined
                };
            }

            if (path === 'v1/transactions/list/by_month.json') {
                const year = num(params.get('year'));
                const month = num(params.get('month'));
                const items = this.filterTransactions(params)
                    .filter(tx => {
                        const parts = this.txDateParts(tx);
                        return parts.year === year && parts.month === month;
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

                this.assertTransactionEditable(existing, body);

                const type = num(body['type'], num(existing['type']));
                const updated = await this.store.put(COLLECTIONS.transactions, {
                    ...existing,
                    ...body,
                    destinationAccountId: type === TX_TRANSFER ? str(body['destinationAccountId']) : '0',
                    destinationAmount: type === TX_TRANSFER
                        ? body['destinationAmount'] !== undefined
                            ? num(body['destinationAmount'])
                            : num(existing['destinationAmount'])
                        : 0
                });
                return this.transactionOutput(updated);
            }

            if (path === 'v1/transactions/delete.json') {
                const existing = this.store.get(COLLECTIONS.transactions, str(body['id']));
                if (body['fromFriendSplit'] === true) {
                    await this.store.remove(COLLECTIONS.transactions, str(body['id']));
                } else {
                    // Normal UI delete of a split-linked transaction
                    // cascade-deletes the whole split bill.
                    await this.deleteTransactionCascade(existing);
                }
                return true;
            }

            if (path === 'v1/transactions/batch_delete.json') {
                const ids = Array.isArray(body['ids']) ? body['ids'] as string[] : [];

                if (body['fromFriendSplit'] === true) {
                    for (const id of ids) {
                        await this.store.remove(COLLECTIONS.transactions, id);
                    }
                } else {
                    for (const id of ids) {
                        await this.deleteTransactionCascade(this.store.get(COLLECTIONS.transactions, id));
                    }
                }

                return true;
            }

            if (path === 'v1/transactions/batch_update/category.json' || path === 'v1/transactions/batch_update/account.json' || path === 'v1/transactions/batch_update/tag/add.json' || path === 'v1/transactions/batch_update/tag/remove.json' || path === 'v1/transactions/batch_update/tag/clear.json') {
                const ids = Array.isArray(body['transactionIds']) ? body['transactionIds'] as string[] : [];

                // Split-linked transactions are owned by the split ledger:
                // reject the whole batch instead of silently skipping them
                // (which made the UI report success for a partial update).
                for (const id of ids) {
                    const existing = this.store.get(COLLECTIONS.transactions, id);

                    if (existing && this.isSplitLinked(existing)) {
                        throw new Error('This transaction belongs to a split bill. Edit it from Split Expense instead.');
                    }
                }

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
                const fromAccountId = str(body['fromAccountId']);
                const toAccountId = str(body['toAccountId']);

                if (this.isSplitSystemAccount(this.store.get(COLLECTIONS.accounts, fromAccountId))) {
                    throw new Error('Transactions on the Split Expense system account cannot be moved.');
                }

                for (const tx of this.store.getAll(COLLECTIONS.transactions)) {
                    // Single patch+put so a self-transfer (both legs on the
                    // moved account) does not lose the source move.
                    const patch: JsonRecord = {};
                    if (tx['sourceAccountId'] === fromAccountId) {
                        patch['sourceAccountId'] = toAccountId;
                    }
                    if (tx['destinationAccountId'] === fromAccountId) {
                        patch['destinationAccountId'] = toAccountId;
                    }
                    if (Object.keys(patch).length === 0) {
                        continue;
                    }
                    await this.store.put(COLLECTIONS.transactions, { ...tx, ...patch });

                    if (this.isSplitLinked(tx)) {
                        // Keep the split ledger in sync: remap the payment
                        // account recorded on the owner expense/settlement.
                        // The system-account leg is never the moved account
                        // (guarded above), so it stays untouched.
                        const ownerId = str(tx['linkedSplitId']);
                        const expense = this.store.get(COLLECTIONS.sharedExpenses, ownerId);
                        if (expense) {
                            const payments = Array.isArray(expense['myPayments']) ? expense['myPayments'] as JsonRecord[] : [];
                            const nextPayments = payments.map(p => str(p['accountId']) === fromAccountId ? { ...p, accountId: toAccountId } : p);
                            const nextPaidByMe = str(expense['paidByMeAccountId']) === fromAccountId ? toAccountId : str(expense['paidByMeAccountId']);
                            if (nextPaidByMe !== str(expense['paidByMeAccountId']) || nextPayments.some((p, i) => p !== payments[i])) {
                                await this.store.put(COLLECTIONS.sharedExpenses, { ...expense, myPayments: nextPayments, paidByMeAccountId: nextPaidByMe });
                            }
                        } else {
                            const settlement = this.store.get(COLLECTIONS.settlements, ownerId);
                            if (settlement && str(settlement['accountId']) === fromAccountId) {
                                await this.store.put(COLLECTIONS.settlements, { ...settlement, accountId: toAccountId });
                            }
                        }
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
                const startTime = params.has('start_time') ? num(params.get('start_time')) : Number.MIN_SAFE_INTEGER;
                const endTime = params.has('end_time') ? num(params.get('end_time'), Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER;
                const statementAccountIds = this.expandAccountIds(accountId ? [accountId] : []);
                const items = this.filterTransactions(params)
                    .filter(tx => statementAccountIds.includes(str(tx['sourceAccountId'])) || statementAccountIds.includes(str(tx['destinationAccountId'])))
                    .filter(tx => num(tx['time']) >= startTime && num(tx['time']) <= endTime)
                    .sort((a, b) => num(a['time']) - num(b['time']));

                const openingBalance = this.balanceAt(accountId, startTime - 1);
                let running = openingBalance;
                let totalInflows = 0;
                let totalOutflows = 0;
                for (const tx of items) {
                    const type = num(tx['type']);
                    if (type === TX_MODIFY_BALANCE && tx['sourceAccountId'] === accountId) {
                        const delta = num(tx['sourceAmount']) - running;
                        if (delta > 0) {
                            totalInflows += delta;
                        } else {
                            totalOutflows += -delta;
                        }
                        running = num(tx['sourceAmount']);
                        continue;
                    }
                    if (tx['sourceAccountId'] === accountId) {
                        if (type === TX_EXPENSE || type === TX_TRANSFER) {
                            totalOutflows += num(tx['sourceAmount']);
                            running -= num(tx['sourceAmount']);
                        } else {
                            totalInflows += num(tx['sourceAmount']);
                            running += num(tx['sourceAmount']);
                        }
                    }
                    if (type === TX_TRANSFER && tx['destinationAccountId'] === accountId) {
                        totalInflows += num(tx['destinationAmount']);
                        running += num(tx['destinationAmount']);
                    }
                }

                const enriched = items.map(tx => this.transactionOutput(tx));
                const account = this.store.get(COLLECTIONS.accounts, accountId);
                const currencyCode = account ? str(account['currency']) : '';
                const fraction = currencyCode ? (ALL_CURRENCIES[currencyCode]?.fraction ?? 8) : 8;
                return {
                    transactions: enriched,
                    totalInflows: formatAmount(totalInflows, fraction),
                    totalOutflows: formatAmount(totalOutflows, fraction),
                    openingBalance: formatAmount(openingBalance, fraction),
                    closingBalance: formatAmount(this.balanceAt(accountId, endTime), fraction)
                };
            }

            if (path === 'v1/transactions/unreconciled_transaction_counts.json') {
                return { items: [] };
            }

            if (path === 'v1/transactions/statistics.json') {
                const start = num(params.get('start_time'));
                const requestedEnd = params.get('end_time');
                const end = requestedEnd ? Number(requestedEnd) : Math.floor(Date.now() / 1000);
                const items = this.filterTransactions(params).filter(tx => num(tx['time']) >= start && num(tx['time']) <= end);
                return {
                    startTime: start,
                    endTime: end,
                    items: this.statisticItems(items)
                };
            }

            if (path === 'v1/transactions/statistics/trends.json') {
                // `start_year_month`/`end_year_month` are TextualYearMonth (`2026-12`);
                // when empty, default to the trailing 12 months ending this month.
                const nowParts = this.txDateParts({ time: Math.floor(Date.now() / 1000), utcOffset: -new Date().getTimezoneOffset() });
                const defaultStart = new Date(Date.UTC(nowParts.year, nowParts.month - 1 - 11, 1));
                const start = this.parseTextualYearMonth(params.get('start_year_month')) ?? { year: defaultStart.getUTCFullYear(), month: defaultStart.getUTCMonth() + 1 };
                const end = this.parseTextualYearMonth(params.get('end_year_month')) ?? { year: nowParts.year, month: nowParts.month };
                const startYear = start.year;
                const endYear = end.year;
                const startMonth = start.month;
                const endMonth = end.month;
                const byMonth = new Map<string, JsonRecord[]>();

                for (const tx of this.filterTransactions(params)) {
                    const { year, month } = this.txDateParts(tx);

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
                    const parts = this.txDateParts(tx);
                    const key = `${parts.year}-${parts.month}-${parts.day}`;
                    const dayItems = byDay.get(key) ?? [];
                    dayItems.push(tx);
                    byDay.set(key, dayItems);
                }

                const accountIds = this.store.getAll(COLLECTIONS.accounts).map(account => str(account['id']));
                const paddedKey = (key: string): string => key.split('-').map(part => part.padStart(2, '0')).join('-');

                const balanceOnDate = (accountId: string, dateKey: string, inclusive: boolean): number => {
                    const account = this.store.get(COLLECTIONS.accounts, accountId);

                    if (!account) {
                        return 0;
                    }

                    let balance = num(account['balance']);
                    const balanceTime = num(account['balanceTime']);

                    for (const tx of this.transactions()) {
                        if (num(tx['time']) < balanceTime) {
                            continue;
                        }

                        const parts = this.txDateParts(tx);
                        const txKey = paddedKey(`${parts.year}-${parts.month}-${parts.day}`);
                        const targetKey = paddedKey(dateKey);

                        if (inclusive ? txKey > targetKey : txKey >= targetKey) {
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
                };

                return [...byDay.entries()].sort().map(([key]) => {
                    const [year = 0, month = 1, day = 1] = key.split('-').map(Number);

                    return {
                        year,
                        month,
                        day,
                        items: accountIds.map(accountId => ({
                            accountId,
                            accountOpeningBalance: formatAmount(balanceOnDate(accountId, key, false)),
                            accountClosingBalance: formatAmount(balanceOnDate(accountId, key, true))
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

                    const parts = this.txDateParts(tx);
                    const key = `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
                    const existing = byDate.get(key);

                    if (!existing) {
                        byDate.set(key, { start: time, end: time });
                    } else {
                        // Widen to the actual grouped transaction times instead
                        // of assuming a fixed 24h window at one offset (breaks
                        // on DST fall-back / travel days with mixed offsets).
                        existing.start = Math.min(existing.start, time);
                        existing.end = Math.max(existing.end, time);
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
                // Split records own those transactions: leaving them behind
                // keeps friend dues alive (and integrity repair could
                // resurrect the deleted transactions). Clear them too.
                await this.store.clear(COLLECTIONS.sharedExpenses);
                await this.store.clear(COLLECTIONS.settlements);
                return true;
            }

            if (path === 'v1/data/clear/transactions/by_account.json') {
                const accountIds = this.expandAccountIds([str(body['accountId'])]);
                for (const tx of this.store.getAll(COLLECTIONS.transactions)) {
                    if (accountIds.includes(str(tx['sourceAccountId'])) || accountIds.includes(str(tx['destinationAccountId']))) {
                        // Split-linked legs cascade-delete the whole split
                        // instead of leaving a partially booked ledger.
                        await this.deleteTransactionCascade(this.store.get(COLLECTIONS.transactions, str(tx['id'])));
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

            // Offline import parsing (text files only)
            if (path === 'v1/transactions/parse_custom_file.json' || path === 'v1/transactions/parse_import.json') {
                const form = config.data instanceof FormData ? config.data : null;
                const fileType = str(form?.get('fileType'));
                const text = await this.formFileText(config.data);

                if (!text) {
                    throw offlineError(config, 'Only CSV/TSV text files can be imported in local mode (Excel files need the server)');
                }

                const delimiter = fileType.toLowerCase().includes('tsv') ? '\t' : ',';
                const rows = this.splitDelimited(text.replace(/^\uFEFF/, ''), delimiter);

                if (path === 'v1/transactions/parse_custom_file.json') {
                    return rows;
                }

                let columnMapping: Record<string, number> = {};

                try {
                    columnMapping = JSON.parse(str(form?.get('columnMapping'), '{}')) as Record<string, number>;
                } catch {
                    columnMapping = {};
                }

                let transactionTypeMapping: Record<string, number> = {};

                try {
                    transactionTypeMapping = JSON.parse(str(form?.get('transactionTypeMapping'), '{}')) as Record<string, number>;
                } catch {
                    transactionTypeMapping = {};
                }

                const hasHeaderLine = str(form?.get('hasHeaderLine')) === 'true';
                const tagSeparator = str(form?.get('tagSeparator'), ';') || ';';
                const accounts = this.store.getAll(COLLECTIONS.accounts);
                const categories = this.store.getAll(COLLECTIONS.categories);
                const findAccountByName = (name: string): JsonRecord | null =>
                    accounts.find(account => str(account['name']).toLowerCase() === name.toLowerCase()) ?? null;
                const findCategoryByName = (name: string): JsonRecord | null =>
                    categories.find(category => str(category['name']).toLowerCase() === name.toLowerCase()) ?? null;

                const items: JsonRecord[] = [];

                rows.forEach((row, rowIndex) => {
                    if (hasHeaderLine && rowIndex === 0) {
                        return;
                    }

                    if (row.every(cell => cell.trim() === '')) {
                        return;
                    }

                    const fields: Record<number, string> = {};

                    for (const [columnIndex, columnType] of Object.entries(columnMapping)) {
                        fields[columnType] = row[Number(columnIndex)] ?? '';
                    }

                    const amount = Number((fields[8] ?? '0').replace(/[^0-9.\-]/g, '')) || 0;
                    const typeText = (fields[3] ?? '').trim().toLowerCase();
                    let type = transactionTypeMapping[fields[3] ?? ''] ?? 0;

                    if (!type) {
                        if (typeText.includes('income')) {
                            type = TX_INCOME;
                        } else if (typeText.includes('transfer')) {
                            type = TX_TRANSFER;
                        } else {
                            type = amount < 0 ? TX_EXPENSE : TX_EXPENSE;
                        }
                    }

                    const timeText = (fields[1] ?? '').trim();
                    const parsedTime = /^(\d{10,})$/.test(timeText) ? Number(timeText) : Math.floor(Date.parse(timeText) / 1000);
                    const account = fields[6] ? findAccountByName(fields[6].trim()) : null;
                    const relatedAccount = fields[9] ? findAccountByName(fields[9].trim()) : null;
                    const category = fields[5] ? findCategoryByName(fields[5].trim()) : fields[4] ? findCategoryByName(fields[4].trim()) : null;
                    const tagNames = (fields[13] ?? '').split(tagSeparator).map(tag => tag.trim()).filter(Boolean);
                    const geoParts = (fields[12] ?? '').split(/[,\s]+/).map(Number).filter(value => Number.isFinite(value));

                    items.push({
                        type,
                        categoryId: category ? str(category['id']) : '',
                        originalCategoryName: fields[5] || fields[4] || '',
                        time: Number.isFinite(parsedTime) ? parsedTime : Math.floor(Date.now() / 1000),
                        utcOffset: -new Date().getTimezoneOffset(),
                        sourceAccountId: account ? str(account['id']) : '',
                        originalSourceAccountName: fields[6] || '',
                        originalSourceAccountCurrency: fields[7] || (account ? str(account['currency']) : ''),
                        destinationAccountId: relatedAccount ? str(relatedAccount['id']) : undefined,
                        originalDestinationAccountName: fields[9] || undefined,
                        originalDestinationAccountCurrency: fields[10] || undefined,
                        sourceAmount: Math.abs(amount),
                        destinationAmount: fields[11] ? Math.abs(Number(fields[11].replace(/[^0-9.\-]/g, '')) || 0) : undefined,
                        tagIds: [],
                        originalTagNames: tagNames,
                        comment: fields[14] || '',
                        geoLocation: geoParts.length >= 2 ? { latitude: geoParts[0], longitude: geoParts[1] } : undefined
                    });
                });

                return { items, totalCount: items.length };
            }

            if (path.startsWith('v1/llm/')) {
                throw offlineError(config, 'AI recognition needs a server/LLM configured — not available in offline local mode. You can add the transaction manually instead.');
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
