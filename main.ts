// Corgi Astronaut Slurping Ramen in Zero Gravity (second pass)
// Storybook scene drawn entirely in code: supersampled vector shapes,
// soft gradients and glows, PNG encoded with node:zlib. Standard library
// only, no assets, no network. Writes one 1024x1024 image.
import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const OUT_PATH = process.env.OUTPUT_PATH || process.argv[2] || "/output/entry.png";
const SIZE = 1024;
const SS = 2;
const W = SIZE * SS;
const H = SIZE * SS;

type Col = [number, number, number, number];
type Paint = Col | ((x: number, y: number) => Col);
const pixels = new Float32Array(W * H * 4);

function hex(s: string, a = 1): Col {
  const n = parseInt(s.substring(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a];
}
function lerpCol(a: Col, b: Col, t: number): Col {
  const k = Math.max(0, Math.min(1, t));
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
    a[3] + (b[3] - a[3]) * k,
  ];
}

let clipCircle: { x: number; y: number; r: number } | null = null;

function plot(x: number, y: number, c: Col): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  if (clipCircle) {
    const dx = x / SS - clipCircle.x;
    const dy = y / SS - clipCircle.y;
    if (dx * dx + dy * dy > clipCircle.r * clipCircle.r) return;
  }
  const i = (y * W + x) * 4;
  const a = c[3];
  pixels[i] = c[0] * a + pixels[i] * (1 - a);
  pixels[i + 1] = c[1] * a + pixels[i + 1] * (1 - a);
  pixels[i + 2] = c[2] * a + pixels[i + 2] * (1 - a);
  pixels[i + 3] = 255;
}

function scan(
  minx: number, miny: number, maxx: number, maxy: number,
  inside: (x: number, y: number) => boolean, paint: Paint,
): void {
  const x0 = Math.max(0, Math.floor(minx * SS));
  const x1 = Math.min(W - 1, Math.ceil(maxx * SS));
  const y0 = Math.max(0, Math.floor(miny * SS));
  const y1 = Math.min(H - 1, Math.ceil(maxy * SS));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const fx = x / SS;
      const fy = y / SS;
      if (inside(fx, fy)) {
        plot(x, y, typeof paint === "function" ? paint(fx, fy) : paint);
      }
    }
  }
}

function ellipse(cx: number, cy: number, rx: number, ry: number, rot: number, paint: Paint): void {
  const r = Math.max(rx, ry);
  const cos = Math.cos(-rot);
  const sin = Math.sin(-rot);
  scan(cx - r, cy - r, cx + r, cy + r, (x, y) => {
    const dx = x - cx;
    const dy = y - cy;
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    return (lx * lx) / (rx * rx) + (ly * ly) / (ry * ry) <= 1;
  }, paint);
}
function disc(cx: number, cy: number, r: number, paint: Paint): void {
  ellipse(cx, cy, r, r, 0, paint);
}
function ring(cx: number, cy: number, r: number, wdt: number, paint: Paint): void {
  scan(cx - r - wdt, cy - r - wdt, cx + r + wdt, cy + r + wdt,
    (x, y) => Math.abs(Math.hypot(x - cx, y - cy) - r) <= wdt / 2, paint);
}
function rrect(x: number, y: number, w: number, h: number, rad: number, rot: number, paint: Paint): void {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const R = Math.hypot(w, h) / 2;
  const cos = Math.cos(-rot);
  const sin = Math.sin(-rot);
  scan(cx - R, cy - R, cx + R, cy + R, (px, py) => {
    const dx = px - cx;
    const dy = py - cy;
    const lx = Math.abs(dx * cos - dy * sin) - (w / 2 - rad);
    const ly = Math.abs(dx * sin + dy * cos) - (h / 2 - rad);
    return Math.hypot(Math.max(lx, 0), Math.max(ly, 0)) +
      Math.min(Math.max(lx, ly), 0) <= rad;
  }, paint);
}
function poly(pts: [number, number][], paint: Paint): void {
  let minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9;
  for (const [x, y] of pts) {
    minx = Math.min(minx, x); maxx = Math.max(maxx, x);
    miny = Math.min(miny, y); maxy = Math.max(maxy, y);
  }
  scan(minx, miny, maxx, maxy, (x, y) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i];
      const [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
        inside = !inside;
      }
    }
    return inside;
  }, paint);
}
function capsule(x1: number, y1: number, x2: number, y2: number, wdt: number, paint: Paint): void {
  const r = wdt / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy || 1;
  scan(
    Math.min(x1, x2) - r, Math.min(y1, y2) - r,
    Math.max(x1, x2) + r, Math.max(y1, y2) + r,
    (x, y) => {
      let t = ((x - x1) * dx + (y - y1) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy)) <= r;
    },
    paint,
  );
}
function bezier(p: [number, number][], wdt: number, paint: Paint): void {
  const steps = 100;
  let prev: [number, number] | null = null;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const x = u ** 3 * p[0][0] + 3 * u * u * t * p[1][0] + 3 * u * t * t * p[2][0] + t ** 3 * p[3][0];
    const y = u ** 3 * p[0][1] + 3 * u * u * t * p[1][1] + 3 * u * t * t * p[2][1] + t ** 3 * p[3][1];
    if (prev) capsule(prev[0], prev[1], x, y, wdt, paint);
    prev = [x, y];
  }
}
function glow(cx: number, cy: number, r: number, color: Col, strength: number): void {
  scan(cx - r, cy - r, cx + r, cy + r, () => true, (x, y) => {
    const d = Math.hypot(x - cx, y - cy) / r;
    const a = Math.max(0, 1 - d);
    return [color[0], color[1], color[2], a * a * strength];
  });
}

