// DOM-stubbed smoke test for anibg — no browser needed.
// Loads js/themes.js + js/ui.js + js/main_2d.js in a Node VM and runs
// animation frames for every theme against a stub canvas context, catching
// runtime errors. Run from the repo root:
//
//   node tests/smoke_test.js
//
// See AGENTS.md ("Visual Verification" / smoke testing).
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');

// --- Minimal stub canvas context (records nothing, tolerates any call) ---
function makeGrad() { return { addColorStop() {} }; }

const ctx = new Proxy({}, {
    get(t, prop) {
        if (prop === 'createRadialGradient' || prop === 'createLinearGradient') return () => makeGrad();
        if (prop === 'measureText') return () => ({ width: 5 });
        if (prop === 'canvas') return { width: 1280, height: 720 };
        if (prop in t) return t[prop];
        return () => {};
    },
    set(t, prop, v) { t[prop] = v; return true; }
});

function makeEl(id) {
    return {
        id,
        value: '',
        textContent: '',
        style: {},
        dataset: {},
        options: [{ value: 'particles' }],
        selectedIndex: 0,
        min: 0, max: 200,
        addEventListener() {},
        dispatchEvent() {},
        focus() {},
    };
}

const els = {};
function getEl(id) {
    if (!els[id]) els[id] = makeEl(id);
    return els[id];
}

const canvas = makeEl('bgCanvas');
canvas.width = 1280;
canvas.height = 720;
canvas.getContext = () => ctx;
els['bgCanvas'] = canvas;

const windowStub = {
    innerWidth: 1280,
    innerHeight: 720,
    addEventListener() {},
    location: { search: '' },
    history: { replaceState() {} },
    requestAnimationFrame() { return 0; }, // synchronous frames: animate() draws once per call
    performance: { now: () => Date.now() },
};

const sandbox = {
    console,
    window: windowStub,
    document: {
        getElementById: getEl,
        body: { dataset: {}, addEventListener() {} },
        createElement: () => makeEl('created'),
    },
    requestAnimationFrame: windowStub.requestAnimationFrame,
    performance: windowStub.performance,
    Math, Date, JSON, parseInt, parseFloat, isNaN, Set, Map, URLSearchParams,
    navigator: { clipboard: { writeText: () => Promise.resolve() } },
};

vm.createContext(sandbox);

const src = ['js/themes.js', 'js/ui.js', 'js/main_2d.js']
    .map(f => fs.readFileSync(path.join(root, f), 'utf8'))
    .join('\n') + `
globalThis.__THEMES = THEMES;
globalThis.__appState = appState;
globalThis.__init = init;
globalThis.__animate = animate;
globalThis.__particles = () => particles;
`;

vm.runInContext(src, sandbox, { filename: 'app.js' });

const THEMES = sandbox.__THEMES;
if (!THEMES) throw new Error('THEMES not defined — app bootstrap failed');

const keys = Object.keys(THEMES);
console.log(`Registered themes: ${keys.join(', ')}`);

let failures = 0;
for (const key of keys) {
    try {
        sandbox.__appState.theme = key;
        sandbox.__init();

        // Force fireworks through the explosion/launch paths for branch coverage
        if (key === 'fireworks') {
            const shells = ['peony', 'ring', 'willow', 'crackle', 'double'];
            sandbox.__particles().forEach((pp, i) => {
                pp.fw = {
                    stage: i % 2 === 0 ? 'exploding' : 'ascending',
                    shellType: shells[i % shells.length],
                    timer: 0,
                    fragments: i % 2 === 0
                        ? [{ x: i, y: i, vx: 0.5, vy: 0.5, life: 0.8, color: '#ffffff', size: 1, gravity: 0.01, drag: 0.98, fade: 0.01, phase: 0, sway: 0 }]
                        : []
                };
                if (pp.fw.stage === 'ascending') { pp.x = i; pp.y = 20; pp.vy = -5; pp.vx = 0; pp.targetY = 5; }
            });
        }

        for (let f = 0; f < 5; f++) sandbox.__animate();
        // guard against NaN coordinates poisoning particles (e.g. unset fields)
        for (const p of sandbox.__particles()) {
            for (const v of [p.x, p.y, p.z, p.vx, p.vy]) {
                if (typeof v !== 'number' || !isFinite(v)) throw new Error(`non-finite value ${v}`);
            }
        }
        console.log(`  OK  ${key}`);
    } catch (e) {
        failures++;
        console.error(`  FAIL ${key}: ${e.message}`);
    }
}

