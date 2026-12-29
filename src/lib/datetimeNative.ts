import { type JalaaliDate, toJalaali, toGregorian, isValidJalaaliDate } from 'jalaali-js';
import { itemAndIndex } from '@/core/base.ts';
import { type ChineseCalendarLocaleData, CalendarType } from '@/core/calendar.ts';
import { type DateTimeUnit, type DateTimeSetObject, type DateTime, type DateTimePart, type DateTimeFormatOptions, type TextualYearMonth, type TextualYearMonthDay, type Year0BasedMonth, type YearMonthDay, WeekDay } from '@/core/datetime.ts';
import { NumeralSystem } from '@/core/numeral.ts';
import { isFunction, isDefined, isString, isNumber, isInteger, ofObject, getObjectOwnFieldCount } from './common.ts';
import { type ChineseYearMonthDayInfo, getChineseYearMonthDayInfo } from './calendar/chinese_calendar.ts';
import logger from './logger.ts';
import {
    WESTERNMOST_TIMEZONE_UTC_OFFSET,
    EASTERNMOST_TIMEZONE_UTC_OFFSET,
} from '@/consts/timezone.ts';

interface DateTimeFormatResult {
    value: number | string;
    minNumeralLength?: number;
    maxLength?: number;
    hasNumeral?: boolean;
}

interface ParsedDateTimeValues {
    year?: number;
    isShortYear?: boolean;
    month?: number;
    day?: number;
    weekday?: number;
    hour?: number;
    has12HourToken?: boolean;
    minute?: number;
    second?: number;
    meridiem?: string;
    timezoneOffsetMinutes?: number;
}

type DateTimeTokenFormatFunction = (d: NativeDateTime, options: DateTimeFormatOptions) => DateTimeFormatResult;

export function gregorianYearToBuddhistYear(gregorianYear: number): number {
    return gregorianYear + 543;
}

export function buddhistYearToGregorianYear(buddhistYear: number): number {
    return buddhistYear - 543;
}

export class NativeDateTime implements DateTime {
    static defaultTimezoneName: string = '';
    private static readonly cachedTimezoneFormatters: Record<string, Intl.DateTimeFormat> = {};

    private static readonly tokenFormatFuncs: Record<string, DateTimeTokenFormatFunction> = {
        'YY': (d: NativeDateTime, options: DateTimeFormatOptions) => ofObject<DateTimeFormatResult>({ value: d.getLocalizedCalendarYear(options), hasNumeral: true, minNumeralLength: 2, maxLength: 2 }),
        'YYYY': (d: NativeDateTime, options: DateTimeFormatOptions) => ofObject<DateTimeFormatResult>({ value: d.getLocalizedCalendarYear(options), hasNumeral: true, minNumeralLength: 4 }),
        'M': (d: NativeDateTime, options: DateTimeFormatOptions) => ofObject<DateTimeFormatResult>({ value: d.getLocalizedCalendarMonth(options), hasNumeral: true }),
        'MM': (d: NativeDateTime, options: DateTimeFormatOptions) => ofObject<DateTimeFormatResult>({ value: d.getLocalizedCalendarMonth(options), hasNumeral: true, minNumeralLength: 2 }),
        'MMM': (d: NativeDateTime, options: DateTimeFormatOptions) => ofObject<DateTimeFormatResult>({ value: d.getLocalizedCalendarMonthDisplayShortName(options) }),
        'MMMM': (d: NativeDateTime, options: DateTimeFormatOptions) => ofObject<DateTimeFormatResult>({ value: d.getLocalizedCalendarMonthDisplayName(options) }),
        'D': (d: NativeDateTime, options: DateTimeFormatOptions) => ofObject<DateTimeFormatResult>({ value: d.getLocalizedCalendarDay(options), hasNumeral: true }),
        'DD': (d: NativeDateTime, options: DateTimeFormatOptions) => ofObject<DateTimeFormatResult>({ value: d.getLocalizedCalendarDay(options), hasNumeral: true, minNumeralLength: 2 }),
        'dd': (d: NativeDateTime, options: DateTimeFormatOptions) => ofObject<DateTimeFormatResult>({ value: d.getWeekDayDisplayMinName(options) }),
        'ddd': (d: NativeDateTime, options: DateTimeFormatOptions) => ofObject<DateTimeFormatResult>({ value: d.getWeekDayDisplayShortName(options) }),
        'dddd': (d: NativeDateTime, options: DateTimeFormatOptions) => ofObject<DateTimeFormatResult>({ value: d.getWeekDayDisplayName(options) }),
        'H': (d: NativeDateTime) => ofObject<DateTimeFormatResult>({ value: d.getHour() }),
        'HH': (d: NativeDateTime) => ofObject<DateTimeFormatResult>({ value: d.getHour(), minNumeralLength: 2 }),
        'h': (d: NativeDateTime) => ofObject<DateTimeFormatResult>({ value: getHourIn12HourFormat(d.getHour()) }),
        'hh': (d: NativeDateTime) => ofObject<DateTimeFormatResult>({ value: getHourIn12HourFormat(d.getHour()), minNumeralLength: 2 }),
        'm': (d: NativeDateTime) => ofObject<DateTimeFormatResult>({ value: d.getMinute() }),
        'mm': (d: NativeDateTime) => ofObject<DateTimeFormatResult>({ value: d.getMinute(), minNumeralLength: 2 }),
        's': (d: NativeDateTime) => ofObject<DateTimeFormatResult>({ value: d.getSecond() }),
        'ss': (d: NativeDateTime) => ofObject<DateTimeFormatResult>({ value: d.getSecond(), minNumeralLength: 2 }),
        'A': (d: NativeDateTime, options: DateTimeFormatOptions) => ofObject<DateTimeFormatResult>({ value: d.getDisplayAMPM(options) }),
        'Z': (d: NativeDateTime) => ofObject<DateTimeFormatResult>({ value: getUtcOffsetByUtcOffsetMinutes(d.getTimezoneUtcOffsetMinutes()), hasNumeral: true }),
    };