const FONT: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11100", "10010", "10001", "10001", "10001", "10010", "11100"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "-": ["00000", "00000", "00000", "01110", "00000", "00000", "00000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};
function text(str: string, cx: number, y: number, scale: number, color: Col): void {
  const w = str.length * 6 * scale - scale;
  let x = cx - w / 2;
  for (const ch of str.toUpperCase()) {
    const glyph = FONT[ch] || FONT[" "];
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 5; col++) {
        if (glyph[row][col] === "1") {
          rrect(x + col * scale, y + row * scale, scale * 0.92, scale * 0.92, scale * 0.3, 0, color);
        }
      }
    }
    x += 6 * scale;
  }
}

let seed = 987654321;
function rand(): number {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
}

// palette
const INK = hex("#2b2440");
const METAL = hex("#c8d6e8");
const METAL_DK = hex("#7d93b5");
const SUIT = hex("#f4f7fb");
const SUIT_SH = hex("#c3d2e6");
const SUIT_DK = hex("#8fa6c2");
const FUR = hex("#f0a24a");
const FUR_DK = hex("#d97f2e");
const CREAM = hex("#fff3e0");
const PINK = hex("#ff9db0");
const NOODLE = hex("#ffd76e");
const NOODLE_DK = hex("#eda93c");
const BROTH = hex("#ffb347");
const RED = hex("#e8503f");
const TEAL = hex("#2ec4b6");

// ---- cabin wall: deep blue panels, warm light top right, cool window light
scan(0, 0, SIZE, SIZE, () => true, (x, y) =>
  lerpCol(hex("#21406a"), hex("#0e1a33"), y / SIZE));
for (let i = 0; i < 4; i++) {
  rrect(-40 + i * 280, 54, 242, 916, 26, 0, hex("#ffffff", 0.05));
}
for (const px of [118, 398, 678, 938]) {
  capsule(px, 0, px, SIZE, 3, hex("#000000", 0.2));
  for (let py = 58; py < 1000; py += 128) {
    disc(px + 15, py, 4, hex("#ffffff", 0.16));
    disc(px - 15, py, 4, hex("#ffffff", 0.1));
  }
}
capsule(0, 884, SIZE, 884, 3, hex("#000000", 0.2));
// pipes along the floor line and a little wall control panel
capsule(40, 948, 470, 948, 17, hex("#33507a"));
capsule(40, 942, 470, 942, 6, hex("#5f83ad"));
rrect(58, 806, 96, 64, 10, 0, hex("#274a73"));
disc(82, 828, 8, RED);
disc(108, 828, 8, TEAL);
capsule(72, 852, 140, 852, 7, hex("#9fd8ff"));
glow(930, 40, 640, hex("#ffd9a0"), 0.17);
glow(170, 300, 560, hex("#7ec8ff"), 0.15);

