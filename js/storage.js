/**
 * 每台设备自己的照片：存在浏览器 IndexedDB 里，不上传服务器。
 * 换手机、换浏览器都是各自独立的一份，刷新/重开页面还在。
 */
const DB_NAME = 'grand-luxury-tree';
const STORE = 'photos';

function openDB() {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { autoIncrement: true });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

export async function savePhoto(blob) {
    try {
        const db = await openDB();
        await new Promise((resolve, reject) => {
            const tx = db.transaction(STORE, 'readwrite');
            tx.objectStore(STORE).add(blob);
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => reject(tx.error);
        });
        return true;
    } catch {
        // 无痕模式 / 配额满：静默失败，照片仍在本次会话里显示
        return false;
    }
}

export async function loadPhotos() {
    try {
        const db = await openDB();
        return await new Promise((resolve, reject) => {
            const req = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
            req.onsuccess = () => resolve(req.result || []);
            req.onerror = () => reject(req.error);
        });
    } catch {
        return [];
    }
}

export async function clearPhotos() {
    try {
        const db = await openDB();
        await new Promise((resolve, reject) => {
            const tx = db.transaction(STORE, 'readwrite');
            tx.objectStore(STORE).clear();
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => reject(tx.error);
        });
    } catch {
        // ignore
    }
}
