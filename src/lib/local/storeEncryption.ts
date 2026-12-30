// Envelope DEK (Data Encryption Key) at-rest encryption for local snapshots.
//
// Architecture:
// - A random 256-bit AES-GCM DEK encrypts the local snapshot JSON.
// - That DEK is wrapped (encrypted) with a KEK derived via PBKDF2-HMAC-SHA256
//   (600,000 iterations) from the unified app-lock secret (PIN, DeviceLock
//   Android Keystore secret, or WebAuthn secret).
// - Switching between PIN and DeviceLock (or changing PIN) only re-wraps the
//   tiny 32-byte DEK without re-encrypting the entire database.
// - The unwrapped DEK only ever lives in memory while the app is unlocked.

const SNAPSHOT_ENVELOPE_FORMAT = 'takagelo-local-snapshot';
const DEK_ENVELOPE_FORMAT = 'takagelo-local-dek';
const ENCRYPTION_VERSION = 1;
const PBKDF2_ITERATIONS = 600_000;
const KEY_LENGTH_BITS = 256;
const DEK_LENGTH_BYTES = 32;

export const WRAPPED_DEK_SECRET_KEY = 'takagelo_local_wrapped_dek';

export interface EncryptedSnapshotEnvelope {
    readonly __takageloEncrypted: true;
    readonly format: typeof SNAPSHOT_ENVELOPE_FORMAT;
    readonly version: typeof ENCRYPTION_VERSION;
    readonly iv: string; // base64 (12 bytes)
    readonly cipherText: string; // base64
}

export interface WrappedDekEnvelope {
    readonly format: typeof DEK_ENVELOPE_FORMAT;
    readonly version: typeof ENCRYPTION_VERSION;
    readonly salt: string; // base64 (16 bytes)
    readonly iv: string; // base64 (12 bytes)
    readonly cipherText: string; // base64
    readonly iterations: number;
}

export class LockedSnapshotError extends Error {
    public constructor(message: string = 'Local data is encrypted and locked. Unlock the app to access your data.') {
        super(message);
        this.name = 'LockedSnapshotError';
    }
}

function bytesToBase64(bytes: Uint8Array): string {
    let binary = '';

    for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }

    return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);

    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }

    return bytes;
}

async function deriveKek(secret: string, salt: Uint8Array<ArrayBuffer>, iterations: number = PBKDF2_ITERATIONS): Promise<CryptoKey> {
    const baseKey = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(secret),
        'PBKDF2',
        false,
        ['deriveKey']
    );

    return crypto.subtle.deriveKey(
        {
            name: 'PBKDF2',
            salt,
            iterations,
            hash: 'SHA-256'
        },
        baseKey,
        {
            name: 'AES-GCM',
            length: KEY_LENGTH_BITS
        },
        false,
        ['encrypt', 'decrypt']
    );
}

export async function generateDek(): Promise<Uint8Array<ArrayBuffer>> {
    return crypto.getRandomValues(new Uint8Array(DEK_LENGTH_BYTES));
}

export async function importDek(rawDek: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
    if (rawDek.byteLength !== DEK_LENGTH_BYTES) {
        throw new Error(`Invalid DEK length: expected ${DEK_LENGTH_BYTES} bytes, got ${rawDek.byteLength}`);
    }

    return crypto.subtle.importKey(
        'raw',
        rawDek,
        {
            name: 'AES-GCM',
            length: KEY_LENGTH_BITS
        },
        false,
        ['encrypt', 'decrypt']
    );
}

export async function wrapDek(rawDek: Uint8Array<ArrayBuffer>, secret: string): Promise<WrappedDekEnvelope> {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const kek = await deriveKek(secret, salt, PBKDF2_ITERATIONS);
    const cipherText = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        kek,
        rawDek
    );

    return {
        format: DEK_ENVELOPE_FORMAT,
        version: ENCRYPTION_VERSION,
        salt: bytesToBase64(salt),
        iv: bytesToBase64(iv),
        cipherText: bytesToBase64(new Uint8Array(cipherText)),
        iterations: PBKDF2_ITERATIONS
    };
}

export async function unwrapDek(envelope: WrappedDekEnvelope, secret: string): Promise<Uint8Array<ArrayBuffer>> {
    if (envelope.format !== DEK_ENVELOPE_FORMAT || envelope.version !== ENCRYPTION_VERSION) {
        throw new Error('Unsupported wrapped DEK format');
    }

    const kek = await deriveKek(secret, base64ToBytes(envelope.salt), envelope.iterations);
    const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: base64ToBytes(envelope.iv) },
        kek,
        base64ToBytes(envelope.cipherText)
    );

    return new Uint8Array(plain);
}

export async function rewrapDek(envelope: WrappedDekEnvelope, oldSecret: string, newSecret: string): Promise<WrappedDekEnvelope> {
    const rawDek = await unwrapDek(envelope, oldSecret);
    return wrapDek(rawDek, newSecret);
}

export function isEncryptedSnapshotEnvelope(value: unknown): value is EncryptedSnapshotEnvelope {
    if (!value || typeof value !== 'object') {
        return false;
    }

    const candidate = value as Record<string, unknown>;
    return candidate['__takageloEncrypted'] === true
        && candidate['format'] === SNAPSHOT_ENVELOPE_FORMAT
        && candidate['version'] === ENCRYPTION_VERSION
        && typeof candidate['iv'] === 'string'
        && typeof candidate['cipherText'] === 'string';
}

export async function encryptSnapshotWithDek(plaintextJson: string, dek: CryptoKey): Promise<EncryptedSnapshotEnvelope> {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipherText = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        dek,
        new TextEncoder().encode(plaintextJson)
    );

    return {
        __takageloEncrypted: true,
        format: SNAPSHOT_ENVELOPE_FORMAT,
        version: ENCRYPTION_VERSION,
        iv: bytesToBase64(iv),
        cipherText: bytesToBase64(new Uint8Array(cipherText))
    };
}

export async function decryptSnapshotWithDek(envelope: EncryptedSnapshotEnvelope, dek: CryptoKey): Promise<string> {
    const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: base64ToBytes(envelope.iv) },
        dek,
        base64ToBytes(envelope.cipherText)
    );

    return new TextDecoder().decode(plain);
}

// --- In-memory active DEK holder ---
// Kept strictly in RAM; never written to localStorage/sessionStorage/SQLite.
let activeDek: CryptoKey | null = null;
const lockListeners = new Set<() => void>();

export function getActiveDek(): CryptoKey | null {
    return activeDek;
}

export function setActiveDek(dek: CryptoKey | null): void {
    activeDek = dek;
}

export function clearActiveDek(): void {
    activeDek = null;

    for (const listener of lockListeners) {
        try {
            listener();
        } catch {
            // Never let a lock listener block clearing the key.
        }
    }
}

export function onAtRestLock(listener: () => void): () => void {
    lockListeners.add(listener);
    return () => {
        lockListeners.delete(listener);
    };
}
