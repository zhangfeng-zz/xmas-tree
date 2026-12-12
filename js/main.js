/**
 * 入口：按顺序搭好场景，先跑起渲染循环，再去后台加载手势模型。
 */
import { CONFIG, STATE, applyQuality } from './config.js';
import { initScene, composer, controls, mainGroup, clock, bloomPass, renderer } from './scene.js';
import { createTree, createDust, updateStar } from './tree.js';
import { createSnow, updateSnow } from './snow.js';
import { initPhotos, loadInitialPhotos } from './photos.js';
import { updateParticles } from './particle.js';
import { initGestures } from './gestures.js';
import { initUI, hideLoader, setStatus } from './ui.js';
import { initDemo, isDemoMode, updateDemo } from './demo.js';
import { initSimBar } from './sim.js';
import { initI18n, t } from './i18n.js';
import { initDiag, dlog } from './diag.js';
import { particleSystem } from './particle.js';

function boot() {
    initI18n();
    initDiag();
    const tier = applyQuality();
    console.info(
        `[tree] 画质档位：${tier}（装饰物 ${CONFIG.particles.count} / 金尘 ${CONFIG.particles.dustCount} / 雪花 ${CONFIG.particles.snowCount}）` +
        ' · 可用 ?quality=high|medium|low 强制指定'
    );

    dlog('quality ' + tier + ' particles ' + CONFIG.particles.count);

    // 要在 initUI 之前确定，否则首次引导会盖在演示画面上
    initDemo(pickRandomPhoto);

    initScene();
    createTree();
    createDust();
    createSnow();
    initPhotos();
    initUI();
    initSimBar();

    // 关键：先让画面动起来再做别的。
    // 旧版本要 await 完 MediaPipe 才调 animate()，模型下载失败就是一片永久黑屏。
    animate();
    hideLoader();

    loadInitialPhotos();
    registerServiceWorker();

    if (isDemoMode()) return;

    setStatus(t('st.loading'));
    initGestures().then((ok) => {
        if (ok) {
            // 摄像头能用了就把模拟条收起来，手机上少占一块屏幕
            const bar = document.getElementById('sim-bar');
            if (bar) bar.hidden = true;
            return;
        }
        console.info('[tree]', t('st.unavailable'));
    });
}

/**
 * 注册 Service Worker：把模型和静态资源缓存下来，第二次打开不再走网络。
 * 只在 https 下注册 —— file:// 和局域网 http 都不允许，APK 那边由原生壳处理。
 */
function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    // 用 isSecureContext 而不是判断 https：localhost 调试和 APK 里的
    // https://appassets.androidplatform.net 都是安全上下文，但前者不是 https
    if (!window.isSecureContext) return;

    navigator.serviceWorker.register('./sw.js').catch((err) => {
        console.info('[tree] Service Worker 未注册', err?.message || err);
    });
}

/** 随机挑一张照片作为 FOCUS 目标。 */
function pickRandomPhoto() {
    const photos = particleSystem.filter((p) => p.type === 'PHOTO');
    return photos.length ? photos[Math.floor(Math.random() * photos.length)].mesh : null;
}

function animate() {
    requestAnimationFrame(animate);

    const dt = Math.min(clock.getDelta(), 0.1); // 切回标签页时 dt 会很大，钳一下防止粒子瞬移

    updateDemo(dt, pickRandomPhoto);
    updateRotation(dt);

    // 必须在 updateParticles 之前刷新：FOCUS 模式要把世界坐标换算回 mainGroup
    // 的局部坐标，而 matrixWorld 默认要等到 render() 才更新 —— 那样用的就是上一帧
    // 的朝向，被选中的照片在树旋转时会跟着飘而不是钉在镜头前。
    mainGroup.updateMatrixWorld(true);

    updateParticles(dt, STATE.mode, STATE.focusTarget);
    updateSnow(dt);
    updateStar();

    // FOCUS 时把泛光压下去，否则照片会被 bloom 冲成一片白
    if (bloomPass && renderer) {
        // FOCUS 时压曝光、抬阈值：照片是实物图，被 bloom 一冲就只剩白块
        const focusing = STATE.mode === 'FOCUS';
        bloomPass.strength = focusing ? 0.18 : 0.5;
        bloomPass.threshold = focusing ? 0.9 : 0.65;
        renderer.toneMappingExposure = focusing ? 1.05 : 2.2;
    }

    controls.update();
    composer.render();
}

/** 手势散开时由手的位置驱动旋转，否则缓慢自转。 */
function updateRotation(dt) {
    if (STATE.mode === 'SCATTER' && STATE.hand.detected) {
        const targetY = STATE.hand.x * Math.PI * 0.9;
        const targetX = STATE.hand.y * Math.PI * 0.25;
        STATE.rotation.y += (targetY - STATE.rotation.y) * 3.0 * dt;
        STATE.rotation.x += (targetX - STATE.rotation.x) * 3.0 * dt;
    } else if (!STATE.userControllingCamera) {
        const spin = STATE.mode === 'TREE' ? 0.3 : 0.1;
        STATE.rotation.y += spin * dt;
        if (STATE.mode === 'TREE') {
            STATE.rotation.x += (0 - STATE.rotation.x) * 2.0 * dt;
        }
    }

    mainGroup.rotation.y = STATE.rotation.y;
    mainGroup.rotation.x = STATE.rotation.x;
}

boot();