    private readonly millisecondUnixTime: number;
    private readonly wallDate: Date;
    private readonly timezoneName: string | undefined;
    private readonly timezoneOffset: number | undefined;
    private chineseDateInfo?: ChineseYearMonthDayInfo | undefined = undefined;
    private persianDateInfo?: JalaaliDate | undefined = undefined;

    private constructor(millisecondUnixTime: number, timezoneNameOrOffset?: string | number) {
        const date = new Date(millisecondUnixTime);
        this.millisecondUnixTime = date.valueOf();

        if (isString(timezoneNameOrOffset) && timezoneNameOrOffset) {
            this.timezoneName = timezoneNameOrOffset;
            this.timezoneOffset = NativeDateTime.getTimezoneOffset(date, timezoneNameOrOffset);
        } else if (isInteger(timezoneNameOrOffset)) {
            this.timezoneName = undefined;
            this.timezoneOffset = timezoneNameOrOffset;
        } else {
            this.timezoneName = undefined;
            this.timezoneOffset = undefined;
        }

        if (isDefined(this.timezoneOffset)) {
            this.wallDate = new Date(this.millisecondUnixTime + this.timezoneOffset * 60000);
        } else {
            this.wallDate = new Date(0);
            this.wallDate.setUTCFullYear(date.getFullYear(), date.getMonth(), date.getDate());
            this.wallDate.setUTCHours(date.getHours(), date.getMinutes(), date.getSeconds(), date.getMilliseconds());
        }
    }

    public getUnixTime(): number {
        return Math.floor(this.millisecondUnixTime / 1000);
    }

    public getLocalizedCalendarYear(options: DateTimeFormatOptions): string {
        if (options && options.calendarType === CalendarType.Buddhist) {
            return gregorianYearToBuddhistYear(this.wallDate.getUTCFullYear()).toString();
        } else if (options && options.calendarType === CalendarType.Chinese) {
            return this.getChineseDateInfo(options.chineseCalendarLocaleData)?.displayYear ?? '';
        } else if (options && options.calendarType === CalendarType.Persian) {
            return this.getPersianDateInfo().jy.toString();
        }

        return this.wallDate.getUTCFullYear().toString();
    }

    public getGregorianCalendarYear(): number {
        return this.wallDate.getUTCFullYear();
    }

    public getGregorianCalendarQuarter(): number {
        return Math.floor((this.getGregorianCalendarMonth() - 1) / 3) + 1;
    }

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    public getLocalizedCalendarQuarter(options: DateTimeFormatOptions): number {
        return Math.floor((this.getGregorianCalendarMonth() - 1) / 3) + 1;
    }

    public getGregorianCalendarMonth(): number {
        return this.wallDate.getUTCMonth() + 1;
    }

    public getGregorianCalendarMonthDisplayName(options: DateTimeFormatOptions): string {
        if (!options || !options.localeData) {
            return '';
        }

        const names = options.localeData.months;
        return names[this.getGregorianCalendarMonth() - 1] || '';
    }

    public getGregorianCalendarMonthDisplayShortName(options: DateTimeFormatOptions): string {
        if (!options || !options.localeData) {
            return '';
        }

        const names = options.localeData.monthsShort;
        return names[this.getGregorianCalendarMonth() - 1] || '';
    }

    public getLocalizedCalendarMonth(options: DateTimeFormatOptions): string {
        if (options && options.calendarType === CalendarType.Chinese) {
            return this.getChineseDateInfo(options.chineseCalendarLocaleData)?.displayMonth ?? '';
        } else if (options && options.calendarType === CalendarType.Persian) {
            return this.getPersianDateInfo().jm.toString();
        }

        return (this.wallDate.getUTCMonth() + 1).toString();
    }

    public getLocalizedCalendarMonthDisplayName(options: DateTimeFormatOptions): string {
        if (!options || !options.localeData) {
            return '';
        }

        if (options && options.calendarType === CalendarType.Chinese) {
            return this.getChineseDateInfo(options.chineseCalendarLocaleData)?.displayMonth ?? '';
        } else if (options && options.calendarType === CalendarType.Persian) {
            return options.persianCalendarLocaleData.monthNames[this.getPersianDateInfo().jm - 1] ?? '';
        }

        const names = options.localeData.months;
        return names[this.wallDate.getUTCMonth()] || '';
    }

    public getLocalizedCalendarMonthDisplayShortName(options: DateTimeFormatOptions): string {
        if (!options || !options.localeData) {
            return '';
        }

        if (options && options.calendarType === CalendarType.Chinese) {
            return this.getChineseDateInfo(options.chineseCalendarLocaleData)?.displayMonth ?? '';
        } else if (options && options.calendarType === CalendarType.Persian) {
            return options.persianCalendarLocaleData.monthShortNames[this.getPersianDateInfo().jm - 1] ?? '';
        }

        const names = options.localeData.monthsShort;
        return names[this.wallDate.getUTCMonth()] || '';
    }

    public getGregorianCalendarDay(): number {
        return this.wallDate.getUTCDate();
    }

