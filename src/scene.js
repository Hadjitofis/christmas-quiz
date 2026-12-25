// A small software 3D renderer. The room is ray cast once per resize; the tree
// is thousands of needles redrawn each frame, then everything is dithered down
// to a fixed palette at low resolution.
const Scene = (() => {
  const canvas = document.getElementById('scene');
  const ctx = canvas.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const EYE = 1.45, DIST = 5, WALL = 1.5;
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

  // ---- palette ----
  const PAL = ('0d0a14 1a1020 2a121c 3d1218 540b0e 74181a 9e2a2b c4453a e0705a ' +
    '24140f 3a2016 543020 70432a 8f5a35 b07845 cf9a5c e6bd7e f6dca0 fff3b0 fffbe3 ' +
    '7a3a12 a85a18 e09f3e f5c04a ffe07a 0b1a18 10291f 194028 275833 3b7440 5c9450 8fb868 ' +
    '10182c 1a2a48 2b4568 335c67 5a8a94 a5c8cc e4eef0 4a4048 7a6c70 b0a098 201e26 302e38 5c5862').split(' ')
    .map((h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)));
  const LUT = new Uint32Array(32768);
  for (let i = 0; i < 32768; i++) {
    const r = (i >> 10) * 8 + 4, g = ((i >> 5) & 31) * 8 + 4, b = (i & 31) * 8 + 4;
    let best = 1e9, c = PAL[0];
    for (const p of PAL) {
      const d = 3 * (p[0] - r) ** 2 + 4 * (p[1] - g) ** 2 + 2 * (p[2] - b) ** 2;
      if (d < best) { best = d; c = p; }
    }
    LUT[i] = (255 << 24) | (c[2] << 16) | (c[1] << 8) | c[0];
  }
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v - 7.5) * 1.5);

  // ---- tree, in its own space ----
  const LOW = 0.42, TOP = 2.55;
  const radius = (y) => 0.98 * Math.pow(Math.max(0, 1 - (y - LOW) / (TOP - LOW)), 0.86) + 0.03;
  const BULB = [[255, 190, 80], [235, 70, 50], [255, 236, 170], [110, 200, 190]];
  const BALL = [[224, 159, 62], [190, 45, 45], [240, 222, 150], [90, 150, 160], [200, 60, 50], [230, 170, 70], [240, 222, 150]];
  const bulbs = [];
  for (let i = 0; i < 70; i++) {
    const k = Math.sqrt(i / 70), y = TOP - 0.12 - k * (TOP - LOW - 0.16), a = i * 0.47;
    const r = radius(y) * 1.07;
    bulbs.push({ x: Math.cos(a) * r, y: y - 0.03, z: Math.sin(a) * r, c: BULB[i % 4], g: i % 7 });
  }
  const balls = [2.02, 1.72, 1.45, 1.2, 0.98, 0.8, 0.66].map((y, i) => {
    const a = i * 2.4 + 4.4, r = radius(y) * 1.06;
    return { x: Math.cos(a) * r, y: y - 0.04, z: Math.sin(a) * r, c: BALL[i], g: i };
  });
  const needles = [];
  const addNeedle = (x, y, z, lum) => {
    let near = 0.05, bulb = -1;
    bulbs.forEach((b, i) => {
      const d = (b.x - x) ** 2 + (b.y - y) ** 2 + (b.z - z) ** 2;
      if (d < near) { near = d; bulb = i; }
    });
    needles.push({ x, y, z, lum, bulb, glow: bulb < 0 ? 0 : (1 - near / 0.05) ** 2 });
  };
  for (let t = 0; t < 17; t++) {
    const y0 = LOW + 0.1 + (TOP - LOW - 0.12) * (t / 17), R = radius(y0) * 1.1, count = Math.round(5 + R * 10);
    for (let b = 0; b < count; b++) {
      const a = ((b + rnd() * 0.5) / count) * Math.PI * 2 + t, len = R * (0.76 + rnd() * 0.3), by = y0 + (rnd() - 0.5) * 0.15;
      const n = Math.round(40 + 85 * R);
      for (let i = 0; i < n; i++) {
        const s = Math.sqrt(rnd()), spread = 0.12 * (1.15 - s) + 0.025, side = (rnd() - 0.5) * 2 * spread;
        const lift = rnd() * 0.05, rr = s * len;
        addNeedle(Math.cos(a) * rr - Math.sin(a) * side, by + 0.13 - 0.42 * s * R - 0.05 * s + 0.12 * s * s * R + lift - Math.abs(side) * 0.4,
          Math.sin(a) * rr + Math.cos(a) * side, 0.16 + 0.55 * s * s + lift * 6 + rnd() * 0.12);
      }
    }
  }
  const star = [];
  for (let i = 0; i < 1500; i++) {
    const a = rnd() * Math.PI * 2, sector = Math.PI / 5;
    const m = Math.abs((((a + Math.PI / 2) % (2 * sector)) + 2 * sector) % (2 * sector) - sector) / sector;
    const edge = 0.085 + 0.125 * Math.pow(m, 1.6), s = Math.sqrt(rnd()), face = i % 2 ? 1 : -1;
    star.push({ x: Math.cos(a) * edge * s, y: 2.7 - Math.sin(a) * edge * s * -1, z: face * 0.055 * (1 - s), f: face,
      lum: 0.72 + 0.28 * Math.sin(a * 5) * (1 - s * 0.4) });
  }

  // ---- room ----
  const presents = [
    { x: 0.36, z: -0.56, w: 0.27, h: 0.34, d: 0.22, a: 0.35, c: [158, 42, 43], r: [255, 236, 170] },
    { x: 0.12, z: -1.0, w: 0.2, h: 0.2, d: 0.2, a: -0.3, c: [70, 125, 130], r: [224, 159, 62] },
    { x: 0.7, z: -0.86, w: 0.27, h: 0.17, d: 0.2, a: -0.2, c: [236, 205, 130], r: [158, 42, 43] },
  ].map((p) => ({ ...p, cos: Math.cos(p.a), sin: Math.sin(p.a) }));
  // The dog, sitting up and looking at you. Ellipsoids: x, y, z, then radii, then part.
  const DOG = [-0.6, -0.95], DS = 1.12;
  const dog = [[0, 0.34, 0.04, 0.19, 0.3, 0.17, 'coat'], [0, 0.43, -0.06, 0.155, 0.2, 0.13, 'coat'], [0, 0.6, -0.03, 0.11, 0.13, 0.11, 'coat'],
    [0, 0.77, -0.08, 0.125, 0.12, 0.12, 'head'], [0, 0.705, -0.19, 0.072, 0.062, 0.09, 'muzzle'], [0, 0.735, -0.272, 0.028, 0.02, 0.02, 'nose'],
    [0, 0.0, 0, 0.42, 0.07, 0.33, 'cushion']];
  for (const s of [-1, 1]) dog.push(
    [s * 0.17, 0.16, 0.05, 0.13, 0.15, 0.2, 'coat'], [s * 0.115, 0.22, -0.14, 0.047, 0.22, 0.05, 'leg'],
    [s * 0.12, 0.075, -0.19, 0.056, 0.04, 0.07, s < 0 ? 'toes' : 'white'], [s * 0.225, 0.075, -0.1, 0.05, 0.04, 0.08, 'white'],
    [s * 0.15, 0.835, -0.06, 0.075, 0.032, 0.04, 'ear'], [s * 0.22, 0.785, -0.06, 0.037, 0.06, 0.03, 'ear'],
    [s * 0.05, 0.795, -0.185, 0.019, 0.018, 0.02, 'eye']);
  for (const e of dog) for (let i = 0; i < 6; i++) e[i] *= DS;
  const COAT = [132, 88, 62], WHITE = [250, 238, 214];
  function dogPaint(part, x, y, z) {
    if (part === 'cushion') return [224, 104, 96];
    if (part === 'eye') return [255, 206, 96];
    if (part === 'nose') return [44, 24, 24];
    if (part === 'ear') return [146, 96, 66];
    if (part === 'muzzle') return y < 0.672 ? [92, 58, 44] : [160, 108, 78];
    if (part === 'white' || (part === 'toes' && z < -0.225)) return WHITE;
    if (part === 'coat' && z < -0.04 && y > 0.27 && y < 0.67) {
      const w = 0.045 + 0.05 * Math.max(0, 1 - Math.abs(y - 0.42) / 0.14) + 0.02 * Math.sin(y * 45);
      if (Math.abs(x) < w) return hash(Math.floor(x / 0.02), Math.floor(y / 0.02)) > 0.84 ? [150, 104, 80] : WHITE;
    }
    return COAT;
  }
  // The couch, her, and the tan dog getting a belly rub. Everything is in the
  // couch's own space: seat top at y = 0.49, front towards -z.
  const COUCH = [-1.72, -0.5], CA = 0.2;
  const SKIN = [255, 184, 122], HAIR = [74, 42, 32], SHIRT = [122, 86, 84], PANTS = [122, 126, 134];
  const TAN = [214, 136, 66], CREAM = [246, 208, 156], LEATHER = [58, 55, 64];
  const couch = [ // centre, half size
    [0, 0.2, -0.03, 0.95, 0.16, 0.4], [0, 0.42, -0.1, 0.82, 0.07, 0.38],
    [0, 0.6, 0.33, 0.95, 0.36, 0.1], [0, 0.74, 0.2, 0.82, 0.24, 0.07],
    [-0.92, 0.36, -0.05, 0.1, 0.32, 0.43], [0.92, 0.36, -0.05, 0.1, 0.32, 0.43],
  ];
  const E = (x, y, z, a, b, d, c) => ({ e: [x, y, z, a, b, d], c });
  const C = (a, b, r, c) => ({ a, b, r, c });
  const face = (x, y, z) => {
    const u = (x + 0.45) / 0.15, v = (y - 1.31) / 0.175, m = Math.abs(u);
    if (v > 0.64 - 0.5 * u * u || z > 0.03) return HAIR;
    if (Math.abs(m - 0.42) < 0.17 && Math.abs(v - 0.4) < 0.05) return [140, 86, 62];
    if (Math.abs(m - 0.4) < 0.1 && Math.abs(v - 0.09) < 0.11) return [44, 24, 24];
    if (m < 0.29 && Math.abs(v + 0.4) < 0.06) return [255, 250, 236];
    if (m < 0.36 - 0.6 * Math.max(0, -0.46 - v) && v < -0.33 && v > -0.6) return [196, 70, 70];
    if (Math.abs(m - 0.62) < 0.14 && Math.abs(v + 0.16) < 0.09) return [240, 156, 122];
    return SKIN;
  };
  const shirt = (x, y, z) => {
    const u = x + 0.47;
    if (z < 0 && y > 0.76 && y < 0.92 && Math.abs(u) < 0.115) {
      const k = ((u + 0.115) % 0.06) / 0.06;
      if (y > 0.885 || Math.abs(k - (y - 0.76) * 3) < 0.34) return [222, 190, 150];
    }
    return SHIRT;
  };
  const belly = (x, y) => (y > 0.665 ? CREAM : TAN);
  const people = [
    // Her
    E(-0.45, 1.35, 0.05, 0.172, 0.18, 0.14, HAIR), E(-0.45, 1.31, 0, 0.138, 0.168, 0.14, face),
    C([-0.59, 1.36, 0.0], [-0.625, 1.12, 0.0], 0.044, HAIR), C([-0.625, 1.12, 0.0], [-0.6, 0.9, -0.09], 0.05, HAIR),
    C([-0.31, 1.36, 0.0], [-0.275, 1.12, 0.0], 0.044, HAIR), C([-0.275, 1.12, 0.0], [-0.31, 0.9, -0.09], 0.05, HAIR),
    E(-0.575, 1.215, -0.06, 0.018, 0.024, 0.02, [245, 192, 74]), E(-0.325, 1.215, -0.06, 0.018, 0.024, 0.02, [245, 192, 74]),
    C([-0.46, 1.02, 0.03], [-0.45, 1.17, 0.02], 0.045, SKIN),
    C([-0.5, 0.62, 0.02], [-0.47, 0.9, 0.03], 0.14, shirt), E(-0.47, 0.96, 0.03, 0.2, 0.09, 0.12, SHIRT),
    C([-0.66, 0.96, 0.02], [-0.76, 0.8, -0.04], 0.07, SHIRT), C([-0.76, 0.78, -0.05], [-0.68, 0.78, -0.3], 0.043, SKIN),
    C([-0.28, 0.96, 0.02], [-0.12, 0.88, -0.05], 0.07, SHIRT), C([-0.1, 0.87, -0.06], [0.2, 0.755, -0.2], 0.042, SKIN), E(0.24, 0.745, -0.21, 0.06, 0.04, 0.05, SKIN),
    C([-0.6, 0.6, -0.05], [-0.7, 0.8, -0.32], 0.1, PANTS), C([-0.7, 0.8, -0.32], [-0.68, 0.58, -0.42], 0.085, PANTS), E(-0.68, 0.53, -0.47, 0.06, 0.045, 0.09, [250, 236, 210]),
    C([-0.42, 0.59, -0.05], [-0.42, 0.57, -0.45], 0.1, PANTS), C([-0.42, 0.57, -0.47], [-0.42, 0.16, -0.52], 0.085, PANTS), E(-0.42, 0.06, -0.58, 0.065, 0.05, 0.11, [250, 236, 210]),
    // Tan dog
    C([0.04, 0.6, -0.14], [0.5, 0.61, -0.12], 0.13, belly),
    E(-0.13, 0.6, -0.3, 0.115, 0.1, 0.1, TAN), E(-0.05, 0.565, -0.39, 0.068, 0.055, 0.06, [92, 60, 52]), E(0.0, 0.57, -0.44, 0.026, 0.024, 0.024, [30, 18, 22]),
    E(-0.23, 0.7, -0.29, 0.04, 0.085, 0.03, [150, 84, 48]),
    C([0.06, 0.66, -0.2], [0.0, 0.82, -0.24], 0.042, TAN), C([0.0, 0.82, -0.24], [-0.07, 0.79, -0.3], 0.036, CREAM),
    C([0.08, 0.55, -0.27], [0.2, 0.53, -0.38], 0.042, CREAM),
    C([0.52, 0.62, -0.12], [0.6, 0.82, -0.12], 0.075, CREAM), C([0.6, 0.84, -0.12], [0.67, 1.04, -0.13], 0.038, TAN), E(0.675, 1.08, -0.13, 0.042, 0.05, 0.04, [80, 48, 40]),
    C([0.55, 0.57, -0.22], [0.38, 0.53, -0.38], 0.048, TAN), E(0.35, 0.53, -0.4, 0.045, 0.035, 0.04, [80, 48, 40]),
    C([0.64, 0.56, -0.22], [0.7, 0.5, -0.46], 0.04, [184, 100, 48]), C([0.7, 0.5, -0.48], [0.66, 0.24, -0.53], 0.055, [184, 100, 48]),
  ];
  const HX = 2.4; // centre of the hearth

  function wall(x, y) {
    const wx = x + 2.1, wy = y - 1.85;
    if (Math.abs(wx) < 1.08 && wy < 0.95 && wy > 0.89) return [150, 95, 50, 0];
    const gather = 0.5 + 0.2 * Math.max(0, 1 - Math.abs(wy + 0.3) * 1.6);
    if (Math.abs(wx) > gather && Math.abs(wx) < 0.95 && wy < 0.9 && wy > -0.95) {
      const f = 0.76 + 0.24 * Math.sin(wx * 48), tie = Math.abs(wy + 0.3) < 0.035 ? 0.55 : 1;
      return [222 * f * tie, 146 * f * tie, 60 * f * tie, 0];
    }
    if (Math.abs(wx) < 0.66 && Math.abs(wy) < 0.72) {
      if (Math.abs(wx) > 0.59 || Math.abs(wy) > 0.65 || Math.abs(wx) < 0.025 || Math.abs(wy - 0.1) < 0.025) return [205, 165, 110, 0];
      return [0, 0, 0, 1];
    }
    if (Math.abs(wx) < 0.74 && wy < -0.7 && wy > -0.8) return [215, 175, 120, 0];
    if (y < 0.12) return [120, 74, 44, 0];
    if (y < 0.86) {
      const u = (((x / 0.34) % 1) + 1) % 1, g = 0.86 + 0.14 * hash(Math.floor(x / 0.34), 3);
      const e = u < 0.07 ? 0.5 : u < 0.13 ? 1.2 : 1;
      return [128 * g * e, 78 * g * e, 46 * g * e, 0];
    }
    if (y < 0.93) return [165, 104, 60, 0];
    const cx = x / 0.3, cy = y / 0.3, odd = Math.floor(cy) & 1;
    const u = (((cx + odd * 0.5) % 1) + 1) % 1 - 0.5, v = (cy % 1) - 0.5;
    if (Math.abs(u) * 1.5 + Math.abs(v) < 0.2) return [196, 120, 70, 0];
    return [132, 44, 42, 0];
  }
  function brick(x, y) {
    const row = Math.floor(y / 0.105), u = x / 0.25 + (row & 1) * 0.5, fu = u - Math.floor(u), fv = y / 0.105 - row;
    if (fu < 0.07 || fv < 0.14) return [92, 66, 58];
    const k = 0.8 + 0.3 * hash(Math.floor(u), row);
    return [128 * k, 66 * k, 48 * k];
  }
  function stocking(x, y, c) {
    const v = 1.3 - y;
    if (v < 0 || v > 0.46) return null;
    if (v < 0.1 && Math.abs(x) < 0.1) return [248, 232, 195];
    if (v < 0.32 && Math.abs(x) < 0.078) return c;
    if (v >= 0.3 && x > -0.17 && x < 0.078 && (x + 0.06) ** 2 / 0.0135 + (v - 0.37) ** 2 / 0.0075 < 1) return x < -0.11 ? [248, 232, 195] : c;
    return null;
  }

  function trace(dx, dy) {
    // Rays start at (0, EYE, -DIST) and have dz = 1, so t is also the depth.
    let soft = 1, t = DIST + WALL, n = [0, 0, -1], y = EYE + dy * t, c = wall(dx * t, y), kind = c[3];
    if (dy < 0) {
      const tf = -EYE / dy;
      if (tf < t) {
        t = tf; n = [0, 1, 0]; kind = 0;
        const x = dx * t, z = t - DIST, e = Math.hypot(x / 1.75, (z + 0.35) / 1.15);
        if (e < 1) {
          c = e > 0.94 ? [240, 215, 150] : e > 0.8 ? [158, 42, 43] : e > 0.74 ? [240, 215, 150] : e > 0.55 ? [60, 100, 104] : e > 0.5 ? [224, 159, 62] : [150, 40, 42];
          const w = 0.9 + 0.16 * hash(Math.floor(x * 40), Math.floor(z * 40));
          c = c.map((v) => v * w);
        } else {
          const p = Math.floor(z / 0.24 + 40), u = x / 1.3 + hash(p, 1) * 5, k = 0.8 + 0.3 * hash(p, Math.floor(u));
          const seam = (z / 0.24 + 40) % 1 < 0.07 || u - Math.floor(u) < 0.012 ? 0.5 : 1;
          const grain = 0.94 + 0.1 * Math.sin(x * 9 + Math.sin(z * 60) * 2);
          c = [150, 92, 52].map((v) => v * k * seam * grain);
        }
        const shade = Math.hypot(x, z) / 0.95;
        if (shade < 1) c = c.map((v) => v * (0.45 + 0.55 * shade));
      }
    }
    const box = (bx, by, bz, w, h, d, cos, sin, paint) => {
      const ox = -bx, oz = -DIST - bz;
      const o = [ox * cos - oz * sin, EYE - by, ox * sin + oz * cos], r = [dx * cos - sin, dy, dx * sin + cos], s = [w, h, d];
      let a = -1e9, b = 1e9, ax = 0;
      for (let i = 0; i < 3; i++) {
        if (Math.abs(r[i]) < 1e-9) { if (Math.abs(o[i]) > s[i]) return; continue; }
        const inv = 1 / r[i], q = Math.abs(s[i] * inv), lo = -o[i] * inv - q;
        if (lo > a) { a = lo; ax = i; }
        b = Math.min(b, -o[i] * inv + q);
      }
      if (a > b || a <= 0 || a >= t) return;
      const p = o.map((v, i) => v + r[i] * a), m = [0, 0, 0];
      m[ax] = -Math.sign(r[ax]);
      const out = paint(p, ax);
      if (!out) return;
      t = a; c = out; kind = out[3] || 0;
      n = [m[0] * cos + m[2] * sin, m[1], -m[0] * sin + m[2] * cos];
    };
    // Hearth
    box(HX, 0.68, 1.32, 0.8, 0.68, 0.18, 1, 0, (p, ax) => {
      const yy = p[1] + 0.68;
      if (ax === 2) {
        if (Math.abs(p[0]) < 0.42 && yy > 0.08 && yy < 0.7 + 0.16 * Math.sqrt(Math.max(0, 1 - (p[0] / 0.42) ** 2))) return [p[0] / 0.42, (yy - 0.08) / 0.78, 0, 2];
        const s = stocking(p[0] + 0.6, yy, [216, 150, 58]) || stocking(p[0] - 0.62, yy, [70, 125, 118]);
        if (s) return s;
      }
      return brick(ax === 0 ? p[2] : p[0] + 5, yy);
    });
    box(HX, 1.42, 1.25, 0.92, 0.06, 0.27, 1, 0, () => [150, 92, 52]);
    box(HX, 0.035, 0.98, 0.86, 0.035, 0.2, 1, 0, () => [122, 108, 104]);
    for (const [x, h] of [[-0.62, 0.16], [-0.48, 0.1], [0.62, 0.13]]) box(HX + x, 1.48 + h, 1.2, 0.035, h, 0.035, 1, 0, () => [250, 236, 200]);
    box(HX + 0.1, 1.66, 1.3, 0.17, 0.18, 0.05, 1, 0, (p, ax) => {
      const r = Math.hypot(p[0], p[1]);
      if (ax !== 2 || r > 0.13) return [112, 64, 36];
      return (Math.abs(p[0]) < 0.014 && p[1] > 0) || (Math.abs(p[1]) < 0.014 && p[0] > 0 && p[0] < 0.08) ? [40, 20, 20] : [250, 236, 200];
    });
    // Presents
    for (const p of presents) {
      box(p.x, p.h, p.z, p.w, p.h, p.d, p.cos, p.sin, (q, ax) =>
        Math.abs(q[0]) < 0.035 && ax !== 0 ? p.r : Math.abs(q[2]) < 0.035 && ax !== 2 ? p.r : p.c);
      for (const s of [-1, 1]) box(p.x + s * 0.06, p.h * 2 + 0.035, p.z, 0.055, 0.035, 0.03, p.cos, p.sin, () => p.r);
    }
    // Tree basket
    {
      const A = dx * dx + 1, B = -DIST, C = DIST * DIST - 0.3 * 0.3, D = B * B - A * C;
      if (D > 0) {
        const tc = (-B - Math.sqrt(D)) / A, yy = EYE + dy * tc;
        if (tc < t && yy > 0 && yy < 0.32) {
          const x = dx * tc, z = tc - DIST, an = Math.floor(Math.atan2(z, x) * 9), ro = Math.floor(yy / 0.045);
          t = tc; kind = 0; n = [x / 0.3, 0, z / 0.3];
          c = (an + ro) & 1 ? [176, 118, 66] : [126, 78, 42];
        }
      }
    }
    if (dx < -0.12 && dx > -0.76 && dy < 0.14) {
      const cos = Math.cos(CA), sin = Math.sin(CA);
      for (const [x, yy, z, w, h, d] of couch) {
        const before = t;
        box(COUCH[0] + x * cos - z * sin, yy, COUCH[1] + x * sin + z * cos, w, h, d, cos, -sin, (q, ax) => {
          const edge = ax === 1 || q[1] > h - 0.025, seam = ax === 2 && Math.abs(Math.abs(q[0]) - w) < 0.018;
          return LEATHER.map((v) => v * (seam ? 0.45 : edge ? 1.6 : 1));
        });
        if (t < before) soft = 0.75;
      }
      const wx = -COUCH[0], wz = -DIST - COUCH[1];
      const o = [wx * cos + wz * sin, EYE, wz * cos - wx * sin], q = [dx * cos + sin, dy, cos - dx * sin];
      const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2], sub = (u, v) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]];
      const qq = dot(q, q);
      const hit = (tc, m, paint) => {
        if (!(tc > 0 && tc < t)) return;
        const l = Math.hypot(...m), k = m.map((v) => v / l);
        t = tc; kind = 0; soft = 0.36; n = [k[0] * cos - k[2] * sin, k[1], k[0] * sin + k[2] * cos];
        c = typeof paint === 'function' ? paint(o[0] + q[0] * tc, o[1] + q[1] * tc, o[2] + q[2] * tc) : paint;
        if (-k[2] < 0.32) c = c.map((v) => v * 0.6);
      };
      for (const g of people) {
        if (g.e) {
          const [x, yy, z, a, b, d] = g.e, u = [(o[0] - x) / a, (o[1] - yy) / b, (o[2] - z) / d], v = [q[0] / a, q[1] / b, q[2] / d];
          const A = dot(v, v), B = dot(u, v), D = B * B - A * (dot(u, u) - 1);
          if (D < 0) continue;
          const tc = (-B - Math.sqrt(D)) / A;
          hit(tc, [(u[0] + v[0] * tc) / a, (u[1] + v[1] * tc) / b, (u[2] + v[2] * tc) / d], g.c);
        } else {
          const ba = sub(g.b, g.a), oa = sub(o, g.a), bb = dot(ba, ba), bq = dot(ba, q), bo = dot(ba, oa);
          const A = bb * qq - bq * bq, B = bb * dot(q, oa) - bo * bq, D = B * B - A * (bb * dot(oa, oa) - bo * bo - g.r * g.r * bb);
          if (D < 0) continue;
          let tc = (-B - Math.sqrt(D)) / A, at = (bo + tc * bq) / bb;
          if (at < 0 || at > 1) {
            at = at < 0 ? 0 : 1;
            const oc = sub(o, at ? g.b : g.a), b2 = dot(q, oc), d2 = b2 * b2 - qq * (dot(oc, oc) - g.r * g.r);
            if (d2 < 0) continue;
            tc = (-b2 - Math.sqrt(d2)) / qq;
          }
          hit(tc, [0, 1, 2].map((i) => o[i] + q[i] * tc - g.a[i] - ba[i] * at), g.c);
        }
      }
    }
    // Turned to face the camera.
    const dl = Math.hypot(DOG[0], DIST + DOG[1]), fx = -DOG[0] / dl, fz = (DIST + DOG[1]) / dl;
    const rx = dx * fz + fx, rz = fz - dx * fx;
    for (const [ex, ey, ez, a, b, d, part] of dog) {
      const o = [-ex / a, (EYE - ey) / b, (-dl - ez) / d], r = [rx / a, dy / b, rz / d];
      const A = r[0] ** 2 + r[1] ** 2 + r[2] ** 2, B = o[0] * r[0] + o[1] * r[1] + o[2] * r[2], C = o[0] ** 2 + o[1] ** 2 + o[2] ** 2 - 1;
      const D = B * B - A * C;
      if (D < 0) continue;
      const tc = (-B - Math.sqrt(D)) / A;
      if (tc >= t) continue;
      const p = o.map((v, k) => v + r[k] * tc), l = Math.hypot(p[0] / a, p[1] / b, p[2] / d);
      const nx = p[0] / a / l, nz = p[2] / d / l;
      t = tc; kind = 0; n = [nx * fz - nz * fx, p[1] / b / l, nx * fx + nz * fz];
      soft = part === 'cushion' ? 0.7 : 0.4;
      c = dogPaint(part, (ex + p[0] * a) / DS, (ey + p[1] * b) / DS, (ez + p[2] * d) / DS);
      // A darker rim keeps the brown coat readable against the wood.
      if (part !== 'eye' && part !== 'cushion' && part !== 'ear' && -nz < 0.3) c = c.map((v) => v * 0.5);
    }
    return { t, n, c, kind, soft };
  }

  // ---- buffers ----
  let W = 0, H = 0, f = 1, cx = 0, cy = 0, img, px, alb, light, kind, uv, depth, zb, col;
  function lamp(p, n, x, y, z, k) {
    const a = x - p[0], b = y - p[1], c = z - p[2], d2 = a * a + b * b + c * c, d = Math.sqrt(d2);
    return Math.max(0, 0.3 + 0.7 * (a * n[0] + b * n[1] + c * n[2]) / d) / (1 + k * d2);
  }
  function build(cssW, cssH, sceneH) {
    const s = Math.max(2, Math.round(Math.min(cssH / 250, cssW / 170)));
    W = canvas.width = Math.ceil(cssW / s); H = canvas.height = Math.ceil(cssH / s);
    canvas.style.width = W * s + 'px'; canvas.style.height = H * s + 'px';
    const hs = sceneH / s;
    f = Math.min(hs * DIST / 3.75, W / 1.1); // wide enough for the couch and the fire
    cx = W / 2 + f * 0.075; cy = Math.min(hs - (EYE + 0.55) * f / DIST, hs * 0.62);
    img = ctx.createImageData(W, H); px = new Uint32Array(img.data.buffer);
    const N = W * H;
    alb = new Float32Array(N * 3); light = new Float32Array(N * 3); uv = new Float32Array(N * 2);
    kind = new Uint8Array(N); depth = new Float32Array(N); zb = new Float32Array(N); col = new Float32Array(N * 3);
    for (let j = 0, i = 0; j < H; j++) for (let k = 0; k < W; k++, i++) {
      const dx = (k + 0.5 - cx) / f, dy = (cy - j - 0.5) / f, h = trace(dx, dy);
      depth[i] = h.t; kind[i] = h.kind;
      const p = [dx * h.t, EYE + dy * h.t, h.t - DIST];
      if (h.kind === 1) { uv[i * 2] = p[0] + 2.1; uv[i * 2 + 1] = p[1] - 1.85; continue; }
      if (h.kind === 2) { uv[i * 2] = h.c[0]; uv[i * 2 + 1] = h.c[1]; continue; }
      alb.set(h.c.slice(0, 3), i * 3);
      light[i * 3] = 0.36 + 0.1 * Math.max(0, h.n[1]) - 0.05 * Math.abs(h.n[0]);
      if (h.t < DIST && h.n[1] < 0.9) light[i * 3] += 0.34 * Math.max(0, -h.n[2]);
      light[i * 3 + 1] = h.soft * 1.25 * lamp(p, h.n, HX, 0.6, 0.55, 0.42);
      light[i * 3 + 2] = h.soft * 1.35 * lamp(p, h.n, 0, 1.3, -0.75, 0.3);
    }
    dogEye();
  }

  // Too small to ray cast cleanly, so the tan dog's eye is set pixel by pixel:
  // a dark eye with one bright glint, the same shape at every screen size.
  function dogEye() {
    const x = -0.15, y = 0.63, z = -0.4, cos = Math.cos(CA), sin = Math.sin(CA);
    const d = DIST + COUCH[1] + x * sin + z * cos;
    const X = Math.round(cx + (COUCH[0] + x * cos - z * sin) * f / d) - 1, Y = Math.round(cy - (y - EYE) * f / d) - 1;
    const tall = f > 190 ? 3 : 2;
    for (let j = 0; j < tall; j++) for (let i = 0; i < 2; i++) {
      if (X + i < 0 || X + i >= W || Y + j < 0 || Y + j >= H) continue;
      const k = ((Y + j) * W + X + i) * 3, glint = i === 1 && j === 0;
      alb.set(glint ? [255, 246, 220] : [26, 14, 16], k);
      light.set(glint ? [1, 0, 0] : [0.5, 0, 0], k);
    }
  }

  // ---- frame ----
  const flakes = Array.from({ length: 46 }, () => [rnd() * 1.2 - 0.6, rnd() * 1.3, 0.1 + rnd() * 0.16, rnd() * 6]);
  const level = new Float32Array(7);
  let want = new Array(7).fill(false), starLevel = 0, angle = 0.4, spin = 0;
  const put = (x, y, z, r, g, b) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = y * W + x;
    if (z >= zb[i]) return;
    zb[i] = z; col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = b;
  };
  const halo = (sx, sy, z, R, c, k) => {
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
      const d = 1 - Math.hypot(x, y) / (R + 0.5), X = sx + x, Y = sy + y;
      if (d <= 0 || X < 0 || Y < 0 || X >= W || Y >= H) continue;
      const i = Y * W + X;
      if (zb[i] < z - 0.35) continue;
      const v = d * d * k;
      col[i * 3] += c[0] * v; col[i * 3 + 1] += c[1] * v; col[i * 3 + 2] += c[2] * v;
    }
  };
  function draw(time) {
    const flick = 0.92 + 0.07 * Math.sin(time * 7) + 0.05 * Math.sin(time * 12.7 + 1);
    let sum = 0;
    for (const v of level) sum += v;
    const glow = sum / 7;
    zb.set(depth);
    for (let i = 0, j = 0; i < W * H; i++, j += 3) {
      if (kind[i] === 1) {
        const x = uv[i * 2], y = uv[i * 2 + 1], hill = -0.36 + 0.09 * Math.sin(x * 4 + 1) + 0.03 * Math.sin(x * 11);
        const m = Math.hypot(x - 0.3, y - 0.42);
        let c = m < 0.12 ? [255, 243, 190] : [22 + 24 * (0.6 - y), 36 + 34 * (0.6 - y), 70 + 42 * (0.6 - y)];
        const pine = Math.abs((((x + 0.7) % 0.27) + 0.27) % 0.27 - 0.135);
        if (y < hill + 0.27 - pine * 2.4) c = [16, 38, 44];
        if (y < hill) c = [150, 184, 200];
        col[j] = c[0]; col[j + 1] = c[1]; col[j + 2] = c[2];
      } else if (kind[i] === 2) {
        const x = uv[i * 2], y = uv[i * 2 + 1];
        const lick = 0.6 * (1 - x * x) + 0.12 * Math.sin(x * 8 + time * 5) + 0.1 * Math.sin(x * 15 - time * 8.3 + y * 5);
        const v = lick - y;
        const c = y < 0.13 && Math.abs(x) < 0.75 ? (Math.sin(x * 21) > 0.5 ? [200, 80, 30] : [84, 48, 32])
          : v > 0.36 ? [255, 236, 150] : v > 0.2 ? [245, 180, 70] : v > 0.07 ? [226, 112, 40] : v > 0 ? [158, 50, 35] : [48 - 22 * y, 20, 20];
        col[j] = c[0]; col[j + 1] = c[1]; col[j + 2] = c[2];
      } else {
        const a = light[j], b = light[j + 1] * flick, t = light[j + 2] * glow;
        col[j] = alb[j] * (a * 0.98 + b * 1.25 + t * 1.2);
        col[j + 1] = alb[j + 1] * (a * 0.88 + b * 0.8 + t * 0.92);
        col[j + 2] = alb[j + 2] * (a * 1.08 + b * 0.42 + t * 0.52);
      }
    }
    for (const [x0, y0, v, ph] of flakes) {
      const y = 0.65 - ((y0 + time * v) % 1.3), x = x0 + 0.04 * Math.sin(time + ph), k = f / (DIST + WALL);
      const X = Math.floor(cx + (x - 2.1) * k), Y = Math.floor(cy - (y + 1.85 - EYE) * k);
      if (X >= 0 && X < W && Y >= 0 && Y < H && kind[Y * W + X] === 1) col.set([228, 238, 240], (Y * W + X) * 3);
    }
    for (const [x, y] of [[-0.62, 1.84], [-0.48, 1.72], [0.62, 1.78]]) {
      const k = f / (DIST + 1.2), X = Math.round(cx + (HX + x) * k), Y = Math.round(cy - (y - EYE) * k);
      halo(X, Y, 0, 5, [255, 170, 70], 0.4 * flick);
      put(X, Y, 0.1, 255, 240, 160); put(X, Y + 1, 0.1, 245, 180, 70);
    }

    const co = Math.cos(angle), si = Math.sin(angle);
    const lit = bulbs.map((b, i) => level[b.g] * (Math.sin(time * 1.7 + i * 2.3) > -0.82 ? 1 : 0.35));
    const big = Math.max(1, Math.round(f / 170));
    const pt = (p) => {
      const x = p.x * co - p.z * si, z = p.x * si + p.z * co, d = z + DIST;
      return [Math.floor(cx + x * f / d), Math.floor(cy - (p.y - EYE) * f / d), d, x, z];
    };
    for (const p of needles) {
      const [X, Y, d, x, z] = pt(p), side = x / 1.1;
      const l = p.lum * (0.8 + 0.3 * glow) * (1 + 0.32 * side - 0.22 * z), fire = Math.max(0, side) * p.lum * 34 * flick;
      let r = 44 * l + fire, g = 128 * l + fire * 0.55, b = 66 * l * (1 - 0.3 * side);
      if (p.glow) {
        const c = bulbs[p.bulb].c, k = p.glow * lit[p.bulb] * 0.72;
        r += c[0] * k; g += c[1] * k; b += c[2] * k * 0.8;
      }
      for (let a = 0; a < big; a++) { put(X, Y + a, d, r, g, b); put(X + 1, Y + a, d, r * 0.88, g * 0.9, b * 0.9); }
    }
    for (let y = 0.3; y < 0.62; y += 0.012) for (let x = -0.06; x <= 0.06; x += 0.012) {
      put(Math.floor(cx + x * f / DIST), Math.floor(cy - (y - EYE) * f / DIST), DIST - 0.05, 90 + x * 400, 54 + x * 200, 34);
    }
    for (const b of balls) {
      const [X, Y, d] = pt(b), R = 0.088 * f / d, on = level[b.g], n = Math.ceil(R);
      for (let y = -n; y <= n; y++) for (let x = -n; x <= n; x++) {
        const q = (x * x + y * y) / (R * R);
        if (q > 1) continue;
        const nx = x / R, ny = -y / R, nz = Math.sqrt(1 - q);
        const s = 0.42 + 0.5 * Math.max(0, -0.45 * nx + 0.6 * ny + 0.65 * nz), shine = (nx + 0.38) ** 2 + (ny - 0.42) ** 2 < 0.07;
        const c = b.c.map((v) => (74 * (1 - on) + v * on) * s * (0.72 + 0.5 * on));
        if (shine) { const w = 90 + 165 * on; c[0] = w; c[1] = w * 0.95; c[2] = w * 0.8; }
        put(X + x, Y + y, d - 0.09 * nz - 0.05, c[0], c[1], c[2]);
      }
      put(X, Y - Math.round(R) - 1, d - 0.05, 224, 170, 80);
    }
    bulbs.forEach((b, i) => {
      const [X, Y, d, , z] = pt(b), on = lit[i];
      // Bulbs sit on top of the needles on the near side, but behind presents.
      const seen = X >= 0 && Y >= 0 && X < W && Y < H && z < 0.15 && depth[Y * W + X] > d;
      if (!seen) return;
      const c = b.c.map((v) => 46 + (v - 46) * on);
      put(X, Y, d - 0.5, ...c.map((v) => v + 60 * on)); put(X, Y + 1, d - 0.5, ...c);
      if (big > 1) { put(X + 1, Y, d - 0.5, ...c); put(X + 1, Y + 1, d - 0.5, ...c); }
      if (on > 0.4) halo(X, Y, d, 3 + big, b.c, 0.42 * on);
    });
    for (const p of star) {
      const [X, Y, d] = pt(p), l = p.lum * (0.55 + 0.5 * starLevel) * (0.8 + 0.2 * -p.f * co);
      const c = [96 + 159 * starLevel, 78 + 122 * starLevel, 62 + 38 * starLevel];
      put(X, Y, d, c[0] * l, c[1] * l, c[2] * l); put(X + 1, Y, d, c[0] * l, c[1] * l, c[2] * l);
    }
    if (starLevel > 0.05) halo(Math.floor(cx), Math.floor(cy - (2.7 - EYE) * f / DIST), DIST, Math.round(f * 0.085), [255, 190, 90], 0.42 * starLevel);

    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      const e = BAYER[(y & 3) * 4 + (x & 3)], j = i * 3;
      const r = Math.max(0, Math.min(255, col[j] + e)), g = Math.max(0, Math.min(255, col[j + 1] + e)), b = Math.max(0, Math.min(255, col[j + 2] + e));
      px[i] = LUT[((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)];
    }
    ctx.putImageData(img, 0, 0);
  }

  let last = 0, clock = 0, held = null;
  function settle(dt) {
    const all = want.every(Boolean) ? 1 : 0;
    for (let i = 0; i < 7; i++) level[i] += ((want[i] ? 1 : 0) - level[i]) * Math.min(1, dt * 2.5);
    starLevel += (all - starLevel) * Math.min(1, dt * 1.8);
  }
  function loop(now) {
    requestAnimationFrame(loop);
    if (still.matches || !W || now - last < 62) return;
    const dt = Math.min(0.2, (now - last) / 1000);
    last = now; clock += dt;
    if (held === null) { angle += dt * 0.22 + spin; spin *= 0.86; }
    settle(dt); draw(clock);
  }
  const redraw = () => { if (still.matches && W) { settle(99); draw(1); } };
  canvas.addEventListener('pointerdown', (e) => { held = e.clientX; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (held === null) return;
    spin = (e.clientX - held) * 0.009; angle += spin; held = e.clientX; redraw();
  });
  for (const ev of ['pointerup', 'pointercancel']) canvas.addEventListener(ev, () => { held = null; });
  requestAnimationFrame(loop);

  return {
    resize(w, h, sceneH) { build(w, h, sceneH); if (still.matches) redraw(); else draw(clock); },
    light(flags) { want = Array.from({ length: 7 }, (_, i) => !!flags[i]); redraw(); },
  };
})();