// ---- round window: stars, Earth with soft continents and cloud swirls
const WIN = { x: 314, y: 348, r: 250 };
glow(WIN.x, WIN.y, WIN.r + 95, hex("#8fd0ff"), 0.22);
disc(WIN.x, WIN.y, WIN.r + 27, METAL_DK);
disc(WIN.x, WIN.y, WIN.r + 15, METAL);
clipCircle = { x: WIN.x, y: WIN.y, r: WIN.r };
scan(WIN.x - WIN.r, WIN.y - WIN.r, WIN.x + WIN.r, WIN.y + WIN.r, () => true,
  (x, y) => lerpCol(hex("#050f28"), hex("#14407e"), (y - (WIN.y - WIN.r)) / (2 * WIN.r)));
for (let i = 0; i < 190; i++) {
  const sx = WIN.x - WIN.r + rand() * WIN.r * 2;
  const sy = WIN.y - WIN.r + rand() * WIN.r * 2;
  disc(sx, sy, 0.8 + rand() * 2.1, hex("#ffffff", 0.35 + rand() * 0.65));
  if (rand() > 0.94) {
    capsule(sx - 7, sy, sx + 7, sy, 1.6, hex("#ffffff", 0.5));
    capsule(sx, sy - 7, sx, sy + 7, 1.6, hex("#ffffff", 0.5));
  }
}
// crescent moon in the top corner of the window
disc(150, 168, 26, hex("#f6ecd2"));
disc(164, 158, 23, hex("#0a1e42"));
const EX = 296, EY = 656, ER = 336;
disc(EX, EY, ER, (x, y) => {
  const t = Math.hypot(x - (EX - 150), y - (EY - 190)) / (ER * 1.55);
  return lerpCol(hex("#8fdcff"), hex("#1553b8"), t);
});
const landBlobs: [number, number, number, number, number][] = [
  [196, 478, 86, 44, -0.45], [322, 516, 72, 38, 0.3], [142, 556, 58, 48, 0.5],
  [424, 462, 54, 28, -0.2], [272, 596, 82, 34, 0.08], [392, 566, 46, 30, 0.55],
];
for (const [lx, ly, lrx, lry, lr] of landBlobs) {
  ellipse(lx, ly, lrx, lry, lr, hex("#2f9e63", 0.62));
  ellipse(lx - 16, ly - 10, lrx * 0.55, lry * 0.55, lr, hex("#57c483", 0.55));
}
for (let i = 0; i < 30; i++) {
  const cxp = EX - 270 + rand() * 540;
  const cyp = EY - 310 + rand() * 270;
  ellipse(cxp, cyp, 36 + rand() * 64, 8 + rand() * 12, (rand() - 0.5) * 0.6,
    hex("#ffffff", 0.45 + rand() * 0.4));
}
// terminator: smooth night falloff toward the right limb
scan(WIN.x - WIN.r, WIN.y - WIN.r, WIN.x + WIN.r, WIN.y + WIN.r, () => true,
  (x, y) => {
    const t = (x - 330) / 260;
    return [3, 10, 34, Math.max(0, Math.min(0.55, t * 0.55))];
  });
ring(EX, EY, ER - 4, 8, hex("#aee6ff", 0.8));
glow(EX - 160, EY - 220, 250, hex("#bfeaff"), 0.32);
clipCircle = null;
ring(WIN.x, WIN.y, WIN.r + 1, 5, hex("#0a1830", 0.45));
for (let i = 0; i < 12; i++) {
  const a = (i / 12) * Math.PI * 2;
  const bx = WIN.x + Math.cos(a) * (WIN.r + 20);
  const by = WIN.y + Math.sin(a) * (WIN.r + 20);
  disc(bx, by, 6, METAL_DK);
  disc(bx - 2, by - 2, 2.4, hex("#ffffff", 0.7));
}
ellipse(WIN.x - 118, WIN.y - 138, 118, 26, -0.62, hex("#ffffff", 0.1));

