/**
 * MediaPipe 手势识别。
 *
 * 设计前提：这一整块都是「锦上添花」。没有摄像头、用户拒绝授权、CDN 连不上，
 * 都只会让手势失效，绝不能影响 3D 场景的渲染 —— 旧版本把 `await initMediaPipe()`
 * 放在 init() 里且没有兜底，模型下载一失败就永远停在 loading 界面。
 */
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { CONFIG, STATE } from './config.js';
import { particleSystem } from './particle.js';
import { setStatus, setDebug } from './ui.js';
import { t } from './i18n.js';
import { dlog } from './diag.js';

const WASM_PATH = 'https://registry.npmmirror.com/@mediapipe/tasks-vision/0.10.3/files/wasm';
// 模型优先用包内自带的 vendor/hand_landmarker.task，Google 存储在国内经常连不上
const modelParam = new URLSearchParams(location.search).get('model');
const LOCAL_MODEL = modelParam || new URL('../vendor/hand_landmarker.task', import.meta.url).href;
const REMOTE_MODEL =
    'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const MODE_LABEL = {
    TREE: 'mode.TREE',
    SCATTER: 'mode.SCATTER',
    FOCUS: 'mode.FOCUS',
};

// 无预览模式下状态条更短：已检测到手 · 握拳
const MODE_SHORT = {
    TREE: 'mode.short.TREE',
    SCATTER: 'mode.short.SCATTER',
    FOCUS: 'mode.short.FOCUS',
};

// 连续出错多少帧才提示用户（偶发单帧失败不值得打扰）
const ERROR_LIMIT = 30;

function createLandmarker(vision, modelPath) {
    return HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: modelPath, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numHands: 1,
    });
}

let handLandmarker = null;
let video = null;
let wrapperEl = null;
let lastVideoTime = -1;
let consecutiveErrors = 0;
let loopLogged = false;

/** @returns {Promise<boolean>} 手势是否成功启用 */
export async function initGestures() {
    video = document.getElementById('webcam');
    const wrapper = document.getElementById('webcam-wrapper');
    wrapperEl = wrapper;
    if (wrapper) wrapper.style.display = 'none';

    if (new URLSearchParams(location.search).get('gesture') === 'off') {
        disableWebcamUI('');
        return false;
    }

    // 桌面默认只看状态、不出画面；手机默认保留预览
    const q = new URLSearchParams(location.search).get('preview');
    const showPreview = q === '1' ? true : q === '0' ? false : !!CONFIG.isTouch;
    if (wrapper && !showPreview) wrapper.classList.add('preview-off');

    dlog('gestures init, mediaDevices=' + !!navigator.mediaDevices);

    if (!navigator.mediaDevices?.getUserMedia) {
        disableWebcamUI(t('st.noSupport'));
        return false;
    }

    // 先申请摄像头再谈别的：没授权时 enumerateDevices 可能返回空列表，
    // 拿它当“没摄像头”会直接误判，手势永远起不来。
    let stream;
    try {
        dlog('getUserMedia requesting...');
        stream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
        });
    } catch (err) {
        const denied = !!err && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
        console.warn('[tree] 摄像头不可用', err);
        dlog('getUserMedia failed ' + (err?.name || '') + ' ' + (err?.message || ''));
        disableWebcamUI(denied ? t('st.denied') : t('st.noCamera'));
        return false;
    }

    const track = stream.getVideoTracks()[0];
    const st = track?.getSettings?.() || {};
    dlog('stream ok ' + (st.width || '?') + 'x' + (st.height || '?') + ' label=' + (track?.label || ''));
    video.srcObject = stream;
    if (wrapper) wrapper.style.display = '';
    markHand(false);
    startFrameProbe(stream);
    video.addEventListener('loadeddata', predictWebcam, { once: true });

    // 拿到画面之后再加载模型，没摄像头就不白下 7.8MB
    let vision = null;
    try {
        vision = await FilesetResolver.forVisionTasks(WASM_PATH);
    } catch (err) {
        console.warn('[tree] MediaPipe WASM 加载失败', err);
    }
    if (vision) {
        try {
            dlog('model loading ' + LOCAL_MODEL);
            handLandmarker = await createLandmarker(vision, LOCAL_MODEL);
            dlog('model loaded (local)');
        } catch {
            try { handLandmarker = await createLandmarker(vision, REMOTE_MODEL); } catch { handLandmarker = null; }
        }
    }
    if (!handLandmarker) {
        dlog('model failed');
        stream.getTracks().forEach((track) => track.stop());
        disableWebcamUI(t('st.modelFail'));
        return false;
    }

    setStatus(t('st.cameraOn'));
    return true;
}

/**
 * 有些机器枚举得到摄像头，但画面全黑（虚拟摄像头、被禁用的内置摄像头、贴了遮挡）。
 * 连续几帧亮度接近 0 就认定「没有可用画面」：收起状态条、把模拟条放回来，
 * 但不关闭摄像头——画面一恢复，状态条会自动回来。
 * 想跳过这段探测，加 ?camera=force。
 */
