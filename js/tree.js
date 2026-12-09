/**
 * 树身：装饰物（球 / 方块 / 拐杖糖 / 铃铛 / 小星 / 宝石 / 礼物盒 / 花环）、顶端的星星、悬浮金尘。
 *
 * 装饰物和金尘全部走 InstancedMesh：同一种「几何体 + 材质」的组合只提交一次
 * draw call。合起来 3500 个粒子从 3500 次 draw call 降到十几次，
 * 这是中低端设备能跑满帧的关键。
 */
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { mainGroup, camera, clock } from './scene.js';
import { Particle, particleSystem, registerInstancedMesh } from './particle.js';
import { createCaneTexture, createGiftTexture } from './utils.js';

let star = null;
let fairyMaterial = null;

export function createTree() {
    const caneCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.5, 0),
        new THREE.Vector3(0, 0.3, 0),
        new THREE.Vector3(0.1, 0.5, 0),
        new THREE.Vector3(0.3, 0.4, 0),
    ]);

    const geo = {
        sphere: new THREE.SphereGeometry(0.5, 32, 32),
        box: new THREE.BoxGeometry(0.55, 0.55, 0.55),
        cane: new THREE.TubeGeometry(caneCurve, 16, 0.08, 8, false),
        bell: new THREE.LatheGeometry([
            new THREE.Vector2(0.02, 0),
            new THREE.Vector2(0.36, 0.06),
            new THREE.Vector2(0.32, 0.2),
            new THREE.Vector2(0.18, 0.42),
            new THREE.Vector2(0.1, 0.58),
            new THREE.Vector2(0.02, 0.62),
        ], 20),
        star: makeStarGeometry(0.6, 0.28, 0.12),
        wreath: new THREE.TorusGeometry(0.46, 0.13, 10, 28),
        gem: new THREE.IcosahedronGeometry(0.42, 0),
        gift: new THREE.BoxGeometry(0.62, 0.52, 0.62),
    };

    const mat = {
        gold: new THREE.MeshStandardMaterial({
            color: CONFIG.colors.champagneGold,
            metalness: 1.0, roughness: 0.1,
            envMapIntensity: 2.0,
            emissive: 0x443300, emissiveIntensity: 0.3,
        }),
        green: new THREE.MeshStandardMaterial({
            color: CONFIG.colors.deepGreen,
            metalness: 0.2, roughness: 0.8,
            emissive: 0x002200, emissiveIntensity: 0.2,
        }),
        red: new THREE.MeshPhysicalMaterial({
            color: CONFIG.colors.accentRed,
            metalness: 0.3, roughness: 0.2, clearcoat: 1.0,
            emissive: 0x330000,
        }),
        cane: new THREE.MeshStandardMaterial({ map: createCaneTexture(), roughness: 0.4 }),
        silver: new THREE.MeshStandardMaterial({
            color: 0xb9c2cc,
            metalness: 1.0, roughness: 0.32,
            envMapIntensity: 1.3,
            emissive: 0x11161c, emissiveIntensity: 0.15,
        }),
        blue: new THREE.MeshPhysicalMaterial({
            color: 0x8fb8d0,
            metalness: 0.5, roughness: 0.25, clearcoat: 1.0,
            emissive: 0x06141c, emissiveIntensity: 0.2,
        }),
        gem: new THREE.MeshPhysicalMaterial({
            color: 0xffd27f,
            metalness: 1.0, roughness: 0.02,
            clearcoat: 1.0, clearcoatRoughness: 0.05,
            envMapIntensity: 2.4,
            emissive: 0x553300, emissiveIntensity: 0.35,
        }),
        wreath: new THREE.MeshStandardMaterial({
            color: 0x0b3d18,
            metalness: 0.2, roughness: 0.75,
            emissive: 0x002200, emissiveIntensity: 0.25,
        }),
        gift: new THREE.MeshStandardMaterial({
            map: createGiftTexture(),
            metalness: 0.35, roughness: 0.45,
            emissive: 0x2a0a0a, emissiveIntensity: 0.15,
        }),
    };

    // 每种装饰物的出现权重，加起来是 1。
    // 绿方块压到 0.20 是为了给新装饰腾位置，树身的「密度」由粒子总数保证，不靠某一种撑。
    const kinds = [
        { type: 'BOX',         geo: geo.box,    mat: mat.green,  weight: 0.28 },
        { type: 'GOLD_BOX',    geo: geo.box,    mat: mat.gold,   weight: 0.16 },
        { type: 'GOLD_SPHERE', geo: geo.sphere, mat: mat.gold,   weight: 0.15 },
        { type: 'SILVER',      geo: geo.sphere, mat: mat.silver, weight: 0.02 },
        { type: 'BLUE',        geo: geo.sphere, mat: mat.blue,   weight: 0.02 },
        { type: 'RED',         geo: geo.sphere, mat: mat.red,    weight: 0.05 },
        { type: 'BELL',        geo: geo.bell,   mat: mat.gold,   weight: 0.08 },
        { type: 'STAR_ORN',    geo: geo.star,   mat: mat.gem,    weight: 0.08 },
        { type: 'GEM',         geo: geo.gem,    mat: mat.gem,    weight: 0.06 },
        { type: 'GIFT',        geo: geo.gift,   mat: mat.gift,   weight: 0.05 },
        { type: 'WREATH',      geo: geo.wreath, mat: mat.wreath, weight: 0.03 },
        { type: 'CANE',        geo: geo.cane,   mat: mat.cane,   weight: 0.02 },
    ];

    // InstancedMesh 的容量必须提前确定，所以先掷骰子决定每种各有几个
    const assignments = rollKinds(kinds, CONFIG.particles.count);

    kinds.forEach((kind, k) => {
        const total = assignments[k];
        if (!total) return;

        const instanced = makeInstancedMesh(kind.geo, kind.mat, total);

        for (let i = 0; i < total; i++) {
            const holder = new THREE.Object3D();
            holder.scale.setScalar(0.4 + Math.random() * 0.5);
            holder.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
            particleSystem.push(new Particle(holder, kind.type, false, { mesh: instanced, index: i }));
        }
    });

    createFairylights();
    star = createStar();
    mainGroup.add(star);
}

