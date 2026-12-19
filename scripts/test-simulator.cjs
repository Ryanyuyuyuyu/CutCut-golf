/* Exercise the complete production IIFE with explicit network/media events.
   No production globals are added: only this VM copy exposes S and tick. */
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const assert = require('node:assert/strict');

const sourcePath = process.argv[2] || path.join(__dirname, '../docs/assets/js/main.js');
const htmlPath = path.resolve(path.dirname(sourcePath), '../../index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
// Read actual controls so typos in selectors or missing markup cannot pass in the VM.
const tags = new Map();
for (const [tag, id] of html.matchAll(/<[a-z][^>]*\sid="([^"]+)"[^>]*>/gi)) {
  assert.ok(!tags.has(id), 'Duplicate ID #' + id);
  tags.set(id, tag);
}
const modeTags = [...html.matchAll(/<button\b[^>]*\bdata-mode="[^"]+"[^>]*>/g)].map(([tag]) => tag);
const stepMarkup = html.match(/<(\w+)\b[^>]*\bid="simSteps"[^>]*>([\s\S]*?)<\/\1>/)[2];
const source = fs.readFileSync(sourcePath, 'utf8').replace(/\}\)\(\);\s*$/, 'globalThis.audit = { state: function () { return S; }, tick: tick };})();');

function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
async function flush() { for (let i = 0; i < 16; i++) await Promise.resolve(); }

