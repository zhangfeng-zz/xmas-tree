/**
 * Service Worker。
 *
 * 只干一件事：把 7.8MB 的手势模型揣进 Cache Storage，让第二次打开不再重下。
 *
 * GitHub Pages 给所有文件的响应头是 Cache-Control: max-age=600，模型十分钟就过期；
 * 国内 30KB/s 的环境下，每过十分钟重下 7.8MB 等于不能用。跳过 HTTP 缓存这一层，
 * 由我们自己决定谁该长期留着。
 *
 * 策略分两类：
 *   - vendor / fonts / icons：缓存优先。这些内容不会变，URL 变了才需要更新。
 *   - 其余同源请求（html / js / css）：网络优先，强制 ETag 校验。
 *     没改就 304（几十字节），改了立刻生效 —— 不用为了"看到新版本"去等十分钟。
 *
 * 跨域请求（npmmirror 的 three 与 wasm）一律不插手，交给浏览器自己的 HTTP 缓存。
 */
const VERSION = 'v1';
const CACHE = 'xmas-tree-' + VERSION;

const IMMUTABLE = [/\/vendor\//, /\/assets\/fonts\//, /\/icons\//, /\/assets\/og-image\.png$/];

// 预缓存只放"加载壳"必须的小文件。模型不在这里：让页面自己拉一次，
// 顺带拿到下载进度，SW 在这次请求上把它存下来。
const SHELL = [
    './',
    './index.html',
    './css/style.css',
    './manifest.webmanifest',
    './assets/fonts/cinzel-400-latin.woff2',
    './icons/icon-192.png',
];

self.addEventListener('install', (event) => {
    event.waitUntil((async () => {
        try {
            const cache = await caches.open(CACHE);
            await cache.addAll(SHELL);
        } catch {
            // 某一个文件 404 不应该让整个 SW 装不上，缺什么下次再补
        }
        await self.skipWaiting();
    })());
});

self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
        const keys = await caches.keys();
        await Promise.all(
            keys.filter((k) => k.startsWith('xmas-tree-') && k !== CACHE).map((k) => caches.delete(k))
        );
        // 立刻接管当前页面，否则首次访问时模型那次请求不被拦截，缓存要等到第二次访问才建立
        await self.clients.claim();
    })());
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;

    let url;
    try {
        url = new URL(req.url);
    } catch {
        return;
    }
    if (url.origin !== self.location.origin) return;

    const immutable = IMMUTABLE.some((re) => re.test(url.pathname));
    event.respondWith(immutable ? cacheFirst(req) : networkFirst(req));
});

async function cacheFirst(req) {
    const hit = await caches.match(req);
    if (hit) return hit;

    const res = await fetch(req);
    if (res && res.ok) {
        const cache = await caches.open(CACHE);
        cache.put(req, res.clone()).catch(() => {});
    }
    return res;
}

async function networkFirst(req) {
    try {
        let res = null;

        // 导航请求的 mode 是 navigate，不能拿去构造新的 Request（会抛 TypeError），
        // 所以先试带 no-cache 的版本，失败就退回原请求。
        try {
            res = await fetch(new Request(req, { cache: 'no-cache' }));
        } catch {
            res = await fetch(req);
        }

        if (res && res.ok) {
            const cache = await caches.open(CACHE);
            cache.put(req, res.clone()).catch(() => {});
        }
        return res;
    } catch {
        const hit = await caches.match(req);
        return hit || Response.error();
    }
}
