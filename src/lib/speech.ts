import { Capacitor } from '@capacitor/core';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';

export type SpeechResult = { text: string; isFinal: boolean };
export type SpeechState = 'idle' | 'listening' | 'stopped' | 'error';
export const BENGALI_BD = 'bn-BD';

interface SpeechService {
    isSupported: () => boolean;
    checkPermissions: () => Promise<boolean>;
    requestPermissions: () => Promise<boolean>;
    start: (lang: string) => Promise<void>;
    stop: () => Promise<void>;
    onResult: (cb: (r: SpeechResult) => void) => () => void;
    onState: (cb: (s: SpeechState) => void) => () => void;
    onError: (cb: (e: string) => void) => () => void;
    // Each subscription returns an unsubscribe function; prefer it over removeAll()
    // when other consumers may be subscribed.
    removeAll: () => Promise<void>;
}

interface WebSpeechAlternative {
    transcript: string;
}

interface WebSpeechResult {
    isFinal: boolean;
    readonly length: number;
    [index: number]: WebSpeechAlternative;
}

interface WebSpeechEvent {
    readonly results: WebSpeechResult[];
}

interface WebSpeechRecognition {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    onstart?: () => void;
    onresult?: (event: WebSpeechEvent) => void;
    onerror?: (event: { error?: string }) => void;
    onend?: () => void;
    start(): void;
    stop(): void;
}

let webRec: WebSpeechRecognition | null = null;
// Listener sets (not single callbacks) so multiple consumers (SpeechRecognitionSheet,
// NumberPadSheet) can subscribe independently without overwriting each other.
const resultCbs = new Set<(r: SpeechResult) => void>();
const stateCbs = new Set<(s: SpeechState) => void>();
const errorCbs = new Set<(e: string) => void>();
let listening = false;

function emitResult(r: SpeechResult): void {
    resultCbs.forEach((cb) => cb(r));
}

function emitError(e: string): void {
    errorCbs.forEach((cb) => cb(e));
}

function setState(s: SpeechState): void {
    listening = s === 'listening';
    stateCbs.forEach((cb) => cb(s));
}

// One-time voice disclosure: shown before the first microphone use so users know
// recognition may send audio to the device speech service (e.g. Google).
const VOICE_DISCLOSURE_SEEN_KEY = 'takagelo_voice_disclosure_seen';

export function hasSeenVoiceDisclosure(): boolean {
    try {
        return localStorage.getItem(VOICE_DISCLOSURE_SEEN_KEY) === '1';
    } catch {
        return false;
    }
}

export function markVoiceDisclosureSeen(): void {
    try {
        localStorage.setItem(VOICE_DISCLOSURE_SEEN_KEY, '1');
    } catch {
        // ignore storage errors
    }
}

function webSupported(): boolean {
    const w = window as unknown as {
        SpeechRecognition?: { new (): WebSpeechRecognition };
        webkitSpeechRecognition?: { new (): WebSpeechRecognition };
    };
    return typeof window !== 'undefined' && !!(w.SpeechRecognition || w.webkitSpeechRecognition);
}

const speechService: SpeechService = {
    isSupported(): boolean {
        return Capacitor.isNativePlatform() || webSupported();
    },

    async checkPermissions(): Promise<boolean> {
        if (Capacitor.isNativePlatform()) {
            try {
                const st = await SpeechRecognition.checkPermissions();
                return st.speechRecognition === 'granted';
            } catch (e) {
                emitError(String(e));
                return false;
            }
        }
        return webSupported();
    },

    async requestPermissions(): Promise<boolean> {
        if (Capacitor.isNativePlatform()) {
            try {
                const st = await SpeechRecognition.requestPermissions();
                return st.speechRecognition === 'granted';
            } catch (e) {
                emitError(String(e));
                return false;
            }
        }
        return webSupported();
    },

    async start(lang: string): Promise<void> {
        if (listening) return;
        if (Capacitor.isNativePlatform()) {
            try {
                const av = await SpeechRecognition.available();
                if (!av.available) throw new Error('Not available on this device');
                await SpeechRecognition.removeAllListeners();
                await SpeechRecognition.addListener('listeningState', (d: { status: 'started' | 'stopped' }) => {
                    setState(d.status === 'started' ? 'listening' : 'stopped');
                });
                await SpeechRecognition.addListener('partialResults', (d: { matches?: string[] }) => {
                    const text = d.matches?.[0]?.trim();
                    if (text) {
                        emitResult({ text, isFinal: false });
                    }
                });
                setState('listening');
                let result: { matches?: string[] } | undefined;
                try {
                    result = await SpeechRecognition.start({ language: lang, maxResults: 5, partialResults: true, popup: false });
                } catch {
                    // Fallback to native Android speech dialog for devices where headless recognition fails
                    result = await SpeechRecognition.start({ language: lang, maxResults: 5, partialResults: false, popup: true });
                }
                const finalText = result?.matches?.[0]?.trim();
                if (finalText) {
                    emitResult({ text: finalText, isFinal: true });
                }
                setState('stopped');
            } catch (e) {
                setState('error');
                emitError(e instanceof Error ? e.message : String(e));
                throw e;
            }
        } else {
            if (!webSupported()) {
                const err = 'Web Speech API not supported';
                setState('error');
                emitError(err);
                throw new Error(err);
            }
            const w = window as unknown as {
                SpeechRecognition?: { new (): WebSpeechRecognition };
                webkitSpeechRecognition?: { new (): WebSpeechRecognition };
            };
            const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition!;
            webRec = new Ctor();
            webRec.lang = lang;
            webRec.continuous = false;
            webRec.interimResults = true;
            webRec.onstart = () => setState('listening');
            webRec.onresult = (ev: WebSpeechEvent) => {
                const t = Array.from(ev.results).map((r) => (r[0] as WebSpeechAlternative).transcript).join('');
                const last = ev.results[ev.results.length - 1];
                emitResult({ text: t, isFinal: Boolean(last?.isFinal) });
            };
            webRec.onerror = (ev: { error?: string }) => {
                const m = ev.error || 'Unknown error';
                setState('error');
                emitError(m);
            };
            webRec.onend = () => { setState('stopped'); webRec = null; };
            try { webRec.start(); } catch (e) {
                setState('error');
                emitError(e instanceof Error ? e.message : String(e));
                throw e;
            }
        }
    },

    async stop(): Promise<void> {
        if (Capacitor.isNativePlatform()) {
            try { await SpeechRecognition.stop(); } catch { /* ignore */ }
        } else if (webRec) {
            try { webRec.stop(); } catch { /* ignore */ }
            webRec = null;
        }
        setState('stopped');
    },

    onResult(cb: (r: SpeechResult) => void): () => void {
        resultCbs.add(cb);
        return () => { resultCbs.delete(cb); };
    },
    onState(cb: (s: SpeechState) => void): () => void {
        stateCbs.add(cb);
        return () => { stateCbs.delete(cb); };
    },
    onError(cb: (e: string) => void): () => void {
        errorCbs.add(cb);
        return () => { errorCbs.delete(cb); };
    },
    async removeAll(): Promise<void> {
        if (Capacitor.isNativePlatform()) {
            try { await SpeechRecognition.removeAllListeners(); } catch { /* ignore */ }
        }
        webRec = null;
        resultCbs.clear();
        stateCbs.clear();
        errorCbs.clear();
        setState('idle');
    },
};

export { speechService };
export default speechService;