// ---- dining sign, slightly crooked, pinned to the wall
rrect(714, 54, 270, 94, 16, 0.03, hex("#fff6df"));
capsule(728, 68, 970, 76, 3, hex("#d9c491"));
text("ZERO-G DINING", 849, 78, 3.4, hex("#8a5a1e"));
text("NOODLES ESCAPE!", 849, 110, 2.7, hex("#c0452f"));
disc(730, 70, 5, METAL_DK);
disc(968, 78, 5, METAL_DK);

// drifting spoon and crumbs behind the hero
capsule(878, 302, 928, 242, 9, METAL);
ellipse(940, 230, 20, 13, -0.8, METAL);
ellipse(940, 230, 13, 8, -0.8, METAL_DK);
for (let i = 0; i < 16; i++) {
  disc(80 + rand() * 870, 640 + rand() * 340, 2 + rand() * 3.5,
    hex("#ffd9a0", 0.45 + rand() * 0.4));
}

// ---- corgi astronaut, tilted as if slowly somersaulting
glow(662, 648, 336, hex("#000000"), 0.28);
const TILT = -0.3;
// life-support backpack with hose
rrect(748, 466, 132, 214, 36, 0.22, SUIT_SH);
rrect(748, 466, 132, 214, 36, 0.22, (x) => hex("#5f7fa8", Math.max(0, (x - 812) / 220)));
disc(820, 518, 17, TEAL);
disc(820, 518, 10, hex("#b8fff4"));
capsule(776, 598, 846, 610, 12, SUIT_DK);
capsule(776, 638, 846, 650, 12, SUIT_DK);
bezier([[786, 498], [706, 428], [644, 520], [670, 600]], 17, SUIT_DK);
bezier([[786, 498], [706, 428], [644, 520], [670, 600]], 10, METAL);

function leg(hipx: number, hipy: number, footx: number, footy: number): void {
  capsule(hipx, hipy, footx, footy, 76, SUIT);
  capsule(hipx + 16, hipy + 6, footx + 14, footy - 4, 30, hex("#a9bed8", 0.45));
  const ang = Math.atan2(footy - hipy, footx - hipx);
  ellipse(footx, footy, 47, 35, ang, SUIT_SH);
  const sx = footx + (footx - hipx) * 0.1;
  const sy = footy + (footy - hipy) * 0.1;
  ellipse(sx, sy, 41, 28, ang, RED);
  ellipse(sx - 9, sy - 7, 22, 12, ang, hex("#ff8a75"));
  disc(sx + 14, sy - 9, 6, PINK);
  disc(sx + 20, sy + 5, 6, PINK);
  disc(sx + 7, sy + 14, 6, PINK);
}
leg(602, 798, 490, 904);
leg(722, 810, 802, 930);
// wagging tail through its suit port
ellipse(844, 736, 46, 30, 0.7, FUR);
ellipse(860, 724, 27, 17, 0.7, CREAM);
ring(816, 754, 30, 10, METAL_DK);

// round suit body with shaded right side and bright belly
ellipse(668, 648, 198, 210, TILT, (x) =>
  lerpCol(hex("#ffffff"), SUIT_SH, (x - 500) / 390));
ellipse(638, 690, 130, 144, TILT, hex("#eef4fb"));
ellipse(638, 690, 130, 144, TILT, (x, y) =>
  hex("#9db8d6", Math.max(0, (y - 748) / 280)));
