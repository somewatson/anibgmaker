// Extract & simplify an SVG silhouette (Inkscape potrace output) into a small
// normalized polygon usable in the canvas themes.
//
//   node tools/extract_gull.js [path-to-svg]
//
// Writes tools/gull_poly.json and prints the point list.
const fs = require('fs');
const path = require('path');

const svgPath = process.argv[2] || path.join(__dirname, 'gull.svg');
const outPath = path.join(__dirname, 'gull_poly.json');
const svg = fs.readFileSync(svgPath, 'utf8');

// translate transform on the path element, e.g. transform="translate(-241.2427,-285.25555)"
const tm = svg.match(/<path[^>]*transform="translate\(([-0-9.]+),([-0-9.]+)\)"/) ||
           svg.match(/transform="translate\(([-0-9.]+),([-0-9.]+)\)"/);
let TX = 0, TY = 0;
if (tm) { TX = parseFloat(tm[1]); TY = parseFloat(tm[2]); }

const allD = [...svg.matchAll(/d="([^"]*)"/g)].map(m => m[1]);
const d = allD.filter(s => s.length > 200).sort((a, b) => b.length - a.length)[0];
if (!d) throw new Error('no path data found');

const tokenRe = /[MLCQHVZmlcqhvz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;

function parseContours(str) {
    const tokens = str.match(tokenRe);
    const contours = [];
    let cur = [], x = 0, y = 0, sx = 0, sy = 0, cmd = '', i = 0;
    let firstCmd = true;
    while (i < tokens.length) {
        const t = tokens[i];
        if (/[MLCQHVZmlcqhvz]/.test(t)) { cmd = t; i++; }
        const isRel = 'mlcqhv'.includes(cmd);
        switch (cmd.toUpperCase()) {
            case 'M': {
                let fx = parseFloat(tokens[i++]), fy = parseFloat(tokens[i++]);
                if (isRel && !firstCmd) { fx += x; fy += y; }
                if (cur.length) { contours.push(cur); cur = []; }
                x = fx; y = fy; sx = x; sy = y;
                cur.push([x, y]);
                break;
            }
            case 'L': {
                let lx = parseFloat(tokens[i++]), ly = parseFloat(tokens[i++]);
                if (isRel) { lx += x; ly += y; }
                x = lx; y = ly; cur.push([x, y]);
                break;
            }
            case 'H': { let hx = parseFloat(tokens[i++]); if (isRel) hx += x; x = hx; cur.push([x, y]); break; }
            case 'V': { let vy = parseFloat(tokens[i++]); if (isRel) vy += y; y = vy; cur.push([x, y]); break; }
            case 'C': {
                const x1 = parseFloat(tokens[i++]), y1 = parseFloat(tokens[i++]);
                const x2 = parseFloat(tokens[i++]), y2 = parseFloat(tokens[i++]);
                const x3 = parseFloat(tokens[i++]), y3 = parseFloat(tokens[i++]);
                const c1x = isRel ? x1 + x : x1, c1y = isRel ? y1 + y : y1;
                const c2x = isRel ? x2 + x : x2, c2y = isRel ? y2 + y : y2;
                const c3x = isRel ? x3 + x : x3, c3y = isRel ? y3 + y : y3;
                const S = 12;
                for (let k = 1; k <= S; k++) {
                    const tt = k / S, u = 1 - tt;
                    cur.push([
                        u * u * u * x + 3 * u * u * tt * c1x + 3 * u * tt * tt * c2x + tt * tt * tt * c3x,
                        u * u * u * y + 3 * u * u * tt * c1y + 3 * u * tt * tt * c2y + tt * tt * tt * c3y
                    ]);
                }
                x = c3x; y = c3y;
                break;
            }
            case 'Q': {
                const x1 = parseFloat(tokens[i++]), y1 = parseFloat(tokens[i++]);
                const x2 = parseFloat(tokens[i++]), y2 = parseFloat(tokens[i++]);
                const c1x = isRel ? x1 + x : x1, c1y = isRel ? y1 + y : y1;
                const c2x = isRel ? x2 + x : x2, c2y = isRel ? y2 + y : y2;
                const S = 10;
                for (let k = 1; k <= S; k++) {
                    const tt = k / S, u = 1 - tt;
                    cur.push([u * u * x + 2 * u * tt * c1x + tt * tt * c2x, u * u * y + 2 * u * tt * c1y + tt * tt * c2y]);
                }
                x = c2x; y = c2y;
                break;
            }
            case 'Z': { x = sx; y = sy; break; }
            default: throw new Error('unknown cmd ' + cmd);
        }
        firstCmd = false;
    }
    if (cur.length) contours.push(cur);
    return contours;
}

function distToSeg(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const l2 = dx * dx + dy * dy;
    if (l2 === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
    let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}
function simplify(pts, eps) {
    if (pts.length < 3) return pts;
    let dmax = 0, idx = 0;
    for (let k = 1; k < pts.length - 1; k++) {
        const d = distToSeg(pts[k], pts[0], pts[pts.length - 1]);
        if (d > dmax) { dmax = d; idx = k; }
    }
    if (dmax > eps) {
        const l = simplify(pts.slice(0, idx + 1), eps);
        const r = simplify(pts.slice(idx), eps);
        return l.slice(0, -1).concat(r);
    }
    return [pts[0], pts[pts.length - 1]];
}

const contours = parseContours(d);
const main = contours.sort((a, b) => b.length - a.length)[0];
// translate(-241.2427,-285.25555) -> new = old + (-241.2, -285.3)
const px = main.map(([x, y]) => [x + TX, y + TY]);

// binary-search the tolerance for a target point budget
function countAt(eps) { return simplify(px, eps).length; }
let lo = 0.1, hi = 60;
while (hi - lo > 0.05) {
    const mid = (lo + hi) / 2;
    if (countAt(mid) > 24) lo = mid; else hi = mid;
}
const poly = simplify(px, hi);

let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
for (const [x, y] of poly) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
}
const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
const span = Math.max(maxX - minX, maxY - minY);
const norm = poly.map(([x, y]) => [(x - cx) / span, (y - cy) / span]);

// wing classification: points far from the horizontal center of mass
const cmX = norm.reduce((s, p) => s + p[0], 0) / norm.length;
const ds = norm.map(p => Math.abs(p[0] - cmX)).sort((a, b) => a - b);
const thresh = ds[Math.floor(ds.length * 0.66)];

const result = norm.map(p => ({
    x: +p[0].toFixed(3),
    y: +p[1].toFixed(3),
    wing: Math.abs(p[0] - cmX) > thresh ? (p[0] < cmX ? -1 : 1) : 0
}));

fs.writeFileSync(outPath, JSON.stringify(result, null, 0));
console.log(`span_px ${span.toFixed(1)} bbox x[${minX.toFixed(1)},${maxX.toFixed(1)}] y[${minY.toFixed(1)},${maxY.toFixed(1)}] pts ${result.length}`);
console.log(JSON.stringify(result));