function startFrameProbe(stream) {
    const track = stream.getVideoTracks()[0];
    if (!track) return;
    if (new URLSearchParams(location.search).get('camera') === 'force') return;

    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 24;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const wrapper = wrapperEl;
    const bar = document.getElementById('sim-bar');
    let blank = 0;
    let hidden = false;

    const show = (visible) => {
        hidden = !visible;
        if (wrapper) wrapper.style.display = visible ? '' : 'none';
        if (bar) bar.hidden = visible;
    };

    setInterval(() => {
        if (track.readyState !== 'live') { if (!hidden) show(false); return; }

        let lum = 0;
        if (video.videoWidth) {
            try {
                ctx.drawImage(video, 0, 0, 32, 24);
                const data = ctx.getImageData(0, 0, 32, 24).data;
                let sum = 0;
                for (let i = 0; i < data.length; i += 4) sum += (data[i] + data[i + 1] + data[i + 2]) / 3;
                lum = sum / (data.length / 4);
            } catch { lum = 0; }
        }

        if (lum < 3) blank++; else blank = 0;

        if (blank >= 4 && !hidden) show(false);
        else if (blank === 0 && hidden) show(true);
    }, 2000);
}

function markHand(on) {
    if (!wrapperEl) return;
    wrapperEl.classList.toggle('hand-on', on);
    wrapperEl.classList.toggle('hand-off', !on);
}

function disableWebcamUI(message) {
    // 手势起不来时把界面露出来，否则 clean 模式下用户只看到一棵不会动的树
    if (message) document.body.classList.remove('ui-hidden-all');
    const wrapper = document.getElementById('webcam-wrapper');
    if (wrapper) wrapper.style.display = 'none';
    setStatus(message);
}

function predictWebcam() {
    // rAF 必须排在最前：一旦 detectForVideo 抛错（video 尚未就绪、GPU 上下文
    // 丢失、ROI 异常），循环就再也排不上队，手势会在余下的整个会话里静默失效。
    requestAnimationFrame(predictWebcam);

    if (!handLandmarker || video.currentTime === lastVideoTime) return;
    lastVideoTime = video.currentTime;

    if (!loopLogged) { loopLogged = true; dlog('detect loop running ' + video.videoWidth + 'x' + video.videoHeight); }

    try {
        processGestures(handLandmarker.detectForVideo(video, performance.now()));
    } catch (err) {
        // 偶发一帧失败无所谓，下一帧再来；连续失败才值得提醒
        if (++consecutiveErrors === ERROR_LIMIT) {
            console.warn(`[tree] 手势识别连续 ${ERROR_LIMIT} 帧出错，已降级为鼠标操作`, err);
            setStatus(t('st.gestureError'));
        }
        return;
    }

    consecutiveErrors = 0;
}

/**
 * 用「相对比例」而非绝对像素距离判定手势，
 * 这样手离摄像头远近不同也能稳定识别。
 */
function processGestures(result) {
    if (!result.landmarks?.length) {
        STATE.hand.detected = false;
        markHand(false);
        setStatus(t('st.noHand'));
        setDebug('—');
        return;
    }

    const lm = result.landmarks[0];
    const wrist = lm[0];
    const middleMCP = lm[9];   // 中指指根

    // 以「手腕→中指指根」为基准长度，抵消远近带来的尺度差异。
    // 这道门槛必须在写 STATE.hand 之前：手太小说明人离得很远或识别不稳，
    // 此时的坐标抖得厉害，一旦写进去就会直接甩动 SCATTER 模式下的视角。
    const handSize = Math.hypot(middleMCP.x - wrist.x, middleMCP.y - wrist.y);
    if (handSize < CONFIG.gestures.minHandSize) {
        STATE.hand.detected = false;
        markHand(false);
        return;
    }

    if (!STATE.hand.detected) dlog('hand detected');
    STATE.hand.detected = true;
    markHand(true);

    // 取负号做镜像：预览画面用 CSS scaleX(-1) 翻转过（照镜子的直觉），
    // 而 MediaPipe 给的是未翻转的原始坐标。不翻的话，用户看着预览里手往右移，
    // 树却往反方向转 —— 画面和操作对不上。
    STATE.hand.x = -(middleMCP.x - 0.5) * 2;
    STATE.hand.y = (middleMCP.y - 0.5) * 2;

    const tips = [lm[8], lm[12], lm[16], lm[20]];
    const avgTipDist =
        tips.reduce((sum, t) => sum + Math.hypot(t.x - wrist.x, t.y - wrist.y), 0) / tips.length;

    const extensionRatio = avgTipDist / handSize;
    const pinchRatio = Math.hypot(lm[4].x - lm[8].x, lm[4].y - lm[8].y) / handSize;

    setDebug(
        `size ${handSize.toFixed(3)} · ext ${extensionRatio.toFixed(2)} · pinch ${pinchRatio.toFixed(2)}`
    );

    const g = CONFIG.gestures;

    // 先判握拳：否则大拇指贴近食指时会被误判成「捏合」
    if (extensionRatio < g.fistExtensionRatio) {
        STATE.mode = 'TREE';
        STATE.focusTarget = null;
    } else if (pinchRatio < g.pinchRatio) {
        if (STATE.mode !== 'FOCUS') {
            STATE.mode = 'FOCUS';
            const photos = particleSystem.filter((p) => p.type === 'PHOTO');
            STATE.focusTarget = photos.length
                ? photos[Math.floor(Math.random() * photos.length)].mesh
                : null;
        }
    } else if (extensionRatio > g.openExtensionRatio) {
        STATE.mode = 'SCATTER';
        STATE.focusTarget = null;
    }

    setStatus(t('st.handOn') + ' · ' + t(MODE_SHORT[STATE.mode] ?? STATE.mode));
}
