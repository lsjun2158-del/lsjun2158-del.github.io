// 휴대폰 한 대. 앱이 서버로 보내는 요청과 실시간 연결을 바깥 페이지의 체험용 서버로 돌린다. 기기의 저장소는 이 창 안에만 있다
{
  const host = window.parent;
  const waiting = new Map();
  let last = 0;
  const ask = (type, data, transfer) => new Promise((done) => { waiting.set(++last, done); host.postMessage({ demo: type, id: last, ...data }, '*', transfer); });

  class Shelf {
    #m = new Map();
    get length() { return this.#m.size; }
    key(i) { return [...this.#m.keys()][i] ?? null; }
    getItem(k) { return this.#m.get(String(k)) ?? null; }
    setItem(k, v) { this.#m.set(String(k), String(v)); }
    removeItem(k) { this.#m.delete(String(k)); }
    clear() { this.#m.clear(); }
  }
  for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(window, name, { value: new Shelf(), configurable: true });
  // 두 휴대폰은 서로 다른 기기다. 한쪽에서 로그아웃해도 다른 쪽은 그대로여야 한다
  Object.defineProperty(window, 'BroadcastChannel', { value: undefined, configurable: true });

  // 지금 보는 화면 맨 위에 설정, 알림, 대화, 꾸미기, 글씨체 단추가 있는지 바깥 페이지에 알린다. 감춘 단추라서 부모로 알아본다
  const top = (name) => [...document.querySelectorAll(`[data-testid=top-${name}]`)].find((e) => e.parentElement.getClientRects().length > 0 && !e.closest('[inert]') && !(name === 'pen' && e.closest('[aria-hidden=true]')) && e.getAttribute('aria-disabled') !== 'true' && !e.disabled);
  let told = '';
  setInterval(() => {
    const now = { settings: !!top('settings'), edit: !!top('edit'), talk: !!top('talk'), bell: !!top('bell'), pen: !!top('pen'), news: (top('bell')?.childElementCount ?? 0) > 1, word: (top('talk')?.childElementCount ?? 0) > 1 };
    if (JSON.stringify(now) === told) return;
    told = JSON.stringify(now);
    host.postMessage({ demo: 'top', ...now }, '*');
  }, 150);

  // ── 마우스로 끌어서 넘기기 ──
  // 브라우저는 손가락으로 밀 때만 화면을 움직인다. 컴퓨터에서도 휴대폰처럼 누른 채 끌면 움직이게 한다
  const slides = (e, axis) => {
    const [size, room, flow] = axis === 'y' ? ['scrollHeight', 'clientHeight', 'overflowY'] : ['scrollWidth', 'clientWidth', 'overflowX'];
    for (let n = e; n && n !== document.body; n = n.parentElement) {
      const css = getComputedStyle(n);
      // 스스로 끌기를 쓰는 곳(3D 지도, 그림판)은 건드리지 않는다
      if (css.touchAction === 'none') return null;
      if (n[size] > n[room] + 1 && /auto|scroll/.test(css[flow])) return n;
    }
    return null;
  };
  let hold = null;
  let justDragged = false;
  window.addEventListener('pointerdown', (e) => {
    justDragged = false;
    hold = e.pointerType === 'mouse' && e.button === 0 && !e.target.closest('input, textarea, [contenteditable=true]') ? { x: e.clientX, y: e.clientY, target: e.target, box: null } : null;
  }, true);
  window.addEventListener('pointermove', (e) => {
    if (!hold) return;
    if (!(e.buttons & 1)) { letGo(); return; }
    const [dx, dy] = [e.clientX - hold.x, e.clientY - hold.y];
    if (!hold.box) {
      if (Math.hypot(dx, dy) < 7) return;
      const axis = Math.abs(dy) >= Math.abs(dx) ? 'y' : 'x';
      const box = slides(hold.target, axis);
      if (!box) { hold = null; return; }
      Object.assign(hold, { box, axis, from: axis === 'y' ? box.scrollTop : box.scrollLeft, snap: box.style.scrollSnapType });
      box.style.scrollSnapType = 'none';
      document.documentElement.style.userSelect = 'none';
      getSelection()?.removeAllRanges();
    }
    if (hold.axis === 'y') hold.box.scrollTop = hold.from - dy; else hold.box.scrollLeft = hold.from - dx;
  }, true);
  const letGo = () => {
    if (hold?.box) { hold.box.style.scrollSnapType = hold.snap; document.documentElement.style.userSelect = ''; justDragged = true; }
    hold = null;
  };
  window.addEventListener('pointerup', letGo, true);
  window.addEventListener('pointercancel', letGo, true);
  // 끌고 난 자리의 단추가 눌리지 않게 한다
  window.addEventListener('click', (e) => { if (justDragged && e.isTrusted) { e.stopImmediatePropagation(); e.preventDefault(); } justDragged = false; }, true);
  window.addEventListener('dragstart', (e) => e.preventDefault(), true);

  // ── 요청 ──
  const blobs = new Map();
  const make = URL.createObjectURL.bind(URL);
  URL.createObjectURL = (b) => { const u = make(b); if (b instanceof Blob) blobs.set(u, b); return u; };
  const drop = URL.revokeObjectURL.bind(URL);
  URL.revokeObjectURL = (u) => { blobs.delete(u); drop(u); };
  const real = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    const url = String(input?.url ?? input);
    if (blobs.has(url)) return new Response(blobs.get(url));
    if (!url.startsWith('http://demo.invalid/')) return real(input, init);
    let body = init.body ?? null;
    if (body && typeof body !== 'string') body = await new Response(body).arrayBuffer();
    if (init.signal?.aborted) throw new DOMException('aborted', 'AbortError');
    const r = await ask('fetch', { method: init.method ?? 'GET', url, headers: Object.fromEntries(new Headers(init.headers)), body });
    return new Response(r.body, { status: r.status, headers: r.headers });
  };
  /** 사진 주소. 서버 주소 대신 이 창에서 만든 주소를 준다 */
  const shown = new Map();
  window.__demoPhoto = async (bucket, path) => {
    const key = `${bucket}/${path}`;
    if (!shown.has(key)) shown.set(key, ask('file', { key }).then((r) => (r.bytes ? URL.createObjectURL(new Blob([r.bytes], { type: 'image/jpeg' })) : null)));
    return shown.get(key);
  };

  /** 사진을 알아보는 일은 바깥 페이지가 한다. 두 휴대폰이 모델 하나를 함께 쓴다 */
  window.__demoEye = async (pixels) => {
    const r = await ask('eye', { pixels });
    if (!r.found) throw new Error('eye');
    return r.found;
  };

  // ── 실시간 ──
  const sockets = new Set();
  window.WebSocket = class {
    static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
    CONNECTING = 0; OPEN = 1; CLOSING = 2; CLOSED = 3;
    readyState = 0; bufferedAmount = 0; binaryType = 'arraybuffer'; topics = new Map(); listeners = {};
    constructor(url) { this.url = url; sockets.add(this); setTimeout(() => { this.readyState = 1; this.#fire('open', {}); }); }
    addEventListener(type, f) { (this.listeners[type] ??= []).push(f); }
    removeEventListener(type, f) { this.listeners[type] = (this.listeners[type] ?? []).filter((x) => x !== f); }
    #fire(type, e) { this[`on${type}`]?.(e); for (const f of this.listeners[type] ?? []) f(e); }
    push(topic, event, payload, ref = null) { if (this.readyState === 1) this.#fire('message', { data: JSON.stringify([this.topics.get(topic) ?? null, ref, topic, event, payload]) }); }
    send(raw) {
      if (typeof raw !== 'string') {
        const [bytes, text] = [new Uint8Array(raw), new TextDecoder()];
        const [, a, b, c, d, e] = bytes;
        const at = 7 + a + b;
        const [topic, event] = [text.decode(bytes.slice(at, at + c)), text.decode(bytes.slice(at + c, at + c + d))];
        host.postMessage({ demo: 'cast', topic, event, payload: JSON.parse(text.decode(bytes.slice(at + c + d + e))) }, '*');
        return;
      }
      const [join, ref, topic, event] = JSON.parse(raw);
      if (event === 'phx_join') this.topics.set(topic, join);
      if (event !== 'broadcast') setTimeout(() => this.push(topic, 'phx_reply', { status: 'ok', response: event === 'phx_join' ? { postgres_changes: [] } : {} }, ref));
      if (event === 'phx_join') setTimeout(() => host.postMessage({ demo: 'join', topic }, '*'));
      if (event === 'phx_leave') { this.topics.delete(topic); host.postMessage({ demo: 'leave', topic }, '*'); }
    }
    close(code = 1000, reason = '') { if (this.readyState === 3) return; this.readyState = 3; sockets.delete(this); for (const topic of this.topics.keys()) host.postMessage({ demo: 'leave', topic }, '*'); setTimeout(() => this.#fire('close', { code, reason, wasClean: true })); }
  };

  window.addEventListener('message', (e) => {
    const { source, data } = e;
    if (source !== host || !data?.demo) return;
    // expo-linking 은 창에 오는 모든 메시지를 '새 주소로 열림'으로 보고 첫 화면으로 보낸다. 우리 메시지는 여기서 끝낸다
    e.stopImmediatePropagation();
    if (data.demo === 'alone') document.documentElement.classList.toggle('alone', data.on);
    if (data.demo === 'press') top(data.name)?.click();
    if (data.demo === 'answer') { waiting.get(data.id)?.(data); waiting.delete(data.id); }
    if (data.demo === 'signal') for (const s of sockets) if (s.topics.has(data.topic)) s.push(data.topic, data.event, data.payload);
  });

  ask('hello', {}).then(({ session }) => {
    localStorage.setItem('dodandodan-auth', JSON.stringify(session));
    const s = document.createElement('script');
    s.src = 'app.js';
    document.body.append(s);
  });
}
