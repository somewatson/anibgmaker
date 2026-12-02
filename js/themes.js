// ============================================================================
// Color helpers
// ============================================================================

function hexToRgb(hex) {
    let h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    const n = parseInt(h, 16);
    if (isNaN(n)) return [255, 255, 255];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// Convert a hex color to rgba() with a given alpha (clamped 0..1).
function withAlpha(hex, alpha) {
    const [r, g, b] = hexToRgb(hex);
    const a = Math.max(0, Math.min(1, alpha));
    return `rgba(${r},${g},${b},${a})`;
}

const fract = (v) => v - Math.floor(v);

// Deterministic pseudo-random in [0,1) from a numeric seed.
const prand = (seed) => fract(Math.sin(seed * 127.1 + 311.7) * 43758.5453);

// High-quality deterministic random from an x/y seed pair.
const prand2 = (x, y) => fract(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453);

// Perspective themes (Tron City/Circuit, Warp, Tunnel) project 3D particles
// with scale = 1000/z. As z -> 0 the scale explodes, producing enormous
// stroke coordinates that can saturate the canvas. Clamp the projection and
// cull off-screen objects so rendering cost stays bounded.
const MAX_PROJECTION_SCALE = 6;

// ============================================================================
// Base theme (strategy pattern)
// ============================================================================

class Theme {
    update(particle, audioBoost, width, height, speedValue) {
        throw new Error("update() must be implemented");
    }
    draw(ctx, particle, width, height) {
        throw new Error("draw() must be implemented");
    }
    drawBackground(ctx, width, height, bgColor) {
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, width, height);
    }
}

// ============================================================================
// Particles (default)
// ============================================================================

class DefaultTheme extends Theme {
    update(particle, audioBoost, width, height, speedValue) {
        particle.x += particle.vx * audioBoost;
        particle.y += particle.vy * audioBoost;
        if (particle.x < 0 || particle.x > width) particle.vx *= -1;
        if (particle.y < 0 || particle.y > height) particle.vy *= -1;
    }
    draw(ctx, particle, width, height) {
        const r = Math.max(particle.size, 0.75);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = withAlpha(particle.color, 0.35);
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, r * 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = particle.color;
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
    drawBackground(ctx, width, height, bgColor) {
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, width, height);
        // Subtle vignette for depth so additive glows pop
        const grad = ctx.createRadialGradient(
            width / 2, height / 2, Math.min(width, height) * 0.35,
            width / 2, height / 2, Math.max(width, height) * 0.75
        );
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, 'rgba(0,0,0,0.35)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
    }
}

// ============================================================================
// Fireworks
// ============================================================================

class FireworksTheme extends Theme {
    // Continuous, staggered fireworks show. Every particle cycles through
    //  waiting (invisible countdown) -> ascending -> exploding -> waiting,
    // so a handful of shells are always in the air at any moment instead of
    // one big simultaneous spray. Fragments float and twinkle out in the sky —
    // they do not rain to the bottom of the screen.
    update(particle, audioBoost, width, height, speedValue) {
        const boost = 1 + (audioBoost - 1) * 5;
        const speed = Math.max(speedValue, 0.1) * boost;

        if (!particle.fw) {
            particle.fw = {
                stage: 'waiting',
                timer: Math.random() * 180 + 30,
                shellType: 'peony',
                fragments: []
            };
        }
        const fw = particle.fw;

        if (fw.stage === 'waiting') {
            if (--fw.timer <= 0) {
                // launch a fresh rocket; aim anywhere in the upper ~half of the
                // screen so the show fills the sky
                particle.x = Math.random() * width;
                particle.y = height + 8;
                particle.vx = (Math.random() - 0.5) * 1.5;
                particle.vy = -(Math.random() * 5 + 8);
                particle.targetY = height * 0.02 + Math.random() * height * 0.45;
                fw.shellType = (['peony', 'ring', 'willow', 'crackle', 'double'])[Math.floor(Math.random() * 5)];
                fw.stage = 'ascending';
            }
        } else if (fw.stage === 'ascending') {
            particle.x += particle.vx * speed;
            particle.y += particle.vy * speed;
            particle.vy += 0.08 * speed; // rocket arcs and slows as it climbs
            if (particle.y <= particle.targetY || particle.vy >= 0) {
                this.explode(particle, width, height);
            }
        } else { // exploding
            const frags = fw.fragments;
            for (let i = frags.length - 1; i >= 0; i--) {
                const f = frags[i];
                f.x += f.vx;
                f.y += f.vy;
                f.vy += f.gravity;
                f.vx *= f.drag;
                f.vy *= f.drag;
                f.phase += 0.2;
                f.x += Math.sin(f.phase) * f.sway;
                f.life -= f.fade;
                if (f.life <= 0) frags.splice(i, 1);
            }
            if (frags.length === 0) {
                // recycle into the next invisible countdown
                particle.reset();
                particle.fw = { stage: 'waiting', timer: Math.random() * 200 + 30, shellType: 'peony', fragments: [] };
            }
        }
    }