bezier([[518, 598], [620, 662], [762, 642], [822, 558]], 5, hex("#a9bed8", 0.8));
// zipper down the belly
bezier([[612, 560], [600, 660], [612, 760], [640, 824]], 6, hex("#b7c9de"));
for (let i = 0; i < 7; i++) {
  capsule(596 + i * 2, 592 + i * 34, 618 + i * 2, 588 + i * 34, 4, SUIT_DK);
}
// belt with buckle
rrect(538, 778, 264, 40, 20, TILT + 0.06, RED);
rrect(634, 776, 66, 44, 10, TILT + 0.06, hex("#ffd76e"));
disc(667, 798, 13, hex("#fff3c4"));
// chest control panel
rrect(598, 536, 134, 94, 18, TILT, hex("#33507a"));
rrect(598, 536, 134, 94, 18, TILT, (x, y) => hex("#ffffff", Math.max(0, (556 - y) / 320)));
disc(630, 568, 13, RED);
disc(666, 560, 13, TEAL);
disc(702, 554, 13, hex("#ffd76e"));
capsule(616, 602, 708, 586, 9, hex("#9fd8ff"));
capsule(616, 618, 682, 606, 9, hex("#5f7fa8"));
// mission patch on the visible left belly: paw-print planet with ring
disc(540, 716, 36, hex("#1d4e89"));
ring(540, 716, 36, 5, hex("#ffd76e"));
disc(540, 723, 13, FUR);
disc(523, 702, 7, FUR);
disc(540, 696, 7, FUR);
disc(557, 702, 7, FUR);
capsule(500, 732, 580, 702, 5, hex("#ffd76e", 0.9));
// pocket with a peeking snack bar
rrect(724, 700, 74, 58, 12, TILT, hex("#dbe7f4"));
rrect(738, 668, 34, 52, 8, 0.18, hex("#ffb020"));
capsule(744, 684, 768, 678, 6, RED);

function arm(sx: number, sy: number, ex: number, ey: number): void {
  capsule(sx, sy, ex, ey, 68, SUIT);
  capsule(sx + 12, sy + 14, ex + 10, ey + 8, 26, hex("#a9bed8", 0.4));
  const mx = sx + (ex - sx) * 0.76;
  const my = sy + (ey - sy) * 0.76;
  capsule(mx - (ey - sy) * 0.15, my + (ex - sx) * 0.15,
    mx + (ey - sy) * 0.15, my - (ex - sx) * 0.15, 16, RED);
}
function paw(ex: number, ey: number, s = 1): void {
  disc(ex, ey, 37 * s, FUR);
  disc(ex - 22 * s, ey - 20 * s, 15 * s, FUR);
  disc(ex + 4 * s, ey - 30 * s, 15 * s, FUR);
  disc(ex + 26 * s, ey - 16 * s, 14 * s, FUR);
  ellipse(ex, ey + 8 * s, 17 * s, 13 * s, 0, PINK);
  disc(ex - 20 * s, ey - 16 * s, 6.5 * s, PINK);
  disc(ex + 4 * s, ey - 25 * s, 6.5 * s, PINK);
  disc(ex + 24 * s, ey - 12 * s, 6 * s, PINK);
}
arm(542, 618, 472, 656); // reaching arm, paw added later over chopsticks
arm(772, 558, 886, 446); // waving arm
paw(886, 446);

// ---- head inside the bubble helmet
const HX = 652, HY = 350;
function ear(ex: number, ey: number, rot: number): void {
  poly([[ex - 44, ey + 32], [ex + 4, ey - 96], [ex + 50, ey + 36]], FUR_DK);
  poly([[ex - 25, ey + 24], [ex + 5, ey - 64], [ex + 32, ey + 26]], PINK);
  ellipse(ex + 3, ey - 6, 15, 31, rot, hex("#ffc2cd"));
}
ear(HX - 106, HY - 76, -0.2);
ear(HX + 110, HY - 82, 0.2);
ellipse(HX, HY, 140, 124, -0.06, (x, y) =>
  lerpCol(hex("#ffb45e"), FUR, (y - (HY - 124)) / 260));
