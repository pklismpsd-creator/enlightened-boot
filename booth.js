import { fillSlots, coverRect } from './booth-core.js';

// ---- Frame configuration (add more frames here later) ----
const FRAME = {
  src: 'assets/frame-01.png',
  width: 1200,
  height: 1956,
  slots: [[302, 322, 485, 369], [302, 728, 485, 369], [302, 1135, 485, 369]],
};
const CREAM = '#F2E8DC';
const COUNTDOWN_SECONDS = 3;
const MAX_PHOTOS = FRAME.slots.length;
const MAX_SOURCE_EDGE = 1600; // uploads are downscaled to this before use
const BLEED = 4;             // px drawn past each slot edge so no seam shows under the frame

const $ = (s) => document.querySelector(s);
const screens = ['home', 'choose', 'capture', 'review', 'printing', 'result'];

const state = {
  mode: null,          // 'camera' | 'upload'
  shots: [],           // [{id, canvas}] — camera: one per slot; upload: 1..3 sources
  stream: null,
  busy: false,
  bg: 'transparent',
  resultBlob: null,
  resultUrl: null,
};
let nextId = 1;
let captureRun = 0; // bumped whenever a capture session starts or is abandoned
function newCaptureRun() {
  captureRun++;
  state.busy = false;
  $('#countdown').textContent = '';
  return captureRun;
}

const frameImg = new Image();
const frameReady = new Promise((res, rej) => { frameImg.onload = res; frameImg.onerror = rej; });
frameImg.src = FRAME.src;

// ---------- navigation ----------
function show(name) {
  for (const s of screens) $(`#screen-${s}`).classList.toggle('active', s === name);
  if (name !== 'capture' && name !== 'review') { newCaptureRun(); stopCamera(); }
  if (name === 'home' || name === 'choose') setNotice('');
  window.scrollTo({ top: 0 });
}
document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => show(b.dataset.go)));
$('#start').addEventListener('click', () => show('choose'));
$('#restart').addEventListener('click', () => { state.shots = []; show('choose'); });
$('#review-back').addEventListener('click', () => {
  if (state.mode !== 'camera') return show('choose');
  if (window.confirm('กลับไปถ่ายใหม่ทั้ง 3 รูป? รูปที่ถ่ายไว้จะหายไป')) openCapture();
});
// keyboard access for <label role=button>
document.querySelectorAll('label[role=button]').forEach((l) =>
  l.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); l.click(); } }));

function setNotice(text) { document.querySelectorAll('[data-notice]').forEach((n) => { n.textContent = text; }); }

// ---------- rendering ----------
function renderStrip(photos, bg = 'transparent', scale = 1) {
  const c = document.createElement('canvas');
  c.width = Math.round(FRAME.width * scale);
  c.height = Math.round(FRAME.height * scale);
  const ctx = c.getContext('2d');
  ctx.scale(scale, scale);
  ctx.imageSmoothingQuality = 'high';
  if (bg === 'cream') { ctx.fillStyle = CREAM; ctx.fillRect(0, 0, FRAME.width, FRAME.height); }
  const filled = fillSlots(photos, MAX_PHOTOS);
  FRAME.slots.forEach(([x, y, w, h], i) => {
    const src = filled[i];
    const dw = w + BLEED * 2, dh = h + BLEED * 2;
    const { sx, sy, sw, sh } = coverRect(src.width, src.height, dw, dh);
    ctx.drawImage(src, sx, sy, sw, sh, x - BLEED, y - BLEED, dw, dh);
  });
  ctx.drawImage(frameImg, 0, 0, FRAME.width, FRAME.height);
  return c;
}