    public getLocalizedCalendarDay(options: DateTimeFormatOptions): string {
        if (options && options.calendarType === CalendarType.Chinese) {
            return this.getChineseDateInfo(options.chineseCalendarLocaleData)?.displayDay ?? '';
        } else if (options && options.calendarType === CalendarType.Persian) {
            return this.getPersianDateInfo().jd.toString();
        }

        return this.wallDate.getUTCDate().toString();
    }

    public isLocalizedCalendarFirstDayOfMonth(options: DateTimeFormatOptions): boolean {
        if (options && options.calendarType === CalendarType.Chinese) {
            return this.getChineseDateInfo(options.chineseCalendarLocaleData)?.day === 1;
        } else if (options && options.calendarType === CalendarType.Persian) {
            return this.getPersianDateInfo().jd === 1;
        }

        return this.wallDate.getUTCDate() === 1;
    }

    public getGregorianCalendarYearDashMonthDashDay(): TextualYearMonthDay {
        return (this.wallDate.getUTCFullYear() + '-' + (this.wallDate.getUTCMonth() + 1).toString().padStart(2, NumeralSystem.WesternArabicNumerals.digitZero) + '-' + this.wallDate.getUTCDate().toString().padStart(2, NumeralSystem.WesternArabicNumerals.digitZero)) as TextualYearMonthDay;
    }

    public getGregorianCalendarYearDashMonth(): TextualYearMonth {
        return (this.wallDate.getUTCFullYear() + '-' + (this.wallDate.getUTCMonth() + 1).toString().padStart(2, NumeralSystem.WesternArabicNumerals.digitZero)) as TextualYearMonth;
    }

    public getMaxDayOfGregorianCalendarMonth(): number {
        const wallDate = new Date(this.wallDate.valueOf());
        wallDate.setUTCMonth(wallDate.getUTCMonth() + 1, 0);
        return wallDate.getUTCDate();
    }

    public getFirstDateTimeOfGregorianCalendarMonth(): DateTime {
        return this.set({ dayOfMonth: 1, hour: 0, minute: 0, second: 0, millisecond: 0 });
    }

    public getLastDateTimeOfGregorianCalendarMonth(): DateTime {
        return this.set({ dayOfMonth: this.getMaxDayOfGregorianCalendarMonth(), hour: 23, minute: 59, second: 59, millisecond: 999 });
    }

    public getFirstDateTimeOfGregorianCalendarDay(): DateTime {
        return this.set({ hour: 0, minute: 0, second: 0, millisecond: 0 });
    }

    public getLastDateTimeOfGregorianCalendarDay(): DateTime {
        return this.set({ hour: 23, minute: 59, second: 59, millisecond: 999 });
    }

    public getWeekDay(): WeekDay {
        return WeekDay.valueOf(this.wallDate.getUTCDay()) as WeekDay;
    }

    public getWeekDayDisplayName(options: DateTimeFormatOptions): string {
        if (!options || !options.localeData) {
            return '';
        }

        const names = options.localeData.weekdays;
        return names[this.wallDate.getUTCDay()] || '';
    }

    public getWeekDayDisplayShortName(options: DateTimeFormatOptions): string {
        if (!options || !options.localeData) {
            return '';
        }

        const names = options.localeData.weekdaysShort;
        return names[this.wallDate.getUTCDay()] || '';
    }

    public getWeekDayDisplayMinName(options: DateTimeFormatOptions): string {
        if (!options || !options.localeData) {
            return '';
        }

        const names = options.localeData.weekdaysMin;
        return names[this.wallDate.getUTCDay()] || '';
    }

    public getHour(): number {
        return this.wallDate.getUTCHours();
    }

    public getMinute(): number {
        return this.wallDate.getUTCMinutes();
    }

    public getSecond(): number {
        return this.wallDate.getUTCSeconds();
    }

    public getDisplayAMPM(options: DateTimeFormatOptions): string {
        if (!options || !options.localeData) {
            return '';
        }

        return options.localeData.meridiem[isPM(this.getHour()) ? 1 : 0];
    }

    public getTimezoneUtcOffsetMinutes(): number {
        return isDefined(this.timezoneOffset) ? this.timezoneOffset : (this.wallDate.valueOf() - this.millisecondUnixTime) / 60000;
    }

    public setTimezoneByUtcOffsetMinutes(utcOffset: number): DateTime {
        return new NativeDateTime(this.millisecondUnixTime, utcOffset);
    }

    public setTimezoneByIANATimeZoneName(timezoneName: string): DateTime {
        try {
            return new NativeDateTime(this.millisecondUnixTime, timezoneName);
        } catch (ex) {
            if (!(ex instanceof RangeError)) {
                throw ex;
            }

            logger.error(`cannot set timezone "${timezoneName}", because timezone is invalid`);
            return this.clone();
        }
    }

    public add(amount: number, unit: DateTimeUnit): DateTime {
        if (!isInteger(amount)) {
            logger.warn(`cannot add ${amount} ${unit} to date time, because amount is not an integer`);
            throw new Error('amount must be an integer');
        }

        if (amount === 0) {
            return this.clone();
        }

        if (unit === 'hours' || unit === 'minutes' || unit === 'seconds') {
            const scale = unit === 'hours' ? 3600000 : unit === 'minutes' ? 60000 : 1000;
            return this.cloneWithMillisecondUnixTime(this.millisecondUnixTime + amount * scale);
        }

        const wallDate = new Date(this.wallDate.valueOf());

        if (unit === 'days') {
            wallDate.setUTCDate(wallDate.getUTCDate() + amount);
        } else if (unit === 'months' || unit === 'years') {
            const months = amount * (unit === 'years' ? 12 : 1);
            const day = wallDate.getUTCDate();
            wallDate.setUTCMonth(wallDate.getUTCMonth() + months, 1);

            const lastDay = new Date(wallDate.valueOf());
            lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);
            wallDate.setUTCDate(Math.min(day, lastDay.getUTCDate()));
        }