    explode(particle, width, height) {
        const fw = particle.fw;
        fw.stage = 'exploding';
        const cx = particle.x, cy = particle.y;
        const base = particle.color;
        const type = fw.shellType;
        const count = type === 'willow' ? 55 : type === 'crackle' ? 26 : 32 + Math.floor(Math.random() * 26);
        // scale burst radius with the viewport so shows fill large screens too
        const spread = Math.max(0.75, Math.min(1.5, Math.min(width || 900, height || 600) / 800));
        fw.fragments = [];

        const make = (ox, oy) => {
            for (let i = 0; i < count; i++) {
                const angle = Math.random() * Math.PI * 2;
                const speed = (2 + Math.random() * 4) * spread;
                const f = {
                    x: cx + ox, y: cy + oy,
                    vx: Math.cos(angle) * speed,
                    vy: Math.sin(angle) * speed,
                    life: 1,
                    phase: Math.random() * Math.PI * 2,
                    sway: 0,
                    color: Math.random() < 0.28 ? '#ffffff' : base,
                };

                if (type === 'ring') {
                    const rSpeed = (3.2 + Math.random() * 0.8) * spread;
                    f.vx = Math.cos(angle) * rSpeed;
                    f.vy = Math.sin(angle) * rSpeed;
                    f.drag = 0.985; f.gravity = 0.006; f.fade = 0.012; f.size = 1.6;
                } else if (type === 'willow') {
                    // long golden trailing sparks that drift and twinkle out
                    f.drag = 0.99; f.gravity = 0.012; f.fade = 0.005; f.size = 1.1; f.sway = 0.05;
                    f.color = Math.random() < 0.5 ? '#ffd27f' : '#ffe9b8';
                } else if (type === 'crackle') {
                    // dense starburst that pops out fast
                    f.drag = 0.92; f.gravity = 0.03; f.fade = 0.028; f.size = 0.9;
                    f.color = Math.random() < 0.5 ? '#ffffff' : base;
                } else { // peony: even sphere with gentle fall
                    f.drag = 0.98; f.gravity = 0.014; f.fade = 0.014; f.size = 1.3;
                }
                fw.fragments.push(f);
            }
        };

        make(0, 0);
        if (type === 'double') {
            make(-14, -18);
            make(14, 10);
        }
    }
    draw(ctx, particle, width, height) {
        const fw = particle.fw;
        if (!fw) return;

        if (fw.stage === 'ascending') {
            // glowing rocket with a fading trail
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            ctx.strokeStyle = withAlpha(particle.color, 0.5);
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(particle.x - particle.vx * 6, particle.y - particle.vy * 6);
            ctx.lineTo(particle.x, particle.y);
            ctx.stroke();
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(particle.x, particle.y, 2.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        } else if (fw.stage === 'exploding') {
            // Additive blending for a real "blooming" explosion
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            const flicker = Date.now() * 0.05;
            for (const f of fw.fragments) {
                const a = Math.max(0, Math.min(1, f.life));
                const tw = 0.7 + 0.3 * Math.sin(flicker + f.phase * 2);
                const r = Math.max(0.4, f.size * f.life);

                ctx.globalAlpha = a * tw * 0.55;
                ctx.lineWidth = r * 0.6;
                ctx.strokeStyle = f.color;
                ctx.beginPath();
                ctx.moveTo(f.x - f.vx * 3, f.y - f.vy * 3);
                ctx.lineTo(f.x, f.y);
                ctx.stroke();

                ctx.globalAlpha = a * tw;
                ctx.fillStyle = f.color;
                ctx.beginPath();
                ctx.arc(f.x, f.y, r, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
            ctx.globalAlpha = 1;
        }
        // 'waiting' stage renders nothing (invisible countdown)
    }
    drawBackground(ctx, width, height, bgColor) {
        const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
        skyGrad.addColorStop(0, '#020208');
        skyGrad.addColorStop(0.6, '#050515');
        skyGrad.addColorStop(1, '#0a0a1e');
        ctx.fillStyle = skyGrad;
        ctx.fillRect(0, 0, width, height);

        // Deterministic twinkling starfield
        const count = Math.min(300, Math.floor((width * height) / 30000));
        const t = Date.now() * 0.001;
        for (let i = 0; i < count; i++) {
            const x = prand(i * 1.7 + 12.3) * width;
            const y = prand(i * 3.1 + 99.1) * height;
            const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.5 + i * 1.7));
            ctx.fillStyle = `rgba(255, 255, 255, ${tw * 0.8})`;
            ctx.fillRect(x, y, 1.5, 1.5);
        }
    }
}

// ============================================================================
// Tron City
// ============================================================================

class TronCityTheme extends Theme {
    update(particle, audioBoost, width, height, speedValue) {
        particle.z -= speedValue * 5 * audioBoost;
        if (particle.z <= 0) {
            particle.z = 1000;
            particle.x = (Math.random() - 0.5) * width * 2;
            particle.y = (Math.random() - 0.5) * height * 2;
        }
    }
    draw(ctx, particle, width, height) {
        const scale = Math.min(1000 / Math.max(particle.z, 1), MAX_PROJECTION_SCALE);
        const x = particle.x * scale + width / 2;
        const y = particle.y * scale + height / 2;
        const w = particle.size * 15 * scale;
        const h = particle.size * 100 * scale;

        // Cull off-screen buildings (incl. huge-scale geometry near the camera)
        if (x < -w || x > width + w || y < -w || y > height + h) return;

        const depthFactor = 1 - (particle.z / 1000);
        const color = particle.color;
        // stable per-building traits (3D position never changes, so traits are fixed)
        const traits = prand2(particle.x * 913.7, particle.y * 517.3);
        const hasSpire = traits > 0.62;
        const hasTurret = traits > 0.3 && traits <= 0.62;
        const glow = Math.min(20 * scale * depthFactor, 40);

        // neon reflection bleeding onto the grid beneath the building
        if (depthFactor > 0.15) {
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            const refl = ctx.createLinearGradient(0, y, 0, y + h * 0.18);
            refl.addColorStop(0, withAlpha(color, 0.28 * depthFactor));
            refl.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = refl;
            ctx.fillRect(x - w, y, w * 2, h * 0.18);
            ctx.restore();
        }

        // body: dark glass slab with a faint vertical sheen
        const bodyGrad = ctx.createLinearGradient(0, y - h, 0, y);
        bodyGrad.addColorStop(0, '#060608');
        bodyGrad.addColorStop(1, '#0b0b10');
        ctx.fillStyle = bodyGrad;
        ctx.fillRect(x - w / 2, y - h, w, h);

        // neon outline + glowing top cap
        ctx.shadowBlur = glow;
        ctx.shadowColor = color;
        ctx.strokeStyle = color;
        ctx.globalAlpha = 0.3 + (depthFactor * 0.7);
        ctx.lineWidth = 2 * scale;
        ctx.strokeRect(x - w / 2, y - h, w, h);

        ctx.globalAlpha = 1.0;
        ctx.shadowBlur = Math.min(15 * scale * depthFactor, 30);
        ctx.shadowColor = 'white';
        ctx.fillStyle = 'white';
        ctx.fillRect(x - w / 2, y - h, w, 3 * scale);

        // horizontal structural ribs
        ctx.shadowColor = color;
        ctx.strokeStyle = withAlpha(color, 0.22 * depthFactor);
        ctx.lineWidth = Math.max(0.5, scale * 0.5);
        for (let r = 1; r < 5; r++) {
            const ry = y - h * (r / 5);
            ctx.beginPath();
            ctx.moveTo(x - w / 2, ry);
            ctx.lineTo(x + w / 2, ry);
            ctx.stroke();
        }

        // flickering edge power lines
        ctx.fillStyle = color;
        ctx.globalAlpha = prand(particle.z * 1.3) > 0.94 ? 0.25 : 1.0;
        ctx.fillRect(x - w / 2, y - h, 1 * scale, h);
        ctx.fillRect(x + w / 2 - 1 * scale, y - h, 1 * scale, h);

        // lit windows
        if (depthFactor > 0.12) {
            const cols = Math.max(2, Math.min(8, Math.floor(w / 12)));
            const rows = Math.max(3, Math.min(14, Math.floor(h / 22)));
            const ws = w / (cols + 1);
            const hs = h / (rows + 1);
            for (let r = 1; r <= rows; r++) {
                for (let c = 1; c <= cols; c++) {
                    if (prand2(particle.x * 100 + c * 7.13, particle.y * 100 + r * 3.7) < 0.42) continue;
                    const isAccentWindow = prand2(c * 91.7, r * 37.3 + particle.z) > 0.85;
                    ctx.fillStyle = isAccentWindow ? '#ffffff' : withAlpha(color, 0.9);
                    ctx.globalAlpha = 0.35 + depthFactor * 0.5;
                    ctx.fillRect(x - w / 2 + c * ws - 1.5 * scale, y - h + r * hs - 3 * scale, 3 * scale, 6 * scale);
                }
            }
        }

        // rooftop detail: antenna spire w/ blinking beacon, or a low turret
        ctx.globalAlpha = 1;
        ctx.shadowBlur = glow;
        ctx.shadowColor = color;
        if (hasSpire) {
            ctx.strokeStyle = color;
            ctx.lineWidth = Math.max(0.8, 1.2 * scale);
            ctx.beginPath();
            ctx.moveTo(x, y - h);
            ctx.lineTo(x, y - h - h * 0.18);
            ctx.stroke();
            const blink = Math.sin(Date.now() * 0.008 + particle.x) > 0.2;
            ctx.fillStyle = blink ? '#ffffff' : withAlpha('#ff3140', 0.5);
            ctx.beginPath();
            ctx.arc(x, y - h - h * 0.18, 2.4 * scale, 0, Math.PI * 2);
            ctx.fill();
        } else if (hasTurret) {
            ctx.fillStyle = '#0a0a0f';
            ctx.fillRect(x - w * 0.18, y - h - h * 0.05, w * 0.36, h * 0.05);
            ctx.strokeStyle = withAlpha(color, 0.7);
            ctx.lineWidth = Math.max(0.6, scale * 0.8);
            ctx.strokeRect(x - w * 0.18, y - h - h * 0.05, w * 0.36, h * 0.05);
        }

        ctx.globalAlpha = 1.0;
        ctx.shadowBlur = 0;
    }
    drawBackground(ctx, width, height, bgColor) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, width, height);

