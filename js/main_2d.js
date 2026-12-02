class Particle {
    constructor() {
        this.reset();
    }

    reset() {
        this.x = Math.random() * window.innerWidth;
        this.y = Math.random() * window.innerHeight;
        this.vx = (Math.random() - 0.5) * 2;
        this.vy = (Math.random() - 0.5) * 2;
        this.size = Math.random() * 3 + 1;
        const roll = Math.random();
        this.isAccent = roll > 0.55;                    // ~45% use an accent
        this.accentSlot = roll > 0.55 ? Math.round(Math.random()) : 0; // 0/1
        this.shapeType = Math.floor(Math.random() * 10);
        this.sides = Math.floor(Math.random() * 5) + 3;
        this.angle = Math.random() * Math.PI * 2;
        this.rotationSpeed = (Math.random() - 0.5) * 0.1;
        this.opacity = Math.random() * 0.5 + 0.2;
        this.z = Math.random() * 1000;
        this.speedMult = Math.random() * 0.5 + 0.5;
        this.life = 1.0;
        this.state = 'ascending';
        this.targetY = Math.random() * (window.innerHeight * 0.5);
        this.fragments = [];
    }

    update(theme, audioBoost, state) {
        this.color = !this.isAccent
            ? state.color
            : (this.accentSlot === 0 ? state.accentColor : state.accentColor2);
        theme.update(this, audioBoost, canvas.width, canvas.height, state.speed);
    }

    draw(ctx, theme, state) {
        ctx.fillStyle = this.color;
        theme.draw(ctx, this, canvas.width, canvas.height);
    }
}

const canvas = document.getElementById('bgCanvas');
const ctx = canvas.getContext('2d');
const appState = new AppState();

// Load from URL if parameters exist
const hasUrlParams = appState.loadFromQueryString();

// Sync DOM to the (possibly updated) state
const syncDOMToState = () => {
    if (document.getElementById('countSlider')) document.getElementById('countSlider').value = appState.count;
    if (document.getElementById('countValue')) document.getElementById('countValue').textContent = appState.count;
    if (document.getElementById('speedSlider')) document.getElementById('speedSlider').value = appState.speed;
    if (document.getElementById('speedValue')) document.getElementById('speedValue').textContent = appState.speed;
    if (document.getElementById('colorPicker')) document.getElementById('colorPicker').value = appState.color;
    if (document.getElementById('accentColorPicker')) document.getElementById('accentColorPicker').value = appState.accentColor;
    if (document.getElementById('accentColor2Picker')) document.getElementById('accentColor2Picker').value = appState.accentColor2;
    if (document.getElementById('bgColorPicker')) document.getElementById('bgColorPicker').value = appState.bgColor;
    if (document.getElementById('themeSelect')) {
        document.getElementById('themeSelect').value = appState.theme || 'particles';
    }
};

syncDOMToState();

// Hide menu by default if we loaded from URL
if (hasUrlParams) {
    const controls = document.getElementById('controls');
    if (controls) controls.style.display = 'none';

    const showMenuBtn = document.getElementById('showMenuBtn');
    if (showMenuBtn) {
        if (appState.hideMenu) {
            showMenuBtn.style.display = 'none';
        } else {
            showMenuBtn.style.display = 'block';
        }
    }
}

// Readiness handshake for automation (see AGENTS.md: Visual Automation)
const markReady = () => {
    document.body.dataset.loaded = 'true';
    document.body.dataset.theme = appState.theme;
};

const ui = new UIHandler(appState, (type) => {
    if (type === 'count' || type === 'theme' || type === 'all') {
        init();
        markReady();
    }
    if (type === 'color' || type === 'accentColor' || type === 'accentColor2' || type === 'colors') {
        // Particle colors are updated in their update loop based on appState
        markReady();
    }
});

let particles = [];
let animationId;

function resize() {
    // Ensure canvas internal resolution matches the window size
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    // Redistribute particles across the newly sized canvas
    if (particles.length > 0) {
        particles.forEach(p => p.reset());
    }
}

window.addEventListener('resize', resize);
resize();

function init() {
    particles = [];
    // the birds theme reads best with a lighter flock
    const count = appState.theme === 'birds'
        ? Math.min(appState.count, 26)
        : appState.count;
    for (let i = 0; i < count; i++) {
        particles.push(new Particle());
    }
}

// Themes that draw "connection lines" between nearby particles.
// Kept in sync with THEMES keys in themes.js (see AGENTS.md). Only the
// "neural network" default theme uses them — other themes (bubbles, matrix,
// shapes, Tron) draw their own structure and should not be wired up.
const CONNECTION_THEMES = new Set([
    'particles', 'default'
]);

function drawConnections() {
    const maxDistance = 150;
    const maxDistanceSq = maxDistance * maxDistance;
    ctx.lineWidth = 1;
    for (let i = 0; i < particles.length; i++) {
        const p1 = particles[i];
        for (let j = i + 1; j < particles.length; j++) {
            const p2 = particles[j];
            const dx = p1.x - p2.x;
            const dy = p1.y - p2.y;
            const distSq = dx * dx + dy * dy;

            if (distSq < maxDistanceSq) {
                const distance = Math.sqrt(distSq);
                const opacity = 1 - (distance / maxDistance);
                ctx.strokeStyle = withAlpha(p1.color, opacity * 0.55);

                ctx.beginPath();
                ctx.moveTo(p1.x, p1.y);
                ctx.lineTo(p2.x, p2.y);
                ctx.stroke();
            }
        }
    }
}

function animate() {
    const audioBoost = 1;

    const now = performance.now();
    if (!window.lastTime) window.lastTime = now;
    const delta = now - window.lastTime;
    window.lastTime = now;
    if (delta > 0) {
        const fps = Math.round(1000 / delta);
        if (Math.random() < 0.1) {
            document.getElementById('fpsCounter').textContent = `FPS: ${fps}`;
        }
    }

    let theme = THEMES[appState.theme];
    if (!theme) {
        console.warn(`[Render] Unknown theme "${appState.theme}" | falling back to "particles"`);
        theme = THEMES['particles'];
    }
    theme.drawBackground(ctx, canvas.width, canvas.height, appState.bgColor);

    if (CONNECTION_THEMES.has(appState.theme)) {
        drawConnections();
    }

    particles.forEach(p => {
        p.update(theme, audioBoost, appState);
        p.draw(ctx, theme, appState);
    });

    animationId = requestAnimationFrame(animate);
}

init();
animate();
markReady();
