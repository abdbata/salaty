// A drawing of a prayer set in a given fabric and trim. Returns SVG text.
// fabric, skirt: colour. trim, cuff: { color, design } or null.
let uid = 0;

// Scalloped band between a top edge and a bottom edge; each edge is [x0, y0, controlY, x1, y1].
function band(top, bottom, scallops) {
  const at = ([x0, y0, cy, x1, y1], t) => [
    x0 + (x1 - x0) * t,
    (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t * t * y1,
  ];
  const f = (n) => n.toFixed(1);
  const [x0, y0, cy, x1, y1] = top;
  let d = `M${x0} ${y0}Q${(x0 + x1) / 2} ${cy} ${x1} ${y1}`;
  const r = (bottom[3] - bottom[0]) / scallops / 2;
  for (let k = scallops; k >= 0; k--) {
    const [x, y] = at(bottom, k / scallops);
    d += k === scallops ? `L${f(x)} ${f(y)}` : `A${f(r)} ${f(r)} 0 0 1 ${f(x)} ${f(y)}`;
  }
  return `${d}Z`;
}

const TOP =
  'M150 14C113 14 101 46 102 78C103 100 92 112 77 130C52 160 38 238 30 316Q150 346 270 316C262 238 248 160 223 130C208 112 197 100 198 78C199 46 187 14 150 14Z';
const SKIRT = 'M84 300L62 398Q150 418 238 398L216 300Z';
const FACE = 'M150 36C129 36 122 56 124 78C126 99 138 112 150 115C162 112 174 99 176 78C178 56 171 36 150 36Z';
const SLEEVE = 'M74 158C60 188 60 214 76 238L104 226C99 206 103 184 113 164Z';
const HEM = [[32.5, 252, 282, 267.5, 252], [30, 316, 346, 270, 316]];
const SKIRT_HEM = [[67, 374, 393, 233, 374], [62, 398, 418, 238, 398]];
const CUFF = [[74, 230, 227, 103, 218], [76, 254, 251, 111, 240]];

// Embroidered tree on tulle, drawn from the real "شجرة" trim: 30 wide, 40 tall, trunk at the bottom.
const TREE = (() => {
  let lines = '';
  let dots = '';
  const f = (n) => n.toFixed(1);
  const grow = (x, y, angle, length, depth) => {
    const bend = angle + (depth % 2 ? 0.22 : -0.22);
    const mx = x + Math.sin(bend) * length * 0.5;
    const my = y - Math.cos(bend) * length * 0.5;
    const ex = x + Math.sin(angle) * length;
    const ey = y - Math.cos(angle) * length;
    lines += `M${f(x)} ${f(y)}Q${f(mx)} ${f(my)} ${f(ex)} ${f(ey)}`;
    if (!depth) return void (dots += `M${f(ex)} ${f(ey)}h.01`);
    grow(ex, ey, angle - 0.42, length * 0.8, depth - 1);
    grow(ex, ey, angle + 0.36, length * 0.78, depth - 1);
    if (depth === 3) grow(ex, ey, angle * 0.4 - 0.05, length * 1.1, 1);
  };
  grow(15, 40, -0.28, 9.5, 3);
  grow(15, 40, 0.3, 9, 3);
  return `<path d="${lines}" stroke-width=".8"/><path d="${dots}" stroke-width="2.2"/>`;
})();
export const DESIGNS = { flower: 'ورد', tree: 'شجرة', plain: 'سادة' };

const FLOWER =
  '<path d="M8.5 8.5c-4-1-5-5 0-7c5 2 4 6 0 7c1-4 5-5 7 0c-2 5-6 4-7 0c4 1 5 5 0 7c-5-2-4-6 0-7c-1 4-5 5-7 0c2-5 6-4 7 0"/><circle cx="0" cy="0" r="2"/><circle cx="17" cy="0" r="2"/><circle cx="0" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>';

function trimBand(id, [top, bottom], scallops, trim, trees) {
  const shape = band(top, bottom, scallops);
  const line = ([x0, y0, cy, x1, y1], up = 0) => `M${x0} ${y0 - up}Q${(x0 + x1) / 2} ${cy - up} ${x1} ${y1 - up}`;
  const edge = 'stroke="#2c2b4b" stroke-opacity=".2"';
  if (trim.design !== 'tree') {
    const pattern =
      trim.design === 'plain'
        ? ''
        : `<path d="${shape}" fill="url(#${id})"/>`;
    return `<pattern id="${id}" width="17" height="17" patternUnits="userSpaceOnUse"><g fill="none" stroke="#2c2b4b" stroke-opacity=".3" stroke-width=".8">${FLOWER}</g></pattern><path d="${shape}" fill="${trim.color}" ${edge}/>${pattern}`;
  }
  // position and slope along the bottom edge
  const [x0, y0, cy, x1, y1] = bottom;
  const size = (bottom[1] - top[1]) / 44;
  let uses = '';
  for (let k = 0; k < trees; k++) {
    const t = (k + 0.5) / trees;
    const y = (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t * t * y1;
    const slope = (2 * (1 - t) * (cy - y0) + 2 * t * (y1 - cy)) / (x1 - x0);
    uses += `<use href="#${id}" transform="translate(${(x0 + (x1 - x0) * t).toFixed(1)} ${(y - 3).toFixed(1)}) rotate(${((Math.atan(slope) * 180) / Math.PI).toFixed(1)}) scale(${((k % 2 ? -1 : 1) * size).toFixed(2)} ${size.toFixed(2)}) translate(-15 -40)"/>`;
  }
  const stitches = `${uses}<path d="${line(top)}" stroke-width="1.2"/><path d="${line(top, 2.4)}" stroke-width="2.6" stroke-dasharray=".1 3.6"/><path d="${line(bottom, 4)}" stroke-width="1"/><path d="${line(bottom, 1)}" stroke-width="3" stroke-dasharray=".1 4.2"/><path d="${shape}" stroke-width="1.4"/>`;
  // the darker copy underneath keeps white thread visible on white fabric
  return `<defs><g id="${id}">${TREE}</g></defs><path d="${shape}" fill="#fff" opacity=".16"/><g fill="none" stroke-linecap="round"><g stroke="#2c2b4b" opacity=".3" transform="translate(.7 .9)">${stitches}</g><g stroke="${trim.color}">${stitches}</g></g>`;
}

export function setSvg({ fabric, skirt = fabric, trim = null, cuff = trim, label = '' }) {
  const p = `s${++uid}`;
  const edge = 'stroke="#2c2b4b" stroke-opacity=".22" stroke-width="1"';
  const folds = [
    [118, 122, 52, 340, 74, 340], [128, 126, 88, 344, 108, 344], [140, 130, 128, 346, 146, 346],
    [160, 130, 160, 346, 178, 346], [172, 126, 200, 344, 218, 344], [182, 122, 236, 340, 254, 340],
  ]
    .map(([x, y, a, b, c, d], k) => `<path d="M${x} ${y}Q${(x + a) / 2 + (k < 3 ? -6 : 6)} 230 ${a} ${b}L${c} ${d}Q${(x + c) / 2} 230 ${x} ${y}Z" fill="${k % 2 ? '#fff' : '#1b1a30'}" opacity="${k % 2 ? 0.2 : 0.11}"/>`)
    .join('');
  const pleats = [84, 112, 140, 168, 196]
    .map((x, k) => `<path d="M${x + 6} 300L${x - (4 - k * 2)} 412h12L${x + 12} 300Z" fill="#1b1a30" opacity=".1"/>`)
    .join('');
  const sleeve = `<path d="${SLEEVE}" fill="${fabric}" ${edge}/><path d="M74 158C60 188 60 214 76 238L84 234C72 210 74 186 86 162Z" fill="#1b1a30" opacity=".12"/>${
    cuff ? trimBand(`${p}c`, CUFF, 4, cuff, 2) : ''
  }`;
  return `<svg class="set" viewBox="0 0 300 425" role="img" aria-label="${label}">
<defs>
<clipPath id="${p}k"><path d="${TOP}"/></clipPath>
<linearGradient id="${p}g"><stop offset="0" stop-color="#1b1a30" stop-opacity=".22"/><stop offset=".25" stop-color="#fff" stop-opacity=".1"/><stop offset=".5" stop-color="#fff" stop-opacity=".22"/><stop offset=".78" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#1b1a30" stop-opacity=".24"/></linearGradient>
<filter id="${p}b" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="2.2"/></filter></defs>
<ellipse cx="150" cy="412" rx="98" ry="9" fill="#2c2b4b" opacity=".1"/>
<path d="${SKIRT}" fill="${skirt}" ${edge}/>${pleats}<path d="${SKIRT}" fill="url(#${p}g)"/><path d="M84 300L79 322Q150 348 221 322L216 300Z" fill="#1b1a30" opacity=".2"/>
${trim ? trimBand(`${p}s`, SKIRT_HEM, 18, trim, 9) : ''}
<path d="${TOP}" fill="${fabric}" ${edge}/>
<g clip-path="url(#${p}k)"><g filter="url(#${p}b)">${folds}<path d="M108 108Q150 146 192 108L198 118Q150 162 102 118Z" fill="#1b1a30" opacity=".13"/></g><path d="${TOP}" fill="url(#${p}g)"/></g>
${trim ? trimBand(`${p}t`, HEM, 16, trim, 6) : ''}
<path d="${FACE}" fill="${fabric}" ${edge}/><path d="${FACE}" fill="#1b1a30" opacity=".42"/><path d="M150 36C129 36 122 56 124 78C126 99 138 112 150 115" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="2"/>
${sleeve}<g transform="translate(300 0) scale(-1 1)">${sleeve}</g></svg>`;
}