        return this.cloneWithMillisecondUnixTime(NativeDateTime.getMillisecondUnixTimeFromWallDate(wallDate, this.timezoneName ?? this.timezoneOffset, this.getTimezoneUtcOffsetMinutes()));
    }

    public subtract(amount: number, unit: DateTimeUnit): DateTime {
        return this.add(-amount, unit);
    }

    public set(value: DateTimeSetObject): DateTime {
        if (getObjectOwnFieldCount(value) === 0) {
            return this.clone();
        }

        const wallDate = new Date(this.wallDate.valueOf());

        if (isInteger(value.year)) {
            const month = wallDate.getUTCMonth();
            const day = wallDate.getUTCDate();
            wallDate.setUTCFullYear(value.year, month, 1);

            const lastDay = new Date(wallDate.valueOf());
            lastDay.setUTCMonth(month + 1, 0);
            wallDate.setUTCDate(Math.min(day, lastDay.getUTCDate()));
        }

        if (isInteger(value.month)) {
            const day = wallDate.getUTCDate();
            wallDate.setUTCMonth(value.month - 1, 1);

            const lastDay = new Date(wallDate.valueOf());
            lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);
            wallDate.setUTCDate(Math.min(day, lastDay.getUTCDate()));
        }

        if (isInteger(value.dayOfMonth)) {
            wallDate.setUTCDate(value.dayOfMonth);
        }

        if (isInteger(value.hour)) {
            wallDate.setUTCHours(value.hour);
        }

        if (isInteger(value.minute)) {
            wallDate.setUTCMinutes(value.minute);
        }

        if (isInteger(value.second)) {
            wallDate.setUTCSeconds(value.second);
        }

        if (isInteger(value.millisecond)) {
            wallDate.setUTCMilliseconds(value.millisecond);
        }

        return this.cloneWithMillisecondUnixTime(NativeDateTime.getMillisecondUnixTimeFromWallDate(wallDate, this.timezoneName ?? this.timezoneOffset, this.getTimezoneUtcOffsetMinutes()));
    }

    public getDayDifference(dateTime: DateTime): number {
        const startDate = this.getFirstDateTimeOfGregorianCalendarDay();
        const endDate = this.add(dateTime.getUnixTime() - this.getUnixTime(), 'seconds').getFirstDateTimeOfGregorianCalendarDay();
        const offsetDifference = (endDate.getTimezoneUtcOffsetMinutes() - startDate.getTimezoneUtcOffsetMinutes()) * 60;
        return Math.trunc((endDate.getUnixTime() - startDate.getUnixTime() + offsetDifference) / 86400);
    }

    public toGregorianCalendarYearMonthDay(): YearMonthDay {
        return {
            year: this.wallDate.getUTCFullYear(),
            month: this.wallDate.getUTCMonth() + 1,
            day: this.wallDate.getUTCDate()
        };
    }

    public toGregorianCalendarYear0BasedMonth(): Year0BasedMonth {
        return {
            year: this.wallDate.getUTCFullYear(),
            month0base: this.wallDate.getUTCMonth()
        };
    }

    public format(format: string, options: DateTimeFormatOptions): string {
        let result = '';

        this.doFormat(format, options, (token: string, formattedValue: string) => {
            result += formattedValue;
        }, (token) => {
            result += token;
        });

        return result;
    }

    public formatToParts(format: string, options: DateTimeFormatOptions, editableTokens?: string): DateTimePart[] {
        const editableTokenRegex: RegExp | undefined = editableTokens ? new RegExp(`^[${editableTokens}]+$`) : undefined;
        const result: DateTimePart[] = [];

        this.doFormat(format, options, (token: string, formattedValue: string) => {
            result.push({
                token: token,
                value: formattedValue,
                editable: editableTokenRegex ? editableTokenRegex.test(token) : false
            });
        }, (token) => {
            result.push({
                token: token,
                value: token,
                editable: false
            });
        });

        return result;
    }

    public static parse(text: string, format: string, options: DateTimeFormatOptions): DateTime | undefined {
        const values = NativeDateTime.parseTokens(text, format, options);

        if (!values) {
            return undefined;
        }

        if ((isInteger(values.month) && !isInteger(values.year))
            || (isInteger(values.day) && !isInteger(values.month))
            || (isInteger(values.weekday) && !isInteger(values.day))
            || (isInteger(values.minute) && !isInteger(values.hour))
            || (isInteger(values.second) && !isInteger(values.minute))) {
            logger.warn(`cannot parse date time "${text}" with format "${format}", because missing dependent date time fields`);
            return undefined;
        }

        let { year, month, day, hour } = values;

        if (values.has12HourToken && isInteger(hour) && (hour < 1 || hour > 12)) {
            logger.warn(`cannot parse date time "${text}" with format "${format}", because 12-hour value "${hour}" is out of range`);
            return undefined;
        }

        if (values.meridiem && !isInteger(year) && !isInteger(hour)) {
            logger.warn(`cannot parse date time "${text}" with format "${format}", because meridiem requires an hour`);
            return undefined;
        }

        if (values.meridiem && isInteger(hour)) {
            const pmText = options.numeralSystem.replaceLocalizedDigitsToWesternArabicDigits(options.localeData.meridiem[1]);
            const isPM = values.meridiem.toLowerCase() === pmText.toLowerCase();

            if (isPM && hour < 12) {
                hour += 12;
            } else if (!isPM && hour === 12) {
                hour = 0;
            }
        }

        if (options.calendarType === CalendarType.Gregorian) {
            if (values.isShortYear && isInteger(year)) {
                year += year > 68 ? 1900 : 2000;
            }
        } else if (options.calendarType === CalendarType.Buddhist) {
            if (isInteger(year)) {
                if (values.isShortYear) {
                    const currentYear = gregorianYearToBuddhistYear(new Date().getFullYear());
                    year += Math.floor(currentYear / 100) * 100;
                }

                year = buddhistYearToGregorianYear(year);
            }
        } else if (options.calendarType === CalendarType.Persian) {
            if (isInteger(year)) {
                if (values.isShortYear) {
                    const currentYear = toJalaali(new Date()).jy;
                    year += Math.floor(currentYear / 100) * 100;
                }

                month = month ?? 1;
                day = day ?? 1;

                if (!isValidJalaaliDate(year, month, day)) {
                    logger.warn(`cannot parse date time "${text}" with format "${format}", because invalid persian date`);
                    return undefined;
                }

                const gregorianDate = toGregorian(year, month, day);
                year = gregorianDate.gy;
                month = gregorianDate.gm;
                day = gregorianDate.gd;
            }
        } else {
            logger.warn(`cannot parse date time "${text}" with format "${format}", because unsupported calendar type "${options.calendarType}"`);
            return undefined;
        }

        const currentDateTime = new NativeDateTime(Date.now(), NativeDateTime.defaultTimezoneName);
        const parsedYear = year ?? currentDateTime.getGregorianCalendarYear();
        const parsedMonth = month ?? (isInteger(year) ? 1 : currentDateTime.getGregorianCalendarMonth());
        const parsedDay = day ?? (isInteger(year) ? 1 : currentDateTime.getGregorianCalendarDay());
        const parsedHour = hour ?? 0;
        const minute = values.minute ?? 0;
        const second = values.second ?? 0;
        const wallDate = new Date(0);
        wallDate.setUTCFullYear(parsedYear, parsedMonth - 1, parsedDay);
        wallDate.setUTCHours(0, 0, 0, 0);

        if (wallDate.getUTCFullYear() !== parsedYear ||
            wallDate.getUTCMonth() !== parsedMonth - 1 ||
            wallDate.getUTCDate() !== parsedDay ||
            parsedHour < 0 || parsedHour > 24 || (parsedHour === 24 && (minute !== 0 || second !== 0)) ||
            minute < 0 || minute > 59 ||
            second < 0 || second > 59) {
            logger.warn(`cannot parse date time "${text}" with format "${format}", because date time is invalid`);
            return undefined;
        }

        wallDate.setUTCHours(parsedHour, minute, second, 0);

        const baseDateTime = isInteger(values.timezoneOffsetMinutes) ? new NativeDateTime(0, values.timezoneOffsetMinutes) : currentDateTime;
        const dateTime = baseDateTime.cloneWithMillisecondUnixTime(NativeDateTime.getMillisecondUnixTimeFromWallDate(wallDate, baseDateTime.timezoneName ?? baseDateTime.timezoneOffset));

        if (isInteger(values.weekday) && values.weekday !== dateTime.getWeekDay().type) {
            logger.warn(`cannot parse date time "${text}" with format "${format}", because weekday does not match the date`);
            return undefined;
        }

        return dateTime;
    }

    public static ofUnixTime(unixTime: number): DateTime {
        return new NativeDateTime(unixTime * 1000, NativeDateTime.defaultTimezoneName);
    }

    public static ofFullDateTime(year: number, month: number, day: number, hour: number, minute: number, second: number, millisecond: number): DateTime {
        return NativeDateTime.now().set({ year: year, month: month, dayOfMonth: day, hour: hour, minute: minute, second: second, millisecond: millisecond });
    }

    public static now(): DateTime {
        return new NativeDateTime(Date.now(), NativeDateTime.defaultTimezoneName);
    }

    private clone(): NativeDateTime {
        return this.cloneWithMillisecondUnixTime(this.millisecondUnixTime);
    }

    private cloneWithMillisecondUnixTime(millisecondUnixTime: number): NativeDateTime {
        if (isString(this.timezoneName) && this.timezoneName) {
            return new NativeDateTime(millisecondUnixTime, this.timezoneName);
        } else {
            return new NativeDateTime(millisecondUnixTime, this.timezoneOffset);
        }
    }

    private doFormat(format: string, options: DateTimeFormatOptions, matchedFunc: (token: string, formattedValue: string) => void, unmatchedFunc: (token: string) => void): void {
        let i = 0;

        while (i < format.length) {
            let matched = false;
            for (let len = 4; len > 0; len--) {
                const token = format.substring(i, i + len);
                const formatFunc = NativeDateTime.tokenFormatFuncs[token];

                if (isFunction(formatFunc)) {
                    const formattedResult: DateTimeFormatResult = formatFunc(this, options);
                    let formattedValue: string = formattedResult.value.toString();

                    if (isDefined(formattedResult.minNumeralLength)) {
                        formattedValue = formattedValue.padStart(formattedResult.minNumeralLength, NumeralSystem.WesternArabicNumerals.digitZero);
                    }

                    if (isDefined(formattedResult.maxLength) && formattedValue.length > formattedResult.maxLength) {
                        formattedValue = formattedValue.substring(formattedValue.length - formattedResult.maxLength);
                    }

                    if (isNumber(formattedResult.value)) {
                        if (options && options.numeralSystem) {
                            formattedValue = options.numeralSystem.replaceWesternArabicDigitsToLocalizedDigits(formattedValue);
                        }
                    } else if (isString(formattedValue)) {
                        if (formattedResult.hasNumeral && options && options.numeralSystem) {
                            formattedValue = options.numeralSystem.replaceWesternArabicDigitsToLocalizedDigits(formattedValue);
                        }
                    }

                    matchedFunc(token, formattedValue);
                    i += len;
                    matched = true;
                    break;
                }
            }

            if (!matched) {
                unmatchedFunc(format[i] as string);
                i++;
            }
        }
    }

    private getChineseDateInfo(localeData: ChineseCalendarLocaleData): ChineseYearMonthDayInfo | undefined {
        if (!this.chineseDateInfo) {
            const wallDate = this.wallDate;
            this.chineseDateInfo = getChineseYearMonthDayInfo({
                year: wallDate.getUTCFullYear(),
                month: wallDate.getUTCMonth() + 1,
                day: wallDate.getUTCDate()
            }, localeData);
        }

        return this.chineseDateInfo;
    }

    private getPersianDateInfo(): JalaaliDate {
        if (!this.persianDateInfo) {
            const wallDate = this.wallDate;
            this.persianDateInfo = toJalaali(wallDate.getUTCFullYear(), wallDate.getUTCMonth() + 1, wallDate.getUTCDate());
        }

        return this.persianDateInfo;
    }

    static isGregorianCalendarYearFirstTime(dateTime: NativeDateTime): boolean {
        const firstDateTime = dateTime.set({ month: 1, dayOfMonth: 1, hour: 0, minute: 0, second: 0, millisecond: 0 });
        return dateTime.getUnixTime() === firstDateTime.getUnixTime();
    }

    static isGregorianCalendarYearLastTime(dateTime: NativeDateTime): boolean {
        const lastDateTime = dateTime.set({ month: 12, dayOfMonth: 31, hour: 23, minute: 59, second: 59, millisecond: 999 });
        return dateTime.getUnixTime() === lastDateTime.getUnixTime();
    }

    static isGregorianCalendarMonthFirstTime(dateTime: NativeDateTime): boolean {
        return dateTime.getUnixTime() === dateTime.getFirstDateTimeOfGregorianCalendarMonth().getUnixTime();
    }

    static isGregorianCalendarMonthLastTime(dateTime: NativeDateTime): boolean {
        return dateTime.getUnixTime() === dateTime.getLastDateTimeOfGregorianCalendarMonth().getUnixTime();
    }

    private static getMillisecondUnixTimeFromWallDate(wallDate: Date, timezoneNameOrOffset?: string | number, preferredOffset?: number): number {
        const timezoneName = isString(timezoneNameOrOffset) ? timezoneNameOrOffset : undefined;
        const timezoneOffset = isInteger(timezoneNameOrOffset) ? timezoneNameOrOffset : undefined;

        if (!timezoneName) {
            if (isInteger(timezoneOffset)) {
                return wallDate.valueOf() - timezoneOffset * 60000;
            }

            const date = new Date(0);
            date.setFullYear(wallDate.getUTCFullYear(), wallDate.getUTCMonth(), wallDate.getUTCDate());
            date.setHours(wallDate.getUTCHours(), wallDate.getUTCMinutes(), wallDate.getUTCSeconds(), wallDate.getUTCMilliseconds());
            return date.valueOf();
        }

        if (!isInteger(wallDate.valueOf())) {
            return Number.NaN;
        }

        // Check both sides of timezone transitions, including skipped calendar dates.
        const offsets = new Set<number>();
        const wallTime = wallDate.valueOf();
        offsets.add(NativeDateTime.getTimezoneOffset(new Date(wallTime - 172800000), timezoneName));
        offsets.add(NativeDateTime.getTimezoneOffset(new Date(wallTime), timezoneName));
        offsets.add(NativeDateTime.getTimezoneOffset(new Date(wallTime + 172800000), timezoneName));

        let firstCandidate: number | undefined;
        let forwardCandidate: number | undefined;
        let forwardDifference = Infinity;

        for (const offset of offsets) {
            const candidate = wallTime - offset * 60000;
            const actualOffset = NativeDateTime.getTimezoneOffset(new Date(candidate), timezoneName);
            const difference = candidate + actualOffset * 60000 - wallTime;

            if (difference === 0) {
                if (offset === preferredOffset) {
                    return candidate;
                }

                firstCandidate = isDefined(firstCandidate) ? Math.min(firstCandidate, candidate) : candidate;
            } else if (difference > 0 && difference < forwardDifference) {
                forwardCandidate = candidate;
                forwardDifference = difference;
            }
        }

        return firstCandidate ?? forwardCandidate ?? Number.NaN;
    }

    private static getTimezoneOffset(date: Date, timezoneName: string): number {
        if (!isInteger(date.valueOf())) {
            return Number.NaN;
        }

        let formatter = NativeDateTime.cachedTimezoneFormatters[timezoneName];

        if (!formatter || !Object.prototype.hasOwnProperty.call(NativeDateTime.cachedTimezoneFormatters, timezoneName)) {
            formatter = new Intl.DateTimeFormat('en-US', {
                timeZone: timezoneName,
                calendar: 'gregory',
                numberingSystem: 'latn',
                era: 'short',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hourCycle: 'h23'
            });

            NativeDateTime.cachedTimezoneFormatters[timezoneName] = formatter;
        }

        let era: string = '';
        let year: number = 0;
        let month: number = 0;
        let day: number = 0;
        let hour: number = 0;
        let minute: number = 0;
        let second: number = 0;

        for (const part of formatter.formatToParts(date)) {
            if (part.type === 'era') {
                era = part.value;
            } else if (part.type === 'year') {
                year = parseInt(part.value);
            } else if (part.type === 'month') {
                month = parseInt(part.value);
            } else if (part.type === 'day') {
                day = parseInt(part.value);
            } else if (part.type === 'hour') {
                hour = parseInt(part.value);
            } else if (part.type === 'minute') {
                minute = parseInt(part.value);
            } else if (part.type === 'second') {
                second = parseInt(part.value);
            }
        }

        if (era === 'BC') {
            year = 1 - year;
        }

        const wallDate = new Date(0);
        wallDate.setUTCFullYear(year, month - 1, day);
        wallDate.setUTCHours(hour, minute, second, date.getUTCMilliseconds());

        return (wallDate.valueOf() - date.valueOf()) / 60000;
    }

    private static parseTokens(text: string, format: string, options: DateTimeFormatOptions): ParsedDateTimeValues | undefined {
        const normalizedText = options.numeralSystem.replaceLocalizedDigitsToWesternArabicDigits(text);
        const values: ParsedDateTimeValues = {};
        let formatIndex = 0;
        let textIndex = 0;

        while (formatIndex < format.length) {
            let matched = false;

            for (let length = 4; length > 0; length--) {
                const token = format.substring(formatIndex, formatIndex + length);

                if (!isFunction(NativeDateTime.tokenFormatFuncs[token])) {
                    continue;
                }

                const tokenText = NativeDateTime.parseTokenText(normalizedText, textIndex, token, options, values);

                if (!isString(tokenText)) {
                    return undefined;
                }

                textIndex += tokenText.length;
                formatIndex += token.length;
                matched = true;
                break;
            }

            if (!matched) {
                if (normalizedText[textIndex] !== format[formatIndex]) {
                    return undefined;
                }

                textIndex++;
                formatIndex++;
            }
        }

        if (textIndex !== normalizedText.length || getObjectOwnFieldCount(values) < 1) {
            return undefined;
        }

        return values;
    }

    private static parseTokenText(text: string, textIndex: number, token: string, options: DateTimeFormatOptions, values: ParsedDateTimeValues): string | undefined {
        if (token === 'Z') {
            const timezoneText = NativeDateTime.parseTimezoneText(text, textIndex);

            if (!timezoneText) {
                return undefined;
            }

            values.timezoneOffsetMinutes = getUtcOffsetMinutesByUtcOffset(timezoneText);

            if (!isDefined(values.timezoneOffsetMinutes)) {
                logger.warn(`cannot parse date time text "${text}", because timezone "${timezoneText}" is not a valid utc offset`);
                return undefined;
            }

            return timezoneText;
        }

        let names: string[] = [];

        if (token === 'MMMM') {
            names = options.calendarType === CalendarType.Persian ? options.persianCalendarLocaleData.monthNames : options.localeData.months;
        } else if (token === 'MMM') {
            names = options.calendarType === CalendarType.Persian ? options.persianCalendarLocaleData.monthShortNames : options.localeData.monthsShort;
        } else if (token === 'dddd') {
            names = options.localeData.weekdays;
        } else if (token === 'ddd') {
            names = options.localeData.weekdaysShort;
        } else if (token === 'dd') {
            names = options.localeData.weekdaysMin;
        } else if (token === 'A') {
            names = options.localeData.meridiem;
        } else {
            return NativeDateTime.parseNumericToken(text, textIndex, token, values);
        }

        let matchedText: string | undefined = undefined;
        let matchedIndex = -1;

        for (const [name, index] of itemAndIndex(names)) {
            const normalizedName = options.numeralSystem.replaceLocalizedDigitsToWesternArabicDigits(name);
            const inputText = text.substring(textIndex, textIndex + normalizedName.length);

            if (inputText.toLowerCase() === normalizedName.toLowerCase() && (!matchedText || inputText.length > matchedText.length)) {
                matchedText = inputText;
                matchedIndex = index;
            }
        }

        if (!matchedText) {
            logger.warn(`cannot parse date time text "${text}", because cannot match any name for token "${token}" at text index ${textIndex}`);
            return undefined;
        }

        if (token === 'MMM' || token === 'MMMM') {
            values.month = matchedIndex + 1;
        } else if (token === 'A') {
            values.meridiem = matchedText;
        } else {
            values.weekday = matchedIndex;
        }

        return matchedText;
    }

    private static parseNumericToken(text: string, textIndex: number, token: string, values: ParsedDateTimeValues): string | undefined {
        const maxLength = token === 'YYYY' ? 4 : 2;
        const startsWithZero = token.length === 1 && text[textIndex] === '0';

        if (startsWithZero && (token === 'M' || token === 'D' || token === 'h')) {
            logger.warn(`cannot parse date time text "${text}", because token "${token}" does not allow leading zero at text index ${textIndex}`);
            return undefined;
        }

        const digits = NativeDateTime.parseDigitText(text, textIndex, token.length, startsWithZero ? 1 : maxLength);

        if (!digits) {
            logger.warn(`cannot parse date time text "${text}", because cannot parse digits for token "${token}" at text index ${textIndex}`);
            return undefined;
        }

        const value = parseInt(digits, 10);

        if (token === 'YYYY' || token === 'YY') {
            values.year = value;
            values.isShortYear = token === 'YY';
        } else if (token === 'M' || token === 'MM') {
            values.month = value;
        } else if (token === 'D' || token === 'DD') {
            values.day = value;
        } else if (token === 'H' || token === 'HH' || token === 'h' || token === 'hh') {
            values.hour = value;

            if (token === 'h' || token === 'hh') {
                values.has12HourToken = true;
            }
        } else if (token === 'm' || token === 'mm') {
            values.minute = value;
        } else if (token === 's' || token === 'ss') {
            values.second = value;
        } else {
            logger.warn(`cannot parse date time text "${text}", because unknown numeric token "${token}"`);
            return undefined;
        }

        return digits;
    }

    private static parseTimezoneText(text: string, textIndex: number): string | undefined {
        if (text[textIndex]?.toUpperCase() === 'Z') {
            return text[textIndex];
        }

        if (text[textIndex] !== '+' && text[textIndex] !== '-') {
            logger.warn(`cannot parse date time text "${text}", because timezone at text index ${textIndex} is neither "Z" nor starts with "+" or "-"`);
            return undefined;
        }

        const hours = NativeDateTime.parseDigitText(text, textIndex + 1, 2, 2);

        if (!hours) {
            logger.warn(`cannot parse date time text "${text}", because cannot parse timezone hours at text index ${textIndex + 1}`);
            return undefined;
        }

        let minuteIndex = textIndex + 3;

        if (text[minuteIndex] === ':') {
            minuteIndex++;
        }

        const minutes = NativeDateTime.parseDigitText(text, minuteIndex, 2, 2);

        if (!minutes) {
            if (minuteIndex === textIndex + 3) {
                return text.substring(textIndex, minuteIndex);
            }

            logger.warn(`cannot parse date time text "${text}", because cannot parse timezone minutes at text index ${minuteIndex}`);
            return undefined;
        }

        return text.substring(textIndex, minuteIndex + 2);
    }

    private static parseDigitText(text: string, textIndex: number, minLength: number, maxLength: number): string | undefined {
        let endIndex = textIndex;

        while (endIndex < text.length && endIndex - textIndex < maxLength) {
            if (!NumeralSystem.WesternArabicNumerals.isDigit(text[endIndex] as string)) {
                break;
            }

            endIndex++;
        }

        if (endIndex - textIndex < minLength) {
            logger.warn(`cannot parse date time text "${text}", because expected at least ${minLength} digit(s) at text index ${textIndex}`);
            return undefined;
        }

        return text.substring(textIndex, endIndex);
    }
}


