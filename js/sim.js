/**
 * 模拟手势条：给没有摄像头的机器用。
 *
 * 不另造一套状态，直接写 gestures.js 用的同一组字段
 * （STATE.mode / STATE.focusTarget / STATE.hand.*），
 * 所以渲染、动画、相机跟随的表现和真手势完全一致。
 */
import { STATE } from './config.js';
import { particleSystem } from './particle.js';
import { setStatus } from './ui.js';
import { t, onLangChange } from './i18n.js';

const LABEL = {
    TREE: 'mode.TREE',
    SCATTER: 'mode.SCATTER',
    FOCUS: 'mode.FOCUS',
};

function pickRandomPhoto() {
    const photos = particleSystem.filter((p) => p.type === 'PHOTO');
    return photos.length ? photos[Math.floor(Math.random() * photos.length)].mesh : null;
}

export function initSimBar() {
    const bar = document.getElementById('sim-bar');
    if (!bar) return;

    // 演示模式已经隐藏了全部 UI，这里也保持安静
    if (new URLSearchParams(location.search).get('demo') === '1') {
        bar.hidden = true;
        return;
    }

    const slider = document.getElementById('sim-hand');

    bar.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-sim]');
        if (!btn) return;

        switch (btn.dataset.sim) {
            case 'TREE':
                STATE.mode = 'TREE';
                STATE.focusTarget = null;
                break;
            case 'SCATTER':
                STATE.mode = 'SCATTER';
                STATE.focusTarget = null;
                STATE.hand.detected = true;
                break;
            case 'FOCUS':
                STATE.mode = 'FOCUS';
                STATE.focusTarget = pickRandomPhoto();
                break;
            case 'CENTER':
                if (slider) slider.value = '0';
                STATE.hand.x = 0;
                STATE.hand.y = 0;
                STATE.hand.detected = true;
                setStatus(t('sim.centering'));
                return;
            default:
                return;
        }

        setStatus(t(LABEL[STATE.mode] ?? STATE.mode));
    });

    // 切换语言后，状态条上的旧文案也要跟着换
    onLangChange(() => setStatus(t(LABEL[STATE.mode] ?? STATE.mode)));

    slider?.addEventListener('input', () => {
        // 拖滑块等于「检测到手、手在这个位置」
        STATE.hand.detected = true;
        STATE.hand.x = parseFloat(slider.value);
        STATE.hand.y = 0;

        // 真手势里转视角只在散开状态生效，这里也保持一致
        if (STATE.mode !== 'SCATTER') {
            STATE.mode = 'SCATTER';
            STATE.focusTarget = null;
        }
        const side = STATE.hand.x > 0.05 ? t('sim.right') : STATE.hand.x < -0.05 ? t('sim.left') : t('sim.middle');
        setStatus(t('sim.handAt', { side }));
    });
}
