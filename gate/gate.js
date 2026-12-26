/* WMW 대문의 점들
   - 점 수만 개가 WMW 를 이룬다. 카드에 올리면 흩어져 그 프로젝트의 화면이 된다 (WebGL)
   - 올린 카드 둘레로 점이 흐른다 (2D)
   - 폰처럼 마우스가 없으면 7초마다 한 프로젝트씩 저절로 펼친다
   - WebGL 이 없거나 스크립트가 죽어도 글자와 카드는 그대로 보인다 */
(() => {
  const gate = document.querySelector('#gate'), word = gate.querySelector('h1 b'), nav = gate.querySelector('.groups');
  const cards = [...gate.querySelectorAll('.c')], BG = ['climb-bg', 'dodan-bg', 'mono-bg'].map((n) => `gate/${n}.webp`);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const layer = (cls) => { const c = document.createElement('canvas'); c.className = cls; c.setAttribute('aria-hidden', 'true'); gate.append(c); return c; };
  const box = (el) => { const g = gate.getBoundingClientRect(), r = el.getBoundingClientRect(); return { x: r.left - g.left, y: r.top - g.top, w: r.width, h: r.height }; };
  const random = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  const VS = `#version 300 es
precision highp float; precision highp int;
in vec2 aLetter, aGrid, aSeed; out vec4 vColor;
uniform vec2 uSize, uMouse; uniform float uTime, uDpr, uOpen, uCell, uFont, uMix; uniform sampler2D uImg0, uImg1, uImg2; uniform vec3 uAspect; uniform int uFrom, uTo; uniform vec4 uNav;
vec2 cover(vec2 p, float a){ float s = uSize.x / uSize.y; vec2 k = s > a ? vec2(1., a / s) : vec2(s / a, 1.); return (p - .5) * k + .5; }
vec3 world(int i, vec2 p){ return i == 0 ? textureLod(uImg0, cover(p, uAspect.x), 1.).rgb * 1.25 : i == 1 ? textureLod(uImg1, cover(p, uAspect.y), 1.).rgb : textureLod(uImg2, cover(p, uAspect.z), 1.).rgb * 1.35; }
void main(){
  float k = clamp(uOpen * 1.7 - aSeed.x * .7, 0., 1.); k = k * k * (3. - 2. * k);
  vec2 L = aLetter + vec2(sin(uTime * .9 + aSeed.x * 40.), cos(uTime * .8 + aSeed.y * 40.)) * 1.1; L.y += sin(aLetter.x * .012 + uTime * 1.1) * uFont * .012;
  float rise = fract(uTime * .11 + aSeed.x * 7.); bool flies = aSeed.y > .93; if (flies) L += vec2(sin(aSeed.x * 99. + uTime * .4) * 30., -rise * uFont * .55) * rise;
  vec2 d = L - uMouse; float push = exp(-dot(d, d) / (uFont * uFont * .075)); L += normalize(d + .01) * push * uFont * .24 * (.5 + aSeed.x);
  vec2 G = aGrid * uSize, p = mix(L, G, k) + vec2(cos(aSeed.x * 6.28 + k * 4.), sin(aSeed.x * 6.28 + k * 4.)) * sin(k * 3.1416) * (60. + aSeed.y * 220.);
  vec2 u = (aGrid - .5) * .95 + .5; vec3 w = mix(world(uFrom, u), world(uTo, u), smoothstep(aSeed.x * .6, aSeed.x * .6 + .4, uMix));
  vec2 e = abs(G - uNav.xy) - uNav.zw; w *= mix(.17, 1., smoothstep(-30., 70., max(e.x, e.y)));
  float gr = clamp((aLetter.x / uSize.x - .2) * 1.5, 0., 1.); vec3 l = mix(vec3(.97, .95, 1.), mix(vec3(.55, .40, 1.), vec3(.80, .60, 1.), gr), smoothstep(.35, 1., aSeed.y) * .85); l = mix(l, vec3(1.), push * .7);
  vColor = vec4(mix(l, w * 1.15, k), mix((.55 + .45 * aSeed.x) * (flies ? 1. - rise : 1.), 1., k));
  gl_Position = vec4(p.x / uSize.x * 2. - 1., 1. - p.y / uSize.y * 2., 0., 1.); gl_PointSize = mix(1.3 + aSeed.x * 1.5, uCell, k) * uDpr;
}`;
  const FS = `#version 300 es
precision highp float; in vec4 vColor; out vec4 o;
void main(){ float a = smoothstep(.5, .34, length(gl_PointCoord - .5)) * vColor.a; o = vec4(vColor.rgb * a, a); }`;

  const S = { open: 0, from: 0, to: 0, mix: 1, mouse: [-999, -999], aim: [-999, -999], hot: -1, auto: false, time: 0 };
  const heat = [0, 0, 0];
  const light = (i) => { S.hot = i; cards.forEach((c, k) => c.classList.toggle('hot', k === i)); if (i >= 0 && i !== S.to) { S.from = S.open < 0.05 ? i : S.to; S.to = i; S.mix = 0; } };

  /* ── 글자 점 ── */
  function makeDots() {
    const cv = layer('dots'), g = cv.getContext('webgl2', { antialias: false, alpha: false }); if (!g) { cv.remove(); return null; }
    const pr = g.createProgram();
    for (const [t, src] of [[g.VERTEX_SHADER, VS], [g.FRAGMENT_SHADER, FS]]) { const s = g.createShader(t); g.shaderSource(s, src); g.compileShader(s); g.attachShader(pr, s); }
    g.linkProgram(pr); if (!g.getProgramParameter(pr, g.LINK_STATUS)) { console.error('대문 점:', g.getProgramInfoLog(pr)); cv.remove(); return null; } g.useProgram(pr);
    const loc = {}, U = (n) => loc[n] ?? (loc[n] = g.getUniformLocation(pr, n)), buf = g.createBuffer(), aspect = [1, 1, 1]; let n = 0;
    BG.forEach((src, i) => { const tex = g.createTexture(); g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, tex); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, 1, 1, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array([20, 17, 34, 255])); g.generateMipmap(g.TEXTURE_2D); g.uniform1i(U('uImg' + i), i);
      const im = new Image(); im.onload = () => { g.activeTexture(g.TEXTURE0 + i); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, im); g.generateMipmap(g.TEXTURE_2D); aspect[i] = im.width / im.height; }; im.src = src; });
    cv.addEventListener('webglcontextlost', () => gate.classList.remove('on'));
    g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); g.clearColor(0.028, 0.026, 0.042, 1);
    return {
      size(W, H) {
        const dpr = Math.min(devicePixelRatio || 1, W < 700 ? 1.75 : 1.5); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); g.viewport(0, 0, cv.width, cv.height);
        const r = box(word), fs = parseFloat(getComputedStyle(word).fontSize), c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
        const font = `800 ${fs}px Pretendard, system-ui, sans-serif`, gap = -0.03 * fs, pad = Math.ceil(fs * 0.1), cap = fs * 0.72; x.font = font; const ws = [...'WMW'].map((ch) => x.measureText(ch).width), tw = ws.reduce((a, v) => a + v + gap, -gap);
        c.width = Math.ceil(tw + pad * 2); c.height = Math.ceil(cap + pad * 2); x.font = font; let cx = pad; [...'WMW'].forEach((ch, i) => { x.fillText(ch, cx, pad + cap); cx += ws[i] + gap; });
        const left = r.x + r.w / 2 - c.width / 2, top = r.y + r.h / 2 - c.height / 2, px = x.getImageData(0, 0, c.width, c.height).data, ink = []; for (let i = 3, k = 0; i < px.length; i += 4, k++) if (px[i] > 130) ink.push(k); if (!ink.length) return;
        const cell = Math.sqrt(W * H / (W < 700 ? 34000 : 80000)), nx = Math.ceil(W / cell), ny = Math.ceil(H / cell), rnd = random(7), order = Array.from({ length: nx * ny }, (_, i) => i); n = nx * ny;
        for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
        const d = new Float32Array(n * 6); for (let i = 0; i < n; i++) { const k = ink[Math.floor(rnd() * ink.length)], q = order[i]; d.set([left + k % c.width + rnd(), top + Math.floor(k / c.width) + rnd(), (q % nx + 0.5) / nx, (Math.floor(q / nx) + 0.5) / ny, rnd(), rnd()], i * 6); }
        g.bindBuffer(g.ARRAY_BUFFER, buf); g.bufferData(g.ARRAY_BUFFER, d, g.STATIC_DRAW); ['aLetter', 'aGrid', 'aSeed'].forEach((a, i) => { const l = g.getAttribLocation(pr, a); g.enableVertexAttribArray(l); g.vertexAttribPointer(l, 2, g.FLOAT, false, 24, i * 8); });
        const q = box(nav); g.uniform2f(U('uSize'), W, H); g.uniform1f(U('uDpr'), dpr); g.uniform1f(U('uCell'), cell * 1.12); g.uniform1f(U('uFont'), fs); g.uniform4f(U('uNav'), q.x + q.w / 2, q.y + q.h / 2, q.w / 2 + 20, q.h / 2 + 12);
      },
      draw() { g.uniform1f(U('uTime'), S.time); g.uniform2f(U('uMouse'), ...S.mouse); g.uniform1f(U('uOpen'), S.open); g.uniform1f(U('uMix'), S.mix); g.uniform1i(U('uFrom'), S.from); g.uniform1i(U('uTo'), S.to); g.uniform3f(U('uAspect'), ...aspect); g.clear(g.COLOR_BUFFER_BIT); if (n) g.drawArrays(g.POINTS, 0, n); },
    };
  }

  /* ── 올린 카드 둘레의 점 ── */
  function makeRim() {
    const cv = layer('rim'), x = cv.getContext('2d'), run = [0, 0, 0]; let W = 0, H = 0, rims = [], clean = true;
    return {
      size(w, h) { W = w; H = h; const dpr = Math.min(devicePixelRatio || 1, 2); cv.width = W * dpr; cv.height = H * dpr; x.setTransform(dpr, 0, 0, dpr, 0, 0);
        rims = cards.map((c, i) => { const r = box(c), len = 2 * (r.w + r.h), rnd = random(5 + i); return { ...r, len, dots: Array.from({ length: Math.round(len / 1.3) }, () => [rnd() * len, (rnd() + rnd() + rnd() - 1.5) * 7, rnd()]) }; }); },
      draw(dt) { const any = heat.some((v) => v > 0.01); if (!any && clean) return; x.clearRect(0, 0, W, H); clean = !any;
        rims.forEach((r, i) => { const h = heat[i]; if (h < 0.01) return; run[i] += dt * (90 + 130 * h);
          for (const [s0, off, k] of r.dots) { const s = (s0 + run[i] * (0.6 + k * 0.7)) % r.len, a = s < r.w ? [r.x + s, r.y + off] : s < r.w + r.h ? [r.x + r.w - off, r.y + s - r.w] : s < 2 * r.w + r.h ? [r.x + 2 * r.w + r.h - s, r.y + r.h - off] : [r.x + off, r.y + r.len - s]; const z = 1.2 + k * 1.5; x.globalAlpha = h * (0.35 + 0.65 * (0.5 + 0.5 * Math.cos((s / r.len - S.time * 0.12) * 12.566))); x.fillStyle = k > 0.6 ? '#fff' : k > 0.3 ? '#C9B6FF' : '#8D68FF'; x.fillRect(a[0] - z / 2, a[1] - z / 2, z, z); } });
        x.globalAlpha = 1; },
    };
  }

  cards.forEach((c, i) => { const on = () => { S.auto = false; light(i); }, off = () => light(-1); c.addEventListener('pointerenter', on); c.addEventListener('pointerleave', off); c.addEventListener('focus', () => c.matches(':focus-visible') && on()); c.addEventListener('blur', off); });
  if (still) return;                                   // 움직임을 줄인 사용자에게는 글자와 카드만
  gate.addEventListener('pointermove', (e) => { const r = gate.getBoundingClientRect(); S.aim = [e.clientX - r.left, e.clientY - r.top]; if (S.mouse[0] < -500) S.mouse = [...S.aim]; });

  document.fonts.load('800 100px Pretendard', 'WMW').catch(() => {}).then(() => {
    const dots = makeDots(), rim = makeRim(); let W = 0, H = 0;
    const size = () => { const w = gate.clientWidth, h = gate.clientHeight; if (w === W && h === H) return; W = w; H = h; dots?.size(W, H); rim.size(W, H); };
    size(); new ResizeObserver(size).observe(gate); if (dots) { gate.classList.add('on'); }
    let last = performance.now();
    const tick = (now) => { const dt = Math.min(0.05, (now - last) / 1000); last = now; S.time += dt; const e = 1 - Math.exp(-dt * 5);
      S.mouse = S.mouse.map((v, i) => v + (S.aim[i] - v) * e); S.mix = Math.min(1, S.mix + dt / 1.2); S.open += ((S.hot >= 0 ? 1 : 0) - S.open) * (1 - Math.exp(-dt * 2.6)); heat.forEach((v, i) => { heat[i] = v + ((S.hot === i ? 1 : 0) - v) * (1 - Math.exp(-dt * 6)); });
      dots?.draw(); rim.draw(dt); requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    if (innerWidth < 700 || matchMedia('(hover: none)').matches) { let k = 0; setInterval(() => { if (document.hidden || S.hot >= 0) return; S.auto = true; light(k++ % 3); setTimeout(() => { if (S.auto) light(-1); }, 3200); }, 7000); }
  });
})();