export function getHourIn12HourFormat(hour: number): number {
    hour = hour % 12;

    if (hour === 0) {
        hour = 12;
    }

    return hour;
}


export function isPM(hour: number): boolean {
    if (hour > 11) {
        return true;
    } else {
        return false;
    }
}


export function getUtcOffsetByUtcOffsetMinutes(utcOffsetMinutes: number): string {
    const offsetHours = Math.trunc(Math.abs(utcOffsetMinutes) / 60);
    const offsetMinutes = Math.trunc(Math.abs(utcOffsetMinutes)) - offsetHours * 60;

    const finalOffsetHours = offsetHours.toString().padStart(2, NumeralSystem.WesternArabicNumerals.digitZero);
    const finalOffsetMinutes = offsetMinutes.toString().padStart(2, NumeralSystem.WesternArabicNumerals.digitZero);

    if (utcOffsetMinutes >= 0) {
        return `+${finalOffsetHours}:${finalOffsetMinutes}`;
    } else {
        return `-${finalOffsetHours}:${finalOffsetMinutes}`;
    }
}


export function getUtcOffsetMinutesByUtcOffset(utcOffset: string): number | undefined {
    if (utcOffset.toUpperCase() === 'Z') {
        return 0;
    }

    if ((utcOffset.length !== 3 && utcOffset.length !== 5 && utcOffset.length !== 6) || (utcOffset[0] !== '+' && utcOffset[0] !== '-')) {
        return undefined;
    }

    if (utcOffset.length === 6 && utcOffset[3] !== ':') {
        return undefined;
    }

    for (let index = 1; index < utcOffset.length; index++) {
        if (utcOffset.length === 6 && index === 3) {
            continue;
        }

        if (!NumeralSystem.WesternArabicNumerals.isDigit(utcOffset[index] as string)) {
            return undefined;
        }
    }

    const offsetHours = parseInt(utcOffset.substring(1, 3), 10);
    const offsetMinutes = utcOffset.length === 3 ? 0 : parseInt(utcOffset.substring(utcOffset.length - 2), 10);

    if (offsetHours > 23 || offsetMinutes > 59) {
        return undefined;
    }

    const totalOffsetMinutes = offsetHours * 60 + offsetMinutes;

    if ((utcOffset[0] === '+' && totalOffsetMinutes > EASTERNMOST_TIMEZONE_UTC_OFFSET)
        || (utcOffset[0] === '-' && totalOffsetMinutes > -WESTERNMOST_TIMEZONE_UTC_OFFSET)) {
        return undefined;
    }

    if (utcOffset[0] === '-' && totalOffsetMinutes !== 0) {
        return -totalOffsetMinutes;
    } else {
        return totalOffsetMinutes;
    }
}

