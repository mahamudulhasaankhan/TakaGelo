import { type Coordinate } from '@/core/coordinate.ts';

export interface TransactionGeoLocationRequest {
    readonly latitude: number;
    readonly longitude: number;
}

export interface TransactionCreateRequest {
    readonly type: number;
    readonly categoryId: string;
    readonly time: number;
    readonly utcOffset: number;
    readonly sourceAccountId: string;
    readonly destinationAccountId: string;
    readonly sourceAmount: number;
    readonly destinationAmount: number;
    readonly hideAmount: boolean;
    readonly tagIds: string[];
    readonly pictureIds: string[];
    readonly comment: string;
    readonly geoLocation?: TransactionGeoLocationRequest;
    readonly clientSessionId: string;
}

export interface TransactionModifyRequest {
    readonly id: string;
    readonly type: number;
    readonly categoryId: string;
    readonly time: number;
    readonly utcOffset: number;
    readonly sourceAccountId: string;
    readonly destinationAccountId: string;
    readonly sourceAmount: number;
    readonly destinationAmount: number;
    readonly hideAmount: boolean;
    readonly tagIds: string[];
    readonly pictureIds: string[];
    readonly comment: string;
    readonly geoLocation?: TransactionGeoLocationRequest;
}

export interface TransactionBatchUpdateCategoryRequest {
    readonly transactionIds: string[];
    readonly categoryId: string;
}

export interface TransactionBatchUpdateAccountRequest {
    readonly transactionIds: string[];
    readonly accountId: string;
    readonly isDestinationAccount: boolean;
}

export interface TransactionBatchAddTagsRequest {
    readonly transactionIds: string[];
    readonly tagIds: string[];
}

export interface TransactionBatchRemoveTagsRequest {
    readonly transactionIds: string[];
    readonly tagIds: string[];
}

export interface TransactionBatchClearTagsRequest {
    readonly transactionIds: string[];
}

export interface TransactionMoveBetweenAccountsRequest {
    readonly fromAccountId: string;
    readonly toAccountId: string;
}

export interface TransactionDeleteRequest {
    readonly id: string;
}

export interface TransactionBatchDeleteRequest {
    readonly ids: string[];
    readonly password: string;
}

export interface TransactionCreateBatchRequest {
    readonly transactions: TransactionCreateRequest[];
}

export interface TransactionImportRequest {
    readonly transactions: TransactionCreateRequest[];
    readonly clientSessionId: string;
}

export interface TransactionImportResponse {
    readonly finished: boolean;
    readonly importedCount: number;
    readonly totalCount: number;
}

export interface TransactionListByMaxTimeRequest {
    readonly maxTime: number;
    readonly minTime: number;
    readonly count: number;
    readonly page: number;
    readonly withCount: boolean;
    readonly type: number;
    readonly categoryIds: string;
    readonly accountIds: string;
    readonly tagFilter: string;
    readonly amountFilter: string;
    readonly keyword: string;
    readonly matchMode: number;
    readonly mustHavePictures?: boolean;
    readonly withPictures?: boolean;
}

export interface TransactionListInMonthByPageRequest {
    readonly year: number;
    readonly month: number; // 1-based (1 = January, 12 = December)
    readonly type: number;
    readonly categoryIds: string;
    readonly accountIds: string;
    readonly tagFilter: string;
    readonly amountFilter: string;
    readonly keyword: string;
    readonly matchMode: number;
    readonly mustHavePictures?: boolean;
    readonly withPictures?: boolean;
}

export interface TransactionAllListRequest {
    readonly startTime: number;
    readonly endTime: number;
    readonly withPictures?: boolean;
}

export interface TransactionReconciliationStatementRequest {
    readonly accountId: string;
    readonly startTime: number;
    readonly endTime: number;
}

export type TransactionGeoLocationResponse = Coordinate;

