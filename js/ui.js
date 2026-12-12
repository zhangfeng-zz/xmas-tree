/**
 * 界面：加载遮罩、上传按钮、首次引导、保存图片、快捷键、状态条。
 */
import { STATE, CONFIG } from './config.js';
import { handleImageUpload } from './photos.js';
import { saveImage } from './capture.js';
import { isDemoMode } from './demo.js';
import { t, onLangChange } from './i18n.js';

const SEEN_KEY = 'grand-luxury-tree:onboarded';

let uiHidden = false;
let cleanMode = false;

/**
 * 是否处于全屏。
 *
 * 后半段的内高兜底是给桌面「窗口模式 / kiosk」用的（那种窗口不经过 Fullscreen API，
 * 尺寸就等于屏幕）。手机上这段必须跳过：iOS Safari 地址栏一收起，内高就接近屏幕高，
 * 会被误判成全屏，然后 autoHideInFullscreen() 在启动时把整套界面藏起来。
 */
function isFullscreenNow() {
    if (document.fullscreenElement) return true;
    if (CONFIG.isTouch) return false;
    return window.innerHeight >= screen.height - 1 && window.innerWidth >= screen.width - 1;
}

/** 全屏时自动收起界面；退出全屏不强制恢复，交给用户或 H 键。 */
function autoHideInFullscreen() {
    if (isFullscreenNow() && !uiHidden) toggleUI(true);
}

function initCleanMode() {
    cleanMode = new URLSearchParams(location.search).get('clean') === '1';
    if (!cleanMode) return;
    document.body.classList.add('clean-mode');
    toggleUI(true);

    // 动一下鼠标就把小按钮浮出来，且不再自动隐藏——全屏时它只是恢复入口，不碍事
    const reveal = () => document.body.classList.add('ui-reveal');
    window.addEventListener('pointermove', reveal, { passive: true });
    window.addEventListener('touchstart', reveal, { passive: true });
}

function showExitHint() {
    if (document.querySelector('.exit-hint')) return;
    const el = document.createElement('div');
    el.className = 'exit-hint';
    el.innerHTML = '按 <b>Alt+F4</b> 关闭这个窗口<br>或双击桌面的「退出展示.bat」';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 6000);
}

function syncFsLabel() {
    const btn = document.getElementById('fs-btn');
    if (!btn) return;
    btn.textContent = document.fullscreenElement ? t('ui.exitFullscreen') : t('ui.fullscreen');
}

function toggleFullscreen() {
    if (document.fullscreenElement) {
        document.exitFullscreen?.();
        return;
    }
    // iPhone Safari 没有元素全屏，requestFullscreen 是 undefined。
    // 原写法直接 .catch() 会在 undefined 上抛 TypeError，点了没反应也没提示。
    const el = document.documentElement;
    if (typeof el.requestFullscreen !== 'function') return;
    el.requestFullscreen().catch(() => {});
}

function tryExit() {
    // kiosk 窗口不是脚本打开的，window.close() 多半会被拒绝；
    // 关不掉就把退出的办法贴在屏幕上。
    window.close();
    setTimeout(() => {
        if (!document.hidden) showExitHint();
    }, 300);
}

function renderToggle() {
    const btn = document.getElementById('ui-toggle');
    if (!btn) return;
    btn.textContent = uiHidden ? t('ui.show') : t('ui.hide');
    btn.setAttribute('aria-pressed', String(uiHidden));
}

function toggleUI(force) {
    uiHidden = typeof force === 'boolean' ? force : !uiHidden;
    document.body.classList.toggle('ui-hidden-all', uiHidden);
    renderToggle();
}

let statusEl = null;
let debugEl = null;
let onboardingEl = null;

