// AES-GCM encryption for Drive sync payloads. The passphrase never leaves
// the device; the remote file only holds PBKDF2-derived ciphertext.

const ENCRYPTION_FORMAT = 'takagelo-drive-sync';
const ENCRYPTION_VERSION = 1;
const PBKDF2_ITERATIONS = 600_000; // OWASP recommendation for PBKDF2-HMAC-SHA256
const LEGACY_PBKDF2_ITERATIONS = 210_000;
const KEY_LENGTH_BITS = 256;

export interface EncryptedPayload {
    readonly format: typeof ENCRYPTION_FORMAT;
    readonly version: number;
    readonly salt: string; // base64
    readonly iv: string; // base64
    readonly cipherText: string; // base64
    readonly iterations?: number; // absent on legacy (210k) payloads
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

async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations?: number): Promise<CryptoKey> {
    const baseKey = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(passphrase),
        'PBKDF2',
        false,
        ['deriveKey']
    );

    return crypto.subtle.deriveKey(
        {
            name: 'PBKDF2',
            salt,
            iterations: iterations ?? PBKDF2_ITERATIONS,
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

export async function encryptText(plaintext: string, passphrase: string): Promise<EncryptedPayload> {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(passphrase, salt);
    const cipherText = await crypto.subtle.encrypt(
        {
            name: 'AES-GCM',
            iv
        },
        key,
        new TextEncoder().encode(plaintext)
    );

    return {
        format: ENCRYPTION_FORMAT,
        version: ENCRYPTION_VERSION,
        salt: bytesToBase64(salt),
        iv: bytesToBase64(iv),
        cipherText: bytesToBase64(new Uint8Array(cipherText)),
        iterations: PBKDF2_ITERATIONS
    };
}

export async function decryptText(payload: EncryptedPayload, passphrase: string): Promise<string> {
    if (payload.format !== ENCRYPTION_FORMAT || payload.version !== ENCRYPTION_VERSION) {
        throw new Error('Unsupported Drive sync file format');
    }

    // Backward compat: older backups used 210k iterations; new ones write the
    // current count so rotated payloads decrypt with their own iteration count.
    const key = await deriveKey(passphrase, base64ToBytes(payload.salt), payload.iterations ?? LEGACY_PBKDF2_ITERATIONS);
    const plaintext = await crypto.subtle.decrypt(
        {
            name: 'AES-GCM',
            iv: base64ToBytes(payload.iv)
        },
        key,
        base64ToBytes(payload.cipherText)
    );

    return new TextDecoder().decode(plaintext);
}

export async function encryptJson(value: unknown, passphrase: string): Promise<string> {
    const payload = await encryptText(JSON.stringify(value), passphrase);
    return JSON.stringify(payload);
}

export async function decryptJson<T>(encrypted: string, passphrase: string): Promise<T> {
    const payload = JSON.parse(encrypted) as EncryptedPayload;
    return JSON.parse(await decryptText(payload, passphrase)) as T;
}