// ---------- camera ----------
async function startCamera(run = captureRun) {
  const vf = $('#viewfinder');
  $('#camera-error').hidden = true;
  vf.hidden = false;
  $('#cam-status').hidden = false;
  $('#cam-status').textContent = 'กำลังเปิดกล้อง…';
  if (state.stream) { $('#cam-status').hidden = true; return true; }
  if (!navigator.mediaDevices?.getUserMedia) {
    cameraFailed('เบราว์เซอร์นี้เปิดกล้องไม่ได้ (ต้องเปิดผ่านลิงก์ https)');
    return false;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false,
    });
    if (run !== captureRun || state.stream) { // user left (or a second start won) while we waited
      stream.getTracks().forEach((t) => t.stop());
      return run === captureRun && !!state.stream;
    }
    state.stream = stream;
    const v = $('#video');
    v.srcObject = state.stream;
    await v.play().catch(() => {});
    if (!v.videoWidth) await new Promise((r) => v.addEventListener('loadedmetadata', r, { once: true }));
    $('#cam-status').hidden = true;
    return true;
  } catch (err) {
    if (run !== captureRun) return false;
    const msg = {
      NotAllowedError: 'ไม่ได้รับอนุญาตให้ใช้กล้อง — กดอนุญาตในการตั้งค่าเบราว์เซอร์ แล้วโหลดหน้าใหม่ หรืออัปโหลดรูปแทนได้เลย',
      NotFoundError: 'ไม่พบกล้องในอุปกรณ์นี้',
      NotReadableError: 'กล้องกำลังถูกใช้งานโดยแอปอื่น ลองปิดแอปนั้นแล้วลองใหม่',
    }[err.name] || 'เปิดกล้องไม่ได้';
    cameraFailed(msg);
    return false;
  }
}
function cameraFailed(text) {
  stopCamera();
  $('#viewfinder').hidden = true;
  $('#camera-error-text').textContent = text;
  $('#camera-error').hidden = false;
  $('#shoot').hidden = true;
  $('#thumbs').hidden = true;
}
function stopCamera() {
  state.stream?.getTracks().forEach((t) => t.stop());
  state.stream = null;
}