export function initUI() {
    statusEl = document.getElementById('status-info');
    debugEl = document.getElementById('debug-info');
    onboardingEl = document.getElementById('onboarding');

    document.getElementById('file-input').addEventListener('change', handleImageUpload);
    document.getElementById('folder-input').addEventListener('change', handleImageUpload);
    document.getElementById('save-btn').addEventListener('click', onSave);
    document.getElementById('help-btn').addEventListener('click', () => toggleOnboarding(true));
    document.getElementById('onboarding-close').addEventListener('click', () => toggleOnboarding(false));
    document.getElementById('exit-btn')?.addEventListener('click', tryExit);

    // 没有全屏 API 的浏览器（iPhone Safari）直接把这个按钮拿掉，别留个点了没反应的死按钮
    const fsBtn = document.getElementById('fs-btn');
    if (fsBtn && typeof document.documentElement.requestFullscreen !== 'function') {
        fsBtn.hidden = true;
    }
    fsBtn?.addEventListener('click', toggleFullscreen);
    document.addEventListener('fullscreenchange', () => {
        syncFsLabel();
        autoHideInFullscreen();
    });
    syncFsLabel();
    onLangChange(syncFsLabel);
    document.getElementById('ui-toggle')?.addEventListener('click', (e) => {
        toggleUI();
        e.currentTarget.blur();
    });
    onLangChange(renderToggle);
    renderToggle();
    initCleanMode();
    autoHideInFullscreen();
    let resizeTimer = null;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(autoHideInFullscreen, 600);
    });

    window.addEventListener('keydown', onKeyDown);

    if (!isDemoMode() && !hasSeenOnboarding()) toggleOnboarding(true);
}

/* ---------- 首次引导 ---------- */

function hasSeenOnboarding() {
    // 隐私模式下 localStorage 会直接抛异常，读不到就当没看过，无伤大雅
    try {
        return localStorage.getItem(SEEN_KEY) === '1';
    } catch {
        return false;
    }
}

function toggleOnboarding(show) {
    if (!onboardingEl) return;
    onboardingEl.hidden = !show;

    if (show) return;
    try {
        localStorage.setItem(SEEN_KEY, '1');
    } catch {
        // 存不下就算了，下次再弹一遍也不是什么大问题
    }
}

/* ---------- 保存图片 ---------- */

async function onSave(e) {
    const btn = e.currentTarget;
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Saving…';

    try {
        const ok = await saveImage();
        btn.textContent = ok ? 'Saved' : 'Failed';
    } catch (err) {
        console.error('[tree] 保存图片失败', err);
        btn.textContent = 'Failed';
    }

    setTimeout(() => {
        btn.textContent = label;
        btn.disabled = false;
    }, 1600);
}

/* ---------- 快捷键 ---------- */

function onKeyDown(e) {
    // 在输入框里打字时不触发快捷键
    if (e.target instanceof HTMLInputElement) return;
    // 放过一切组合键：Cmd/Ctrl+S 是「保存网页」，不该把树炸开；
    // Cmd+H 是 macOS 的隐藏窗口，Ctrl+D 是加书签，都不该被我们截胡。
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    // 演示模式接管了形态切换，按键掺和进来只会打架
    if (isDemoMode()) return;

    if (e.key === 'Escape') {
        const ob = document.getElementById('onboarding');
        if (ob && !ob.hidden) { toggleOnboarding(false); return; }
        if (document.fullscreenElement) { document.exitFullscreen(); return; }
        tryExit();
        return;
    }

    switch (e.key.toLowerCase()) {
        case 'h':
            // 隐藏全部 UI，方便截图 / 录屏当壁纸
            document.body.classList.toggle('ui-hidden-all');
            break;
        case 'd':
            // 手势调试数值默认藏起来，需要调阈值时按 D 打开
            document.body.classList.toggle('debug-visible');
            break;
        case 't':
            STATE.mode = 'TREE';
            STATE.focusTarget = null;
            break;
        case 's':
            STATE.mode = 'SCATTER';
            STATE.focusTarget = null;
            break;
    }
}

/* ---------- 状态显示 ---------- */

/** 面向用户的一行提示。 */
export function setStatus(text) {
    if (statusEl) statusEl.textContent = text;
}

/** 手势原始数值，只有按过 D 才可见。 */
export function setDebug(text) {
    if (debugEl) debugEl.textContent = text;
}

export function hideLoader() {
    const loader = document.getElementById('loader');
    if (!loader) return;
    loader.style.opacity = '0';
    setTimeout(() => loader.remove(), 800);
}
