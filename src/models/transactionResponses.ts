import { type AccountInfoResponse } from './account.ts';
import { type TransactionCategoryInfoResponse } from './transaction_category.ts';
import { type TransactionTagInfoResponse } from './transaction_tag.ts';
import { type TransactionPictureInfoBasicResponse } from './transaction_picture_info.ts';
import type { TransactionGeoLocationResponse } from './transactionRequests.ts';

export interface TransactionInfoResponse {
    readonly id: string;
    readonly timeSequenceId: string;
    readonly type: number;
    readonly categoryId: string;
    readonly category?: TransactionCategoryInfoResponse;
    readonly time: number;
    readonly utcOffset: number;
    readonly sourceAccountId: string;
    readonly sourceAccount?: AccountInfoResponse;
    readonly destinationAccountId: string;
    readonly destinationAccount?: AccountInfoResponse;
    readonly sourceAmount: number;
    readonly destinationAmount: number;
    readonly hideAmount: boolean;
    readonly tagIds: string[];
    readonly tags?: TransactionTagInfoResponse[];
    readonly pictures?: TransactionPictureInfoBasicResponse[];
    readonly comment: string;
    readonly geoLocation?: TransactionGeoLocationResponse;
    readonly editable: boolean;
}

export interface TransactionStatisticRequest {
    readonly startTime: number;
    readonly endTime: number;
    readonly tagFilter: string;
    readonly keyword: string;
    readonly matchMode: number;
    readonly useTransactionTimezone: boolean;
}

export interface YearMonthRangeRequest {
    readonly startYearMonth: string;
    readonly endYearMonth: string;
}

export interface TransactionStatisticTrendsRequest extends YearMonthRangeRequest {
    readonly tagFilter: string;
    readonly keyword: string;
    readonly matchMode: number;
    readonly useTransactionTimezone: boolean;
}

export interface TransactionStatisticAssetTrendsRequest {
    readonly startTime: number;
    readonly endTime: number;
}