ellipse(HX - 6, HY + 46, 98, 78, 0, CREAM);
ellipse(HX - 80, HY + 32, 52, 44, 0.3, CREAM);
ellipse(HX + 74, HY + 28, 52, 44, -0.3, CREAM);
poly([[HX - 31, HY - 120], [HX + 27, HY - 120], [HX + 9, HY - 6], [HX - 17, HY - 6]], CREAM);
ellipse(HX - 98, HY + 46, 27, 15, -0.2, hex("#ff8fa5", 0.8));
ellipse(HX + 96, HY + 42, 27, 15, 0.2, hex("#ff8fa5", 0.8));
// eyes crossed inward and down toward the noodle bundle
function eye(ex: number, ey: number, look: number): void {
  ellipse(ex, ey, 26, 30, 0, hex("#ffffff"));
  disc(ex + look, ey + 11, 13.5, INK);
  disc(ex + look - 4, ey + 5, 4.5, hex("#ffffff"));
  bezier([[ex - 27, ey - 16], [ex - 8, ey - 35], [ex + 15, ey - 35], [ex + 28, ey - 14]], 7, INK);
}
eye(HX - 57, HY - 18, 8);
eye(HX + 53, HY - 22, -9);
bezier([[HX - 90, HY - 66], [HX - 61, HY - 84], [HX - 30, HY - 82], [HX - 15, HY - 64]], 8, FUR_DK);
bezier([[HX + 23, HY - 70], [HX + 52, HY - 88], [HX + 83, HY - 84], [HX + 96, HY - 66]], 8, FUR_DK);
ellipse(HX - 4, HY + 34, 25, 17, 0, INK);
ellipse(HX - 13, HY + 28, 8, 5, -0.4, hex("#ffffff", 0.75));
// open slurping mouth with tongue lolling out to the left
ellipse(HX - 10, HY + 80, 43, 35, 0.1, hex("#7a2e35"));
ellipse(HX - 10, HY + 94, 31, 18, 0, hex("#a83a44"));
bezier([[HX - 30, HY + 94], [HX - 72, HY + 126], [HX - 112, HY + 118], [HX - 122, HY + 90]], 32, PINK);
ellipse(HX - 123, HY + 88, 20, 16, -0.5, hex("#ffb3c2"));
capsule(HX - 119, HY + 82, HX - 90, HY + 106, 4, hex("#e87f96"));
poly([[HX + 21, HY + 58], [HX + 36, HY + 58], [HX + 27, HY + 79]], hex("#ffffff"));

// helmet glass, slim base ring, side lamp, highlights
disc(HX, HY - 8, 178, hex("#bfe6ff", 0.13));
ring(HX, HY - 8, 178, 9, hex("#dff3ff", 0.9));
ring(HX, HY - 8, 169, 3, hex("#ffffff", 0.5));
ellipse(HX, HY + 166, 112, 27, -0.05, METAL_DK);
ellipse(HX, HY + 159, 112, 25, -0.05, METAL);
disc(HX + 160, HY - 98, 17, METAL_DK);
disc(HX + 160, HY - 98, 11, hex("#fff2b0"));
glow(HX + 160, HY - 98, 68, hex("#ffe9a0"), 0.5);
bezier([[HX - 140, HY - 98], [HX - 97, HY - 155], [HX - 30, HY - 171], [HX + 27, HY - 159]], 15, hex("#ffffff", 0.55));
bezier([[HX + 130, HY + 64], [HX + 150, HY + 14], [HX + 148, HY - 32], [HX + 128, HY - 68]], 9, hex("#ffffff", 0.3));
// cool rim light where the window glow catches the suit
bezier([[510, 556], [484, 660], [508, 784], [580, 852]], 10, hex("#aee2ff", 0.55));

// ---- ramen cup, tilted, broth sloshing toward the rim
const CUPX = 326, CUPY = 702;
glow(CUPX, CUPY - 60, 195, hex("#ffb347"), 0.2);
poly([[CUPX - 120, CUPY - 80], [CUPX + 124, CUPY - 106], [CUPX + 85, CUPY + 110], [CUPX - 79, CUPY + 120]],
  (x, y) => lerpCol(hex("#ffffff"), hex("#ffd9c9"), (y - (CUPY - 92)) / 215));
