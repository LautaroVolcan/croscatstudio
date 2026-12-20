/* croscat studio · hero
   The robot is drawn with particles (WebGL2) sampled from the photo and its depth map.
   A circular lens follows the cursor and shows the real photo with zoom, chromatic aberration and red guides.
   Without WebGL2, or with "reduce motion", the static photo is shown instead. */
(() => {
  'use strict';

  const CONFIG = {
    image: 'assets/img/robot-hero.webp',
    depth: 'assets/img/robot-depth.png',
    focus: { x: 1, y: 0.3 },          // framing anchor (like object-position: right 30%)
    focusMobile: { x: 0.72, y: 0.3 },
    head: { x: 0.70, y: 0.24 },        // head centre in the photo (0-1), for the automatic lens
    lumThreshold: 0.06,                // below this is background
    bgGap: 7,                          // background dot spacing (CSS px)
    lens: { radius: 150, radiusMobile: 105, cursorRadius: 13, mag: 1.12 },
    introMs: 2200,
    idleMs: 2500,                      // with no mouse movement, the lens goes automatic
  };

  const root = document.documentElement;
  const hero = document.querySelector('.hero');
  const canvas = document.querySelector('.hero__gl');
  if (!hero || !canvas) return;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const gl = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: true, alpha: true });
  if (!gl) { root.classList.add('no-gl'); return; }

  // ---------- Shaders ----------
  const POINT_VS = `#version 300 es
  in vec2 a_pos; in float a_lum; in float a_depth; in float a_seed; in float a_kind; in float a_red;
  uniform vec2 u_res; uniform float u_dpr, u_time, u_intro, u_scroll, u_gap, u_motion, u_dim;
  uniform vec3 u_ptr; uniform vec2 u_par; uniform vec4 u_lens;
  out float v_alpha; out float v_red; out float v_glow;
  void main() {
    float isR = a_kind;
    vec2 p = a_pos;

    // Intro: robot particles gather from a scattered cloud
    float t = clamp(u_intro * 1.35 - a_seed * 0.35, 0.0, 1.0);
    t = 1.0 - pow(1.0 - t, 3.0);
    vec2 scatter = vec2(cos(a_seed * 91.3), sin(a_seed * 57.7)) * (160.0 + a_seed * 420.0);
    p += scatter * (1.0 - t) * isR;

    // Depth parallax (closer parts move more)
    p += u_par * (a_depth * a_depth) * 16.0 * isR;

    // Subtle breathing
    p += vec2(sin(u_time * 0.7 + a_seed * 40.0), cos(u_time * 0.6 + a_seed * 33.0)) * (0.25 + 0.35 * isR) * u_motion;

    // The cursor pushes the particles
    vec2 d = p - u_ptr.xy;
    float dist = length(d);
    float R = mix(110.0, 150.0, isR);
    float f = smoothstep(R, 0.0, dist) * u_ptr.z;
    p += (d / max(dist, 0.001)) * f * mix(12.0, 26.0, isR);

    // Scroll: the robot breaks up towards the top right, like the logo dot
    float s = u_scroll;
    p += vec2(1.0, -1.0) * s * s * (120.0 + a_seed * 900.0) * isR;

    vec2 clip = (p / u_res) * 2.0 - 1.0;
    gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);

    float size = isR > 0.5 ? u_gap * mix(0.38, 1.05, a_lum) : 1.15;

    // Per-particle twinkle and rare sparkles
    float tw = 0.72 + 0.28 * sin(u_time * (0.5 + 2.6 * fract(a_seed * 17.3)) + a_seed * 44.0) * u_motion;
    float spark = pow(max(0.0, sin(u_time * 0.31 + a_seed * 97.0)), 80.0) * u_motion;

    // Light sweep: a soft band that travels up and down the bust
    float yN = a_pos.y / u_res.y - 0.22 * (a_pos.x / u_res.x);
    float bandC = mix(-0.15, 0.95, 0.5 + 0.5 * sin(u_time * 0.42));
    float band = exp(-pow((yN - bandC) / 0.085, 2.0)) * u_motion * isR;
    float breath = 1.0 + 0.10 * sin(u_time * 0.6) * u_motion;
    v_glow = band;

    float a = isR > 0.5
      ? (0.22 + 0.78 * a_lum) * t * (1.0 - s * 0.95) * u_dim * (0.84 + 0.16 * tw) * breath * (1.0 + 1.1 * band)
      : (0.07 + 0.07 * tw + 0.55 * spark);
    size *= 1.0 + 0.35 * band;
    gl_PointSize = max(size * u_dpr, 1.0);

    // No particles inside the lens: the photo shows there
    float lr = u_lens.z * u_lens.w;
    if (lr > 30.0) a *= smoothstep(lr - 4.0, lr + 3.0, length(p - u_lens.xy));

    v_alpha = a;
    v_red = a_red * isR;
  }`;

  const POINT_FS = `#version 300 es
  precision mediump float;
  in float v_alpha; in float v_red; in float v_glow;
  out vec4 o;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float m = smoothstep(0.5, 0.36, length(c));
    vec3 cream = vec3(0.953, 0.867, 0.831);
    vec3 red = vec3(0.86, 0.27, 0.23);
    vec3 col = mix(cream, red, clamp(v_red, 0.0, 1.0) * 0.85);
    col = mix(col, vec3(1.0), clamp(v_glow, 0.0, 1.0) * 0.6);   // the sweep whitens the dots
    float a = v_alpha * m;
    o = vec4(col * a, a);
  }`;

  const LENS_VS = `#version 300 es
  void main() {
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
  }`;

  const LENS_FS = `#version 300 es
  precision highp float;
  uniform sampler2D u_img;
  uniform vec2 u_res; uniform float u_dpr, u_time, u_mag;
  uniform vec4 u_cover;   // scale, offsetX, offsetY
  uniform vec2 u_imgSize;
  uniform vec4 u_lens;    // x, y, radius, on
  out vec4 o;
  void main() {
    vec2 sp = vec2(gl_FragCoord.x, u_res.y * u_dpr - gl_FragCoord.y) / u_dpr;
    vec2 c = u_lens.xy;
    float r = u_lens.z * u_lens.w;
    if (r < 1.0) discard;
    vec2 v = sp - c;
    float d = length(v);
    if (d > r + 2.0) discard;
    float k = clamp(d / r, 0.0, 1.0);

    // Zoom with slight lens curvature
    vec2 q = c + v / u_mag * (1.0 - 0.10 * k * k);
    vec2 uv = (q - u_cover.yz) / (u_cover.x * u_imgSize);
    vec2 dir = v / max(r, 1.0);
    float ca = 0.0045 * k * k;
    vec3 col = vec3(
      texture(u_img, uv + dir * ca).r,
      texture(u_img, uv).g,
      texture(u_img, uv - dir * ca).b
    );
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) col = vec3(0.043, 0.027, 0.031);

    vec3 red = vec3(0.698, 0.216, 0.188) * 1.45;

    // Guides: contour lines that bend with the lens
    float g = 0.0;
    for (int i = -2; i <= 2; i++) {
      float yy = float(i) * r * 0.34 + sin(sp.x * 0.025 + u_time * 0.5 + float(i) * 1.7) * 5.0;
      float l = abs(v.y - yy * (1.0 - 0.18 * k));
      g = max(g, smoothstep(1.1, 0.0, l) * (i == 0 ? 0.85 : 0.45));
    }
    // Dashed vertical axis
    float dash = step(0.5, fract(sp.y / 7.0));
    g = max(g, smoothstep(0.9, 0.0, abs(v.x)) * dash * 0.55);
    col = mix(col, red, g * 0.75 * smoothstep(30.0, 90.0, r));

    // Rim
    float ring = smoothstep(1.6, 0.0, abs(d - (r - 0.8)));
    col = mix(col, red, ring);

    col *= 1.0 - 0.22 * k * k * k;
    // Small lens (cursor mode): only the red ring, no fill
    float fill = smoothstep(24.0, 70.0, r);
    float a = smoothstep(r + 1.0, r - 1.0, d) * max(fill, ring);
    o = vec4(col * a, a);
  }`;

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  function program(vs, fs) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const name = gl.getActiveUniform(p, i).name;
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  }

  let pointsProg, lensProg;
  try {
    pointsProg = program(POINT_VS, POINT_FS);
    lensProg = program(LENS_VS, LENS_FS);
  } catch (err) {
    console.warn('[hero] WebGL unavailable:', err);
    root.classList.add('no-gl');
    return;
  }

  // ---------- Resources ----------
  const loadImage = (src) => new Promise((res, rej) => {
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => res(im);
    im.onerror = rej;
    im.src = src;
  });

  const STRIDE = 7; // x, y, lum, depth, seed, kind, red
  const vao = gl.createVertexArray();
  const vbo = gl.createBuffer();
  const lensVao = gl.createVertexArray();
  let count = 0;
  let photo, depthImg, tex;

  const state = {
    W: 0, H: 0, dpr: 1, gap: 3, cover: { s: 1, x: 0, y: 0 },
    ptr: { x: -9999, y: -9999, tx: -9999, ty: -9999, k: 0, last: 0, over: false, inside: false, touch: false },
    par: { x: 0, y: 0 },
    lens: { x: 0, y: 0, r: CONFIG.lens.radius, on: 0 },
    introStart: 0, scroll: 0, visible: true, running: false,
  };

  function setupAttributes() {
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    const names = ['a_pos', 'a_lum', 'a_depth', 'a_seed', 'a_kind', 'a_red'];
    const sizes = [2, 1, 1, 1, 1, 1];
    let off = 0;
    names.forEach((n, i) => {
      const loc = gl.getAttribLocation(pointsProg.p, n);
      if (loc >= 0) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, sizes[i], gl.FLOAT, false, STRIDE * 4, off * 4);
      }
      off += sizes[i];
    });
    gl.bindVertexArray(null);
  }

  // Samples the photo and depth on a grid and builds the particles
  function buildPoints() {
    const { W, H } = state;
    const mobile = W < 820;
    const focus = mobile ? CONFIG.focusMobile : CONFIG.focus;
    const iw = photo.naturalWidth, ih = photo.naturalHeight;
    const s = Math.max(W / iw, H / ih);
    state.cover = { s, x: (W - iw * s) * focus.x, y: (H - ih * s) * focus.y };

    // Wider spacing on large screens to keep the particle count in check
    const gap = Math.min(4.2, Math.max(2.6, W / 520));
    state.gap = gap;

    const sample = (img, cols, rows, cell) => {
      const c = document.createElement('canvas');
      c.width = cols; c.height = rows;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, cols, rows);
      ctx.setTransform(1 / cell, 0, 0, 1 / cell, 0, 0);
      ctx.drawImage(img, state.cover.x, state.cover.y, iw * s, ih * s);
      return ctx.getImageData(0, 0, cols, rows).data;
    };

    const cols = Math.ceil(W / gap), rows = Math.ceil(H / gap);
    const px = sample(photo, cols, rows, gap);
    const dp = sample(depthImg, cols, rows, gap);
    const thr = CONFIG.lumThreshold;
    const data = [];
    const mask = new Uint8Array(cols * rows);
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    const rnd = mulberry32(7);

    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const k = (j * cols + i) * 4;
        const r = px[k], g = px[k + 1], b = px[k + 2];
        const L = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        if (L < thr) continue;
        const lum = Math.pow(Math.min(1, (L - thr) / 0.8), 0.75);
        const red = Math.max(0, Math.min(1, ((r - (g + b) / 2) / 255) * 3));
        const jx = (rnd() - 0.5) * gap * 0.7, jy = (rnd() - 0.5) * gap * 0.7;
        mask[j * cols + i] = 1;
        const x = (i + 0.5) * gap + jx, y = (j + 0.5) * gap + jy;
        data.push(x, y, lum, dp[k] / 255, rnd(), 1, red);
        if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
      }
    }

    // Robot bounds: the lens only follows the mouse inside them
    state.bounds = { x0: bx0 - 40, y0: by0 - 40, x1: bx1 + 40, y1: by1 + 40 };
    state.mask = { data: mask, cols, rows, gap };

    // Background: faint dots where the robot isn't
    const bg = CONFIG.bgGap;
    const bcols = Math.ceil(W / bg), brows = Math.ceil(H / bg);
    for (let j = 0; j < brows; j++) {
      for (let i = 0; i < bcols; i++) {
        const x = (i + 0.5) * bg, y = (j + 0.5) * bg;
        const ci = Math.min(cols - 1, Math.floor(x / gap)), cj = Math.min(rows - 1, Math.floor(y / gap));
        const k = (cj * cols + ci) * 4;
        const L = (0.2126 * px[k] + 0.7152 * px[k + 1] + 0.0722 * px[k + 2]) / 255;
        if (L >= thr) continue;
        data.push(x + (rnd() - 0.5) * 2, y + (rnd() - 0.5) * 2, 0, 0, rnd(), 0, 0);
      }
    }

    const arr = new Float32Array(data);
    count = arr.length / STRIDE;
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
  }

  // Is there robot within `rad` px of (x, y)? Sparse check on the sampling grid.
  function nearRobot(x, y, rad) {
    const m = state.mask;
    if (!m) return false;
    const ci = Math.floor(x / m.gap), cj = Math.floor(y / m.gap), n = Math.ceil(rad / m.gap);
    for (let j = cj - n; j <= cj + n; j += 2) {
      if (j < 0 || j >= m.rows) continue;
      for (let i = ci - n; i <= ci + n; i += 2) {
        if (i < 0 || i >= m.cols) continue;
        if (m.data[j * m.cols + i]) return true;
      }
    }
    return false;
  }

  function mulberry32(a) {
    return () => {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function resize() {
    const rect = hero.getBoundingClientRect();
    state.W = Math.round(rect.width);
    state.H = Math.round(rect.height);
    state.dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(state.W * state.dpr);
    canvas.height = Math.round(state.H * state.dpr);
    if (photo) buildPoints();
  }

  // ---------- User input ----------
  window.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    const p = state.ptr;
    p.touch = e.pointerType === 'touch';
    p.cx = e.clientX; p.cy = e.clientY;
    if (p.touch) return;
    p.tx = x; p.ty = y;
    if (p.x < -9000) { p.x = x; p.y = y; }
    p.inside = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
    p.over = !!(e.target.closest && e.target.closest('a, button, .nav'));
    p.last = performance.now();
    kick();
  }, { passive: true });
  document.documentElement.addEventListener('mouseleave', () => { state.ptr.inside = false; });

  const updateScroll = () => {
    const rect = hero.getBoundingClientRect();
    const p = state.ptr;
    if (p.cx !== undefined && !p.touch) {
      p.tx = p.cx - rect.left; p.ty = p.cy - rect.top;
      p.inside = p.tx >= 0 && p.ty >= 0 && p.tx <= rect.width && p.ty <= rect.height;
    }
    state.scroll = Math.min(1, Math.max(0, -rect.top / rect.height));
    kick();
  };
  window.addEventListener('scroll', updateScroll, { passive: true });

  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { resize(); kick(); }, 150);
  });

  new IntersectionObserver((entries) => {
    state.visible = entries[0].isIntersecting;
    kick();
  }).observe(hero);
  document.addEventListener('visibilitychange', kick);

  // ---------- Drawing ----------
  const lerp = (a, b, t) => a + (b - a) * t;

  function frame(now) {
    state.running = false;
    if (!state.visible || document.hidden) return;

    const { W, H, dpr, cover, ptr, lens } = state;
    const t = now / 1000;
    const intro = reduceMotion ? 1 : Math.min(1, (now - state.introStart) / CONFIG.introMs);

    // Cursor and lens. Inside the hero the lens IS the cursor:
    // a small ring over empty space that opens into the magnifier over the robot.
    const active = ptr.inside && !ptr.touch;
    ptr.x = lerp(ptr.x, ptr.tx, 0.18);
    ptr.y = lerp(ptr.y, ptr.ty, 0.18);
    const pushing = active && now - ptr.last < CONFIG.idleMs;
    ptr.k = lerp(ptr.k, pushing ? 1 : 0, 0.08);

    const b = state.bounds;
    const onRobot = b && ptr.tx > b.x0 && ptr.tx < b.x1 && ptr.ty > b.y0 && ptr.ty < b.y1 && nearRobot(ptr.tx, ptr.ty, 36);
    const fullR = W < 820 ? CONFIG.lens.radiusMobile : CONFIG.lens.radius;
    let lx, ly, lensTarget, rTarget = fullR;
    if (active) {
      lx = ptr.tx; ly = ptr.ty;
      lensTarget = ptr.over ? 0 : 1;          // over a link the native pointer shows instead
      if (!onRobot) rTarget = CONFIG.lens.cursorRadius;
    } else {
      // Automatic mode (mouse outside the hero, or touch): the lens roams over the head
      const hx = cover.x + CONFIG.head.x * photo.naturalWidth * cover.s;
      const hy = cover.y + CONFIG.head.y * photo.naturalHeight * cover.s;
      lx = hx + Math.sin(t * 0.45) * 90;
      ly = hy + Math.sin(t * 0.7 + 1.2) * 55;
      lensTarget = reduceMotion ? 0 : 1;
    }
    if (intro < 1 && !active) lensTarget = 0;
    if (!active) lensTarget *= Math.max(0, 1 - state.scroll * 4);  // the roaming lens fades out on scroll
    lens.x = lerp(lens.x || lx, lx, active ? 0.35 : 0.04);
    lens.y = lerp(lens.y || ly, ly, active ? 0.35 : 0.04);
    lens.r = lerp(lens.r, rTarget, 0.14);
    lens.on = lerp(lens.on, lensTarget, active ? 0.25 : 0.1);

    const px = active ? (ptr.x / W - 0.5) * 2 : Math.sin(t * 0.3) * 0.3;
    const py = active ? (ptr.y / H - 0.5) * 2 : Math.cos(t * 0.25) * 0.2;
    state.par.x = lerp(state.par.x, px, 0.05);
    state.par.y = lerp(state.par.y, py, 0.05);

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // Particles
    const pu = pointsProg.u;
    gl.useProgram(pointsProg.p);
    gl.uniform2f(pu.u_res, W, H);
    gl.uniform1f(pu.u_dpr, dpr);
    gl.uniform1f(pu.u_time, t);
    gl.uniform1f(pu.u_intro, intro);
    gl.uniform1f(pu.u_scroll, reduceMotion ? 0 : state.scroll);
    gl.uniform1f(pu.u_gap, state.gap);
    gl.uniform1f(pu.u_motion, reduceMotion ? 0 : 1);
    gl.uniform1f(pu.u_dim, W < 820 ? 0.45 : 1);  // on mobile the robot sits behind the text
    gl.uniform3f(pu.u_ptr, ptr.x, ptr.y, reduceMotion ? 0 : ptr.k);
    gl.uniform2f(pu.u_par, reduceMotion ? 0 : -state.par.x, reduceMotion ? 0 : -state.par.y);
    gl.uniform4f(pu.u_lens, lens.x, lens.y, lens.r, lens.on);
    gl.bindVertexArray(vao);
    gl.drawArrays(gl.POINTS, 0, count);

    // Lens
    if (lens.on > 0.01) {
      const lu = lensProg.u;
      gl.useProgram(lensProg.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(lu.u_img, 0);
      gl.uniform2f(lu.u_res, W, H);
      gl.uniform1f(lu.u_dpr, dpr);
      gl.uniform1f(lu.u_time, t);
      gl.uniform1f(lu.u_mag, CONFIG.lens.mag);
      gl.uniform4f(lu.u_cover, cover.s, cover.x, cover.y, 0);
      gl.uniform2f(lu.u_imgSize, photo.naturalWidth, photo.naturalHeight);
      gl.uniform4f(lu.u_lens, lens.x, lens.y, lens.r, lens.on);
      gl.bindVertexArray(lensVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindVertexArray(null);

    // With reduced motion, only redraw when something changes
    const settling = Math.abs(lens.on - lensTarget) > 0.01 || Math.abs(lens.r - rTarget) > 0.5 || ptr.k > 0.01;
    if (!reduceMotion || settling) kick();
  }

  function kick() {
    if (state.running || !photo) return;
    state.running = true;
    requestAnimationFrame(frame);
  }

  // ---------- Start ----------
  Promise.all([loadImage(CONFIG.image), loadImage(CONFIG.depth)])
    .then(([im, dm]) => {
      photo = im; depthImg = dm;
      tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, photo);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      setupAttributes();
      resize();
      updateScroll();
      state.introStart = performance.now();
      kick();
    })
    .catch((err) => {
      console.warn('[hero] Could not load images:', err);
      root.classList.add('no-gl');
    });
})();
