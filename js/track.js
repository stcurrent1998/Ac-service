'use strict';

/* ============================================================
   CONFIG
   ============================================================ */
// Published Google Sheet (the pubhtml link converted to CSV output).
const CSV_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vRCf2ret0Ap-jAA8EidjeY1htbCvUDae_jtDyznX09TbfazpibRnU8rdMAO2OBzVJ0trJ8aiCDgfSwy/pub?output=csv';
// CORS proxies — Google Sheets CSV often needs one in the browser.
const CORS_PROXIES = [
  url => 'https://corsproxy.io/?url=' + encodeURIComponent(url),
  url => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(url),
];
const REFRESH_INTERVAL_MS = 5 * 60 * 1000;  // auto-refresh every 5 minutes

/* ============================================================
   STATUS DEFINITIONS
   ============================================================ */
// Ordered pipeline. `key` is the normalized status, `match` are accepted spellings.
const STATUS_FLOW = [
  { key: 'paid',    label: 'Paid',    short: 'ชำระแล้ว',  msg: 'สินค้ามีสต็อกพร้อมส่ง',
    match: ['paid', 'ชำระ', 'จ่ายแล้ว', 'พร้อมส่ง'] },
  { key: 'packing', label: 'Packing', short: 'กำลังแพ็ก', msg: 'รอแพ็คสินค้าอยู่ รอสักครู่นะ',
    match: ['packing', 'แพ็คอยู่', 'กำลังแพ็ก', 'กำลังแพ็ค', 'รอแพ็ก', 'รอแพ็ค'] },
  { key: 'packed',  label: 'Packed',  short: 'แพ็กเสร็จ', msg: 'แพ็กเสร็จแล้ว รอจัดส่ง',
    match: ['packed', 'แพ็คเสร็จ', 'แพ็กเสร็จ', 'รอจัดส่ง', 'รอส่ง'] },
  { key: 'sent',    label: 'Sent',    short: 'จัดส่งแล้ว', msg: 'จัดส่งแล้ว',
    match: ['sent', 'ส่งแล้ว', 'จัดส่งแล้ว', 'shipped', 'delivered', 'จัดส่ง'] },
];

/* ============================================================
   STATE
   ============================================================ */
let ROWS = [];          // array of normalized order objects
let lastRefreshed = null;

/* ============================================================
   INIT
   ============================================================ */
document.addEventListener('DOMContentLoaded', async () => {
  document.getElementById('search-form').addEventListener('submit', e => {
    e.preventDefault();
    runSearch();
  });

  await loadData();

  setInterval(() => refreshData(false), REFRESH_INTERVAL_MS);
});

/* ============================================================
   FETCH & PARSE
   ============================================================ */
function timedFetch(url, ms = 9000) {
  const ctrl = new AbortController();
  const id   = setTimeout(() => ctrl.abort(), ms);
  return fetch(url, { cache: 'no-cache', credentials: 'omit', signal: ctrl.signal })
    .finally(() => clearTimeout(id));
}

// Try direct fetch first, then each CORS proxy in turn.
async function fetchCSVText() {
  try {
    const r = await timedFetch(CSV_URL);
    if (r.ok) { console.log('[Track] CSV loaded directly ✓'); return await r.text(); }
  } catch (e) {
    console.warn('[Track] Direct fetch failed:', e.message);
  }
  for (const make of CORS_PROXIES) {
    try {
      const r = await timedFetch(make(CSV_URL));
      if (r.ok) { console.log('[Track] CSV loaded via proxy ✓'); return await r.text(); }
    } catch (e) {
      console.warn('[Track] Proxy failed:', e.message);
    }
  }
  throw new Error('ไม่สามารถเชื่อมต่อ Google Sheets ได้');
}

async function loadData() {
  setDataStatus('กำลังโหลดข้อมูล…');
  try {
    const text = await fetchCSVText();
    ROWS = parseCSV(text);
    lastRefreshed = new Date();
    setDataStatus(`พร้อมค้นหา • มี ${ROWS.length} รายการในระบบ`, 'ok');
  } catch (err) {
    console.error('[Track]', err.message);
    setDataStatus('โหลดข้อมูลไม่สำเร็จ กรุณากด "รีเฟรช" อีกครั้ง', 'error');
  }
  updateRefreshTimestamp();
}

async function refreshData(isManual = false) {
  const btn = document.getElementById('btn-refresh');
  btn?.classList.add('spinning');
  try {
    const text = await fetchCSVText();
    ROWS = parseCSV(text);
    lastRefreshed = new Date();
    setDataStatus(`พร้อมค้นหา • มี ${ROWS.length} รายการในระบบ`, 'ok');
    updateRefreshTimestamp();
    // Re-run an active search so the displayed result reflects new data.
    const q = document.getElementById('fb-input').value.trim();
    if (q) runSearch();
  } catch (err) {
    if (isManual) setDataStatus('ไม่สามารถเชื่อมต่อ Google Sheets ได้ในขณะนี้', 'error');
  } finally {
    setTimeout(() => btn?.classList.remove('spinning'), 400);
  }
}