poly([[CUPX - 110, CUPY - 32], [CUPX + 116, CUPY - 58], [CUPX + 110, CUPY - 20], [CUPX - 104, CUPY + 6]], RED);
poly([[CUPX - 94, CUPY + 50], [CUPX + 100, CUPY + 26], [CUPX + 94, CUPY + 56], [CUPX - 90, CUPY + 80]], TEAL);
disc(CUPX + 2, CUPY + 6, 41, hex("#fff6df"));
ring(CUPX + 2, CUPY + 6, 41, 5, RED);
disc(CUPX + 2, CUPY + 11, 20, FUR);
poly([[CUPX - 19, CUPY - 3], [CUPX - 13, CUPY - 26], [CUPX - 2, CUPY - 7]], FUR_DK);
poly([[CUPX + 23, CUPY - 3], [CUPX + 17, CUPY - 26], [CUPX + 6, CUPY - 7]], FUR_DK);
disc(CUPX - 7, CUPY + 9, 3.4, INK);
disc(CUPX + 11, CUPY + 9, 3.4, INK);
ellipse(CUPX + 2, CUPY + 19, 6, 4.5, 0, INK);
ellipse(CUPX + 2, CUPY - 94, 126, 35, -0.1, hex("#fff8ec"));
ellipse(CUPX + 2, CUPY - 94, 114, 29, -0.1, (x) =>
  lerpCol(hex("#ffc46b"), hex("#f08c2e"), (x - (CUPX - 112)) / 224));
for (let i = 0; i < 9; i++) {
  const nx = CUPX - 86 + i * 21;
  bezier([[nx, CUPY - 90], [nx + 12, CUPY - 126], [nx + 31, CUPY - 122], [nx + 35, CUPY - 92]],
    8, i % 2 ? NOODLE : NOODLE_DK);
}
// broth blob escaping over the left rim
disc(CUPX - 116, CUPY - 66, 15, BROTH);
disc(CUPX - 121, CUPY - 71, 5, hex("#ffffff", 0.8));

// ---- escaping noodle tangle: slurp strands, zero-g loops, visor strand
bezier([[CUPX + 68, CUPY - 112], [472, 518], [522, 468], [HX - 36, HY + 84]], 11, NOODLE_DK);
bezier([[CUPX + 68, CUPY - 112], [472, 518], [522, 468], [HX - 36, HY + 84]], 6, NOODLE);
bezier([[CUPX + 42, CUPY - 120], [442, 498], [502, 500], [HX - 47, HY + 97]], 8, NOODLE);
bezier([[CUPX - 62, CUPY - 112], [178, 538], [300, 468], [236, 390]], 9, NOODLE);
bezier([[236, 390], [194, 328], [292, 298], [330, 354]], 9, NOODLE_DK);
bezier([[330, 354], [363, 403], [286, 430], [260, 390]], 8, NOODLE);
bezier([[CUPX + 98, CUPY - 98], [562, 612], [602, 702], [520, 744]], 8, NOODLE);
bezier([[520, 744], [450, 778], [450, 858], [542, 864]], 8, NOODLE_DK);
bezier([[CUPX - 98, CUPY - 72], [118, 642], [94, 762], [196, 814]], 8, NOODLE_DK);
bezier([[196, 814], [274, 852], [302, 780], [238, 752]], 7, NOODLE);
bezier([[HX - 152, HY - 42], [HX - 178, HY + 28], [HX - 160, HY + 96], [HX - 120, HY + 130]], 8, NOODLE);
disc(HX - 116, HY + 138, 9, BROTH);
disc(HX - 119, HY + 134, 3, hex("#ffffff", 0.8));
// bundle gathered at the chopstick tips
for (let i = 0; i < 5; i++) {
  bezier([[HX - 152 + i * 13, HY + 152], [HX - 170 + i * 15, HY + 96],
    [HX - 130 + i * 12, HY + 72], [HX - 98 + i * 10, HY + 108]], 7,
    i % 2 ? NOODLE : NOODLE_DK);
}
// chopsticks gripped by the reaching paw, fingers drawn over the sticks
capsule(466, 642, HX - 130, HY + 126, 10, hex("#8a5a2b"));
capsule(482, 668, HX - 106, HY + 150, 10, hex("#a06a33"));
capsule(466, 642, HX - 130, HY + 126, 4, hex("#c98d4b"));
paw(472, 656, 0.92);

