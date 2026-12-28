import { describe, expect, it } from 'vitest';

import { ME_PARTICIPANT_ID } from '../../friends.ts';
import { parseBanglaVoiceSplit } from '../voiceSplitParser.ts';

const friends = [
    { id: 'rahim', name: 'Rahim' },
    { id: 'karim', name: 'Karim' },
    { id: 'sadia', name: 'রহিম' }
];

describe('parseBanglaVoiceSplit', () => {
    it('detects friend, amount, category, and me as payer from Banglish text', () => {
        const parsed = parseBanglaVoiceSplit('Rahim ar ami 500 taka lunch khailam, ami disi', friends);
        expect(parsed.isSplit).toBe(true);
        expect(parsed.amount).toBe(500);
        expect(parsed.amountMinor).toBe(50000);
        expect(parsed.friendIds).toEqual(['rahim']);
        expect(parsed.payerId).toBe(ME_PARTICIPANT_ID);
        expect(parsed.categoryHint).toBe('food');
    });

    it('detects multiple friends and friend as payer', () => {
        const parsed = parseBanglaVoiceSplit('Rahim and Karim 900 taka dinner, Rahim paid', friends);
        expect(parsed.isSplit).toBe(true);
        expect(parsed.amount).toBe(900);
        expect(parsed.friendIds).toEqual(['rahim', 'karim']);
        expect(parsed.payerId).toBe('rahim');
    });

    it('detects Bangla friend name and digits', () => {
        const parsed = parseBanglaVoiceSplit('রহিম আর আমি ৫০০ টাকা চা খেলাম, আমি দিছি', friends);
        expect(parsed.isSplit).toBe(true);
        expect(parsed.amount).toBe(500);
        expect(parsed.friendIds).toEqual(['sadia']);
        expect(parsed.payerId).toBe(ME_PARTICIPANT_ID);
    });

    it('returns isSplit false for normal solo expense', () => {
        const parsed = parseBanglaVoiceSplit('100 taka rickshaw vara', friends);
        expect(parsed.isSplit).toBe(false);
        expect(parsed.friendIds).toEqual([]);
        expect(parsed.amount).toBe(100);
    });
});