// Force a bird through the flappy obstacle crash -> respawn cycle
try {
    sandbox.__appState.theme = 'birds';
    sandbox.__init();
    const b = sandbox.__particles()[0];
    b.x = 60; b.y = 50; b.size = 2;
    b.fly = { mode: 'hover', baseY: 50, grace: 0, crashT: 0, vy: 0, rot: 0, spin: 0.1, burst: [] };
    sandbox.__THEMES['birds'].obstacles = [{ x: 40, gapT: 200, gapB: 1e9 }]; // top pipe covers the bird
    let sawCrash = false, respawned = false;
    for (let f = 0; f < 400 && !respawned; f++) {
        sandbox.__animate();
        if (b.fly.mode === 'crash') sawCrash = true;
        if (sawCrash && b.fly.mode === 'hover' && b.fly.crashT > 70 && b.fly.burst.length === 0) respawned = true;
    }
    if (!sawCrash) throw new Error('bird never crashed into the pipe');
    if (!respawned) throw new Error('bird never respawned');
    for (const v of [b.x, b.y]) if (typeof v !== 'number' || !isFinite(v)) throw new Error(`non-finite bird ${v}`);
    console.log('  OK  birds crash/respawn cycle');
} catch (e) {
    failures++;
    console.error(`  FAIL birds crash/respawn: ${e.message}`);
}

// A "smart" bird should glide its cruising altitude toward the next gap
try {
    sandbox.__appState.theme = 'birds';
    sandbox.__init();
    const b = sandbox.__particles()[0];
    sandbox.__THEMES['birds'].obstacles = [{ x: 400, gapT: 100, gapB: 300 }]; // gap center 200
    b.x = 100; b.size = 2;
    b.fly = { mode: 'hover', baseY: 500, grace: 0, crashT: 0, vy: 0, rot: 0, spin: 0, burst: [], smart: true };
    const before = b.fly.baseY;
    for (let i = 0; i < 60; i++) sandbox.__animate();
    if (!(b.fly.baseY < before)) throw new Error('smart bird did not glide toward the gap');
    console.log('  OK  birds smart-gap seeking');
} catch (e) {
    failures++;
    console.error(`  FAIL birds smart-gap: ${e.message}`);
}

// Exercise the unknown-theme fallback path
try {
    sandbox.__appState.theme = 'nonexistent';
    sandbox.__animate();
    console.log('  OK  unknown-theme fallback');
} catch (e) {
    failures++;
    console.error(`  FAIL unknown-theme fallback: ${e.message}`);
}

// Stress the perspective themes right at the camera (z -> 0). This used to
// produce enormous stroke coordinates; the scale clamp + culling must keep it
// cheap and crash-free.
for (const key of ['tronCity', 'tronCircuit', 'warp', 'tunnel']) {
    try {
        sandbox.__appState.theme = key;
        sandbox.__init();
        sandbox.__particles().forEach(p => { p.z = 0.01; });
        for (let f = 0; f < 3; f++) sandbox.__animate();
        console.log(`  OK  ${key} near-camera stress`);
    } catch (e) {
        failures++;
        console.error(`  FAIL ${key} near-camera: ${e.message}`);
    }
}

console.log(failures === 0 ? '\nALL THEMES PASS' : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
