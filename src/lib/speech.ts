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
    onResult: (cb: (r: SpeechResult) => void) => void;
    onState: (cb: (s: SpeechState) => void) => void;
    onError: (cb: (e: string) => void) => void;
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
let resultCb: ((r: SpeechResult) => void) | null = null;
let stateCb: ((s: SpeechState) => void) | null = null;
let errorCb: ((e: string) => void) | null = null;
let listening = false;

function setState(s: SpeechState): void {
    listening = s === 'listening';
    stateCb?.(s);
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
                errorCb?.(String(e));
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
                errorCb?.(String(e));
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
                        resultCb?.({ text, isFinal: false });
                    }
                });
                setState('listening');
                const result = await SpeechRecognition.start({ language: lang, maxResults: 5, partialResults: true, popup: false });
                const finalText = result?.matches?.[0]?.trim();
                if (finalText) {
                    resultCb?.({ text: finalText, isFinal: true });
                }
                setState('stopped');
            } catch (e) {
                setState('error');
                errorCb?.(e instanceof Error ? e.message : String(e));
                throw e;
            }
        } else {
            if (!webSupported()) {
                const err = 'Web Speech API not supported';
                setState('error');
                errorCb?.(err);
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
                resultCb?.({ text: t, isFinal: Boolean(last?.isFinal) });
            };
            webRec.onerror = (ev: { error?: string }) => {
                const m = ev.error || 'Unknown error';
                setState('error');
                errorCb?.(m);
            };
            webRec.onend = () => { setState('stopped'); webRec = null; };
            try { webRec.start(); } catch (e) {
                setState('error');
                errorCb?.(e instanceof Error ? e.message : String(e));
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

    onResult(cb: (r: SpeechResult) => void): void { resultCb = cb; },
    onState(cb: (s: SpeechState) => void): void { stateCb = cb; },
    onError(cb: (e: string) => void): void { errorCb = cb; },
    async removeAll(): Promise<void> {
        if (Capacitor.isNativePlatform()) {
            try { await SpeechRecognition.removeAllListeners(); } catch { /* ignore */ }
        }
        webRec = null;
        resultCb = null;
        stateCb = null;
        errorCb = null;
        setState('idle');
    },
};

export { speechService };
export default speechService;