function grabFrame() {
  const v = $('#video');
  const c = document.createElement('canvas');
  c.width = v.videoWidth; c.height = v.videoHeight;
  const ctx = c.getContext('2d');
  ctx.translate(c.width, 0); ctx.scale(-1, 1); // keep the mirror the user saw
  ctx.drawImage(v, 0, 0);
  return c;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function countdownAndShoot(run) {
  const cd = $('#countdown');
  for (let n = COUNTDOWN_SECONDS; n > 0; n--) {
    if (run !== captureRun) return null;
    cd.textContent = n; await sleep(1000);
  }
  if (run !== captureRun || !state.stream) return null;
  cd.textContent = '';
  const shot = { id: nextId++, canvas: grabFrame() };
  const f = $('#flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
  return shot;
}

function updateThumbs() {
  const boxes = $('#thumbs').children;
  for (let i = 0; i < MAX_PHOTOS; i++) {
    const box = boxes[i];
    box.replaceChildren();
    box.classList.toggle('filled', !!state.shots[i]);
    if (state.shots[i]) {
      const [, , w, h] = FRAME.slots[i];
      const t = document.createElement('canvas'); t.width = w / 2.5; t.height = h / 2.5;
      const s = state.shots[i].canvas; const r = coverRect(s.width, s.height, t.width, t.height);
      t.getContext('2d').drawImage(s, r.sx, r.sy, r.sw, r.sh, 0, 0, t.width, t.height);
      box.append(t);
    }
  }
}

async function openCapture({ retake = null } = {}) {
  const run = newCaptureRun();
  state.mode = 'camera';
  if (retake === null) state.shots = [];
  $('#shoot').hidden = false; $('#thumbs').hidden = false;
  $('#shoot').disabled = true;
  $('#shoot').textContent = retake === null ? 'เริ่มถ่าย' : `ถ่ายรูปที่ ${retake + 1} ใหม่`;
  $('#shot-counter').textContent = `${(retake ?? 0) + 1}/${MAX_PHOTOS}`;
  updateThumbs();
  show('capture');
  const ok = await startCamera(run);
  if (!ok || run !== captureRun) return;
  $('#shoot').disabled = false;
  $('#shoot').onclick = () => (retake === null ? shootAll(run) : shootOne(run, retake));
}

async function shootSlots(run, slots) {
  if (state.busy || run !== captureRun) return;
  state.busy = true; $('#shoot').disabled = true;
  try {
    for (const i of slots) {
      $('#shot-counter').textContent = `${i + 1}/${MAX_PHOTOS}`;
      const shot = await countdownAndShoot(run);
      if (!shot || run !== captureRun) return; // session abandoned: write nothing
      state.shots[i] = shot;
      updateThumbs();
      await sleep(450);
      if (run !== captureRun) return;
    }
    await openReview();
  } finally {
    if (run === captureRun) { state.busy = false; $('#shoot').disabled = false; }
  }
}
const shootAll = (run) => shootSlots(run, [0, 1, 2]);
const shootOne = (run, i) => shootSlots(run, [i]);

$('#mode-camera').addEventListener('click', () => openCapture());

// ---------- upload ----------
function loadViaImg(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode')); };
    img.src = url;
  });
}
async function decode(file) {
  let src = null;
  if (typeof window.createImageBitmap === 'function') {
    try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { src = null; }
  }
  if (!src) { try { src = await loadViaImg(file); } catch { return null; } } // older iOS, or unsupported by createImageBitmap
  const w = src.naturalWidth || src.width, h = src.naturalHeight || src.height;
  if (!w || !h) return null;
  const k = Math.min(1, MAX_SOURCE_EDGE / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  src.close?.();
  return c;
}

$('#file-input').addEventListener('change', async (e) => {
  const all = [...e.target.files];
  e.target.value = ''; // allow picking the same files again
  if (!all.length) return;
  const picked = all.slice(0, MAX_PHOTOS);
  const decoded = [];
  for (const f of picked) { const c = await decode(f); if (c) decoded.push(c); } // one at a time keeps phone memory low
  const notes = [];
  if (all.length > MAX_PHOTOS) notes.push(`เลือกได้สูงสุด ${MAX_PHOTOS} รูป — ใช้ ${MAX_PHOTOS} รูปแรก`);
  if (decoded.length < picked.length) notes.push('บางไฟล์เปิดไม่ได้ จึงข้ามไป');
  if (!decoded.length) { setNotice('เปิดไฟล์รูปไม่ได้ ลองเลือกรูป JPG หรือ PNG'); return; }
  stopCamera();
  state.mode = 'upload';
  state.shots = decoded.map((canvas) => ({ id: nextId++, canvas }));
  await openReview();
  setNotice(notes.join(' · '));
});

// ---------- review ----------
async function openReview() {
  await frameReady;
  const photos = state.shots.map((s) => s.canvas);
  const preview = renderStrip(photos, 'transparent', 0.5);
  const rc = $('#review-canvas');
  rc.getContext('2d').clearRect(0, 0, rc.width, rc.height);
  rc.getContext('2d').drawImage(preview, 0, 0);

  const tools = $('#slot-tools');
  tools.replaceChildren();
  if (state.mode === 'camera') {
    FRAME.slots.forEach((_, i) => {
      const row = document.createElement('div'); row.className = 'row';
      row.innerHTML = `<span class="num">${i + 1}</span>`;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'btn small retake'; b.dataset.slot = i; b.textContent = '↺ ถ่ายใหม่';
      b.addEventListener('click', () => openCapture({ retake: i }));
      row.append(b); tools.append(row);
    });
  }
  tools.hidden = state.mode !== 'camera';
  $('#reupload').hidden = state.mode !== 'upload';
  setNotice('');
  show('review');
  // keep the camera warm for retakes only in camera mode (show() stops it otherwise)
}

$('#confirm').addEventListener('click', async () => {
  if (!state.shots.length) return;
  stopCamera();
  await renderResult();
  $('#print-img').src = state.resultUrl;
  show('printing');
  await sleep(2600);
  show('result');
});

// ---------- result ----------
function renderResult() {
  state.rendering = doRender();
  return state.rendering;
}
async function doRender() {
  await frameReady;
  const canvas = renderStrip(state.shots.map((s) => s.canvas), state.bg);
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  if (state.resultUrl) URL.revokeObjectURL(state.resultUrl);
  state.resultBlob = blob;
  state.resultUrl = URL.createObjectURL(blob);
  $('#result-img').src = state.resultUrl;
}

function setBg(bg) {
  state.bg = bg;
  $('#bg-transparent').setAttribute('aria-pressed', bg === 'transparent');
  $('#bg-cream').setAttribute('aria-pressed', bg === 'cream');
  return renderResult();
}
$('#bg-transparent').addEventListener('click', () => setBg('transparent'));
$('#bg-cream').addEventListener('click', () => setBg('cream'));

const isTouchDevice = () => window.matchMedia('(pointer: coarse)').matches;
$('#download').addEventListener('click', async () => {
  await (state.rendering || renderResult());
  const d = new Date(); const p = (n) => String(n).padStart(2, '0');
  const name = `enlightened-booth-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.png`;
  // Phones: the share sheet offers "Save Image" straight to the photo gallery.
  if (isTouchDevice() && navigator.canShare) {
    const file = new File([state.resultBlob], name, { type: 'image/png' });
    if (navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; }
      catch (err) { if (err && err.name === 'AbortError') return; } // cancelled by user; other errors fall back
    }
  }
  const a = document.createElement('a');
  a.href = state.resultUrl;
  a.download = name;
  document.body.append(a); a.click(); a.remove();
});

// Leaving the tab: release the camera.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && !state.busy) stopCamera();
  else if (!document.hidden && $('#screen-capture').classList.contains('active') && $('#camera-error').hidden) startCamera();
});

// Read-only hook used by the automated tests.
window.__booth = { shotIds: () => state.shots.map((s) => s?.id ?? null), cameraOn: () => !!state.stream };