function simulator(reduced = false) {
  let now = 0, nextId = 1, inClick = false;
  const timers = new Map(), elements = new Map(), observers = [];
  const animationFrames = [];
  const requests = [], objectURLs = [], revokedURLs = [];
  const playCalls = [], seekCalls = [], playErrors = [];

  class EventTarget {
    constructor() { this.listeners = {}; }
    addEventListener(type, fn, options) {
      (this.listeners[type] ||= []).push({ fn, once: !!(options && options.once) });
    }
    removeEventListener(type, fn) {
      this.listeners[type] = (this.listeners[type] || []).filter(item => item.fn !== fn);
    }
    fire(type, extra = {}) {
      const event = { type, target: this, currentTarget: this, preventDefault() {}, stopPropagation() {}, ...extra };
      for (const item of [...(this.listeners[type] || [])]) {
        if (item.once) this.removeEventListener(type, item.fn);
        item.fn.call(this, event);
      }
    }
  }
  class Element extends EventTarget {
    constructor(selector = '', tag = '') {
      super();
      this.selector = selector; this.attrs = {}; this.innerHTML = ''; this.open = false;
      this.textContent = ''; this.paused = true; this._currentTime = 0;
      this.readyState = 0; this.networkState = 0; this.error = null;
      this.clientWidth = 320; this.clientHeight = 740; this.offsetWidth = 100;
      this.rect = { top: 0, bottom: 2000, height: 2000, left: 0, right: 200, width: 200 };
      this.loadCalls = 0;
      const classes = new Set();
      this.classList = {
        add: (...xs) => xs.forEach(x => classes.add(x)),
        remove: (...xs) => xs.forEach(x => classes.delete(x)),
        toggle: (x, on) => {
          const use = on === undefined ? !classes.has(x) : on;
          use ? classes.add(x) : classes.delete(x); return use;
        },
        contains: x => classes.has(x)
      };
      this.style = { setProperty(key, value) { this[key] = value; }, removeProperty(key) { delete this[key]; } };
      for (const [, key, value] of tag.matchAll(/\s([\w-]+)(?:="([^"]*)")?/g)) {
        this.setAttribute(key, value ?? '');
      }
      this.disabled = this.hasAttribute('disabled');
      this.hidden = this.hasAttribute('hidden');
      this.muted = this.hasAttribute('muted');
      if (this.attrs.class) this.classList.add(...this.attrs.class.split(/\s+/));
      this.dataset = new Proxy({}, {
        get: (_, key) => this.getAttribute('data-' + key.replace(/[A-Z]/g, c => '-' + c.toLowerCase())),
        set: (_, key, value) => { this.setAttribute('data-' + key.replace(/[A-Z]/g, c => '-' + c.toLowerCase()), value); return true; }
      });
    }
    setAttribute(key, value) { this.attrs[key] = String(value); }
    getAttribute(key) { return this.attrs[key] ?? null; }
    hasAttribute(key) { return this.getAttribute(key) !== null; }
    removeAttribute(key) { delete this.attrs[key]; }
    get src() { return this.getAttribute('src') || ''; }
    set src(value) { this.setAttribute('src', value); }
    get currentSrc() { return this.src; }
    get currentTime() { return this._currentTime; }
    set currentTime(value) {
      if (this.selector === '#simVideo') {
        seekCalls.push({ time: value, readyState: this.readyState });
        if (this.readyState === 0) throw new Error('Cannot seek before loadedmetadata');
      }
      this._currentTime = value;
    }
    click() {
      if (this.disabled) return;
      const before = inClick; inClick = true;
      try { this.fire('click'); } finally { inClick = before; }
    }
    focus() { document.activeElement = this; }
    showModal() { this.open = true; }
    close() { if (this.open) { this.open = false; this.fire('close'); } }
    getBoundingClientRect() { return this.rect; }
    getContext() { return {}; }
    setPointerCapture() {}
    load() { this.loadCalls++; this.readyState = 0; this.error = null; }
    play() {
      playCalls.push({ time: this._currentTime, src: this.src, readyState: this.readyState, inClick });
      const error = playErrors.shift();
      if (error) { this.paused = true; return Promise.reject(error); }
      this.paused = false; return Promise.resolve();
    }
    pause() { this.paused = true; }
  }
  function get(selector) {
    if (!elements.has(selector)) {
      const tag = tags.get(selector.slice(1));
      if (/^#[\w-]+$/.test(selector)) assert.ok(tag, 'Missing control ' + selector);
      elements.set(selector, new Element(selector, tag));
    }
    return elements.get(selector);
  }
  const root = get('html'); root.setAttribute('data-lang', 'en');
  const video = get('#simVideo');
  const modes = modeTags.map(tag => new Element('', tag)).filter(el => el.classList.contains('seg-b'));
  const steps = Array.from(stepMarkup.matchAll(/<i\b/g), () => new Element());
  const window = new EventTarget();
  Object.assign(window, {
    matchMedia: query => ({ matches: query.includes('reduced-motion') ? reduced : false }),
    innerHeight: 740, devicePixelRatio: 1, scrollY: 0
  });
  const document = new EventTarget();
  Object.assign(document, {
    documentElement: root, visibilityState: 'visible', hidden: false,
    querySelector: get,
    querySelectorAll: selector => selector === '.seg-b' ? modes : selector === '#simSteps i' ? steps : [],
    createElement: () => new Element()
  });
  class IntersectionObserver {
    constructor(callback, options) { this.callback = callback; this.options = options; this.targets = []; observers.push(this); }
    observe(el) { this.targets.push(el); }
    unobserve(el) { this.targets = this.targets.filter(target => target !== el); }
    disconnect() { this.targets = []; }
  }
  window.IntersectionObserver = IntersectionObserver;
  class FakeBlob { constructor() { this.size = 2400000; this.type = 'video/mp4'; } }
  const URL = {
    createObjectURL(blob) { assert.ok(blob instanceof FakeBlob); const url = 'blob:simulator-test/' + (objectURLs.length + 1); objectURLs.push(url); return url; },
    revokeObjectURL(url) { revokedURLs.push(url); }
  };
  const fetch = (url, options) => {
    const pending = deferred();
    if (options && options.signal) {
      const abort = () => { const error = new Error('Fetch aborted'); error.name = 'AbortError'; pending.reject(error); };
      if (options.signal.aborted) abort();
      else options.signal.addEventListener('abort', abort, { once: true });
    }
    requests.push({ url, options, ...pending }); return pending.promise;
  };
  Object.assign(window, { URL, fetch });
  function timeout(fn, ms = 0) { const id = nextId++; timers.set(id, { at: now + ms, fn }); return id; }
  const context = {
    document, window, IntersectionObserver, URL, fetch, Blob: FakeBlob, Promise, AbortController, performance: { now: () => now },
    Image: class { constructor() { this.complete = false; this.naturalWidth = 0; } },
    requestAnimationFrame(fn) { animationFrames.push(fn); }, setInterval() {}, setTimeout: timeout, clearTimeout: id => timers.delete(id),
    localStorage: { setItem() {} }, console
  };
  vm.createContext(context);
  vm.runInContext(source, context, { filename: sourcePath });
  function advance(ms) {
    const end = now + ms;
    for (;;) {
      const pending = [...timers].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
      if (!pending) break;
      timers.delete(pending[0]); now = pending[1].at; pending[1].fn();
    }
    now = end;
  }
  function visible(isIntersecting) {
    const target = get('.sim-device');
    target.rect = { ...target.rect, top: isIntersecting ? 0 : 1000, bottom: isIntersecting ? 600 : 1600 };
    const io = observers.find(observer => observer.targets.includes(target));
    assert.ok(io, 'simulator must observe its visibility');
    io.callback([{ target, isIntersecting, intersectionRatio: isIntersecting ? 1 : 0 }]);
  }
  async function fetched(index = requests.length - 1, response = {}) {
    assert.ok(requests[index], 'expected a pending video fetch');
    requests[index].resolve({ ok: true, status: 200, blob: () => Promise.resolve(new FakeBlob()), ...response });
    await flush();
  }
  async function metadata() {
    video.readyState = 1; video.duration = 24; video.fire('loadedmetadata'); await flush();
  }
  async function load() { visible(true); await fetched(); await metadata(); }
  return {
    get, video, modes, steps, window, document, advance, visible, fetched, metadata, load,
    language(code) { root.setAttribute('data-lang', code); window.fire('cutcut-language'); },
    requests, objectURLs, revokedURLs, playCalls, seekCalls,
    runFrame() { const work = animationFrames.splice(0); work.forEach(fn => fn()); return work.length; },
    state: context.audit.state, tick: context.audit.tick,
    rejectPlay(name = 'NotAllowedError') { const error = new Error(name); error.name = name; playErrors.push(error); },
    select(index) {
      const delta = index - context.audit.state().cur;
      for (let i = 0; i < Math.abs(delta); i++) get(delta < 0 ? '#bPrev' : '#bNext').click();
      assert.equal(context.audit.state().cur, index);
    },
    preview() {
      if (get('#outMenu').hidden) get('#outMore').click();
      assert.equal(get('#outMenu').hidden, false);
      assert.equal(get('#bPreview').hidden, false);
      get('#bPreview').click();
      assert.equal(get('#outMenu').hidden, true);
    }
  };
}

function notice(x, message) {
  assert.equal(x.get('#simMediaNotice').hidden, false, message || 'media problem should be visible');
  assert.equal(x.get('#simMediaRetry').disabled, false, 'retry must be actionable');
  assert.match(x.get('#simMediaMessage').textContent, /[A-Za-z]/, 'English media message is readable');
}

const tests = [
  ['Timing changes apply only on Analyze Again and reset the sample decisions', async () => {
    const x = simulator(); await x.load();
    x.get('#bKeep').click(); x.advance(500);
    x.get('#bSettings').click(); assert.equal(x.video.paused, true);
    x.get('#beforeLess').click(); x.get('#afterMore').click(); x.get('#presetHigh').click();
    assert.equal(x.get('#timeBefore').value, '2.9');
    assert.equal(x.get('#timeAfter').value, '3.1');
    assert.equal(x.get('#presetHigh').getAttribute('aria-pressed'), 'true');
    assert.equal(x.state().c[0].s, 'kept'); assert.equal(x.state().c[0].start, 1);
    x.get('#bAnalyze').click(); assert.equal(x.get('#simSettings').open, false);
    assert.equal(x.get('#rvStart').textContent, '00:01.1'); assert.equal(x.video.currentTime, 1.1);
    assert.equal(x.state().c.every(c => c.s === 'pending'), true);
    assert.deepEqual(Array.from(x.state().c, c => c.end), [7.1, 15.1, 23.1]);
    assert.equal(x.get('#bUndo').disabled, true);
    x.get('#bSettings').click();
    assert.equal(x.get('#presetHigh').getAttribute('aria-pressed'), 'true');
    x.get('#presetLow').click(); x.get('#beforeMore').click(); x.get('#bCancelSettings').click();
    assert.equal(x.state().c[0].start, 1.1); assert.equal(x.video.paused, false);
    x.get('#bSettings').click(); assert.equal(x.get('#presetHigh').getAttribute('aria-pressed'), 'true');
    assert.equal(x.get('#timeBefore').value, '2.9');
  }],
  ['Prevent empty or invalid windows, allow 0.1s, and constrain long windows to the sample', () => {
    const x = simulator(), before = x.get('#timeBefore'), after = x.get('#timeAfter');
    x.get('#bSettings').click();
    for (const [a, b] of [['0', '0'], ['', '3'], ['-0.1', '1'], ['30.1', '1'], ['0.01', '3']]) {
      before.value = a; after.value = b; before.fire('input');
      assert.equal(x.get('#timeError').hidden, false);
      assert.equal(x.get('#bAnalyze').disabled, true);
    }
    before.value = '0.1'; after.value = '0'; after.fire('input');
    assert.equal(x.get('#timeError').hidden, true); x.get('#bAnalyze').click();
    assert.equal(x.get('#rvDur').textContent, '0.1 sec');
    x.get('#bSettings').click(); before.value = '30'; after.value = '30'; after.fire('input');
    x.get('#bAnalyze').click(); assert.ok(x.state().c.every(c => c.start === 0 && c.end === 24));
  }],
  ['Playing status gives way to the current decision on pause and the logo points home after saving', async () => {
    const x = simulator(); await x.load();
    x.video.fire('playing'); assert.equal(x.get('#rvPlaying').hidden, false);
    x.get('#bImpact').click(); x.video.fire('pause'); assert.equal(x.get('#rvPlaying').hidden, true);
    assert.equal(x.get('#rvStatus').hidden, false);
    x.get('#bKeep').click(); x.get('#bContinue').click(); x.get('#bFinalize').click();
    assert.equal(x.get('#simPlayback').disabled, true); x.advance(1500);
    assert.equal(x.get('#simPlayback').disabled, false); assert.equal(x.get('#homeHint').hidden, true);
    x.get('#bSave').click(); assert.equal(x.get('#homeHint').hidden, false);
    x.get('#simHome').click(); assert.equal(x.get('#homeHint').hidden, true);
    assert.equal(x.get('#homeSummary').textContent, 'Saved (demo)');
    assert.equal(x.get('#homeDuration').hidden, false);
    x.get('#bResume').click(); assert.equal(x.get('#homeHint').hidden, false);
  }],
  ['edit during Finalize cancels output', () => {
    const x = simulator(); x.get('#bKeep').click(); x.advance(500); x.get('#bContinue').click();
    x.get('#bFinalize').click(); x.get('#bEdit').click(); x.select(0); x.get('#bDiscard').click(); x.advance(1700);
    assert.equal(x.state().phase, 'review'); assert.equal(x.state().c.filter(c => c.s === 'kept').length, 0);
    assert.equal(x.get('#panelReady').hidden, true); assert.equal(x.get('#bFinalize').disabled, false);
  }],
  ['Continue cancels delayed navigation and waits for explicit Preview', async () => {
    const x = simulator(); await x.load();
    x.get('#bKeep').click(); x.get('#bContinue').click(); x.advance(500);
    assert.equal(x.state().phase, 'output'); assert.equal(x.state().cur, 0);
    assert.equal(x.video.paused, true); assert.equal(x.state().playlist, null);
    assert.equal(x.get('#outTitle').textContent, 'Kept clips only'); assert.equal(x.get('#bEdit').textContent, 'Continue Review');
    assert.equal(x.get('#outPending').hidden, false); assert.match(x.get('#outPending').textContent, /2 pending clips/);
    assert.equal(x.get('#outMenu').hidden, true); assert.equal(x.get('#outMore').getAttribute('aria-expanded'), 'false');
    x.preview(); assert.equal(x.video.paused, false);
    assert.deepEqual(Array.from(x.state().playlist, c => c.start), [1]);
    x.get('#bEdit').click(); assert.equal(x.get('#rvCount').textContent, '2 / 3');
    assert.equal(x.video.currentTime, 9); assert.equal(x.state().c[0].s, 'kept');
  }],
  ['manual next navigation wins over auto advance', () => {
    const x = simulator(); x.get('#bKeep').click(); x.select(2); x.advance(500); assert.equal(x.state().cur, 2);
  }],
  ['rapid revised decision replaces its timer', () => {
    const x = simulator(); x.get('#bKeep').click(); x.advance(100); x.get('#bDiscard').click();
    x.advance(400); assert.equal(x.state().cur, 0); x.advance(100); assert.equal(x.state().cur, 1);
    assert.equal(x.state().c[0].s, 'discarded');
  }],
  ['manual Previous/Next stop at boundaries', () => {
    const x = simulator(); assert.equal(x.get('#bPrev').disabled, true); x.get('#bPrev').click(); assert.equal(x.state().cur, 0);
    x.get('#bNext').click(); x.get('#bNext').click(); assert.equal(x.state().cur, 2);
    assert.equal(x.get('#bNext').disabled, true); x.get('#bNext').click(); assert.equal(x.state().cur, 2);
    assert.equal(x.get('#bContinue').disabled, true); assert.equal(x.state().c.every(c => c.s === 'pending'), true);
  }],
  ['Impact seeks to each candidate without replaying or keeping it', async () => {
    const x = simulator(); await x.load();
    for (const [i, t] of [4, 12, 20].entries()) {
      x.select(i); x.get('#bImpact').click(); x.video.fire('seeked');
      assert.equal(x.video.currentTime, t); assert.equal(x.video.paused, true);
      assert.equal(x.get('#rvImpact').textContent, x.get('#simClock').textContent);
      assert.equal(x.get('#bContinue').disabled, true);
      x.visible(false); x.visible(true); assert.equal(x.video.paused, true);
      x.get('#bReplay').click(); assert.equal(x.video.currentTime, t - 3);
    }
  }],
  ['Impact overrides an unresolved playback request and survives language changes', async () => {
    const x = simulator(); x.visible(true); x.select(1); x.get('#bImpact').click();
    await x.fetched(); await x.metadata(); x.language('zh');
    assert.equal(x.video.currentTime, 12); assert.equal(x.playCalls.length, 0);
    assert.equal(x.get('#rvStatus').textContent, '待审批');
    assert.equal(x.get('#rvImpact').textContent, '00:12.0');
    assert.equal(x.get('#bKeep').getAttribute('aria-pressed'), 'false');
  }],
  ['Quick Guide pauses review, closes and leaves a paused impact paused', async () => {
    const x = simulator(); await x.load();
    x.get('#simHelp').click(); assert.equal(x.get('#simGuide').open, true); assert.equal(x.video.paused, true);
    x.get('#bCloseGuide').click(); assert.equal(x.get('#simGuide').open, false);
    assert.equal(x.video.paused, false);
    x.get('#bImpact').click(); x.get('#simHelp').click(); x.get('#simGuide').close();
    assert.equal(x.video.paused, true); assert.equal(x.video.currentTime, 4);
    assert.equal(x.get('#bContinue').disabled, true);
  }],
  ['Home and Continue Editing preserve the current swing, trims, decisions and undo history', async () => {
    const x = simulator(); await x.load();
    x.get('#bKeep').click(); x.advance(500); x.get('#hStart').fire('keydown', { key: 'ArrowRight' });
    x.get('#bReplay').click(); x.get('#simHome').click();
    assert.equal(x.get('#panelHome').hidden, false); assert.equal(x.get('#panelReview').hidden, true);
    assert.equal(x.video.paused, true);
    const summary = x.get('#homeSummary').textContent; assert.match(summary, /1/); assert.match(summary, /2/);
    x.language('zh'); assert.notEqual(x.get('#homeSummary').textContent, summary);
    x.visible(false); x.visible(true); x.advance(1000); assert.equal(x.video.paused, true);
    x.get('#bResume').click(); assert.equal(x.get('#panelHome').hidden, true); assert.equal(x.get('#panelReview').hidden, false);
    assert.equal(x.get('#rvCount').textContent, '2 / 3'); assert.equal(x.get('#rvStart').textContent, '00:09.1');
    assert.equal(x.get('#bContinue').disabled, false); x.get('#bUndo').click();
    assert.equal(x.get('#rvCount').textContent, '1 / 3'); assert.equal(x.get('#bContinue').disabled, true);
  }],
  ['Home pauses pending loads and requires explicit confirmation to replace the sample', async () => {
    const x = simulator(); x.visible(true); x.get('#hStart').fire('keydown', { key: 'ArrowRight' });
    x.get('#bKeep').click(); x.get('#simHome').click();
    await x.fetched(); await x.metadata(); x.advance(500);
    assert.equal(x.playCalls.length, 0); assert.equal(x.get('#panelHome').hidden, false);
    const prompt = x.get('#bNewSample').textContent;
    x.get('#bNewSample').click(); assert.notEqual(x.get('#bNewSample').textContent, prompt);
    assert.equal(x.state().c[0].s, 'kept'); assert.equal(x.state().c[0].start, 1.1);
    x.get('#bNewSample').click(); assert.equal(x.get('#panelReview').hidden, false);
    assert.equal(x.state().c[0].s, 'pending'); assert.equal(x.get('#rvStart').textContent, '00:01.0');
    assert.equal(x.get('#bUndo').disabled, true); assert.equal(x.get('#bContinue').disabled, true);
  }],
  ['Home cancels generation and resumes on the selected output mode. A saved demo survives the same trip', () => {
    const x = simulator(); x.get('#bKeep').click(); x.get('#bContinue').click();
    x.modes[1].click(); x.get('#bFinalize').click(); x.advance(150);
    x.get('#simHome').click(); x.advance(2000); x.get('#bResume').click();
    assert.equal(x.get('#panelOutput').hidden, false); assert.equal(x.get('#progress').hidden, true);
    assert.equal(x.modes[1].getAttribute('aria-checked'), 'true'); assert.equal(x.get('#bFinalize').disabled, false);
    x.get('#bFinalize').click(); x.advance(1500); x.get('#bSave').click();
    x.get('#simHome').click(); x.get('#bResume').click();
    assert.equal(x.get('#panelReady').hidden, false); assert.equal(x.get('#simDownload').hidden, false);
    assert.equal(x.get('#readyTitle').textContent, 'Saved (demo)');
  }],
  ['Video transport pauses and resumes at the current frame without resetting an active playlist', async () => {
    const x = simulator(); await x.load(); const transport = x.get('#simPlayback');
    x.video.currentTime = 3; x.video.fire('playing'); assert.equal(transport.getAttribute('aria-label'), 'Pause');
    transport.click(); x.video.fire('pause'); assert.equal(x.video.paused, true);
    assert.equal(transport.getAttribute('aria-label'), 'Play');
    transport.click(); assert.equal(x.video.currentTime, 3); assert.equal(x.video.paused, false);
    x.get('#bKeep').click(); x.select(2); x.get('#bKeep').click(); x.get('#bContinue').click();
    assert.equal(transport.getAttribute('aria-label'), 'Preview Edit'); transport.click();
    x.video.currentTime = 7; x.tick(); assert.equal(x.video.currentTime, 17);
    x.video.currentTime = 19; transport.click(); assert.equal(x.video.paused, true);
    transport.click(); assert.equal(x.video.currentTime, 19); assert.equal(x.video.paused, false);
    x.video.currentTime = 23; x.tick(); assert.equal(x.video.paused, true);
    transport.click(); assert.equal(x.video.currentTime, 1);
  }],
  ['A keyboard trim persists through immediately starting an output preview', () => {
    const x = simulator(); x.get('#hStart').fire('keydown', { key: 'ArrowRight' }); x.get('#bKeep').click();
    x.get('#bContinue').click(); x.preview(); x.advance(500); assert.equal(x.state().phase, 'output');
    assert.deepEqual(Array.from(x.state().playlist, c => c.start), [1.1]);
  }],
  ['Restart cancels active generation', () => {
    const x = simulator(); x.get('#bKeep').click(); x.get('#bContinue').click(); x.get('#bFinalize').click();
    x.get('#bRestart').click(); x.advance(1700); assert.equal(x.state().phase, 'review');
    assert.equal(x.state().c.every(c => c.s === 'pending'), true); assert.equal(x.get('#progress').hidden, true);
  }],
  ['old generation cannot complete a newer one', () => {
    const x = simulator(); x.get('#bKeep').click(); x.get('#bContinue').click(); x.get('#bFinalize').click();
    x.advance(100); x.get('#bEdit').click(); x.get('#bContinue').click(); x.get('#bFinalize').click();
    x.advance(1400); assert.equal(x.state().phase, 'output'); x.advance(100); assert.equal(x.state().phase, 'ready');
  }],
  ['output mode stays fixed during generation', () => {
    const x = simulator(); x.get('#bKeep').click(); x.get('#bContinue').click(); x.get('#bFinalize').click();
    assert.equal(x.modes[1].disabled, true); x.modes[1].click(); assert.equal(x.state().mode, 'merge');
    x.advance(1500); assert.equal(x.modes[1].disabled, false); assert.equal(x.state().phase, 'ready');
  }],
  ['Output menu closes on Escape and arrow keys move radio selection and focus together', () => {
    const x = simulator(); x.get('#bKeep').click(); x.get('#bContinue').click();
    x.get('#outMore').click(); x.get('#panelOutput').fire('keydown', { key: 'Escape' });
    assert.equal(x.get('#outMenu').hidden, true); assert.equal(x.document.activeElement, x.get('#outMore'));
    x.modes[0].fire('keydown', { key: 'ArrowRight' });
    assert.equal(x.document.activeElement, x.modes[1]); assert.equal(x.modes[1].tabIndex, 0);
    assert.equal(x.modes[0].tabIndex, -1); assert.equal(x.modes[1].getAttribute('aria-checked'), 'true');
    x.modes[1].fire('keydown', { key: 'ArrowLeft' });
    assert.equal(x.document.activeElement, x.modes[0]); assert.equal(x.state().mode, 'merge');
  }],
  ['merged output preserves only kept clips and saves separately', () => {
    const x = simulator(); x.get('#bKeep').click(); x.advance(500); x.get('#bNext').click(); x.get('#bKeep').click();
    x.get('#bContinue').click(); x.get('#bFinalize').click(); x.advance(1500);
    assert.equal(x.state().phase, 'ready'); assert.equal(x.state().saved, false);
    assert.equal(x.get('#readyTitle').textContent, 'Ready to Save');
    assert.match(x.get('#readyFiles').innerHTML, /CutCut-merged\.mp4 · 12\.0s/);
    assert.equal(x.state().c[1].s, 'pending'); x.get('#bSave').click(); assert.equal(x.state().saved, true);
    assert.equal(x.get('#bSave').disabled, true); assert.equal(x.get('#readyTitle').textContent, 'Saved (demo)');
  }],
  ['separate output emits one file per kept clip', () => {
    const x = simulator(); x.get('#bKeep').click(); x.get('#bNext').click(); x.get('#bKeep').click();
    x.get('#bContinue').click(); x.modes[1].click(); x.get('#bFinalize').click(); x.advance(1500);
    assert.equal(x.state().phase, 'ready'); assert.match(x.get('#readyFiles').innerHTML, /Clip-01\.mp4/);
    assert.match(x.get('#readyFiles').innerHTML, /Clip-02\.mp4/); assert.doesNotMatch(x.get('#readyFiles').innerHTML, /merged/);
  }],
  ['Share only explains the demo. Finalize Again preserves choices and needs a new save', () => {
    const x = simulator(); x.get('#bKeep').click(); x.advance(500);
    x.get('#bKeep').click(); x.get('#bContinue').click(); x.get('#bFinalize').click(); x.advance(1500);
    x.get('#bShare').click(); assert.equal(x.state().saved, false);
    assert.match(x.get('#toast').textContent, /shar/i); assert.equal(x.get('#simDownload').hidden, true);
    x.language('zh'); assert.match(x.get('#toast').textContent, /分享/);
    x.get('#bSave').click(); x.get('#bAgain').click();
    assert.equal(x.get('#panelOutput').hidden, false); assert.equal(x.get('#simDownload').hidden, true);
    x.modes[1].click(); assert.equal(x.modes[1].getAttribute('aria-checked'), 'true');
    x.get('#bFinalize').click(); x.advance(1500); assert.equal(x.get('#panelReady').hidden, false);
    assert.equal(x.state().saved, false); assert.equal(x.get('#bSave').disabled, false);
    assert.match(x.get('#readyFiles').innerHTML, /Clip-02\.mp4/);
  }],
  ['reduced motion generation cancels on Edit', () => {
    const x = simulator(true); x.get('#bKeep').click(); x.get('#bContinue').click(); x.get('#bFinalize').click();
    x.get('#bEdit').click(); x.advance(300); assert.equal(x.state().phase, 'review');
  }],
  ['Every decision made opens output automatically. Edit starts at clip one and retains decisions', async () => {
    const x = simulator(); await x.load();
    x.get('#bNext').click(); x.get('#bKeep').click(); x.advance(500);
    assert.equal(x.get('#rvCount').textContent, '3 / 3');
    x.get('#bDiscard').click(); x.advance(500); assert.equal(x.get('#rvCount').textContent, '1 / 3');
    x.get('#bKeep').click();
    assert.equal(x.get('#panelReview').hidden, true); assert.equal(x.get('#panelOutput').hidden, false);
    assert.equal(x.get('#outEmpty').hidden, true); assert.equal(x.get('#bFinalize').disabled, false);
    assert.equal(x.get('#outTitle').textContent, 'Clip Review Complete'); assert.equal(x.get('#bEdit').textContent, 'Edit Clips');
    assert.equal(x.get('#outPending').hidden, true);
    assert.equal(x.video.paused, true); assert.equal(x.state().playlist, null);
    x.preview(); assert.deepEqual(Array.from(x.state().playlist, c => c.start), [1, 9]);
    x.get('#bEdit').click(); assert.equal(x.get('#rvCount').textContent, '1 / 3');
    assert.equal(x.get('#bKeep').getAttribute('aria-pressed'), 'true');
    x.select(2); assert.equal(x.get('#bDiscard').getAttribute('aria-pressed'), 'true');
    assert.deepEqual(Array.from(x.state().c, c => c.s), ['kept', 'kept', 'discarded']);
  }],
  ['Review Again clears decisions and undo history, preserving trim boundaries', () => {
    const x = simulator(); x.get('#hStart').fire('keydown', { key: 'ArrowRight' });
    x.get('#bKeep').click(); x.advance(500); x.get('#bDiscard').click(); x.get('#bContinue').click();
    x.get('#outMore').click(); assert.equal(x.get('#outMore').getAttribute('aria-expanded'), 'true');
    x.get('#bReviewAgain').click(); x.advance(500);
    assert.equal(x.get('#panelReview').hidden, false); assert.equal(x.get('#rvCount').textContent, '1 / 3');
    assert.equal(x.state().c.every(c => c.s === 'pending'), true);
    assert.equal(x.get('#bUndo').disabled, true); assert.equal(x.get('#bContinue').disabled, true);
    assert.equal(x.get('#hStart').getAttribute('aria-valuenow'), '1.1');
  }],
  ['All discarded opens a persistent recovery view. Nothing can be finalized until a clip is kept', () => {
    const x = simulator(); for (let i = 0; i < 3; i++) { x.get('#bDiscard').click(); x.advance(500); }
    assert.equal(x.get('#panelOutput').hidden, false); assert.equal(x.get('#outEmpty').hidden, false);
    assert.equal(x.get('#outMenu').hidden, false); assert.equal(x.get('#bPreview').hidden, true);
    assert.equal(x.get('#bUndoOutput').disabled, false); assert.equal(x.get('#bFinalize').disabled, true);
    x.get('#bFinalize').click(); x.advance(5000);
    assert.equal(x.state().phase, 'output'); assert.equal(x.get('#panelReady').hidden, true);
    assert.equal(x.get('#outEmpty').hidden, false); assert.equal(x.get('#outOptions').hidden, true);
    assert.match(x.get('#outEmpty').textContent, /keep at least one/i); assert.match(x.get('#outEmpty').textContent, /Undo/);
    x.get('#bEdit').click(); assert.equal(x.get('#bContinue').disabled, true);
    x.select(1); x.get('#bKeep').click(); x.preview();
    assert.deepEqual(Array.from(x.state().playlist, c => c.start), [9]);
  }],
  ['Undo returns to the previous decision, even after auto advance and a rapid reversal', async () => {
    const x = simulator(); await x.load(); assert.equal(x.get('#bUndo').disabled, true);
    x.get('#bKeep').click(); x.advance(500); assert.equal(x.state().cur, 1);
    x.get('#bDiscard').click(); x.advance(500); assert.equal(x.state().cur, 2);
    x.get('#bUndo').click(); assert.equal(x.state().cur, 1); assert.equal(x.video.currentTime, 9);
    assert.equal(x.get('#rvStatus').textContent, 'Pending'); assert.equal(x.state().c[0].s, 'kept');
    x.get('#bUndo').click(); assert.equal(x.state().cur, 0); assert.equal(x.video.currentTime, 1);
    x.get('#bKeep').click(); x.advance(100); x.get('#bDiscard').click(); x.get('#bUndo').click();
    x.advance(1000); assert.equal(x.state().cur, 0); assert.equal(x.get('#rvStatus').textContent, 'Kept');
    x.get('#bUndo').click(); assert.equal(x.get('#bUndo').disabled, true);
    assert.equal(x.get('#bContinue').disabled, true);
  }],
  ['Undo from output restores the last discarded swing and preserves all trims', async () => {
    const x = simulator(); await x.load();
    x.get('#hStart').fire('keydown', { key: 'ArrowRight' });
    x.get('#hEnd').fire('keydown', { key: 'ArrowLeft' });
    for (let i = 0; i < 3; i++) { x.get('#bDiscard').click(); x.advance(500); }
    x.get('#bUndoOutput').click(); assert.equal(x.video.paused, false);
    const calls = x.playCalls.length; x.advance(1000);
    assert.equal(x.state().cur, 2); assert.equal(x.video.currentTime, 17);
    assert.equal(x.playCalls.length, calls); assert.equal(x.state().c[2].s, 'pending');
    assert.equal(x.state().c[0].start, 1.1); assert.equal(x.state().c[0].end, 6.9);
    x.get('#bKeep').click();
    assert.equal(x.state().phase, 'output'); assert.equal(x.get('#bUndo').disabled, true);
    x.get('#bEdit').click(); x.get('#bUndo').click(); assert.equal(x.state().c[2].s, 'pending');
  }],
  ['Both trim handles allow 0.1s without crossing by keyboard or pointer', () => {
    const x = simulator();
    for (let i = 0; i < 7; i++) x.get('#hStart').fire('keydown', { key: 'ArrowRight', shiftKey: true });
    assert.equal(x.state().c[0].start, 6.9); assert.equal(x.get('#rvDur').textContent, '0.1 sec');
    assert.equal(x.get('#hStart').getAttribute('aria-valuemax'), '6.9');
    x.select(1); const end = x.get('#hEnd');
    end.fire('pointerdown', { clientX: 175, pointerId: 1 });
    end.fire('pointermove', { clientX: 0, pointerId: 1 }); end.fire('pointerup', { clientX: 0, pointerId: 1 });
    assert.equal(x.state().c[1].end, 9.1); assert.equal(x.get('#rvDur').textContent, '0.1 sec');
    assert.equal(x.get('#hEnd').getAttribute('aria-valuemin'), '9.1');
    assert.equal(x.get('#bContinue').disabled, true);
  }],
  ['Drag threshold and initial touch offset prevent jumps. Release zooms the timeline and pauses at the edge', async () => {
    const x = simulator(); await x.load();
    const start = x.get('#hStart');
    // 200 px span the initial eight seconds. Grab 10 px to the right of the first handle.
    start.fire('pointerdown', { clientX: 35, pointerId: 1 });
    start.fire('pointermove', { clientX: 40, pointerId: 1 });
    assert.equal(x.get('#rvStart').textContent, '00:01.0');
    start.fire('pointermove', { clientX: 135, pointerId: 1 });
    start.fire('pointerup', { clientX: 135, pointerId: 1 });
    x.advance(1000); assert.equal(x.video.currentTime, 5); assert.equal(x.video.paused, true);
    assert.equal(x.get('#rvStart').textContent, '00:05.0'); assert.equal(x.get('#rvDur').textContent, '2.0 sec');
    const c = x.state().c[0]; assert.ok(Math.abs(c.w1 - c.w0 - 2.7) < 1e-6);
    assert.equal(x.get('#bContinue').disabled, true);
    x.get('#bImpact').click(); assert.equal(x.video.currentTime, 4);
    x.get('#bReplay').click(); assert.equal(x.video.currentTime, 5);
  }],
  ['A fast drag uses the release position even if the final move event was coalesced', () => {
    const x = simulator(); const handle = x.get('#hStart');
    handle.fire('pointerdown', { clientX: 25, pointerId: 1 });
    handle.fire('pointermove', { clientX: 26, pointerId: 1 });
    handle.fire('pointerup', { clientX: 125, pointerId: 1 });
    assert.equal(x.get('#rvStart').textContent, '00:05.0'); assert.equal(handle.getAttribute('aria-valuenow'), '5.0');
  }],
  ['Holding a trim handle at the edge pans the timeline until the pointer is cancelled', async () => {
    const x = simulator(); await x.load(); x.select(1);
    const end = x.get('#hEnd');
    end.fire('pointerdown', { clientX: 175, pointerId: 3 });
    end.fire('pointermove', { clientX: 200, pointerId: 3 });
    x.advance(800); assert.ok(x.state().c[1].end > 16);
    end.fire('pointercancel', { clientX: 200, pointerId: 3 });
    const held = x.state().c[1].end;
    x.advance(1000); assert.equal(x.state().c[1].end, held);
    assert.equal(x.video.paused, true); assert.equal(x.state().c[1].s, 'pending');
    assert.equal(x.get('#bUndo').disabled, true);
  }],
  ['Three stages, active hints and the post-save download follow language and reset', () => {
    const x = simulator(); const stage = x.get('#simStageLabel'), toast = x.get('#toast');
    const stepsOn = () => x.steps.filter(step => step.classList.contains('on')).length;
    x.language('zh'); assert.equal(stage.textContent, '1/3 · 选片和裁剪'); assert.equal(stepsOn(), 1);
    assert.equal(x.get('#simDownload').hidden, true);
    x.get('#bDiscard').click(); assert.equal(x.get('#rvStatus').textContent, '不保留');
    x.get('#bUndo').click(); x.get('#bKeep').click(); x.get('#bContinue').click();
    assert.equal(stage.textContent, '2/3 · 预览和生成'); assert.equal(stepsOn(), 2);
    assert.match(toast.textContent, /2 段待审批/); x.language('en'); assert.match(toast.textContent, /1 kept clip/);
    x.get('#bEdit').click(); assert.equal(toast.textContent, '');
    x.get('#bContinue').click(); x.get('#bFinalize').click(); assert.equal(toast.textContent, '');
    x.language('zh'); x.advance(1500); assert.equal(stage.textContent, '3/3 · 保存演示');
    assert.equal(stepsOn(), 3); assert.equal(x.get('#readyTitle').textContent, '成片待保存');
    assert.match(toast.textContent, /保存到相册或分享/); assert.equal(x.get('#simDownload').hidden, true);
    x.get('#bSave').click(); assert.equal(x.get('#simDownload').hidden, false);
    assert.match(x.get('#readySub').textContent, /没有写入/);
    x.language('en'); assert.match(toast.textContent, /No files/);
    x.get('#bRestart').click(); assert.equal(x.get('#simDownload').hidden, true);
    assert.equal(x.get('#bUndo').disabled, true); assert.equal(stepsOn(), 1);
    assert.equal(toast.textContent, ''); x.language('zh'); assert.equal(toast.textContent, '');
    x.get('#bReplay').click(); x.advance(6000); x.language('en'); assert.equal(toast.textContent, '');
  }],
  ['Audio toggles mute only, including after the result ends with a different clip pending', async () => {
    const x = simulator(); const audio = x.get('#simSound');
    audio.click(); assert.equal(x.requests.length, 0); assert.equal(x.video.muted, false);
    audio.click(); await x.load(); x.get('#bKeep').click(); x.advance(500);
    assert.equal(x.state().cur, 1); x.get('#bContinue').click();
    x.get('#bFinalize').click(); x.advance(1500); x.get('#bPlayResult').click(); x.video.currentTime = 7; x.tick();
    const played = x.playCalls.length, seeks = x.seekCalls.length;
    audio.click(); assert.equal(x.video.muted, false); assert.equal(audio.getAttribute('aria-pressed'), 'true');
    assert.equal(x.video.paused, true); assert.ok(x.video.currentTime >= 6.96 && x.video.currentTime < 7);
    assert.equal(x.playCalls.length, played); assert.equal(x.seekCalls.length, seeks);
    x.get('#bPlayResult').click(); assert.equal(x.video.currentTime, 1);
    audio.click(); assert.equal(x.video.muted, true); assert.equal(x.video.paused, false);
    assert.equal(x.playCalls.length, played + 1);
  }],
  ['First intersection preserves a selection and kept-only preview made before visibility', async () => {
    const x = simulator(); x.select(2); x.get('#bKeep').click(); x.advance(500); x.get('#bContinue').click(); x.preview();
    x.visible(true); await x.fetched(); await x.metadata();
    assert.equal(x.video.currentTime, 17); assert.equal(x.requests.length, 1);
    assert.deepEqual(Array.from(x.state().playlist, c => c.start), [17]);
  }],
  ['Reduced motion waits for a user request before loading or playing', async () => {
    const x = simulator(true); x.visible(true); x.visible(false); x.visible(true);
    assert.equal(x.requests.length, 0); assert.equal(x.playCalls.length, 0);
    assert.equal(x.get('#simMediaRetry').hidden, false);
    x.get('#simMediaRetry').click(); await x.fetched(); await x.metadata();
    assert.equal(x.video.currentTime, 1); assert.equal(x.playCalls.length, 1);
    assert.equal(x.get('#simMediaNotice').hidden, true);
    x.video.currentTime = 7; x.tick(); assert.equal(x.video.paused, true);
    x.visible(false); x.visible(true); assert.equal(x.playCalls.length, 1);
    x.get('#bReplay').click(); assert.equal(x.video.currentTime, 1); assert.equal(x.video.paused, false);
  }],
  ['Playback clock stops offscreen, resumes once and rounds timestamps across ten seconds', async () => {
    const x = simulator(); await x.load(); x.select(1); x.video.fire('playing'); x.video.fire('playing');
    x.video.currentTime = 9.98; x.runFrame(); assert.equal(x.get('#simClock').textContent, '00:10.0');
    x.visible(false); x.runFrame(); assert.equal(x.runFrame(), 0);
    x.visible(true); x.video.fire('playing'); x.video.currentTime = 10.25;
    assert.equal(x.runFrame(), 1); assert.equal(x.get('#simClock').textContent, '00:10.3');
  }],
  ['Normal review holds the final frame and waits for a decision or Replay', async () => {
    const x = simulator(); await x.load(); x.video.fire('playing');
    x.video.currentTime = 7.2; x.runFrame(); x.advance(8000);
    assert.equal(x.video.paused, true); assert.ok(x.video.currentTime >= 6.96 && x.video.currentTime < 7);
    assert.equal(x.state().cur, 0); assert.equal(x.state().c[0].s, 'pending');
    x.visible(false); x.visible(true); x.get('#simSound').click();
    assert.equal(x.playCalls.length, 1); assert.equal(x.video.paused, true);
    x.get('#bReplay').click(); assert.equal(x.video.currentTime, 1); assert.equal(x.video.paused, false);
    x.advance(4000); x.video.currentTime = 6.99; x.video.fire('timeupdate');
    assert.equal(x.video.paused, true); assert.match(x.get('#toast').textContent, /Keep or Discard/);
    x.get('#bKeep').click(); x.advance(500); assert.equal(x.video.currentTime, 9);
    assert.equal(x.video.paused, false); assert.equal(x.state().cur, 1);
  }],
  ['Trim hints follow a kept or discarded clip and do not change the decision', async () => {
    const x = simulator(); await x.load();
    x.get('#bKeep').click(); x.advance(500); x.select(0);
    x.get('#hStart').fire('keydown', { key: 'ArrowRight' }); x.advance(500);
    assert.match(x.get('#toast').textContent, /still Kept/); assert.equal(x.video.currentTime, 1.1);
    x.language('zh'); assert.match(x.get('#toast').textContent, /仍为「已保留」/);
    x.get('#bDiscard').click(); x.advance(500); x.select(0);
    x.get('#hEnd').fire('keydown', { key: 'ArrowLeft' }); x.advance(500);
    assert.match(x.get('#toast').textContent, /仍为「不保留」/);
    assert.equal(x.video.paused, true); assert.ok(x.video.currentTime >= 6.86 && x.video.currentTime < 6.9);
    assert.equal(x.state().c[0].s, 'discarded');
    x.get('#bReplay').click(); assert.equal(x.video.currentTime, 1.1); assert.equal(x.video.paused, false);
  }],
  ['A trim reaching EOF holds the last visible frame until manually replayed', async () => {
    const x = simulator(); await x.load(); x.select(2);
    x.get('#hEnd').fire('keydown', { key: 'ArrowRight', shiftKey: true });
    x.advance(500); assert.equal(x.state().c[2].end, 24);
    assert.equal(x.video.paused, true); assert.ok(x.video.currentTime >= 23.96 && x.video.currentTime < 24);
    x.get('#bReplay').click(); x.video.currentTime = 24; x.video.paused = true; x.video.ended = true; x.video.fire('ended');
    assert.ok(x.video.currentTime >= 23.96 && x.video.currentTime < 24); assert.equal(x.video.paused, true);
    assert.equal(x.state().cur, 2); assert.equal(x.state().c[2].s, 'pending');
    x.get('#bReplay').click(); assert.equal(x.video.currentTime, 17); assert.equal(x.video.paused, false);
  }],
  ['initial page has no video src and starts no video download', () => {
    const x = simulator(); assert.equal(x.video.getAttribute('src'), null);
    assert.equal(x.video.getAttribute('data-src'), 'assets/video/practice.mp4');
    assert.equal(x.requests.length, 0); assert.equal(x.playCalls.length, 0); assert.equal(x.objectURLs.length, 0);
  }],
  ['one pending fetch and loadedmetadata apply the latest third-candidate intent', async () => {
    const x = simulator(); x.visible(true); x.get('#bNext').click(); x.get('#bNext').click(); x.get('#bReplay').click();
    assert.equal(x.requests.length, 1); assert.equal(x.playCalls.length, 0);
    await x.fetched(); assert.equal(x.requests.length, 1); assert.equal(x.playCalls.length, 0, 'blob availability alone is not metadata');
    assert.equal(x.video.currentTime, 0); assert.match(x.video.src, /^blob:/);
    await x.metadata(); assert.equal(x.state().cur, 2); assert.equal(x.video.currentTime, 17);
    assert.equal(x.playCalls.length, 1); assert.equal(x.playCalls[0].time, 17);
    assert.equal(x.seekCalls.every(call => call.readyState >= 1), true, 'no seek can be attempted before metadata');
  }],
  ['Restart during fetch replaces the pending third-candidate intent with one second', async () => {
    const x = simulator(); x.visible(true); x.select(2); x.get('#bRestart').click();
    await x.fetched(); await x.metadata(); assert.equal(x.requests.length, 1);
    assert.equal(x.state().cur, 0); assert.equal(x.video.currentTime, 1);
    assert.equal(x.playCalls.length, 1); assert.equal(x.playCalls[0].time, 1);
  }],
  ['Preview while fetching retains the kept-only playlist through metadata and playback', async () => {
    const x = simulator(); x.visible(true); x.get('#bKeep').click(); x.select(2); x.get('#bKeep').click(); x.get('#bContinue').click();
    x.preview();
    await x.fetched(); await x.metadata();
    assert.equal(x.state().phase, 'output'); assert.equal(x.requests.length, 1);
    assert.deepEqual(Array.from(x.state().playlist, clip => [clip.start, clip.end]), [[1, 7], [17, 23]]);
    assert.equal(x.video.currentTime, 1); assert.equal(x.state().c[1].s, 'pending');
    x.video.currentTime = 7; x.tick(); assert.equal(x.video.currentTime, 17); assert.equal(x.state().pi, 1);
    x.video.currentTime = 23; x.tick(); assert.equal(x.state().playlist, null); assert.equal(x.video.paused, true);
  }],
  ['trim during pending load applies the current edge and remains paused while dragging', async () => {
    const x = simulator(); x.visible(true); x.select(2);
    x.get('#hStart').fire('pointerdown', { clientX: 25, pointerId: 1 });
    x.get('#hStart').fire('pointermove', { clientX: 15, pointerId: 1 });
    const edge = x.state().c[2].start;
    assert.equal(x.state().c[2].s, 'pending');
    await x.fetched(); await x.metadata(); assert.equal(x.video.currentTime, edge);
    assert.equal(x.video.paused, true); assert.equal(x.playCalls.length, 0);
    x.get('#hStart').fire('pointerup', { clientX: 15, pointerId: 1 });
    assert.equal(x.playCalls.length, 0); assert.equal(x.video.currentTime, edge); assert.equal(x.video.paused, true);
    assert.equal(x.state().c[2].s, 'pending'); x.get('#bReplay').click(); assert.equal(x.playCalls[0].time, edge);
  }],
  ['fetch failure exposes an explicit retry and recovers the latest candidate', async () => {
    const x = simulator(); x.visible(true); x.requests[0].reject(new Error('network offline')); await flush();
    notice(x);
    x.select(2); assert.equal(x.requests.length, 1, 'navigation must not silently retry a failed load');
    notice(x);
    x.get('#simMediaRetry').click(); assert.equal(x.requests.length, 2);
    x.get('#bReplay').click(); assert.equal(x.requests.length, 2, 'concurrent playback intent reuses the explicit retry');
    await x.fetched(); await x.metadata(); assert.equal(x.video.currentTime, 17); assert.equal(x.video.paused, false);
    assert.equal(x.get('#simMediaNotice').hidden, true);
  }],
  ['Retrying a failed seek to impact loads the still frame without unbounded playback', async () => {
    const x = simulator(); x.visible(true); x.get('#bImpact').click();
    x.requests[0].reject(new Error('network offline')); await flush(); notice(x);
    x.get('#simMediaRetry').click(); await x.fetched(); await x.metadata();
    assert.equal(x.video.currentTime, 4); assert.equal(x.video.paused, true); assert.equal(x.playCalls.length, 0);
    x.get('#bReplay').click(); x.video.currentTime = 7; x.tick(); assert.equal(x.video.paused, true);
  }],
  ['An empty result never offers to retry playback of rejected swings', async () => {
    const x = simulator(); x.visible(true); x.requests[0].reject(new Error('network offline')); await flush();
    notice(x);
    for (let i = 0; i < 3; i++) { x.get('#bDiscard').click(); x.advance(500); }
    assert.equal(x.get('#simMediaNotice').hidden, true); assert.equal(x.get('#simPlayback').hidden, true);
    x.get('#bUndoOutput').click(); notice(x);
    x.get('#simMediaRetry').click(); await x.fetched(); await x.metadata(); assert.equal(x.video.currentTime, 17);
  }],
  ['Opening output after autoplay was blocked removes the stale playback prompt', async () => {
    const x = simulator(); x.rejectPlay(); await x.load(); notice(x);
    x.get('#bKeep').click(); x.get('#bContinue').click();
    assert.equal(x.get('#simMediaNotice').hidden, true); assert.equal(x.video.paused, true);
    x.preview(); x.video.currentTime = 7; x.tick(); assert.equal(x.video.paused, true);
  }],
  ['HTTP error is actionable and retry does not reuse the failed response', async () => {
    const x = simulator(); x.visible(true); await x.fetched(0, { ok: false, status: 503 });
    notice(x); assert.equal(x.objectURLs.length, 0); x.get('#simMediaRetry').click(); assert.equal(x.requests.length, 2);
    await x.fetched(); await x.metadata(); assert.equal(x.video.currentTime, 1);
  }],
  ['media decode failure revokes the failed blob and explicit retry reloads', async () => {
    const x = simulator(); x.visible(true); await x.fetched();
    const failedURL = x.objectURLs[0]; x.video.error = { code: 4 }; x.video.fire('error'); await flush();
    notice(x); assert.ok(x.revokedURLs.includes(failedURL));
    x.get('#simMediaRetry').click(); assert.equal(x.requests.length, 2);
    await x.fetched(); await x.metadata(); assert.notEqual(x.video.src, failedURL); assert.equal(x.video.paused, false);
  }],
  ['fetch timeout is actionable and ignores a late expired fetch result', async () => {
    const x = simulator(); x.visible(true); x.advance(31000); await flush();
    notice(x); x.get('#simMediaRetry').click(); assert.equal(x.requests.length, 2);
    await x.fetched(0); assert.equal(x.objectURLs.length, 0, 'timed-out request must not attach a late blob');
    await x.fetched(1); await x.metadata(); assert.equal(x.video.currentTime, 1); assert.equal(x.video.paused, false);
  }],
  ['metadata timeout after blob creation permits explicit retry', async () => {
    const x = simulator(); x.visible(true); await x.fetched(); const failedURL = x.video.src;
    x.advance(31000); await flush(); notice(x); assert.ok(x.revokedURLs.includes(failedURL));
    x.get('#simMediaRetry').click(); assert.equal(x.requests.length, 2);
    await x.fetched(); await x.metadata(); assert.equal(x.video.paused, false);
  }],
  ['muted autoplay rejection is bilingual and ready retry calls play synchronously', async () => {
    const x = simulator(); x.rejectPlay(); await x.load(); notice(x);
    assert.equal(x.video.muted, true); assert.match(x.get('#simMediaMessage').textContent, /tap|click|play|retry/i);
    const english = x.get('#simMediaMessage').textContent;
    x.language('zh'); assert.match(x.get('#simMediaMessage').textContent, /点击|播放|重试/);
    assert.notEqual(x.get('#simMediaMessage').textContent, english);
    const before = x.playCalls.length; x.get('#simMediaRetry').click();
    assert.equal(x.playCalls.length, before + 1, 'play() must happen in the click stack to preserve activation');
    assert.equal(x.playCalls.at(-1).inClick, true); assert.equal(x.requests.length, 1);
    await flush(); assert.equal(x.video.paused, false); assert.equal(x.get('#simMediaNotice').hidden, true);
  }],
  ['offscreen completion keeps the latest seek without starting playback', async () => {
    const x = simulator(); x.visible(true); x.select(2); x.visible(false);
    await x.fetched(); await x.metadata(); assert.equal(x.video.currentTime, 17);
    assert.equal(x.video.paused, true); assert.equal(x.playCalls.length, 0);
    x.visible(true); assert.equal(x.playCalls.length, 1); assert.equal(x.playCalls[0].time, 17); assert.equal(x.requests.length, 1);
  }],
  ['pagehide preserves a bfcache blob and revokes it on a real unload', async () => {
    const x = simulator(); await x.load(); const url = x.video.src;
    x.window.fire('pagehide', { persisted: true }); assert.equal(x.revokedURLs.includes(url), false);
    x.window.fire('pagehide', { persisted: false }); assert.equal(x.revokedURLs.filter(item => item === url).length, 1);
    assert.equal(x.video.paused, true);
  }]
];

(async () => {
  let failures = 0;
  for (const [name, run] of tests) {
    try { await run(); await flush(); console.log('PASS ' + name); }
    catch (error) { failures++; console.error('FAIL ' + name + '\n' + error.stack); }
  }
  console.log(`${tests.length - failures}/${tests.length} passed`);
  process.exitCode = failures ? 1 : 0;
})();
