/**
 * 中英文切换。
 *
 * HTML 里用 data-i18n（纯文本）/ data-i18n-html（含 <kbd> 等标签）标出可替换文案，
 * JS 里用 t('key') 取当前语言；语言选择存在 localStorage，也可以用 ?lang=en 强制指定。
 */

const DICT = {
    zh: {
        'ui.selectFolder': '选择文件夹',
        'ui.selectFiles': '选择图片',
        'ui.saveImage': '保存图片',
        'ui.controls': '操作说明',
        'ui.hide': '隐藏界面',
        'ui.fullscreen': '全屏',
        'ui.exitFullscreen': '退出全屏',
        'ui.show': '显示界面',
        'ui.hint': '拖拽旋转 · 滚轮缩放<br>H 隐藏界面 · T 聚成树 · S 散开 · D 调试',
        'ob.title': '用手势控制这棵树',
        'ob.fist': '握拳',
        'ob.fistDesc': '粒子聚合成圣诞树',
        'ob.open': '张开手掌',
        'ob.openDesc': '炸裂成星云，左右移动手掌转动视角',
        'ob.pinch': '捏合手指',
        'ob.pinchDesc': '随机抓一张照片放大到眼前',
        'ob.note': '没有摄像头也能玩：拖拽旋转、滚轮缩放，<kbd>T</kbd> / <kbd>S</kbd> 切换形态。',
        'ob.start': '开始',
        'sim.title': '手势模拟',
        'sim.tree': '✊ 聚成树',
        'sim.scatter': '🖐 炸成星云',
        'sim.focus': '🤏 抓张照片',
        'sim.center': '复位',
        'sim.hand': '手的位置',
        'sim.centering': '🖐 星云 · 视角回正中',
        'sim.handAt': '🖐 星云 · 手在{side}',
        'sim.right': '右边',
        'sim.left': '左边',
        'sim.middle': '正中',
        'mode.TREE': '✊ 握拳 · 聚成树',
        'mode.SCATTER': '🖐 张开 · 星云',
        'mode.FOCUS': '🤏 捏合 · 看照片',
        'st.cameraOn': '摄像头已开启，伸手试试',
        'st.denied': '摄像头权限被拒绝 · 用下方按钮模拟',
        'st.noSupport': '此浏览器不支持摄像头 · 用下方按钮模拟手势',
        'st.noCamera': '未检测到摄像头 · 用下方按钮模拟手势',
        'st.modelFail': '手势模型加载失败 · 鼠标仍可操作',
        'st.gestureError': '手势识别异常 · 鼠标仍可操作',
        'st.noHand': '未检测到手',
        'st.noSignal': '摄像头没有画面 · 用下方按钮模拟手势',
        'st.handOn': '已检测到手',
        'mode.short.TREE': '握拳',
        'mode.short.SCATTER': '张开',
        'mode.short.FOCUS': '捏合',
        'st.loading': '正在加载手势模型…',
        'st.modelDl': '正在下载手势模型 {pct}%',
        'st.modelDlBytes': '正在下载手势模型 {mb} MB',
        'st.modelParse': '正在初始化手势识别…',
        'st.unavailable': '手势不可用，可以用鼠标拖拽旋转、滚轮缩放',
    },
    en: {
        'ui.selectFolder': 'Select Folder',
        'ui.selectFiles': 'Select Files',
        'ui.saveImage': 'Save Image',
        'ui.controls': 'Controls',
        'ui.hide': 'Hide UI',
        'ui.fullscreen': 'Fullscreen',
        'ui.exitFullscreen': 'Exit fullscreen',
        'ui.show': 'Show UI',
        'ui.hint': 'Drag to rotate · Scroll to zoom<br>H hide UI · T tree · S scatter · D debug',
        'ob.title': 'Control this tree with gestures',
        'ob.fist': 'Fist',
        'ob.fistDesc': 'Particles gather into the tree',
        'ob.open': 'Open palm',
        'ob.openDesc': 'Burst into a nebula; move your palm to orbit',
        'ob.pinch': 'Pinch',
        'ob.pinchDesc': 'Pull a random photo up close',
        'ob.note': 'No camera? Drag to rotate, scroll to zoom, <kbd>T</kbd> / <kbd>S</kbd> to switch.',
        'ob.start': 'Start',
        'sim.title': 'Gesture sim',
        'sim.tree': '✊ Tree',
        'sim.scatter': '🖐 Nebula',
        'sim.focus': '🤏 Photo',
        'sim.center': 'Reset',
        'sim.hand': 'Hand',
        'sim.centering': '🖐 Nebula · centering view',
        'sim.handAt': '🖐 Nebula · hand {side}',
        'sim.right': 'right',
        'sim.left': 'left',
        'sim.middle': 'center',
        'mode.TREE': '✊ Fist · Tree',
        'mode.SCATTER': '🖐 Open · Nebula',
        'mode.FOCUS': '🤏 Pinch · Photo',
        'st.cameraOn': 'Camera on — try a gesture',
        'st.denied': 'Camera permission denied · use the buttons below',
        'st.noSupport': 'Camera not supported · use the buttons below',
        'st.noCamera': 'No camera detected · use the buttons below',
        'st.modelFail': 'Gesture model failed · mouse still works',
        'st.gestureError': 'Tracking error · mouse still works',
        'st.noHand': 'No hand detected',
        'st.noSignal': 'No camera picture · use the buttons below',
        'st.handOn': 'Hand detected',
        'mode.short.TREE': 'Fist',
        'mode.short.SCATTER': 'Open',
        'mode.short.FOCUS': 'Pinch',
        'st.loading': 'Loading gesture model…',
        'st.modelDl': 'Gesture model {pct}%',
        'st.modelDlBytes': 'Gesture model {mb} MB',
        'st.modelParse': 'Starting gesture tracking…',
        'st.unavailable': 'Gestures unavailable — drag to rotate, scroll to zoom',
    },
};

let lang = 'zh';
const listeners = [];

export function getLang() {
    return lang;
}

export function t(key, params) {
    const dict = DICT[lang] || DICT.zh;
    const s = dict[key] ?? DICT.zh[key] ?? key;
    if (!params) return s;
    return s.replace(/\{(\w+)\}/g, (_, k) => (params[k] ?? ''));
}

export function applyI18n(root = document) {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    root.querySelectorAll('[data-i18n]').forEach((el) => {
        el.textContent = t(el.dataset.i18n);
    });
    root.querySelectorAll('[data-i18n-html]').forEach((el) => {
        el.innerHTML = t(el.dataset.i18nHtml);
    });
    const btn = document.getElementById('lang-btn');
    if (btn) btn.textContent = lang === 'zh' ? 'EN' : '中文';
}

export function setLang(next) {
    lang = next === 'en' ? 'en' : 'zh';
    try { localStorage.setItem('tree:lang', lang); } catch { /* 隐私模式下存不了，无妨 */ }
    applyI18n();
    listeners.forEach((fn) => fn(lang));
}

export function onLangChange(fn) {
    listeners.push(fn);
}

export function initI18n() {
    let saved = null;
    try { saved = localStorage.getItem('tree:lang'); } catch { /* ignore */ }
    const forced = new URLSearchParams(location.search).get('lang');
    const auto = (navigator.language || '').toLowerCase().startsWith('zh') ? 'zh' : 'en';
    lang = forced === 'en' || forced === 'zh' ? forced : (saved || auto);
    applyI18n();
    document.getElementById('lang-btn')?.addEventListener('click', () => {
        setLang(lang === 'zh' ? 'en' : 'zh');
    });
}
