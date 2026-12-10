/**
 * ?diag=1 诊断面板：把摄像头、模型、识别状态打到屏幕上，可复制 / 导出。
 * 只读，不影响正常渲染。
 */
const enabled = new URLSearchParams(location.search).get('diag') === '1';
const lines = [];
let pre = null;
let panel = null;

export function dlog(msg) {
    const line = `[${new Date().toTimeString().slice(0, 8)}] ${msg}`;
    lines.push(line);
    if (lines.length > 300) lines.shift();
    if (pre) { pre.textContent = lines.join('\n'); panel.scrollTop = panel.scrollHeight; }
    if (enabled) console.info('[diag]', msg);
}

export function initDiag() {
    // 快捷键：Ctrl+Alt+D 随时呼出面板（应用窗口没有地址栏，加不了 ?diag=1）
    window.addEventListener('keydown', (e) => {
        if (e.ctrlKey && e.altKey && e.key.toLowerCase() === 'd') {
            e.preventDefault();
            if (panel) panel.remove(), (panel = null), (pre = null);
            else createPanel();
        }
    });
    if (enabled) createPanel();
}

function createPanel() {

    panel = document.createElement('div');
    panel.id = 'diag-panel';
    panel.innerHTML = '<div class="diag-head"><span>诊断日志</span><span class="diag-btns"></span></div>';
    pre = document.createElement('pre');
    panel.appendChild(pre);

    const btns = panel.querySelector('.diag-btns');
    const copy = document.createElement('button');
    copy.textContent = '复制';
    copy.onclick = async () => {
        try { await navigator.clipboard.writeText(lines.join('\n')); copy.textContent = '已复制'; }
        catch { copy.textContent = '复制失败'; }
        setTimeout(() => { copy.textContent = '复制'; }, 1500);
    };
    const save = document.createElement('button');
    save.textContent = '导出';
    save.onclick = () => {
        const blob = new Blob([lines.join('\n')], { type: 'text/plain' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'xmas-tree-diag.txt';
        a.click();
    };
    const close = document.createElement('button');
    close.textContent = '关闭';
    close.onclick = () => panel.remove();
    btns.append(copy, save, close);

    document.body.appendChild(panel);

    const m = navigator.mediaDevices;
    dlog('UA ' + navigator.userAgent);
    dlog('secureContext ' + window.isSecureContext + ' / origin ' + location.origin);
    dlog('mediaDevices ' + !!m);
    if (navigator.permissions?.query) {
        navigator.permissions.query({ name: 'camera' })
            .then((p) => dlog('camera permission ' + p.state))
            .catch((e) => dlog('permission query failed ' + e.message));
    }
    if (m?.enumerateDevices) {
        m.enumerateDevices()
            .then((list) => dlog('devices ' + list.map((x) => x.kind + ':' + (x.label || '(no label)')).join(' | ')))
            .catch((e) => dlog('enumerate failed ' + e.name + ' ' + e.message));
    }
}