        // subtle sky gradient behind the skyline
        const sky = ctx.createLinearGradient(0, 0, 0, height / 2);
        sky.addColorStop(0, '#04040c');
        sky.addColorStop(1, '#000000');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, width, height / 2);

        // synthwave sun sitting on the horizon
        const horizon = height * 0.5 + Math.sin(Date.now() * 0.0008) * 6;
        const sunR = Math.min(width, height) * 0.34;
        const sun = ctx.createRadialGradient(width / 2, horizon, 0, width / 2, horizon, sunR);
        sun.addColorStop(0, 'rgba(255, 80, 120, 0.55)');
        sun.addColorStop(0.5, 'rgba(150, 40, 120, 0.3)');
        sun.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = sun;
        ctx.fillRect(width / 2 - sunR, horizon - sunR, sunR * 2, sunR * 2);

        // horizontal scan cuts through the sun (classic retrowave)
        ctx.fillStyle = '#000000';
        for (let i = 0; i < 5; i++) {
            const sy = horizon - sunR * 0.5 + i * sunR * 0.22;
            ctx.fillRect(width / 2 - sunR, sy, sunR * 2, 2 + i);
        }

        // perspective floor grid converging on the horizon
        ctx.strokeStyle = 'rgba(0, 255, 255, 0.18)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let i = -24; i <= 24; i++) {
            ctx.moveTo(width / 2 + i * 100, height);
            ctx.lineTo(width / 2 + i * 18, horizon);
        }
        ctx.stroke();
        for (let i = 0; i < 16; i++) {
            const y = horizon + Math.pow(i / 16, 2.2) * (height - horizon);
            ctx.strokeStyle = `rgba(0, 255, 255, ${0.12 * (1 - i / 16)})`;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(width, y);
            ctx.stroke();
        }

        // glowing horizon line
        ctx.strokeStyle = `rgba(0, 255, 255, ${0.4 + Math.sin(Date.now() * 0.002) * 0.15})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, horizon);
        ctx.lineTo(width, horizon);
        ctx.stroke();
    }
}

// ============================================================================
// Tron Circuit
// ============================================================================

class TronCircuitTheme extends Theme {
    update(particle, audioBoost, width, height, speedValue) {
        particle.z -= speedValue * 5 * audioBoost;
        if (particle.z <= 0) {
            particle.z = 1000;
            particle.x = (Math.random() - 0.5) * width * 2;
            particle.y = (Math.random() - 0.5) * height * 2;
        }
    }
    draw(ctx, particle, width, height) {
        const scale = Math.min(1000 / Math.max(particle.z, 1), MAX_PROJECTION_SCALE);
        const x = particle.x * scale + width / 2;
        const y = particle.y * scale + height / 2;
        const L = 34 * scale;

        // Cull off-screen circuitry before building huge paths
        if (x < -L * 2.5 || x > width + L * 2.5 || y < -L * 2.5 || y > height + L * 2.5) return;

        const depthFactor = 1 - (particle.z / 1000);
        const color = particle.color;
        // deterministic flip so traces don't all bend the same way
        const flip = prand2(particle.x * 31.7, particle.y * 63.1) > 0.5 ? 1 : -1;

        // PCB trace polyline (right, down, right, down, right)
        const pts = [
            [x, y],
            [x + L, y],
            [x + L, y + L * 0.55 * flip],
            [x + L * 1.55, y + L * 0.55 * flip],
            [x + L * 1.55, y + L * 0.95 * flip],
            [x + L * 2.3, y + L * 0.95 * flip]
        ];

        // colored trace with a glowing edge
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.shadowBlur = Math.min(12 * scale * depthFactor, 36);
        ctx.shadowColor = color;
        ctx.strokeStyle = color;
        ctx.lineWidth = 3 * scale;
        ctx.globalAlpha = 0.3 + depthFactor * 0.7;
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.stroke();

        // white inner "filament" line so the trace reads as lit from within
        ctx.shadowBlur = 0;
        ctx.strokeStyle = withAlpha('#ffffff', 0.5 * depthFactor);
        ctx.lineWidth = Math.max(0.7, scale * 0.9);
        ctx.stroke();

        // glowing junction pads
        ctx.fillStyle = '#ffffff';
        pts.forEach(([px, py], i) => {
            const pr = (1.6 + depthFactor * 1.4) * scale * (i === 0 ? 1.25 : 1);
            ctx.beginPath();
            ctx.arc(px, py, pr, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.restore();

        // IC chip soldered onto the first junction, with pins
        const cx = pts[1][0], cy = pts[1][1];
        const chip = 5 * scale;
        ctx.save();
        ctx.fillStyle = '#0a0a10';
        ctx.fillRect(cx - chip, cy - chip, chip * 2, chip * 2);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.4 * scale;
        ctx.strokeRect(cx - chip, cy - chip, chip * 2, chip * 2);
        ctx.fillStyle = withAlpha('#ffffff', 0.85);
        for (let i = 0; i < 3; i++) {
            const py = cy - chip + (i + 0.5) * (chip * 2 / 3);
            ctx.fillRect(cx - chip - 2 * scale, py - scale * 0.6, 2 * scale, 1.2 * scale);
            ctx.fillRect(cx + chip, py - scale * 0.6, 2 * scale, 1.2 * scale);
        }
        ctx.restore();

        // data packet travelling along the trace (~1.5s per traversal)
        const cum = [0];
        for (let i = 1; i < pts.length; i++) {
            cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
        }
        const total = cum[cum.length - 1] || 1;
        const s = (Date.now() * 0.045 * scale * (0.5 + depthFactor)) % total;
        for (let seg = 1; seg < pts.length; seg++) {
            if (s <= cum[seg]) {
                const segLen = cum[seg] - cum[seg - 1] || 1;
                const tF = (s - cum[seg - 1]) / segLen;
                const bx = pts[seg - 1][0] + (pts[seg][0] - pts[seg - 1][0]) * tF;
                const by = pts[seg - 1][1] + (pts[seg][1] - pts[seg - 1][1]) * tF;
                ctx.save();
                ctx.globalCompositeOperation = 'lighter';
                ctx.shadowBlur = 8 * scale;
                ctx.shadowColor = '#ffffff';
                ctx.fillStyle = '#ffffff';
                ctx.beginPath();
                ctx.arc(bx, by, 2.4 * scale, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
                break;
            }
        }
    }
    drawBackground(ctx, width, height, bgColor) {
        ctx.fillStyle = '#05050a';
        ctx.fillRect(0, 0, width, height);

        // faint circuit-pad grid
        ctx.strokeStyle = 'rgba(0, 255, 255, 0.06)';
        ctx.lineWidth = 1;
        const gridSize = 90;
        for (let x = 0; x < width; x += gridSize) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, height);
            ctx.stroke();
        }
        for (let y = 0; y < height; y += gridSize) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(width, y);
            ctx.stroke();
        }

        // soft central glow to lift the board out of pure black
        const v = ctx.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, Math.max(width, height) * 0.7);
        v.addColorStop(0, 'rgba(0, 255, 255, 0.06)');
        v.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = v;
        ctx.fillRect(0, 0, width, height);
    }
}

// ============================================================================
// Tron Arena (Disc Arena)
// ============================================================================

class TronArenaTheme extends Theme {
    // A puck game: glowing discs bounce around the arena, leaving energy
    // trails and firing expanding echo rings — lively instead of static rings.
    update(particle, audioBoost, width, height, speedValue) {
        const spd = Math.max(speedValue, 0.1) * audioBoost;
        particle.x += particle.vx * spd;
        particle.y += particle.vy * spd;

        // bounce off the arena walls
        if (particle.x < 20 || particle.x > width - 20) particle.vx *= -1;
        if (particle.y < 20 || particle.y > height - 20) particle.vy *= -1;
        particle.x = Math.max(20, Math.min(width - 20, particle.x));
        particle.y = Math.max(20, Math.min(height - 20, particle.y));

        // echo ring fired periodically
        if (particle.ringTimer === undefined) particle.ringTimer = Math.random() * 50 + 20;
        if (particle.ringAge === undefined) particle.ringAge = -1;
        if (--particle.ringTimer <= 0) {
            particle.ringTimer = Math.random() * 70 + 40;
            particle.ringAge = 0;
        } else if (particle.ringAge >= 0) {
            particle.ringAge++;
        }
    }
    draw(ctx, particle, width, height) {
        const color = particle.color;
        const t = Date.now() * 0.001;
        const R = particle.size * 12;

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';

        // energy trail behind the moving puck
        ctx.strokeStyle = withAlpha(color, 0.55);
        ctx.lineWidth = R * 0.45;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(particle.x - particle.vx * 7, particle.y - particle.vy * 7);
        ctx.lineTo(particle.x, particle.y);
        ctx.stroke();

        // stationary field ring, gently pulsing
        ctx.strokeStyle = color;
        ctx.globalAlpha = 0.5 + 0.35 * Math.sin(t * 3 + particle.z);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, R, 0, Math.PI * 2);
        ctx.stroke();

        // bright core + halo
        ctx.globalAlpha = 1;
        ctx.fillStyle = withAlpha('#ffffff', 0.4);
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, R * 0.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, R * 0.3, 0, Math.PI * 2);
        ctx.fill();

        // expanding echo ring radiating outward
        if (particle.ringAge !== undefined && particle.ringAge >= 0 && particle.ringAge < 45) {
            const rr = R * 0.6 + particle.ringAge * (Math.max(width, height) * 0.02);
            ctx.globalAlpha = (1 - particle.ringAge / 45) * 0.7;
            ctx.strokeStyle = particle.isAccent ? '#ff9a30' : color;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(particle.x, particle.y, rr, 0, Math.PI * 2);
            ctx.stroke();
        }

        ctx.restore();
        ctx.globalAlpha = 1;
    }
    drawBackground(ctx, width, height, bgColor) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, width, height);

        // Dynamic floor grid
        ctx.strokeStyle = 'rgba(0, 255, 255, 0.1)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let i = -30; i <= 30; i++) {
            ctx.moveTo(width / 2 + i * 50, height);
            ctx.lineTo(width / 2 + i * 10, height / 2);
        }
        ctx.stroke();

        // Pulsing horizon line
        const horizonAlpha = 0.2 + Math.sin(Date.now() * 0.002) * 0.1;
        ctx.strokeStyle = `rgba(0, 255, 255, ${horizonAlpha})`;
        ctx.beginPath();
        ctx.moveTo(0, height / 2);
        ctx.lineTo(width, height / 2);
        ctx.stroke();
    }
}

// ============================================================================
// Warp Speed
// ============================================================================

class WarpTheme extends Theme {
    update(particle, audioBoost, width, height, speedValue) {
        particle.z -= speedValue * 5 * audioBoost;
        if (particle.z <= 0) {
            particle.z = 1000;
            particle.x = (Math.random() - 0.5) * width * 2;
            particle.y = (Math.random() - 0.5) * height * 2;
        }
    }
    draw(ctx, particle, width, height) {
        const scale = Math.min(1000 / Math.max(particle.z, 1), MAX_PROJECTION_SCALE);
        const x = width / 2 + particle.x * scale;
        const y = height / 2 + particle.y * scale;

        // Cull off-screen stars before stroking streaks
        if (x < -width || x > width * 2 || y < -height || y > height * 2) return;

        const depth = 1 - particle.z / 1000;
        const size = Math.max(0.5, particle.size * scale);

        // Streak pointing away from the screen center (speed illusion)
        let dx = x - width / 2;
        let dy = y - height / 2;
        const len = Math.hypot(dx, dy) || 1;
        dx /= len;
        dy /= len;
        const streak = Math.min(size * 6, 30 + depth * 70);

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = withAlpha(particle.color, 0.4 + depth * 0.4);
        ctx.lineWidth = Math.max(1, size * 0.35);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - dx * streak, y - dy * streak);
        ctx.stroke();

        ctx.fillStyle = particle.color;
        ctx.beginPath();
        ctx.arc(x, y, Math.max(1, size * 0.8), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}

// ============================================================================
// Tunnel Vision
// ============================================================================

class TunnelTheme extends Theme {
    update(particle, audioBoost, width, height, speedValue) {
        particle.z -= speedValue * 2 * audioBoost;
        if (particle.z <= 0) particle.z = 1000;
    }
    draw(ctx, particle, width, height) {
        const scale = Math.min(1000 / Math.max(particle.z, 1), MAX_PROJECTION_SCALE);
        const size = 120 * scale;

        // Ring has expanded past the camera — skip before stroking a giant polygon
        if (size > Math.max(width, height)) return;

        const depthFactor = 1 - particle.z / 1000;

        ctx.save();
        ctx.globalAlpha = 0.12 + depthFactor * 0.88;
        ctx.strokeStyle = particle.color;
        ctx.lineWidth = 1 + 3 * depthFactor;
        ctx.fillStyle = withAlpha(particle.color, 0.05 * depthFactor);

        ctx.beginPath();
        for (let i = 0; i < particle.sides; i++) {
            const angle = (i * 2 * Math.PI) / particle.sides;
            const rx = width / 2 + size * Math.cos(angle);
            const ry = height / 2 + size * Math.sin(angle);
            if (i === 0) ctx.moveTo(rx, ry);
            else ctx.lineTo(rx, ry);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
    }
    drawBackground(ctx, width, height, bgColor) {
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, width, height);

        // Pulsing portal glow at the tunnel mouth
        const pulse = 0.5 + 0.5 * Math.sin(Date.now() * 0.003);
        const grad = ctx.createRadialGradient(
            width / 2, height / 2, 0,
            width / 2, height / 2, Math.min(width, height) * 0.55
        );
        grad.addColorStop(0, `rgba(255, 255, 255, ${0.14 + 0.10 * pulse})`);
        grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
    }
}

// ============================================================================
// Matrix (Digital Rain)
// ============================================================================

const MATRIX_CHARS = 'アイウエオカキクケコサシスセソタチツテトナニヌネノ0123456789ABCDEF';

class MatrixTheme extends Theme {
    update(particle, audioBoost, width, height, speedValue) {
        particle.y += speedValue * 2 * audioBoost * particle.speedMult;
        if (particle.y > height) particle.y = -20;
    }
    draw(ctx, particle, width, height) {
        if (!particle.char || Math.random() < 0.02) {
            particle.char = MATRIX_CHARS[Math.floor(Math.random() * MATRIX_CHARS.length)];
        }
        const fontSize = 8 + particle.size * 4;
        ctx.font = `${fontSize}px monospace`;
        ctx.textBaseline = 'top';
        const step = fontSize * 0.9;

        // fading ghost glyphs behind the head so each cell reads as a falling
        // column of rain instead of a single floating character
        for (let i = 3; i >= 1; i--) {
            ctx.fillStyle = withAlpha(particle.color, 0.05 + 0.09 * (3 - i));
            ctx.fillText(particle.char, particle.x, particle.y - step * i);
        }

        // lead glyph: bright white w/ glow ~10% of the time, else colored
        if (Math.random() > 0.9) {
            ctx.fillStyle = '#ffffff';
            ctx.shadowBlur = 8;
            ctx.shadowColor = particle.color;
            ctx.fillText(particle.char, particle.x, particle.y);
            ctx.shadowBlur = 0;
        } else {
            ctx.fillStyle = particle.color;
            ctx.fillText(particle.char, particle.x, particle.y);
        }
    }
    drawBackground(ctx, width, height, bgColor) {
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, width, height);
        const grad = ctx.createLinearGradient(0, 0, 0, height);
        grad.addColorStop(0, 'rgba(0, 180, 90, 0.05)');
        grad.addColorStop(1, 'rgba(0, 40, 20, 0.12)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
    }
}

// ============================================================================
// Bubbles
// ============================================================================

class BubblesTheme extends Theme {
    // Real-bubble physics: bubbles rise steadily with a little sideways swirl.
    update(particle, audioBoost, width, height, speedValue) {
        const time = Date.now() * 0.001;
        particle.y -= speedValue * 0.5 * audioBoost * particle.speedMult;
        particle.x += (Math.sin(time * 1.4 + particle.z * 5) * 0.7 + particle.vx * 0.15) * audioBoost;

        if (particle.y + 60 < 0) {
            particle.y = height + 40;
            particle.x = Math.random() * width;
        }
        if (particle.x < -60) particle.x = width + 60;
        if (particle.x > width + 60) particle.x = -60;
    }
    draw(ctx, particle, width, height) {
        const r = particle.size * 9 * (1 + Math.sin(Date.now() * 0.002 + particle.z) * 0.08);
        const x = particle.x, y = particle.y;

        ctx.save();
        ctx.globalAlpha = Math.max(0.25, particle.opacity);

        // faint transparent body — a bubble is mostly empty space
        ctx.fillStyle = withAlpha(particle.color, 0.07);
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();

        // crisp rim outline
        ctx.strokeStyle = withAlpha(particle.color, 0.6);
        ctx.lineWidth = Math.max(1.2, r * 0.045);
        ctx.beginPath();
        ctx.arc(x, y, r * 0.97, 0, Math.PI * 2);
        ctx.stroke();

        // soap-film bands along the bottom (light refracting through the film)
        ctx.strokeStyle = 'rgba(190, 230, 255, 0.4)';
        ctx.lineWidth = Math.max(1, r * 0.07);
        ctx.beginPath();
        ctx.arc(x, y + r * 0.12, r * 0.88, Math.PI * 0.15, Math.PI * 0.85);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 194, 224, 0.3)';
        ctx.beginPath();
        ctx.arc(x, y + r * 0.12, r * 0.82, Math.PI * 0.2, Math.PI * 0.8);
        ctx.stroke();

        // crescent specular highlight, upper-left
        ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.beginPath();
        ctx.ellipse(x - r * 0.32, y - r * 0.36, r * 0.16, r * 0.09, -0.6, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
    }
}

// ============================================================================
// Orbs — the original "big translucent circles of varied sizes" look
// ============================================================================

class OrbsTheme extends Theme {
    update(particle, audioBoost, width, height, speedValue) {
        const time = Date.now() * 0.001;
        // large translucent orbs drifting slowly, with gentle sine sway
        particle.x += (particle.vx * 0.12 + Math.sin(time * 0.8 + particle.z * 7) * 0.6) * audioBoost;
        particle.y += (particle.vy * 0.12 + Math.sin(time * 0.5 + particle.z * 3.3) * 0.4) * audioBoost;

        if (particle.x < -60) particle.x = width + 60;
        if (particle.x > width + 60) particle.x = -60;
        if (particle.y < -40) particle.y = height + 40;
        if (particle.y > height + 40) particle.y = -40;
    }
    draw(ctx, particle, width, height) {
        // various large sizes, translucent so layers overlap nicely
        const r = particle.size * 11;
        ctx.save();
        ctx.globalAlpha = particle.opacity * 0.8 + 0.2;
        ctx.fillStyle = particle.color;
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, r, 0, Math.PI * 2);
        ctx.fill();

        // faint rim so edges stay visible against similar-colored neighbors
        ctx.strokeStyle = withAlpha('#ffffff', 0.12);
        ctx.globalAlpha = 1;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, r - 1, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
    }
}

// ============================================================================
// Confetti
// ============================================================================

class ConfettiTheme extends Theme {
    update(particle, audioBoost, width, height, speedValue) {
        const time = Date.now() * 0.001;
        const wind = Math.sin(time + particle.x * 0.01) * 1.2;
        particle.x += (particle.vx * 0.5 + wind) * audioBoost;

        const flutter = Math.cos(time * 2 + particle.y * 0.01) * 0.5;
        particle.y += (speedValue * 1.2 + flutter) * audioBoost;

        particle.angle += particle.rotationSpeed * audioBoost * 3;

        if (particle.y > height) {
            particle.y = -20;
            particle.x = Math.random() * width;
        }
    }
    draw(ctx, particle, width, height) {
        ctx.save();
        ctx.translate(particle.x, particle.y);
        ctx.rotate(particle.angle);

        const sizeW = particle.size * 4;
        const sizeH = particle.size * 8;

        // 3D flip
        const flip = Math.sin(Date.now() * 0.01 + particle.z);
        ctx.scale(Math.max(0.15, Math.abs(flip)), 1);

        // Shaded body so confetti reads as a physical piece of paper
        const grad = ctx.createLinearGradient(0, -sizeH / 2, 0, sizeH / 2);
        grad.addColorStop(0, withAlpha(particle.color, 1));
        grad.addColorStop(1, withAlpha(particle.color, 0.5));

        if (particle.shapeType % 2 === 0) {
            ctx.fillStyle = grad;
            ctx.shadowBlur = 5;
            ctx.shadowColor = particle.color;
            ctx.fillRect(-sizeW / 2, -sizeH / 2, sizeW, sizeH);
            ctx.shadowBlur = 0;
            // Top highlight strip
            ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
            ctx.fillRect(-sizeW / 2, -sizeH / 2, sizeW, sizeH * 0.22);
        } else {
            ctx.fillStyle = particle.color;
            ctx.shadowBlur = 5;
            ctx.shadowColor = particle.color;
            ctx.beginPath();
            ctx.arc(0, 0, sizeW / 2, 0, Math.PI * 2);
            ctx.fill();
            ctx.shadowBlur = 0;
        }

        ctx.restore();
    }
}

// ============================================================================
// Snow
// ============================================================================

class SnowTheme extends Theme {
    update(particle, audioBoost, width, height, speedValue) {
        const time = Date.now() * 0.001;
        // "depth": bigger flakes are nearer — fall faster and sway more widely
        const depth = 0.5 + (particle.size - 1) / 3;
        const gust = Math.sin(time * 0.4) * 1.4; // slow, shifting wind

        // smooth sideways sway with a per-flake phase so flakes never move in lockstep
        particle.x += (gust * 0.6 + Math.sin(time * 1.7 + particle.z * 12.7) * 1.6 * depth) * audioBoost;
        particle.y += speedValue * 0.35 * depth * audioBoost;

        if (particle.x < -30) particle.x = width + 30;
        if (particle.x > width + 30) particle.x = -30;
        if (particle.y > height + 30) {
            particle.y = -20;
            particle.x = Math.random() * width; // re-jitter so columns don't align
        }
    }
    draw(ctx, particle, width, height) {
        const r = 0.7 + particle.size * 0.8;
        const depth = 0.5 + (particle.size - 1) / 3;
        const alpha = 0.35 + depth * 0.55;
        const kind = particle.shapeType % 3; // 0 = dot, 1 = crystal, 2 = airy spark

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha;

        if (kind === 1) {
            // six-arm crystal, slowly rotating
            ctx.translate(particle.x, particle.y);
            ctx.rotate(Math.sin(Date.now() * 0.0008 + particle.z) * 0.4);
            ctx.strokeStyle = withAlpha(particle.color, 0.95);
            ctx.lineWidth = 1;
            for (let i = 0; i < 6; i++) {
                const a = (i * Math.PI) / 3;
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.lineTo(Math.cos(a) * r * 2.6, Math.sin(a) * r * 2.6);
                ctx.stroke();
                const bx = Math.cos(a) * r * 1.5;
                const by = Math.sin(a) * r * 1.5;
                ctx.beginPath();
                ctx.moveTo(bx, by);
                ctx.lineTo(bx + Math.cos(a - 0.55) * r * 0.9, by + Math.sin(a - 0.55) * r * 0.9);
                ctx.moveTo(bx, by);
                ctx.lineTo(bx + Math.cos(a + 0.55) * r * 0.9, by + Math.sin(a + 0.55) * r * 0.9);
                ctx.stroke();
            }
        } else {
            // soft halo + bright core
            ctx.fillStyle = withAlpha(particle.color, 0.25);
            ctx.beginPath();
            ctx.arc(particle.x, particle.y, kind === 2 ? r * 1.6 : r * 2.6, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = withAlpha(particle.color, 0.95);
            ctx.beginPath();
            ctx.arc(particle.x, particle.y, r * 0.75, 0, Math.PI * 2);
            ctx.fill();

            if (kind === 2) {
                ctx.fillStyle = '#ffffff';
                ctx.beginPath();
                ctx.arc(particle.x, particle.y, r * 0.3, 0, Math.PI * 2);
                ctx.fill();
            }
        }
        ctx.restore();
        ctx.globalAlpha = 1;
    }
    drawBackground(ctx, width, height, bgColor) {
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, width, height);
        // soft night-blue wash so white flakes read clearly on any dark bg
        const g = ctx.createLinearGradient(0, 0, 0, height);
        g.addColorStop(0, withAlpha('#1a2440', 0.35));
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
    }
}

// ============================================================================
// Tropical Beach
// ============================================================================

class BeachTheme extends Theme {
    // Particles are surf foam/spray that drifts along the shoreline: bubbles
    // get pushed by the water, pop as they land on the sand, then respawn
    // somewhere else along the shore.
    update(particle, audioBoost, width, height, speedValue) {
        const time = Date.now() * 0.001;
        const shoreY = height * 0.58 + Math.sin(time * 0.5) * height * 0.04;

        // initialize per-particle surf offset (respawn sets it explicitly below)
        if (particle.puff === undefined) particle.puff = (Math.random() - 0.5) * 40;

        // drift slowly sideways, with a little per-particle sway
        particle.x += (particle.vx * 0.25 + Math.sin(time * 1.3 + particle.z * 7) * 0.4) * audioBoost;

        // relax toward the shoreline so foam sits in the surf zone
        const targetY = shoreY + Math.sin(particle.x * 0.02 + time) * 12 + particle.puff;
        particle.y += (targetY - particle.y) * 0.04 * audioBoost;

        if (particle.x < -40) particle.x = width + 40;
        if (particle.x > width + 40) particle.x = -40;

        // bubbles pop; respawn somewhere new along the shore
        particle.life -= 0.012 * audioBoost;
        if (particle.life <= 0) {
            particle.reset();
            particle.life = 0.6 + Math.random() * 0.4;
            particle.puff = (Math.random() - 0.5) * 40;
            particle.y = shoreY + particle.puff;
            particle.x = Math.random() * width;
        }
    }
    draw(ctx, particle, width, height) {
        const time = Date.now() * 0.001;
        const twinkle = 0.5 + 0.5 * Math.sin(time * 0.01 + particle.x * 0.04 + particle.z * 9);
        const alpha = Math.max(0, particle.life) * (0.35 + twinkle * 0.5);

        ctx.save();
        ctx.globalAlpha = alpha;
        // soft foam fleck, stretched along the surf line
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(particle.x, particle.y, particle.size * 3.2, particle.size * 1.1, 0, 0, Math.PI * 2);
        ctx.fill();
        // glint
        ctx.fillStyle = withAlpha('#dff6ff', 1);
        ctx.beginPath();
        ctx.arc(particle.x - particle.size, particle.y - particle.size * 0.4, particle.size * 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.globalAlpha = 1;
    }
    drawBackground(ctx, width, height, bgColor) {
        const w = width, h = height;
        const time = Date.now() * 0.001;
        const horizon = h * 0.52 + Math.sin(time * 0.3) * h * 0.015;
        const waterline = horizon + h * 0.16 + Math.sin(time * 0.45) * h * 0.02;

        // --- warm dusk sky ---
        const sky = ctx.createLinearGradient(0, 0, 0, horizon + 10);
        sky.addColorStop(0, '#1b2a5b');
        sky.addColorStop(0.5, '#3f6ea8');
        sky.addColorStop(0.8, '#7fb8d6');
        sky.addColorStop(1, '#ffe3b3');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, horizon + 10);

        // --- low sun sitting on the horizon, with a soft glow ---
        const sunX = w * 0.72;
        const sun = ctx.createRadialGradient(sunX, horizon, 0, sunX, horizon, h * 0.16);
        sun.addColorStop(0, 'rgba(255, 244, 210, 0.95)');
        sun.addColorStop(0.35, 'rgba(255, 204, 120, 0.5)');
        sun.addColorStop(1, 'rgba(255, 204, 120, 0)');
        ctx.fillStyle = sun;
        ctx.fillRect(sunX - h * 0.16, horizon - h * 0.16, h * 0.32, h * 0.32);

        // --- ocean band (horizon -> waterline) ---
        const ocean = ctx.createLinearGradient(0, horizon, 0, waterline);
        ocean.addColorStop(0, '#0d6ea8');
        ocean.addColorStop(1, '#3fa8d8');
        ctx.fillStyle = ocean;
        ctx.fillRect(0, horizon, w, waterline - horizon);

        // --- animated wave crests just below the horizon ---
        ctx.save();
        for (let i = 0; i < 3; i++) {
            const baseY = horizon + i * h * 0.012;
            ctx.strokeStyle = `rgba(255, 255, 255, ${0.30 - i * 0.08})`;
            ctx.lineWidth = 1.5 + i * 0.4;
            ctx.beginPath();
            ctx.moveTo(0, baseY);
            for (let x = 0; x <= w; x += 48) {
                ctx.lineTo(x, baseY + Math.sin(x * 0.01 + time * 0.8 + i * 2) * 6);
            }
            ctx.stroke();
        }

        // --- sand below the waterline ---
        const sand = ctx.createLinearGradient(0, waterline, 0, h);
        sand.addColorStop(0, '#d9b380');
        sand.addColorStop(0.3, '#f0d3a0');
        sand.addColorStop(1, '#e3bd8a');
        ctx.fillStyle = sand;
        ctx.fillRect(0, waterline, w, h - waterline);

        // --- wet-sand band that breathes with the surf ---
        ctx.fillStyle = 'rgba(140, 110, 90, 0.22)';
        ctx.beginPath();
        ctx.moveTo(0, waterline + h * 0.02);
        for (let x = 0; x <= w; x += 48) {
            ctx.lineTo(x, waterline + h * 0.02 + Math.sin(x * 0.012 + time * 0.9) * 6);
        }
        ctx.lineTo(w, waterline + h * 0.14);
        ctx.lineTo(0, waterline + h * 0.14);
        ctx.closePath();
        ctx.fill();

        // --- bright foam edge right on the waterline ---
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, waterline);
        for (let x = 0; x <= w; x += 48) {
            ctx.lineTo(x, waterline + Math.sin(x * 0.012 + time * 0.9) * 6);
        }
        ctx.stroke();
        ctx.restore();
    }
}

// ============================================================================
// Geometric Shapes
// ============================================================================

class ShapesTheme extends Theme {
    update(particle, audioBoost, width, height, speedValue) {
        particle.x += particle.vx * audioBoost;
        particle.y += particle.vy * audioBoost;
        if (particle.x < 0 || particle.x > width) particle.vx *= -1;
        if (particle.y < 0 || particle.y > height) particle.vy *= -1;
        particle.angle += particle.rotationSpeed * audioBoost; // steady spin
    }
    draw(ctx, particle, width, height) {
        const t = Date.now() * 0.001;
        // gentle size pulse so the field feels alive rather than static
        const pulse = 1 + Math.sin(t * 2 + particle.z * 5) * 0.12;
        const side = particle.size * 6 * pulse;
        const color = particle.color;
        const type = particle.shapeType % 10;

        const polyPath = (sides, r) => {
            ctx.beginPath();
            for (let i = 0; i < sides; i++) {
                const a = (i * 2 * Math.PI) / sides - Math.PI / 2;
                const px = r * Math.cos(a), py = r * Math.sin(a);
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            }
            ctx.closePath();
        };

        ctx.save();
        ctx.translate(particle.x, particle.y);
        ctx.rotate(particle.angle);

        ctx.fillStyle = color;
        ctx.shadowBlur = 8;
        ctx.shadowColor = color;
        ctx.strokeStyle = withAlpha('#ffffff', 0.5);
        ctx.lineWidth = 1;
        let glint = false;

        if (type === 0) {
            // regular polygon (triangle->octagon)
            polyPath(particle.sides, side);
            ctx.fill();
            ctx.stroke();
            glint = true;
        } else if (type === 1) {
            // five-point star
            ctx.beginPath();
            for (let i = 0; i < 10; i++) {
                const r = i % 2 === 0 ? side : side * 0.46;
                const a = (i * Math.PI) / 5 - Math.PI / 2;
                const px = r * Math.cos(a), py = r * Math.sin(a);
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            glint = true;
        } else if (type === 2) {
            // 4-point spark / glint
            ctx.beginPath();
            for (let i = 0; i < 8; i++) {
                const r = i % 2 === 0 ? side : side * 0.38;
                const a = (i * Math.PI) / 4 - Math.PI / 4;
                const px = r * Math.cos(a), py = r * Math.sin(a);
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            glint = true;
        } else if (type === 3) {
            // donut: thick solid annulus
            ctx.beginPath();
            ctx.arc(0, 0, side, 0, Math.PI * 2);
            ctx.arc(0, 0, side * 0.55, 0, Math.PI * 2, true);
            ctx.fill('evenodd');
            ctx.shadowBlur = 0;
            ctx.strokeStyle = withAlpha('#ffffff', 0.35);
            ctx.stroke();
        } else if (type === 4) {
            // crescent moon
            ctx.beginPath();
            ctx.arc(0, 0, side, 0, Math.PI * 2);
            ctx.arc(-side * 0.5, side * 0.18, side * 0.88, 0, Math.PI * 2, true);
            ctx.fill('evenodd');
            ctx.shadowBlur = 0;
            ctx.strokeStyle = withAlpha('#ffffff', 0.35);
            ctx.stroke();
        } else if (type === 5) {
            // cross / plus (bold rounded-feel bars)
            const bar = side * 0.92;
            const w = side * 0.4;
            ctx.fillRect(-w, -bar, w * 2, bar * 2);
            ctx.fillRect(-bar, -w, bar * 2, w * 2);
            ctx.shadowBlur = 0;
            ctx.strokeStyle = withAlpha('#ffffff', 0.3);
            ctx.strokeRect(-w, -bar, w * 2, bar * 2);
            ctx.strokeRect(-bar, -w, bar * 2, w * 2);
            glint = true;
        } else if (type === 6) {
            // saturn: tilted ring band behind a sphere
            ctx.shadowBlur = 0;
            ctx.save();
            ctx.rotate(-0.5);
            ctx.strokeStyle = withAlpha(color, 0.9);
            ctx.lineWidth = side * 0.34;
            ctx.beginPath();
            ctx.ellipse(0, 0, side * 1.5, side * 0.5, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
            ctx.shadowBlur = 8;
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(0, 0, side * 0.55, 0, Math.PI * 2);
            ctx.fill();
            ctx.shadowBlur = 0;
            ctx.fillStyle = withAlpha('#ffffff', 0.35);
            ctx.beginPath();
            ctx.arc(-side * 0.16, -side * 0.18, side * 0.16, 0, Math.PI * 2);
            ctx.fill();
        } else if (type === 7) {
            // diamond with a light facet
            ctx.beginPath();
            ctx.moveTo(0, -side * 1.1);
            ctx.lineTo(side / 2, 0);
            ctx.lineTo(0, side * 1.1);
            ctx.lineTo(-side / 2, 0);
            ctx.closePath();
            ctx.fill();
            ctx.shadowBlur = 0;
            ctx.strokeStyle = withAlpha('#ffffff', 0.35);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(0, -side * 1.1);
            ctx.lineTo(side / 2, 0);
            ctx.lineTo(0, 0);
            ctx.closePath();
            ctx.fillStyle = withAlpha('#ffffff', 0.18);
            ctx.fill();
        } else if (type === 8) {
            // concentric: filled polygon + smaller inner outline
            polyPath(particle.sides, side);
            ctx.fill();
            ctx.shadowBlur = 0;
            ctx.strokeStyle = withAlpha('#ffffff', 0.7);
            ctx.lineWidth = 1.2;
            polyPath(particle.sides, side * 0.55);
            ctx.stroke();
            glint = true;
        } else {
            // energy ring with an orbiting satellite
            ctx.shadowBlur = 6;
            ctx.strokeStyle = color;
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(0, 0, side / 2, 0, Math.PI * 2);
            ctx.stroke();
            const oa = t * 2 + particle.z;
            ctx.shadowBlur = 0;
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(Math.cos(oa) * side / 2, Math.sin(oa) * side / 2, 2, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(0, 0, 1.6, 0, Math.PI * 2);
            ctx.fill();
        }

        // small white core glint for the solid shapes
        if (glint) {
            ctx.shadowBlur = 0;
            ctx.fillStyle = withAlpha('#ffffff', 0.7);
            ctx.beginPath();
            ctx.arc(0, 0, 1.4, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }
    drawBackground(ctx, width, height, bgColor) {
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, width, height);

        // faint deterministic starfield so the shapes float in space
        const count = Math.min(120, Math.floor((width * height) / 22000));
        for (let i = 0; i < count; i++) {
            const x = prand(i * 1.7 + 5.1) * width;
            const y = prand(i * 3.3 + 71.2) * height;
            ctx.fillStyle = `rgba(255, 255, 255, ${0.1 + prand(i) * 0.35})`;
            ctx.fillRect(x, y, 1.2, 1.2);
        }

        // vignette to keep attention near the center
        const g = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.35, width / 2, height / 2, Math.max(width, height) * 0.75);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(1, 'rgba(0,0,0,0.3)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
    }
}

// ============================================================================
// Flying Birds
// ============================================================================

class BirdsTheme extends Theme {
    // Flappy-style hovering birds: each bird flutters at its own altitude while
    // neon pipes scroll past. A bird that hits a pipe tumbles, plummets, bursts
    // into debris, then respawns with a moment of invulnerability.
    constructor() {
        super();
        this.obstacles = [];        // {x, gapT, gapB} in px
        this.pipeColor = '#41ad5c'; // classic flappy-green pipes (fixed, not palette)
    }

    update(particle, audioBoost, width, height, speedValue) {
        const time = Date.now() * 0.001;
        const flap = Math.sin(time * 5.5 + particle.z * 6);
        const s = 0.8 + particle.size * 0.3;

        if (!particle.fly) {
            particle.fly = {
                mode: 'hover',
                baseY: Math.random() * height,
                grace: 40,
                crashT: 0,
                vy: 0,
                rot: 0,
                spin: 0,
                burst: [],
                smart: Math.random() < 0.7        // some birds seek the gaps
            };
        }
        const f = particle.fly;

        if (f.mode === 'hover') {
            // flappy hover: fast flutter around its own altitude
            const driftPhase = Math.sin(time * 0.4 + particle.z * 2.7) * 12;
            particle.y = f.baseY + driftPhase + flap * (7 * (0.7 + particle.size * 0.2));
            particle.x += 0.5 * Math.max(speedValue, 0.1) * audioBoost;
            if (particle.x > width + 40) particle.x = -40;

            if (f.grace > 0) f.grace--;

            // "smart" birds glide toward the next gap so they can survive
            if (f.grace <= 0 && f.smart) {
                const next = this.nextPipeFor(particle.x);
                if (next) {
                    const targetY = (next.gapT + next.gapB) / 2;
                    const d = targetY - f.baseY;
                    const step = 2.4 * (0.7 + particle.size * 0.25) * audioBoost;
                    f.baseY += Math.max(-step, Math.min(step, d));
                }
            }

            if (f.grace <= 0 && this.hitsPipe(particle.x, particle.y, s)) {
                this.crash(particle);
            }
        } else if (f.mode === 'crash') {
            // tumbling fall + debris
            f.crashT++;
            f.vy += 0.16 * audioBoost;
            particle.y += f.vy * audioBoost;
            particle.x += 0.3 * audioBoost;
            f.rot += f.spin * audioBoost;

            for (const b of f.burst) {
                b.x += b.vx;
                b.y += b.vy;
                b.vy += 0.08;
                b.life -= 0.03;
            }

            if (f.crashT > 75) {
                // respawn as a fresh hovering bird, briefly invulnerable
                f.mode = 'hover';
                f.grace = 40;
                f.baseY = Math.random() * height * 0.9 + height * 0.05;
                f.burst = [];
                particle.y = f.baseY;
            }
        }
    }

    // the next pipe the bird will reach (nearest obstacle to its right)
    nextPipeFor(bx) {
        for (const p of this.obstacles) {
            if (p.x > bx) return p;
        }
        return null;
    }

    hitsPipe(bx, by, s) {
        const hw = 7 * s, hh = 5 * s;
        const pipeW = 46;
        for (const p of this.obstacles) {
            if (bx + hw > p.x && bx - hw < p.x + pipeW) {
                // inside the top pipe (above the gap) or the bottom pipe
                if (by - hh < p.gapT) return true;
                if (by + hh > p.gapB) return true;
            }
        }
        return false;
    }

    crash(particle) {
        const f = particle.fly;
        f.mode = 'crash';
        f.crashT = 0;
        f.vy = -1.2;                  // pop up briefly, then plummet
        f.spin = (Math.random() * 2 - 1) * 0.14;
        f.burst = [];
        const s = 0.8 + particle.size * 0.3;
        const n = 12 + Math.floor(Math.random() * 6);
        for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2;
            const spd = 1.5 + Math.random() * 3.5;
            f.burst.push({
                x: particle.x, y: particle.y,
                vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
                life: 1,
                size: Math.random() * 2.2 + 0.8,
                color: Math.random() < 0.4 ? '#ffffff' : particle.color
            });
        }
    }

    draw(ctx, particle, width, height) {
        const s = 0.8 + particle.size * 0.3;
        const time = Date.now() * 0.001;
        const f = particle.fly || { mode: 'hover', grace: 0, rot: 0 };
        const flap = Math.sin(time * 5.5 + particle.z * 6);
        const color = particle.color;

        ctx.save();
        ctx.translate(particle.x, particle.y);
        // pitch: up while rising, down while falling; spin while tumbling
        ctx.rotate(f.mode === 'crash' ? f.rot : flap * 0.13);

        // --- tail feathers ---
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(-7.5 * s, -0.6 * s);
        ctx.quadraticCurveTo(-11 * s, 0.6 * s, -13.5 * s, 2.8 * s);
        ctx.quadraticCurveTo(-10 * s, 1.4 * s, -8.5 * s, 1.6 * s);
        ctx.closePath();
        ctx.fill();

        // --- body ---
        ctx.beginPath();
        ctx.ellipse(0, 0, 9 * s, 3.6 * s, 0, 0, Math.PI * 2);
        ctx.fill();

        // --- head ---
        ctx.beginPath();
        ctx.arc(8.4 * s, -1.6 * s, 3 * s, 0, Math.PI * 2);
        ctx.fill();

        // --- beak ---
        ctx.beginPath();
        ctx.moveTo(11 * s, -2.1 * s);
        ctx.lineTo(16 * s, -1.2 * s);
        ctx.lineTo(11.2 * s, -0.4 * s);
        ctx.closePath();
        ctx.fill();

        // --- eye ---
        ctx.fillStyle = withAlpha('#000000', 0.55);
        ctx.beginPath();
        ctx.arc(9.6 * s, -1.9 * s, 0.8 * s, 0, Math.PI * 2);
        ctx.fill();

        // --- the big wing only flaps while alive ---
        if (f.mode !== 'crash') {
            ctx.fillStyle = color;
            ctx.save();
            ctx.translate(-0.5 * s, -2.8 * s - flap * 1.6 * s);
            ctx.rotate(-0.15 + flap * 1.1);
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.quadraticCurveTo(3 * s, -5 * s, 0, -11 * s);   // leading edge to tip
            ctx.quadraticCurveTo(-3.6 * s, -5 * s, 0, 0);       // trailing edge back
            ctx.fill();
            ctx.restore();
        }
        ctx.restore();

        // --- explosion debris (additive glow) ---
        if (f.mode === 'crash' && f.burst.length) {
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            for (const b of f.burst) {
                if (b.life <= 0) continue;
                ctx.globalAlpha = Math.max(0, Math.min(1, b.life));
                ctx.fillStyle = b.color;
                ctx.beginPath();
                ctx.arc(b.x, b.y, Math.max(0.3, b.size * b.life), 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
            ctx.globalAlpha = 1;
        }
    }

    drawBackground(ctx, width, height, bgColor) {
        const t = Date.now() * 0.001;

        // --- dusk sky: deep blue up top, warm glow near the horizon ---
        const sky = ctx.createLinearGradient(0, 0, 0, height);
        sky.addColorStop(0, '#0e2a52');
        sky.addColorStop(0.45, '#2e6caa');
        sky.addColorStop(0.72, '#7fb6d8');
        sky.addColorStop(0.88, '#ffd9a0');
        sky.addColorStop(1, '#ffe6bd');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, width, height);

        // --- soft sun glow low in the sky ---
        const sunX = width * 0.7;
        const sunY = height * 0.55;
        const sun = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, height * 0.3);
        sun.addColorStop(0, 'rgba(255, 236, 180, 0.55)');
        sun.addColorStop(0.5, 'rgba(255, 200, 130, 0.18)');
        sun.addColorStop(1, 'rgba(255, 200, 130, 0)');
        ctx.fillStyle = sun;
        ctx.fillRect(sunX - height * 0.3, sunY - height * 0.3, height * 0.6, height * 0.6);

        // --- parallax clouds drifting at different depths ---
        if (!this.clouds) this.clouds = [];
        while (this.clouds.length < 4) {
            this.clouds.push({ x: Math.random() * width, y: 0.08 + Math.random() * 0.32, w: 90 + Math.random() * 140, speed: 0.25 + Math.random() * 0.35 });
        }
        ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
        for (const c of this.clouds) {
            c.x += c.speed;
            if (c.x - c.w > width) { c.x = -c.w * 2; c.y = 0.08 + Math.random() * 0.32; }
            const cy = c.y * height;
            ctx.beginPath();
            ctx.ellipse(c.x, cy, c.w * 0.55, c.w * 0.16, 0, 0, Math.PI * 2);
            ctx.ellipse(c.x - c.w * 0.3, cy + c.w * 0.05, c.w * 0.3, c.w * 0.12, 0, 0, Math.PI * 2);
            ctx.ellipse(c.x + c.w * 0.28, cy + c.w * 0.03, c.w * 0.32, c.w * 0.13, 0, 0, Math.PI * 2);
            ctx.fill();
        }

        // --- rolling hills grounding the scene ---
        const hillGrad = ctx.createLinearGradient(0, height * 0.7, 0, height);
        hillGrad.addColorStop(0, '#5fae63');
        hillGrad.addColorStop(1, '#2c5f3a');
        ctx.fillStyle = hillGrad;
        ctx.beginPath();
        ctx.moveTo(0, height);
        for (let x = 0; x <= width; x += 32) {
            const y = height * 0.9 - Math.sin(x * 0.006 + t * 0.05) * 14 - Math.sin(x * 0.013 - t * 0.03) * 8;
            ctx.lineTo(x, y);
        }
        ctx.lineTo(width, height);
        ctx.closePath();
        ctx.fill();

        // farther, darker hill behind it
        ctx.fillStyle = 'rgba(30, 80, 50, 0.35)';
        ctx.beginPath();
        ctx.moveTo(0, height);
        for (let x = 0; x <= width; x += 32) {
            const y = height * 0.96 - Math.sin(x * 0.004 + t * 0.06) * 10;
            ctx.lineTo(x, y);
        }
        ctx.lineTo(width, height);
        ctx.closePath();
        ctx.fill();

        // --- scroll, clean up & spawn the flappy pipes (once per frame) ---
        const PIPE_W = 46;
        const SPEED = 2.3;
        const spacing = Math.max(360, width * 0.42);
        const last = this.obstacles[this.obstacles.length - 1];

        for (const p of this.obstacles) p.x -= SPEED;
        this.obstacles = this.obstacles.filter(p => p.x + PIPE_W > -60);

        // spawn a new pair once the last one scrolls past the right edge
        if (!last || last.x < width - 40) {
            const gapC = 0.2 + Math.random() * 0.6;                // center (fraction)
            const gapH = height * (0.26 + Math.random() * 0.08);
            const cy = gapC * height;
            this.obstacles.push({
                x: last ? last.x + spacing : width + 60,
                gapT: cy - gapH / 2,
                gapB: cy + gapH / 2
            });
        }

        // --- draw pipes ---
        const color = this.pipeColor;
        for (const p of this.obstacles) {
            this.drawPipe(ctx, p.x, 0, PIPE_W, p.gapT, color, false);             // top
            this.drawPipe(ctx, p.x, p.gapB, PIPE_W, height - p.gapB, color, true); // bottom
        }
    }

    // one pipe column + a wider mouth (lip) at the gap edge
    drawPipe(ctx, x, y, w, h, color, lipAtTop) {
        if (h <= 0) return;
        ctx.fillStyle = withAlpha(color, 0.85);
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = withAlpha('#000000', 0.18);
        ctx.fillRect(x + w - 8, y, 8, h);   // darker spine for a 3D feel
        const lipH = 14;
        const lipY = lipAtTop ? y : y + h - lipH;
        ctx.fillStyle = color;
        ctx.fillRect(x - 4, lipY, w + 8, lipH);
    }
}

// ============================================================================
// Aurora — soft gradient curtains and stars drifting over a dark sky
// ============================================================================

class AuroraTheme extends Theme {
    constructor() {
        super();
        this.colors = [];   // up to 3 palette colors collected from particles
    }
    update(particle) {
        // background-only theme: particles just feed us the palette
        const c = particle.color;
        if (this.colors.length < 3 && !this.colors.includes(c)) this.colors.push(c);
    }
    draw() { /* nothing per-particle */ }

    drawBackground(ctx, width, height, bgColor) {
        const t = Date.now() * 0.001;

        // very dark, cool-tinted base
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = 'rgba(5, 7, 15, 0.5)';
        ctx.fillRect(0, 0, width, height);

        // faint twinkling stars
        const stars = Math.min(90, Math.floor((width * height) / 30000));
        for (let i = 0; i < stars; i++) {
            const x = prand(i * 1.7 + 3.1) * width;
            const y = prand(i * 3.1 + 71.2) * height * 0.85;
            const tw = 0.3 + 0.7 * Math.abs(Math.sin(t * 1.2 + i * 1.9));
            ctx.fillStyle = `rgba(255, 255, 255, ${0.25 + tw * 0.5})`;
            ctx.fillRect(x, y, 1.5, 1.5);
        }

        // aurora curtains hanging from the top, subtly pulsing
        const palette = this.colors.length >= 3 ? this.colors : ['#38f9d7', '#7c5cff', '#ff5cb8'];
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let r = 0; r < 3; r++) {
            const phase = r * 2.1;
            const amp = height * (0.08 + r * 0.02);
            const baseY = height * (0.28 + r * 0.10);
            const freq = 0.0038 + r * 0.0013;
            const bottom = (x) => baseY
                + amp * Math.sin(x * freq + t * 0.6 + phase)
                + amp * 0.4 * Math.sin(x * freq * 3.1 - t * 0.35 + phase);

            const grad = ctx.createLinearGradient(0, 0, 0, height * 0.6);
            grad.addColorStop(0, withAlpha(palette[r], 0));
            grad.addColorStop(0.6, withAlpha(palette[r], 0.10));
            grad.addColorStop(1, withAlpha(palette[r], 0.19 + 0.07 * Math.sin(t * 0.8 + phase * 3)));
            ctx.fillStyle = grad;

            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(0, bottom(0));
            for (let x = 24; x <= width; x += 24) ctx.lineTo(x, bottom(x));
            ctx.lineTo(width, 0);
            ctx.closePath();
            ctx.fill();
        }
        ctx.restore();
    }
}

// ============================================================================
// Bokeh — soft defocused discs of light drifting and breathing
// ============================================================================

class BokehTheme extends Theme {
    update(particle, audioBoost, width, height, speedValue) {
        const t = Date.now() * 0.001;
        particle.x += particle.vx * 0.12 + Math.sin(t * 0.3 + particle.z) * 0.25 * audioBoost;
        particle.y += particle.vy * 0.1 + Math.cos(t * 0.24 + particle.z * 1.7) * 0.2 * audioBoost;

        const m = 140;
        if (particle.x < -m) particle.x = width + m;
        if (particle.x > width + m) particle.x = -m;
        if (particle.y < -m) particle.y = height + m;
        if (particle.y > height + m) particle.y = -m;
    }
    draw(ctx, particle, width, height) {
        const t = Date.now() * 0.001;
        const pulse = 1 + Math.sin(t * 0.45 + particle.z * 6) * 0.08;
        const r = (8 + particle.size * 10) * pulse;   // discs breathe slowly
        const x = particle.x, y = particle.y;
        const color = particle.color;

        ctx.save();
        // mostly round, some hexagonal (aperture-blade) bokeh
        ctx.beginPath();
        if (particle.shapeType % 2 === 1) {
            for (let i = 0; i < 6; i++) {
                const a = (i * Math.PI) / 3;
                const px = x + r * Math.cos(a), py = y + r * Math.sin(a);
                if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
            }
            ctx.closePath();
        } else {
            ctx.arc(x, y, r, 0, Math.PI * 2);
        }

        // soft defocused fill: bright core fading to invisible edge
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, withAlpha(color, 0.14));
        g.addColorStop(0.7, withAlpha(color, 0.06));
        g.addColorStop(1, withAlpha(color, 0));
        ctx.fillStyle = g;
        ctx.fill();

        // occasional bright catch-light
        if (particle.isAccent) {
            ctx.fillStyle = withAlpha('#ffffff', 0.5);
            ctx.beginPath();
            ctx.arc(x - r * 0.3, y - r * 0.3, Math.max(1, r * 0.14), 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }
    drawBackground(ctx, width, height, bgColor) {
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, width, height);
        // deep vignette so the soft discs pop off the dark
        const g = ctx.createRadialGradient(
            width / 2, height / 2, Math.min(width, height) * 0.3,
            width / 2, height / 2, Math.max(width, height) * 0.72
        );
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(1, 'rgba(0,0,0,0.4)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
    }
}

// ============================================================================
// Temple Run — endless-runner corridor; floor rows & walls stream toward the
// camera, coins fly past (the particles), and a runner silhouette sprints
// ahead, occasionally hopping gaps or switching lanes.
// ============================================================================

const TR_EYE = 4;    // nearest z (camera plane)
const TR_FAR = 34;   // furthest z
const TR_DR = 1.6;   // depth of one floor row

class TempleRunTheme extends Theme {
    constructor() {
        super();
        this.dist = 0;
        this.speed = 0.30;
        this.rows = [];
        for (let i = 0; i < 12; i++) {
            this.rows.push({ z: TR_EYE + i * TR_DR, parity: i % 2, gap: false });
        }
        this.runner = { lane: 1, targetLane: 1, jump: -1, step: 0 };
    }

    // coins: stream toward the camera, weave slightly between lanes
    update(particle, audioBoost, width, height, speedValue) {
        if (particle.lane === undefined) {
            particle.lane = Math.floor(Math.random() * 3);
            particle.z = TR_EYE + Math.random() * (TR_FAR - TR_EYE);
        }
        particle.z -= this.speed * audioBoost;
        if (particle.z < 2) {
            particle.z = TR_FAR + Math.random() * 6;
            particle.lane = Math.floor(Math.random() * 3);
        }

        // difficulty creep, capped, with a gentle breathe
        const goal = Math.min(0.32 + Date.now() * 0.0000008, 0.5);
        this.speed += (goal - this.speed) * 0.01 * audioBoost;
        void speedValue;
    }

    _scale(z) { return TR_EYE / Math.max(z, 1.01); }
    _floorY(z, h) { return h * 0.42 + h * 0.58 * this._scale(z); }
    _roadHalf(z, h) { return h * 0.32 * this._scale(z); }

    draw(ctx, particle, width, height) {
        const z = particle.z;
        if (z < 2.6 || z > TR_FAR + 6) return;

        const sc = this._scale(z);
        const sx = width / 2 + (particle.lane - 1) * height * 0.22 * sc;
        const sy = this._floorY(z, height) - height * 0.10 * sc;
        const r = Math.max(2.5, 9 * sc);
        if (sx - r > width || sx + r < 0) return;

        // spinning golden coin (palette color)
        ctx.save();
        ctx.translate(sx, sy);
        const spin = Math.sin(Date.now() * 0.004 + particle.z);
        ctx.scale(Math.max(0.25, Math.abs(spin)), 1);
        ctx.fillStyle = withAlpha(particle.color, 0.9);
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.beginPath();
        ctx.arc(-r * 0.3, -r * 0.3, r * 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    drawBackground(ctx, width, height, bgColor) {
        const H = height, W = width, t = Date.now() * 0.001;
        const horizonY = H * 0.42;
        const EYE = TR_EYE;
        this.dist += this.speed;

        // --- sky ---
        const sky = ctx.createLinearGradient(0, 0, 0, horizonY + 2);
        sky.addColorStop(0, '#07050e');
        sky.addColorStop(0.8, '#1c1020');
        sky.addColorStop(1, '#3a2018');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, W, horizonY + 2);

        // --- warm exit light pool at the vanishing point ---
        const exitR = Math.min(W, H) * 0.30;
        const exit = ctx.createRadialGradient(W / 2, horizonY, 0, W / 2, horizonY, exitR);
        exit.addColorStop(0, 'rgba(255, 214, 150, 0.55)');
        exit.addColorStop(0.45, 'rgba(255, 160, 90, 0.18)');
        exit.addColorStop(1, 'rgba(255, 160, 90, 0)');
        ctx.fillStyle = exit;
        ctx.fillRect(W / 2 - exitR, horizonY - exitR, exitR * 2, exitR * 2);

        // --- side walls (planes converging to the vanishing point) ---
        const rNear = this._roadHalf(EYE, H), rFar = this._roadHalf(TR_FAR, H);
        const wallGrad = ctx.createLinearGradient(W / 2, 0, 0, 0);
        wallGrad.addColorStop(0, '#241a12');
        wallGrad.addColorStop(1, '#4a3220');
        ctx.fillStyle = wallGrad;
        // left wall
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, H);
        ctx.lineTo(W / 2 - rNear, H);
        ctx.lineTo(W / 2 - rFar, horizonY);
        ctx.closePath();
        ctx.fill();
        // right wall
        ctx.beginPath();
        ctx.moveTo(W, 0);
        ctx.lineTo(W, H);
        ctx.lineTo(W / 2 + rNear, H);
        ctx.lineTo(W / 2 + rFar, horizonY);
        ctx.closePath();
        ctx.fill();

        // floor base (dark dirt)
        ctx.fillStyle = '#241b12';
        ctx.fillRect(0, horizonY, W, H - horizonY);

        // --- floor rows (far -> near) ---
        const sorted = this.rows.slice().sort((a, b) => b.z - a.z);
        for (const row of sorted) {
            // recycle rows that have passed the camera
            if (row.z < EYE - 0.4) {
                const maxZ = this.rows.reduce((m, o) => Math.max(m, o.z), 0);
                row.z = maxZ + TR_DR;
                row.gap = Math.random() < 0.07;
                row.parity = (Math.floor(this.dist / TR_DR) + 1) % 2;
            }
            const zN = row.z, zF = row.z + TR_DR;
            const yN = this._floorY(zN, H), yF = this._floorY(zF, H);
            const lN = this._roadHalf(zN, H), lF = this._roadHalf(zF, H);

            if (row.gap) {
                // a pit: dark hole with an ember lip
                ctx.fillStyle = '#0b0705';
                ctx.beginPath();
                ctx.moveTo(W / 2 - lN, yN);
                ctx.lineTo(W / 2 + lN, yN);
                ctx.lineTo(W / 2 + lF, yF);
                ctx.lineTo(W / 2 - lF, yF);
                ctx.closePath();
                ctx.fill();
                ctx.strokeStyle = 'rgba(255, 90, 60, 0.45)';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(W / 2 - lN, yN);
                ctx.lineTo(W / 2 + lN, yN);
                ctx.stroke();
            } else {
                const shade = row.parity ? '#4a3a2b' : '#3a2c20';
                ctx.fillStyle = shade;
                ctx.beginPath();
                ctx.moveTo(W / 2 - lN, yN);
                ctx.lineTo(W / 2 + lN, yN);
                ctx.lineTo(W / 2 + lF, yF);
                ctx.lineTo(W / 2 - lF, yF);
                ctx.closePath();
                ctx.fill();
                // joint lip on the near edge
                ctx.fillStyle = 'rgba(255, 220, 170, 0.10)';
                const ly = yN + (yF - yN) * 0.14;
                ctx.beginPath();
                ctx.moveTo(W / 2 - lN, yN);
                ctx.lineTo(W / 2 + lN, yN);
                ctx.lineTo(W / 2 + lN * 0.9, ly);
                ctx.lineTo(W / 2 - lN * 0.9, ly);
                ctx.closePath();
                ctx.fill();
            }
        }

        // --- lane divider grooves ---
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.25)';
        ctx.lineWidth = 2;
        for (const d of [-0.33, 0.33]) {
            ctx.beginPath();
            ctx.moveTo(W / 2 + d * this._roadHalf(EYE, H), H);
            ctx.lineTo(W / 2 + d * this._roadHalf(TR_FAR, H), horizonY);
            ctx.stroke();
        }

        // --- torches on the walls (additive, flickering) ---
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 4; i++) {
            const zz = 2 + ((this.dist * 0.35 + i * 7.3) % 11);
            const fl = 0.75 + 0.25 * Math.sin(t * 9 + i * 2.4);
            const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 16 * this._scale(zz) + 3);
            grad.addColorStop(0, `rgba(255, 200, 120, ${0.9 * fl})`);
            grad.addColorStop(1, 'rgba(255, 150, 70, 0)');
            const ty = this._floorY(zz, H) - H * 0.12 * this._scale(zz);
            for (const side of [-1, 1]) {
                const tx = W / 2 + side * (this._roadHalf(zz, H) - 6);
                ctx.fillStyle = grad;
                ctx.beginPath();
                ctx.arc(tx, ty, 16 * this._scale(zz) + 3, 0, Math.PI * 2);
                ctx.fill();
            }
        }
        ctx.restore();

        // --- runner silhouette ---
        const rn = this.runner;
        rn.step++;
        if (rn.step % 70 === 0 && Math.random() < 0.5) rn.targetLane = Math.floor(Math.random() * 3);
        if (rn.jump < 0 && Math.random() < 0.004) rn.jump = 0;
        if (rn.jump >= 0) { rn.jump++; if (rn.jump > 46) rn.jump = -1; }
        rn.lane += (rn.targetLane - rn.lane) * 0.08;

        const rx = W / 2 + (rn.lane - 1) * H * 0.22 + Math.sin(this.dist * 0.45) * 4;
        const jump = rn.jump > 0 ? -Math.sin(Math.PI * Math.min(rn.jump, 46) / 46) * H * 0.16 : 0;
        const footY = H - H * 0.12 + jump;

        ctx.strokeStyle = 'rgba(12, 9, 7, 0.95)';
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        // legs
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(rx - 2, footY);
        ctx.lineTo(rx - 4, footY - 15);
        ctx.moveTo(rx + 2, footY);
        ctx.lineTo(rx + 4, footY - 15);
        ctx.stroke();
        // torso
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(rx, footY - 15);
        ctx.quadraticCurveTo(rx + 6, footY - 24, rx + 4, footY - 32);
        ctx.stroke();
        // arms pumping
        ctx.lineWidth = 3.5;
        const armSwing = Math.sin(this.dist * 0.9) * 5;
        ctx.beginPath();
        ctx.moveTo(rx + 4, footY - 24);
        ctx.lineTo(rx + 2 + armSwing, footY - 18);
        ctx.moveTo(rx + 4, footY - 22);
        ctx.lineTo(rx + 10 - armSwing, footY - 16);
        ctx.stroke();
        // head
        ctx.fillStyle = 'rgba(12, 9, 7, 0.95)';
        ctx.beginPath();
        ctx.arc(rx + 5, footY - 38, 5, 0, Math.PI * 2);
        ctx.fill();
    }
}

// ============================================================================
// Registry
// ============================================================================

const THEMES = {
    'particles': new DefaultTheme(),
    'default': new DefaultTheme(),   // alias for old URLs
    'fireworks': new FireworksTheme(),
    'tronCity': new TronCityTheme(),
    'tronCircuit': new TronCircuitTheme(),
    'tronArena': new TronArenaTheme(),
    'warp': new WarpTheme(),
    'tunnel': new TunnelTheme(),
    'matrix': new MatrixTheme(),
    'bubbles': new BubblesTheme(),
    'orbs': new OrbsTheme(),
    'confetti': new ConfettiTheme(),
    'snow': new SnowTheme(),
    'beach': new BeachTheme(),
    'shapes': new ShapesTheme(),
    'birds': new BirdsTheme(),
    'bokeh': new BokehTheme(),
    'aurora': new AuroraTheme(),
    'temple': new TempleRunTheme(),
};