/* ------------------------------------------------------------
   CSV parsing — flexible header mapping
   ------------------------------------------------------------ */
function parseCSV(rawText) {
  const text  = rawText.replace(/^﻿/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = text.split('\n').filter(l => l.trim().length);
  if (lines.length < 2) return [];

  const header = parseCSVLine(lines[0]).map(h => h.toLowerCase().trim());
  console.log('[Track] CSV headers:', header);

  // Find a column index by any of the candidate keywords (substring match).
  const col = (...cands) => {
    for (const c of cands) {
      const i = header.findIndex(h => h.includes(c));
      if (i >= 0) return i;
    }
    return -1;
  };

  const idx = {
    fb:       col('facebook', 'เฟซ', 'เฟส', 'fb', 'ชื่อ fb', 'ชื่อเฟ'),
    product:  col('สินค้า', 'รายการ', 'product', 'item', 'order', 'สั่งซื้อ'),
    qty:      col('จำนวน', 'qty', 'quantity', 'amount', 'ชิ้น'),
    customer: col('นามสกุล', 'ชื่อลูกค้า', 'ชื่อ-นาม', 'customer', 'ชื่อจริง', 'ผู้รับ'),
    address:  col('ที่อยู่', 'จัดส่ง', 'นัดรับ', 'วันนัด', 'address', 'ที่จัดส่ง', 'shipping'),
    status:   col('สถานะ', 'สเตตัส', 'status', 'state'),
    tracking: col('tracking', 'แทร็ก', 'แทรค', 'เลขพัสดุ', 'เลขติดตาม', 'track', 'เลขส่ง'),
  };
  console.log('[Track] Column map:', idx);

  const get = (row, key) => (idx[key] >= 0 ? (row[idx[key]] || '').trim() : '');

  return lines.slice(1).map(parseCSVLine).map(row => ({
    fb:       get(row, 'fb'),
    product:  get(row, 'product'),
    qty:      get(row, 'qty'),
    customer: get(row, 'customer'),
    address:  get(row, 'address'),
    status:   get(row, 'status'),
    tracking: get(row, 'tracking'),
  })).filter(r => r.fb || r.customer || r.product);
}

function parseCSVLine(line) {
  const out = [];
  let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (inQ && line[i + 1] === '"') { cur += '"'; i++; }  // escaped quote
      else inQ = !inQ;
    } else if (c === ',' && !inQ) {
      out.push(cur); cur = '';
    } else {
      cur += c;
    }
  }
  out.push(cur);
  return out.map(s => s.trim());
}

/* ============================================================
   SEARCH
   ============================================================ */
const norm = s => (s || '').toLowerCase().replace(/\s+/g, ' ').trim();

function runSearch() {
  const raw = document.getElementById('fb-input').value;
  const q   = norm(raw);
  const results = document.getElementById('results');

  if (!q) {
    results.innerHTML = stateBox('🔎', 'กรุณากรอกชื่อ Facebook', 'พิมพ์ชื่อ Facebook ของคุณในช่องค้นหาด้านบน');
    return;
  }
  if (!ROWS.length) {
    results.innerHTML = stateBox('⚠️', 'ยังไม่มีข้อมูล', 'ระบบยังโหลดข้อมูลไม่สำเร็จ กรุณากดปุ่ม "รีเฟรช" แล้วลองใหม่');
    return;
  }

  // Exact (normalized) match first, then fall back to "contains".
  let matches = ROWS.filter(r => norm(r.fb) === q);
  if (!matches.length) matches = ROWS.filter(r => norm(r.fb).includes(q) && q.length >= 3);

  if (!matches.length) {
    results.innerHTML = stateBox('📭', 'ไม่พบรายการ',
      `ไม่พบคำสั่งซื้อสำหรับ "<strong>${escapeHTML(raw)}</strong>"<br>` +
      'กรุณาตรวจสอบว่าพิมพ์ชื่อ Facebook ตรงกับที่แจ้งไว้ตอนสั่งซื้อ');
    return;
  }

  renderResults(matches, raw);
}

/* ============================================================
   RENDER
   ============================================================ */
function renderResults(matches, raw) {
  const results = document.getElementById('results');

  // Group rows into shipments by customer + status + address + tracking,
  // so multiple product lines of the same order collapse into one card.
  const groups = new Map();
  for (const r of matches) {
    const key = [norm(r.customer), norm(r.status), norm(r.address), norm(r.tracking)].join('|');
    if (!groups.has(key)) groups.set(key, { ...r, products: [] });
    groups.get(key).products.push({ name: r.product, qty: r.qty });
  }

  const cards = [...groups.values()].map(renderCard).join('');
  results.innerHTML =
    `<div class="result-summary">พบ ${groups.size} คำสั่งซื้อ สำหรับ "${escapeHTML(raw)}"</div>` + cards;
}