// ---- floating toppings in the foreground
// halved egg drifting bottom right, yolk glossy
ellipse(908, 806, 46, 56, 0.5, hex("#ffffff"));
ellipse(908, 806, 46, 56, 0.5, (x, y) => hex("#d8c9a8", Math.max(0, (y - 826) / 95)));
disc(912, 810, 25, hex("#ffb020"));
disc(903, 799, 8, hex("#ffd76e"));
// narutomaki with pink spiral
disc(904, 634, 38, hex("#ffffff"));
ring(904, 634, 38, 6, PINK);
for (let i = 0; i < 42; i++) {
  const t = i / 42;
  const a = t * Math.PI * 4.4;
  const rr = 4 + t * 24;
  disc(904 + Math.cos(a) * rr, 634 + Math.sin(a) * rr, 4.6, hex("#ff7d9c"));
}
// spring onion rings, small and pale so they read as garnish
function onion(x: number, y: number, r: number): void {
  ring(x, y, r, r * 0.5, hex("#4cc463", 0.9));
  ring(x, y, r * 0.42, 2.6, hex("#c9f5d2", 0.9));
}
onion(138, 452, 13);
onion(850, 322, 11);
onion(516, 238, 10);
onion(736, 908, 12);
onion(116, 896, 11);
onion(428, 318, 9);
// broth droplets
const drops: [number, number, number][] = [
  [248, 558, 13], [468, 378, 10], [558, 298, 8], [148, 700, 11],
  [882, 536, 9], [420, 864, 10], [642, 924, 8], [96, 322, 9], [762, 238, 8],
];
for (const [dx, dy, dr] of drops) {
  disc(dx, dy, dr, hex("#ffb347", 0.9));
  disc(dx - dr * 0.35, dy - dr * 0.35, dr * 0.32, hex("#ffffff", 0.85));
}
// steam hearts drifting sideways, as steam does up here
function heart(x: number, y: number, s: number, color: Col): void {
  disc(x - s * 0.42, y, s * 0.52, color);
  disc(x + s * 0.42, y, s * 0.52, color);
  poly([[x - s * 0.9, y + s * 0.18], [x + s * 0.9, y + s * 0.18], [x, y + s * 1.25]], color);
}
heart(452, 450, 17, hex("#ff8fa5", 0.9));
heart(510, 390, 12, hex("#ffb3c2", 0.85));
heart(884, 400, 13, hex("#ff8fa5", 0.8));
for (const [sx, sy, ss] of [[118, 148, 14], [952, 182, 12], [518, 128, 10], [88, 962, 12], [962, 902, 14]] as [number, number, number][]) {
  poly([[sx, sy - ss], [sx + ss * 0.28, sy - ss * 0.28], [sx + ss, sy], [sx + ss * 0.28, sy + ss * 0.28],
    [sx, sy + ss], [sx - ss * 0.28, sy + ss * 0.28], [sx - ss, sy], [sx - ss * 0.28, sy - ss * 0.28]],
    hex("#ffe9a0", 0.9));
}
scan(0, 0, SIZE, SIZE, () => true, (x, y) => {
  const d = Math.hypot(x - 512, y - 512) / 760;
  return [4, 8, 24, Math.max(0, d - 0.72) * 0.55];
});

// ---- downsample the supersampled buffer and encode PNG
const raw = Buffer.alloc(SIZE * (SIZE * 4 + 1));
for (let y = 0; y < SIZE; y++) {
  const rowOff = y * (SIZE * 4 + 1);
  raw[rowOff] = 0;
  for (let x = 0; x < SIZE; x++) {
    let r = 0, g = 0, b = 0;
    for (let dy = 0; dy < SS; dy++) {
      for (let dx = 0; dx < SS; dx++) {
        const i = ((y * SS + dy) * W + (x * SS + dx)) * 4;
        r += pixels[i]; g += pixels[i + 1]; b += pixels[i + 2];
      }
    }
    const o = rowOff + 1 + x * 4;
    raw[o] = Math.round(r / (SS * SS));
    raw[o + 1] = Math.round(g / (SS * SS));
    raw[o + 2] = Math.round(b / (SS * SS));
    raw[o + 3] = 255;
  }
}
const CRC_TABLE = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c;
}
function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8;
ihdr[9] = 6;
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);
mkdirSync(dirname(OUT_PATH), { recursive: true });
writeFileSync(OUT_PATH, png);
console.log(`wrote ${OUT_PATH} (${png.length} bytes, ${SIZE}x${SIZE})`);
