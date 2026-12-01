// Render a tool\gull_poly.json silhouette to a PNG using only Node stdlib.
// Used to give the vision subagent a real image of the extracted shape.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const poly = JSON.parse(fs.readFileSync(path.join(__dirname, 'gull_poly.json'), 'utf8'));

const OUT = path.join(__dirname, 'gull_preview.png');
const PAD = 1.15;             // padding around [-0.5, 0.5]
const S = 260;                // px per unit
const W = Math.round(S * 2 * PAD);
const H = W;
const px = (x) => Math.round((x + PAD) * S);
const py = (y) => Math.round((y + PAD) * S);

function inside(x, y) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = px(poly[i].x), yi = py(poly[i].y);
        const xj = px(poly[j].x), yj = py(poly[j].y);
        if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) c = !c;
    }
    return c;
}

const raw = Buffer.alloc((W * 4 + 1) * H);
for (let row = 0; row < H; row++) {
    raw[row * (W * 4 + 1)] = 0;
    for (let col = 0; col < W; col++) {
        const o = row * (W * 4 + 1) + 1 + col * 4;
        const ink = inside(col, row);
        raw[o] = ink ? 12 : 246;
        raw[o + 1] = ink ? 14 : 248;
        raw[o + 2] = ink ? 40 : 250;
        raw[o + 3] = 255;
    }
}

function crc32(buf) {
    let t = crc32.table;
    if (!t) {
        t = crc32.table = new Int32Array(256);
        for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
            t[n] = c;
        }
    }
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = t[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8;  // bit depth
ihdr[9] = 6;  // RGBA
const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
]);
fs.writeFileSync(OUT, png);
console.log(`wrote ${OUT} ${W}x${H} (${poly.length} pts)`);