function renderCard(order) {
  const st = matchStatus(order.status);

  // products list
  const products = order.products
    .filter(p => p.name || p.qty)
    .map(p => `
      <div class="product-item">
        <span class="p-name">${escapeHTML(p.name || '-')}</span>
        ${p.qty ? `<span class="p-qty">x ${escapeHTML(p.qty)}</span>` : ''}
      </div>`).join('') || '<span class="detail-value">-</span>';

  // address label depends on delivery vs pickup
  const isPickup  = /นัดรับ|รับเอง|รับสินค้า|pickup|pick up/i.test(order.address);
  const addrLabel = isPickup ? '📅 วันนัดรับสินค้า' : '📍 ที่อยู่จัดส่ง';

  // tracking shown only when sent
  const trackingRow = (st.key === 'sent' && order.tracking) ? `
    <div class="detail-row">
      <span class="detail-label">🚚 เลขพัสดุ</span>
      <span class="detail-value">
        <span class="tracking-box">
          <span id="trk-${cssId(order.tracking)}">${escapeHTML(order.tracking)}</span>
          <button class="btn-copy" onclick="copyTracking('${escapeAttr(order.tracking)}', this)">คัดลอก</button>
        </span>
      </span>
    </div>` : '';

  return `
    <article class="order-card">
      <div class="order-head">
        <div class="order-customer">
          ${escapeHTML(order.customer || order.fb || '-')}
          ${order.customer && order.fb ? `<small>Facebook: ${escapeHTML(order.fb)}</small>` : ''}
        </div>
        <span class="status-badge status-${st.key}"><span class="dot"></span>${st.label}</span>
      </div>

      <div class="status-msg status-${st.key}">${st.icon} ${escapeHTML(st.msg)}</div>

      ${renderSteps(st)}

      <div class="order-body">
        <div class="detail-row">
          <span class="detail-label">🛒 สินค้าที่สั่งซื้อ</span>
          <span class="detail-value"><div class="product-list">${products}</div></span>
        </div>
        <div class="detail-row">
          <span class="detail-label">${addrLabel}</span>
          <span class="detail-value">${escapeHTML(order.address || '-')}</span>
        </div>
        ${trackingRow}
      </div>
    </article>`;
}

function renderSteps(st) {
  // index of current status within the flow (-1 if unknown)
  const curIdx = STATUS_FLOW.findIndex(s => s.key === st.key);
  const steps = STATUS_FLOW.map((s, i) => {
    let cls = '';
    if (curIdx >= 0 && i < curIdx) cls = 'done';
    else if (i === curIdx) cls = 'current';
    const mark = (curIdx >= 0 && i < curIdx) ? '✓' : (i + 1);
    return `
      <div class="step ${cls}">
        <div class="step-dot">${mark}</div>
        <div class="step-label">${s.short}</div>
      </div>`;
  }).join('');
  return `<div class="steps">${steps}</div>`;
}

// Map a raw status string to a known STATUS_FLOW entry.
function matchStatus(raw) {
  const v = norm(raw);
  for (const s of STATUS_FLOW) {
    if (s.match.some(m => v.includes(norm(m)))) {
      return { ...s, icon: statusIcon(s.key) };
    }
  }
  return { key: 'unknown', label: raw || 'ไม่ทราบสถานะ', short: '-', msg: raw || 'ไม่พบข้อมูลสถานะ', icon: 'ℹ️' };
}

function statusIcon(key) {
  return { paid: '💳', packing: '📦', packed: '✅', sent: '🚚' }[key] || 'ℹ️';
}

/* ============================================================
   HELPERS
   ============================================================ */
function stateBox(icon, title, desc) {
  return `<div class="state-box">
    <div class="state-icon">${icon}</div>
    <strong>${title}</strong>
    <p>${desc}</p>
  </div>`;
}

function setDataStatus(msg, type = '') {
  const el = document.getElementById('data-status');
  if (!el) return;
  el.textContent = msg;
  el.className = 'search-hint' + (type ? ' ' + type : '');
}

function updateRefreshTimestamp() {
  const el = document.getElementById('refresh-time');
  if (!el || !lastRefreshed) return;
  const h = String(lastRefreshed.getHours()).padStart(2, '0');
  const m = String(lastRefreshed.getMinutes()).padStart(2, '0');
  el.textContent = `อัปเดต ${h}:${m} น.`;
}

function copyTracking(text, btn) {
  navigator.clipboard?.writeText(text).then(() => {
    const old = btn.textContent;
    btn.textContent = 'คัดลอกแล้ว ✓';
    setTimeout(() => { btn.textContent = old; }, 1500);
  }).catch(() => {});
}

function escapeHTML(s) {
  return String(s ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function escapeAttr(s) { return escapeHTML(s).replace(/\n/g, ' '); }
function cssId(s) { return String(s).replace(/[^a-zA-Z0-9]/g, ''); }
