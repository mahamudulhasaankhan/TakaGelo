// 100% offline Bangla / Banglish / English voice-to-split-bill parser.
// Reuses parseBanglaVoiceTransaction and additionally matches friends from
// the user's local list and detects who paid the bill.

import { ME_PARTICIPANT_ID } from '../friends.ts';
import { parseBanglaVoiceTransaction, type ParsedVoiceTransaction } from './voiceParser.ts';

export interface VoiceSplitFriendCandidate {
    readonly id: string;
    readonly name: string;
}

export interface ParsedVoiceSplit extends ParsedVoiceTransaction {
    readonly isSplit: boolean;
    readonly friendIds: string[];
    readonly payerId: string;
}

const SPLIT_KEYWORDS = [
    'split', 'share', 'shared', 'together',
    'ভাগ', 'শেয়ার', 'শেয়ার', 'একসাথে', 'একসঙ্গে', 'মিলিয়ে', 'মিলিয়ে',
    'ekshathe', 'eksathe', 'bhag', 'vag'
];

const ME_PAID_KEYWORDS = [
    'আমি দিছি', 'আমি দিলাম', 'আমি দিয়েছি', 'আমি দিয়েছি', 'আমি পে করেছি', 'আমার থেকে',
    'ami disi', 'ami dilam', 'ami diyeci', 'ami diyechi', 'i paid', 'paid by me', 'my treat'
];

const FRIEND_PAID_KEYWORDS = [
    'দিছে', 'দিলো', 'দিল', 'দিয়েছে', 'দিয়েছে', 'পে করেছে',
    'dise', 'dilo', 'diyeche', 'paid'
];

export function parseBanglaVoiceSplit(
    rawText: string,
    friends: readonly VoiceSplitFriendCandidate[]
): ParsedVoiceSplit {
    const base = parseBanglaVoiceTransaction(rawText);
    const lowerText = rawText.trim().toLowerCase();

    const matchedFriends: VoiceSplitFriendCandidate[] = [];
    for (const friend of friends) {
        const cleanName = friend.name.trim().toLowerCase();
        if (cleanName && lowerText.includes(cleanName)) {
            matchedFriends.push(friend);
        }
    }

    const hasSplitKeyword = SPLIT_KEYWORDS.some(kw => lowerText.includes(kw));
    const isSplit = matchedFriends.length > 0 || hasSplitKeyword;

    let payerId = ME_PARTICIPANT_ID;
    const mePaid = ME_PAID_KEYWORDS.some(kw => lowerText.includes(kw));
    if (!mePaid && matchedFriends.length > 0) {
        const friendPaid = FRIEND_PAID_KEYWORDS.some(kw => lowerText.includes(kw));
        if (friendPaid) {
            payerId = matchedFriends[0]!.id;
        }
    }

    return {
        ...base,
        isSplit,
        friendIds: matchedFriends.map(f => f.id),
        payerId
    };
}