/**
 * 藏在装饰物之间的暖白灯珠。
 *
 * 用 MeshBasicMaterial + 加法混合，颜色直接顶到 1 以上交给 Bloom 去晕开，
 * 亮度按时间做正弦脉动，整棵树会有「一闪一闪」的呼吸感。
 */
function createFairylights() {
    const count = Math.round(CONFIG.particles.count * 0.07);
    if (!count) return;

    fairyMaterial = new THREE.MeshBasicMaterial({
        color: 0xfff2cc,
        transparent: true,
        opacity: 0.75,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
    });

    const instanced = makeInstancedMesh(new THREE.SphereGeometry(0.09, 8, 8), fairyMaterial, count);

    for (let i = 0; i < count; i++) {
        const holder = new THREE.Object3D();
        holder.scale.setScalar(0.7 + Math.random() * 0.6);
        particleSystem.push(new Particle(holder, 'LIGHT', false, { mesh: instanced, index: i }));
    }
}

/** 按权重把 total 个名额分配给各种装饰物。 */
function rollKinds(kinds, total) {
    const counts = new Array(kinds.length).fill(0);

    for (let i = 0; i < total; i++) {
        let r = Math.random();
        let k = 0;
        while (k < kinds.length - 1 && (r -= kinds[k].weight) >= 0) k++;
        counts[k]++;
    }

    return counts;
}

function makeInstancedMesh(geometry, material, count) {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // 粒子散开后会远超初始包围球，交给 GPU 画就好，不值得每帧重算
    mesh.frustumCulled = false;
    mainGroup.add(mesh);
    return registerInstancedMesh(mesh);
}

/**
 * 让星星始终正对镜头。
 *
 * 星星是一个沿 Z 轴挤出的扁平五角星，而整棵树是持续自转的 —— 每转过 90°
 * 就会看到它的侧面，变成一块没有形状的金片。做成 billboard 之后，
 * 无论树怎么转、用户怎么拖动视角，星星都保持完整的五角形。
 */
export function updateStar() {
    if (!star) return;

    star.lookAt(camera.position);

    // 轻微的明暗呼吸，让树顶不至于死板
    star.material.emissiveIntensity = 1.0 + 0.35 * Math.sin(clock.elapsedTime * 1.6);

    if (fairyMaterial) {
        fairyMaterial.opacity = 0.5 + 0.25 * Math.sin(clock.elapsedTime * 2.4);
    }
}

/** 生成一个扁平五角星的几何体，树顶和树上的小星星共用。 */
function makeStarGeometry(outerRadius, innerRadius, depth) {
    const shape = new THREE.Shape();
    const points = 5;

    for (let i = 0; i < points * 2; i++) {
        const angle = (i * Math.PI) / points + Math.PI / 2;
        const r = i % 2 === 0 ? outerRadius : innerRadius;
        const x = Math.cos(angle) * r;
        const y = Math.sin(angle) * r;
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
    }
    shape.closePath();

    const geometry = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: true,
        bevelThickness: depth * 0.25,
        bevelSize: depth * 0.25,
        bevelSegments: 2,
    });
    geometry.center();
    return geometry;
}

function createStar() {
    const geometry = makeStarGeometry(1.5, 0.7, 0.4);

    const material = new THREE.MeshStandardMaterial({
        color: 0xffdd88,
        emissive: 0xffaa00, emissiveIntensity: 1.0,
        metalness: 1.0, roughness: 0,
    });

    const star = new THREE.Mesh(geometry, material);
    star.position.set(0, CONFIG.particles.treeHeight / 2 + 1.2, 0);
    return star;
}

/** 悬浮的金色尘埃，只在「散开」状态下可见。 */
export function createDust() {
    const count = CONFIG.particles.dustCount;
    if (!count) return;

    const geometry = new THREE.TetrahedronGeometry(0.08, 0);
    const material = new THREE.MeshBasicMaterial({ color: 0xffeebb, transparent: true, opacity: 0.8 });
    const instanced = makeInstancedMesh(geometry, material, count);

    for (let i = 0; i < count; i++) {
        const holder = new THREE.Object3D();
        holder.scale.setScalar(0.5 + Math.random());
        particleSystem.push(new Particle(holder, 'DUST', true, { mesh: instanced, index: i }));
    }
}
