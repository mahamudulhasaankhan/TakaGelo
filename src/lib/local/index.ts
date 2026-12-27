export {
    FallbackPersistenceAdapter,
    LocalStore,
    MemoryPersistenceAdapter,
    LocalStoragePersistenceAdapter,
    SqlitePersistenceAdapter,
    LOCAL_STORAGE_SNAPSHOT_KEY,
    type LocalSnapshot,
    type JsonRecord,
    type PersistenceAdapter
} from './store.ts';
export { encryptJson, decryptJson, encryptText, decryptText, type EncryptedPayload } from './crypto.ts';
export { secureSecrets, type SecureSecrets } from './secureSecrets.ts';
export {
    DriveRestClient,
    syncWithDrive,
    restoreFromDrive,
    fetchDriveBackupInfo,
    requestGoogleDriveAccessToken,
    DRIVE_SYNC_FILE_NAME,
    GOOGLE_CLIENT_ID_STORAGE_KEY,
    type DriveSyncFileClient,
    type DriveSyncFileInfo,
    type DriveBackupInfo,
    type DriveRestoreResult,
    type DriveSyncOptions,
    type DriveSyncResult
} from './drive.ts';
export {
    createLocalAdapter,
    getLocalStore,
    isLocalModeEnabled,
    LOCAL_MODE_STORAGE_KEY,
    COLLECTIONS
} from './adapter.ts';
