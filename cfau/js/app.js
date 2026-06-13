'use strict';

/* ============================================================
 * CFAU Performance Analysis — client-side web app
 * อ่านไฟล์ Excel "Can't Find Ask Us performance" แล้ววิเคราะห์ 5 โหมด
 * ============================================================ */

/* ---------- Business rules ---------- */

// Ayutthaya double-count guard: HFM 20000 = แถวรวม Ayutthaya 1+2 (นับเป็น 2 สาขา)
const EXCLUDE_HFMS = new Set(['20118', '20188']);
const MERGED_AYUTTHAYA_HFM = '20000';

const ADOPTION_TARGETS = {
  'Affordable': 0.085, 'Core S': 0.08, 'Core M': 0.07, 'Core L': 0.065,
  'Core XL': 0.06, 'Flagship': 0.06, 'Flagship M': 0.06,
  'Flagship L': 0.06, 'Flagship XL': 0.06, 'Luxury Flagship': 0.06,
};
const getAdoptionTarget = seg => ADOPTION_TARGETS[seg == null ? '' : String(seg).trim()] ?? 0.06;

// district ต้องใช้ key (brand, district) เพราะชื่อ district ซ้ำกันระหว่าง CDS/RBS ได้
const districtKey = (brand, district) => `${brand ?? '-'}|${district ?? '-'}`;

const EXPECTED_SHEETS = [
  'Store List', 'Monthly Performance', 'YTD Performance', 'BG 2026', 'BG Vertical',
  'staff adoption', 'Pivot-Performance by Dept', 'Ticket Count', 'Mystery shopper score', 'LY data',
];

const C = {
  blue: '#1E88E5', cyan: '#00BCD4', orange: '#FB8C00',
  green: '#43A047', red: '#E53935', gray: '#B0BEC5',
};
const PALETTE = ['#1E88E5', '#00BCD4', '#FB8C00', '#43A047', '#8E24AA', '#E53935',
  '#3949AB', '#00897B', '#F4511E', '#6D4C41', '#C0CA33', '#5E35B1'];

/* ---------- Generic utils ---------- */

const $ = id => document.getElementById(id);
const norm = v => v == null ? '' : String(v).toLowerCase().trim();
const num = v => (typeof v === 'number' && Number.isFinite(v)) ? v : 0;

const isSerialDate = v =>
  typeof v === 'number' && Number.isFinite(v) && Number.isInteger(v) && v > 40000 && v < 60000;

function serialToDate(serial) {
  if (typeof serial === 'number') return new Date(Date.UTC(1899, 11, 30) + Math.round(serial) * 86400000);
  if (serial instanceof Date) return serial;
  return null;
}

function monthLabel(t) {
  if (!t) return 'ทั้งไฟล์';
  return new Date(t).toLocaleDateString('th-TH', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

const fmtBaht = v => v == null ? '-' : Math.round(v).toLocaleString('en-US');
// % ในไฟล์อาจมาเป็น decimal (0.85) หรือเลขเต็ม (85) → ถ้า |v| <= 5 ถือว่าเป็น decimal
const pctVal = v => (typeof v !== 'number' || !Number.isFinite(v)) ? null : (Math.abs(v) <= 5 ? v * 100 : v);
const fmtPct = (v, digits = 1) => { const p = pctVal(v); return p == null ? '-' : p.toFixed(digits) + '%'; };

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// forward-fill สำหรับ merged header (เทียบเท่า ffill)
function ffill(row) {
  const out = []; let last = null;
  for (const c of (row || [])) { if (c != null && c !== '') last = c; out.push(last); }
  return out;
}

// header สั้นๆ ('ly','tg') ต้อง match แบบ word boundary กัน 'monthly' โดน 'ly'
const hasTok = (h, t) =>
  t.length <= 3 ? new RegExp(`(^|[^a-z0-9])${t}([^a-z0-9]|$)`).test(h) : h.includes(t);

function findCol(headerRow, patterns, exclude = []) {
  for (let i = 0; i < (headerRow || []).length; i++) {
    const h = norm(headerRow[i]); if (!h) continue;
    if (exclude.some(e => hasTok(h, e))) continue;
    if (patterns.some(p => hasTok(h, p))) return i;
  }
  return -1;
}

/* ---------- Workbook access ---------- */

const state = {
  wb: null, fileName: '',
  stores: null, monthly: null, adoption: null, tickets: null, mystery: null, pivot: null,
  mode: null, chart: null, exportTables: [], lastTitle: 'CFAU Analysis',
};

function findSheet(name) {
  const t = norm(name);
  for (const n of state.wb.SheetNames) if (norm(n) === t) return n;
  for (const n of state.wb.SheetNames) if (norm(n).includes(t)) return n;
  return null;
}

function getRows(name) {
  const sn = findSheet(name);
  if (!sn) return null;
  return XLSX.utils.sheet_to_json(state.wb.Sheets[sn], { header: 1, defval: null });
}

/* ============================================================
 * Loaders — แปลงแต่ละ sheet เป็นโครงสร้างข้อมูล
 * ============================================================ */

function loadStoreList() {
  const rows = getRows('Store List');
  if (!rows || !rows.length) return null;
  let hi = rows.findIndex(r => r && r.some(c => norm(c).includes('hfm')));
  if (hi < 0 || hi > 5) hi = 0;
  const h = rows[hi];
  const ci = {
    brand: findCol(h, ['brand'], ['group']),
    hfm: findCol(h, ['hfm']),
    name: findCol(h, ['name', 'store', 'location'], ['hfm']),
    segment: findCol(h, ['segment']),
    district: findCol(h, ['district']),
  };
  if (ci.hfm < 0) return null;
  const map = new Map();
  for (const r of rows.slice(hi + 1)) {
    if (!r) continue;
    const hfmRaw = r[ci.hfm];
    if (hfmRaw == null || hfmRaw === '') continue;
    const hfm = String(hfmRaw).trim();
    map.set(hfm, {
      hfm,
      brand: ci.brand >= 0 ? r[ci.brand] : null,
      name: ci.name >= 0 ? r[ci.name] : null,
      segment: ci.segment >= 0 ? r[ci.segment] : null,
      district: ci.district >= 0 ? r[ci.district] : null,
    });
  }
  return map.size ? map : null;
}

function loadMonthlyPerformance() {
  const rows = getRows('Monthly Performance');
  if (!rows || rows.length < 3) return null;
  const g = ffill(rows[0]);
  const h2 = rows[1] || [];
  const len = Math.max(g.length, h2.length);
  const combined = [];
  for (let i = 0; i < len; i++) combined.push(`${norm(g[i])} ${norm(h2[i])}`.trim());

  // หา column จากชื่อ header; หาไม่เจอใช้ index ตามสเปคไฟล์
  const pick = (tokens, exclude, fallback) => {
    for (let i = 0; i < combined.length; i++) {
      const h = combined[i]; if (!h) continue;
      if (exclude.some(e => hasTok(h, e))) continue;
      if (tokens.every(t => hasTok(h, t))) return i;
    }
    return fallback;
  };
  const NOT_ACTUAL = ['ly', 'tg', 'achievement', 'last year', 'target'];
  const ci = {
    brand: pick(['brand'], ['group'], 0),
    hfm: pick(['hfm'], [], 1),
    name: pick(['name'], ['hfm'], 2),
    segment: pick(['segment'], [], 4),
    district: pick(['district'], [], 6),
    eor: pick(['e-ordering sales'], NOT_ACTUAL, 8),
    lead: pick(['e-ordering lead'], NOT_ACTUAL, 9),
    totalEor: pick(['total e-ordering'], NOT_ACTUAL, 10),
    o2o: pick(['o2o'], NOT_ACTUAL, 11),
    cfau: pick(["can't find ask us"], NOT_ACTUAL, 12),
    storeSales: pick(['sales store'], [], 13),
    eorLY: pick(['total e-ordering', 'ly'], [], 17),
    o2oLY: pick(['o2o', 'ly'], [], 18),
    cfauLY: pick(["can't find ask us", 'ly'], [], 19),
    eorTG: pick(['e-ordering', 'tg'], ['o2o', "can't"], 22),
    eorAchv: pick(['e-ordering', 'achievement'], ['o2o', "can't"], 23),
    o2oTG: pick(['o2o', 'tg'], [], 24),
    o2oAchv: pick(['o2o', 'achievement'], [], 25),
    cfauTG: pick(["can't find ask us", 'tg'], [], 26),
    cfauAchv: pick(["can't find ask us", 'achievement'], [], 27),
  };

  // หา column เดือน: header มี 'month' หรือข้อมูลเป็น serial date ซ้ำๆ (ค่า distinct น้อย)
  let monthCol = pick(['month'], ['ly'], -1);
  if (monthCol < 0) {
    const identCols = new Set(Object.values(ci));
    const sample = rows.slice(2, 80).filter(r => r);
    for (let i = 0; i < combined.length && monthCol < 0; i++) {
      if (identCols.has(i)) continue;
      const vals = sample.map(r => r[i]).filter(v => v != null && v !== '');
      if (vals.length < 5) continue;
      const serialLike = vals.filter(v => isSerialDate(v) || v instanceof Date).length;
      const distinct = new Set(vals.map(v => v instanceof Date ? v.getTime() : v)).size;
      if (serialLike / vals.length > 0.8 && distinct / vals.length < 0.3) monthCol = i;
    }
  }

  const recs = [];
  for (const r of rows.slice(2)) {
    if (!r) continue;
    const hfmRaw = r[ci.hfm];
    if (hfmRaw == null || hfmRaw === '') continue;
    const hfm = String(hfmRaw).trim();
    if (EXCLUDE_HFMS.has(hfm)) continue;
    if (r[ci.name] == null) continue;
    let month = null;
    if (monthCol >= 0) {
      const mv = r[monthCol];
      month = mv instanceof Date ? mv : serialToDate(mv);
    }
    recs.push({
      hfm, brand: r[ci.brand], name: r[ci.name], segment: r[ci.segment], district: r[ci.district],
      month,
      eor: num(r[ci.eor]), lead: num(r[ci.lead]), totalEor: num(r[ci.totalEor]),
      o2o: num(r[ci.o2o]), cfau: num(r[ci.cfau]), storeSales: num(r[ci.storeSales]),
      eorLY: num(r[ci.eorLY]), o2oLY: num(r[ci.o2oLY]), cfauLY: num(r[ci.cfauLY]),
      eorTG: num(r[ci.eorTG]), o2oTG: num(r[ci.o2oTG]), cfauTG: num(r[ci.cfauTG]),
      eorAchv: r[ci.eorAchv], o2oAchv: r[ci.o2oAchv], cfauAchv: r[ci.cfauAchv],
    });
  }
  if (!recs.length) return null;

  // เติม segment/district จาก Store List ถ้าในแถวไม่มี
  if (state.stores) {
    for (const r of recs) {
      const s = state.stores.get(r.hfm);
      if (!s) continue;
      if (r.segment == null) r.segment = s.segment;
      if (r.district == null) r.district = s.district;
      if (r.brand == null) r.brand = s.brand;
    }
  }
  return recs;
}

const monthKeyOf = r => r.month instanceof Date ? r.month.getTime() : 0;
const uniqueMonths = recs => [...new Set(recs.map(monthKeyOf))].sort((a, b) => a - b);

function loadStaffAdoption() {
  const rows = getRows('staff adoption');
  if (!rows || !rows.length) return null;
  let mi = rows.findIndex(r => r && r.some(c => norm(c).includes('total staff')));
  if (mi < 0) return null;
  const measures = rows[mi];
  const monthsRow = mi > 0 ? ffill(rows[mi - 1]) : [];

  const findIn = pats => {
    let i = findCol(measures, pats);
    if (i < 0 && mi > 0) i = findCol(rows[mi - 1], pats);
    return i;
  };
  const ci = {
    brand: findIn(['brand']), hfm: findIn(['hfm']),
    name: findIn(['name', 'location', 'store']), segment: findIn(['segment']),
  };
  if (ci.hfm < 0) return null;

  // header เดือนเป็น Excel serial date (forward-fill จากแถวบน), แถว measure = Total staff / Staff / %Staff adoption
  const cols = [];
  for (let i = 0; i < measures.length; i++) {
    const m = norm(measures[i]); if (!m) continue;
    const mh = monthsRow[i];
    const serial = isSerialDate(mh) ? mh
      : (mh instanceof Date ? Math.round((mh.getTime() - Date.UTC(1899, 11, 30)) / 86400000) : null);
    if (serial == null) continue;
    let kind = null;
    if (m.includes('total staff')) kind = 'total';
    else if (m.includes('%') || m.includes('adopt')) kind = 'pct';
    else if (m.includes('staff')) kind = 'used';
    if (kind) cols.push({ idx: i, serial, kind });
  }
  // fallback: header เป็น serial date ตรงๆ ในแถวเดียว (ค่าเป็น % adoption)
  if (!cols.length) {
    for (let i = 0; i < measures.length; i++) {
      const v = measures[i];
      if (isSerialDate(v)) cols.push({ idx: i, serial: v, kind: 'pct' });
    }
  }
  if (!cols.length) return null;

  const byStore = new Map();
  const monthsSet = new Set();
  for (const r of rows.slice(mi + 1)) {
    if (!r) continue;
    const hfmRaw = r[ci.hfm];
    if (hfmRaw == null || hfmRaw === '') continue;
    const hfm = String(hfmRaw).trim();
    if (EXCLUDE_HFMS.has(hfm)) continue;
    let rec = byStore.get(hfm);
    if (!rec) {
      rec = {
        hfm,
        brand: ci.brand >= 0 ? r[ci.brand] : null,
        name: ci.name >= 0 ? r[ci.name] : null,
        segment: ci.segment >= 0 ? r[ci.segment] : null,
        months: new Map(),
      };
      byStore.set(hfm, rec);
    }
    for (const c of cols) {
      const v = r[c.idx];
      if (v == null || v === '') continue;
      monthsSet.add(c.serial);
      const m = rec.months.get(c.serial) || {};
      m[c.kind] = v;
      rec.months.set(c.serial, m);
    }
  }
  if (!byStore.size) return null;
  return { byStore, months: [...monthsSet].sort((a, b) => a - b) };
}

// sheet แบบ "ค่าเดียวต่อสาขา" (Ticket Count / Mystery shopper score)
function loadPerStoreValue(sheetName, valuePats) {
  const rows = getRows(sheetName);
  if (!rows || !rows.length) return null;
  const hi = rows.findIndex(r => r && r.some(c => norm(c).includes('hfm')));
  if (hi < 0) return null;
  const h = rows[hi];
  const hfmCol = findCol(h, ['hfm']);
  let valCol = findCol(h, valuePats, ['hfm']);
  if (valCol < 0) {
    // ใช้ column เดือนล่าสุด (header เป็น serial date) ที่มีข้อมูล
    let bestSerial = -1;
    for (let i = 0; i < h.length; i++) {
      const s = isSerialDate(h[i]) ? h[i]
        : (h[i] instanceof Date ? Math.round((h[i].getTime() - Date.UTC(1899, 11, 30)) / 86400000) : null);
      if (s == null) continue;
      const hasData = rows.slice(hi + 1).some(r => r && typeof r[i] === 'number');
      if (hasData && s > bestSerial) { bestSerial = s; valCol = i; }
    }
  }
  if (valCol < 0) {
    // fallback: column ตัวเลขขวาสุด
    for (let i = h.length - 1; i >= 0; i--) {
      if (i === hfmCol) continue;
      const vals = rows.slice(hi + 1).map(r => r && r[i]).filter(v => v != null && v !== '');
      if (vals.length && vals.filter(v => typeof v === 'number').length / vals.length > 0.6) { valCol = i; break; }
    }
  }
  if (valCol < 0) return null;
  const map = new Map();
  for (const r of rows.slice(hi + 1)) {
    if (!r) continue;
    const hfmRaw = r[hfmCol];
    if (hfmRaw == null || hfmRaw === '') continue;
    map.set(String(hfmRaw).trim(), r[valCol]);
  }
  return map.size ? map : null;
}

function loadDeptPivot() {
  const rows = getRows('Pivot-Performance by Dept');
  if (!rows || !rows.length) return null;
  let mi = rows.findIndex(r => r && r.some(c => {
    const n = norm(c);
    return n.includes('net performance') || n.includes('ticket count');
  }));
  if (mi < 0) mi = rows.findIndex(r => r && r.some(c => norm(c).includes('department') || norm(c).includes('brand group')));
  if (mi < 0) return null;
  const measures = rows[mi];
  const groups = mi > 0 ? ffill(rows[mi - 1]) : [];

  const findIn = pats => {
    let i = findCol(measures, pats);
    if (i < 0 && mi > 0) i = findCol(rows[mi - 1], pats);
    return i;
  };
  const ci = {
    dept: findIn(['department', 'dept']),
    brandGroup: findIn(['brand group']),
    month: findIn(['month']),
  };

  // column ตัวเลข: จัด channel จาก header group (E-Ordering Lead / E-Ordering Sales / O2O / Total)
  const mcols = [];
  for (let i = 0; i < measures.length; i++) {
    const m = norm(measures[i]); if (!m) continue;
    let metric = null;
    if (m.includes('ticket')) metric = 'tickets';
    else if (m.includes('performance')) metric = 'sales';
    if (!metric) continue;
    const gm = norm(groups[i] || '') + ' ' + m;
    let channel = 'other';
    if (gm.includes('lead')) channel = 'lead';
    else if (gm.includes('o2o')) channel = 'o2o';
    else if (gm.includes('e-ordering') || gm.includes('ordering')) channel = 'eor';
    else if (gm.includes('total')) channel = 'total';
    if (channel !== 'other') mcols.push({ idx: i, metric, channel });
  }
  if (!mcols.length) return null;

  // หา column เดือนแบบ heuristic ถ้าไม่มี header 'month'
  let monthCol = ci.month;
  if (monthCol < 0) {
    const used = new Set([ci.dept, ci.brandGroup, ...mcols.map(c => c.idx)]);
    const sample = rows.slice(mi + 1, mi + 80).filter(r => r);
    for (let i = 0; i < measures.length && monthCol < 0; i++) {
      if (used.has(i)) continue;
      const vals = sample.map(r => r[i]).filter(v => v != null && v !== '');
      if (vals.length < 5) continue;
      const serialLike = vals.filter(v => isSerialDate(v) || v instanceof Date).length;
      const distinct = new Set(vals.map(v => v instanceof Date ? v.getTime() : v)).size;
      if (serialLike / vals.length > 0.8 && distinct / vals.length < 0.3) monthCol = i;
    }
  }

  const recs = [];
  let lastDept = null; // pivot มัก merge cell department → forward-fill ลงตามแถว
  for (const r of rows.slice(mi + 1)) {
    if (!r) continue;
    let dept = ci.dept >= 0 ? r[ci.dept] : null;
    if (dept != null && dept !== '') lastDept = dept; else dept = lastDept;
    const bg = ci.brandGroup >= 0 ? r[ci.brandGroup] : null;
    if (dept == null && bg == null) continue;
    const dn = norm(dept), bn = norm(bg);
    if (dn.includes('grand total') || bn.includes('grand total')) continue;
    let month = null;
    if (monthCol >= 0) {
      const mv = r[monthCol];
      month = mv instanceof Date ? mv : serialToDate(mv);
    }
    const rec = {
      dept, brandGroup: bg, month,
      lead: { sales: 0, tickets: 0 }, eor: { sales: 0, tickets: 0 },
      o2o: { sales: 0, tickets: 0 }, total: { sales: 0, tickets: 0 },
    };
    let any = false;
    for (const c of mcols) {
      const v = num(r[c.idx]);
      if (v !== 0) any = true;
      rec[c.channel][c.metric] += v;
    }
    if (any) recs.push(rec);
  }
  return recs.length ? recs : null;
}

/* ============================================================
 * UI — upload, mode, options
 * ============================================================ */

const MODES = [
  { id: 'monthly', icon: '📈', title: 'Monthly Sales', desc: 'เทรนด์รายเดือน · MoM / vs Target / vs LY', needs: () => !!state.monthly },
  { id: 'district', icon: '🗺️', title: 'District Summary', desc: 'สรุปราย District: Sales / Adoption / Mystery Shopper', needs: () => !!state.monthly },
  { id: 'adoption', icon: '👥', title: 'Staff Adoption', desc: '% การใช้งานพนักงานรายสาขา (CDS / RBS)', needs: () => !!state.adoption },
  { id: 'dept', icon: '🏬', title: 'Top 10 Department', desc: 'จัดอันดับ Department ตามยอดขาย / Ticket', needs: () => !!state.pivot },
  { id: 'brand', icon: '🏷️', title: 'Top 10 Brand', desc: 'จัดอันดับ Brand Group + filter Department', needs: () => !!state.pivot },
];

function initUpload() {
  const dz = $('dropzone');
  const input = $('file-input');
  input.addEventListener('change', () => { if (input.files[0]) handleFile(input.files[0]); });
  dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('dragover'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
  dz.addEventListener('drop', e => {
    e.preventDefault(); dz.classList.remove('dragover');
    const f = e.dataTransfer.files[0];
    if (f) handleFile(f);
  });
}

async function handleFile(file) {
  try {
    const buf = await file.arrayBuffer();
    state.wb = XLSX.read(buf, { type: 'array', cellDates: false });
  } catch (err) {
    $('file-info').classList.remove('hidden');
    $('file-meta').textContent = file.name;
    $('sheet-chips').innerHTML = '';
    $('file-warnings').innerHTML = `<div class="error-box">อ่านไฟล์ไม่ได้: ${escapeHtml(err.message)} — กรุณาตรวจสอบว่าเป็นไฟล์ .xlsx</div>`;
    return;
  }
  state.fileName = file.name;

  state.stores = loadStoreList();
  state.monthly = loadMonthlyPerformance();
  state.adoption = loadStaffAdoption();
  state.tickets = loadPerStoreValue('Ticket Count', ['ticket']);
  state.mystery = loadPerStoreValue('Mystery shopper score', ['score', 'mystery']);
  state.pivot = loadDeptPivot();

  // file info
  $('file-info').classList.remove('hidden');
  let latest = '';
  if (state.monthly) {
    const ms = uniqueMonths(state.monthly).filter(m => m !== 0);
    if (ms.length) latest = `<span class="month-tag">เดือนล่าสุด: ${monthLabel(ms[ms.length - 1])}</span>`;
  }
  if (!latest && state.adoption && state.adoption.months.length) {
    const d = serialToDate(state.adoption.months[state.adoption.months.length - 1]);
    latest = `<span class="month-tag">เดือนล่าสุด: ${monthLabel(d.getTime())}</span>`;
  }
  $('file-meta').innerHTML = `✅ ${escapeHtml(file.name)} ${latest}`;

  const found = new Set(state.wb.SheetNames.map(norm));
  $('sheet-chips').innerHTML = EXPECTED_SHEETS.map(s => {
    const ok = !!findSheet(s);
    return `<span class="chip ${ok ? 'ok' : ''}">${ok ? '✓' : '✗'} ${escapeHtml(s)}</span>`;
  }).join('') + state.wb.SheetNames
    .filter(n => !EXPECTED_SHEETS.some(e => norm(e) === norm(n)))
    .map(n => `<span class="chip">${escapeHtml(n)}</span>`).join('');

  const warns = [];
  if (!state.monthly) warns.push('อ่าน sheet "Monthly Performance" ไม่ได้ — โหมด Monthly / District จะใช้ไม่ได้');
  if (!state.adoption) warns.push('อ่าน sheet "staff adoption" ไม่ได้ — โหมด Staff Adoption จะใช้ไม่ได้');
  if (!state.pivot) warns.push('อ่าน sheet "Pivot-Performance by Dept" ไม่ได้ — โหมด Top 10 Dept/Brand จะใช้ไม่ได้');
  if (!state.monthly && !state.adoption && !state.pivot) {
    $('file-warnings').innerHTML = '<div class="error-box">⚠️ ไฟล์นี้ไม่น่าจะใช่ไฟล์ CFAU Performance — ไม่พบ sheet ที่ต้องใช้เลย</div>';
    $('mode-section').classList.add('hidden');
    $('options-section').classList.add('hidden');
    $('results-section').classList.add('hidden');
    return;
  }
  $('file-warnings').innerHTML = warns.map(w => `<div class="warn-box">⚠️ ${escapeHtml(w)}</div>`).join('');

  renderModeGrid();
  $('mode-section').classList.remove('hidden');
  $('options-section').classList.add('hidden');
  $('results-section').classList.add('hidden');
  state.mode = null;
}

function renderModeGrid() {
  $('mode-grid').innerHTML = MODES.map(m => `
    <button class="mode-card" data-mode="${m.id}" ${m.needs() ? '' : 'disabled'}>
      <div class="mode-icon">${m.icon}</div>
      <div class="mode-title">${m.title}</div>
      <div class="mode-desc">${m.desc}</div>
    </button>`).join('');
  for (const btn of document.querySelectorAll('.mode-card')) {
    btn.addEventListener('click', () => selectMode(btn.dataset.mode));
  }
}

function selectMode(id) {
  state.mode = id;
  for (const btn of document.querySelectorAll('.mode-card')) {
    btn.classList.toggle('active', btn.dataset.mode === id);
  }
  renderOptions(id);
  $('options-section').classList.remove('hidden');
  $('results-section').classList.add('hidden');
  $('options-section').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function selectHTML(id, label, options, selected) {
  return `<div class="opt-group"><label for="${id}">${label}</label>
    <select id="${id}">${options.map(o =>
      `<option value="${escapeHtml(o.v)}" ${String(o.v) === String(selected) ? 'selected' : ''}>${escapeHtml(o.t)}</option>`
    ).join('')}</select></div>`;
}
const optVal = id => { const el = $(id); return el ? el.value : null; };

function monthOptions(times, withYTD) {
  const opts = times.map(t => ({ v: t, t: monthLabel(t) }));
  opts.reverse();
  if (withYTD) opts.unshift({ v: 'ytd', t: 'YTD (ทุกเดือนรวมกัน)' });
  return opts;
}

function renderOptions(mode) {
  const body = $('options-body');
  let html = '';
  if (mode === 'monthly') {
    const months = uniqueMonths(state.monthly).filter(m => m !== 0);
    html += selectHTML('opt-view', 'มุมมอง', [
      { v: 'mom', t: '📅 เทรนด์รายเดือน (MoM)' },
      { v: 'target', t: '🎯 เทียบ Target' },
      { v: 'ly', t: '🕰️ เทียบ Last Year' },
    ], 'mom');
    html += selectHTML('opt-group', 'แยกตาม', [
      { v: 'total', t: 'รวมทั้งหมด' },
      { v: 'district', t: 'ราย District' },
      { v: 'segment', t: 'ราย Segment' },
      { v: 'store', t: 'รายสาขา' },
    ], 'total');
    if (months.length) {
      html += selectHTML('opt-month', 'เดือน (สำหรับ vs Target / vs LY)',
        monthOptions(months, false), months[months.length - 1]);
    }
  } else if (mode === 'district') {
    const months = uniqueMonths(state.monthly).filter(m => m !== 0);
    if (months.length) {
      html += selectHTML('opt-month', 'เดือน', monthOptions(months, false), months[months.length - 1]);
    }
    html += selectHTML('opt-brand', 'Brand', [
      { v: 'all', t: 'ทั้งหมด (CDS + RBS)' }, { v: 'cds', t: 'CDS' }, { v: 'rbs', t: 'RBS' },
    ], 'all');
  } else if (mode === 'adoption') {
    const months = state.adoption.months;
    html += selectHTML('opt-month', 'เดือน',
      months.slice().reverse().map(s => ({ v: s, t: monthLabel(serialToDate(s).getTime()) })),
      months[months.length - 1]);
  } else if (mode === 'dept' || mode === 'brand') {
    const months = uniqueMonths(state.pivot).filter(m => m !== 0);
    html += selectHTML('opt-period', 'ช่วงเวลา',
      months.length ? monthOptions(months, true) : [{ v: 'ytd', t: 'ทั้งไฟล์' }], 'ytd');
    // channel ให้เลือกเฉพาะที่มีข้อมูลจริง
    const sums = { eorlead: 0, o2o: 0, total: 0 };
    for (const r of state.pivot) {
      sums.eorlead += r.eor.sales + r.eor.tickets + r.lead.sales + r.lead.tickets;
      sums.o2o += r.o2o.sales + r.o2o.tickets;
      sums.total += r.total.sales + r.total.tickets;
    }
    const chOpts = [];
    if (sums.eorlead) chOpts.push({ v: 'eor', t: 'E-Ordering (Sales + Lead)' });
    if (sums.o2o) chOpts.push({ v: 'o2o', t: 'O2O' });
    if (sums.total) chOpts.push({ v: 'total', t: 'รวม (CFAU)' });
    if (!chOpts.length) chOpts.push({ v: 'total', t: 'รวม' });
    html += selectHTML('opt-channel', 'Channel', chOpts, chOpts[chOpts.length - 1].v);
    html += selectHTML('opt-sort', 'จัดอันดับตาม', [
      { v: 'sales', t: '💰 ยอดขาย (Sales)' }, { v: 'tickets', t: '🎫 จำนวน Ticket' },
    ], 'sales');
    if (mode === 'brand') {
      const depts = [...new Set(state.pivot.map(r => r.dept).filter(d => d != null && d !== ''))].sort();
      html += selectHTML('opt-dept', 'Filter Department',
        [{ v: 'all', t: 'ทุก Department' }, ...depts.map(d => ({ v: d, t: d }))], 'all');
    }
  }
  body.innerHTML = html;
}

/* ============================================================
 * Results helpers
 * ============================================================ */

function showResults(title, { chart = null, html = '', note = '' } = {}) {
  state.lastTitle = title;
  $('results-title').textContent = title;
  if (state.chart) { state.chart.destroy(); state.chart = null; }
  if (chart) {
    $('chart-wrap').classList.remove('hidden');
    chart.options = chart.options || {};
    chart.options.maintainAspectRatio = false;
    chart.options.responsive = true;
    state.chart = new Chart($('chart'), chart);
  } else {
    $('chart-wrap').classList.add('hidden');
  }
  $('results-body').innerHTML = (note ? `<div class="note-box">${note}</div>` : '') + html;
  $('results-section').classList.remove('hidden');
  $('results-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// columns: [{t, num?}], rows: [{cells:[...], color?, html?:[]}]
function tableHTML(title, columns, rows) {
  const head = columns.map(c => `<th class="${c.num ? 'num' : ''}">${escapeHtml(c.t)}</th>`).join('');
  const body = rows.map(r => {
    const cls = r.color ? ` class="row-${r.color}"` : '';
    const tds = r.cells.map((v, i) => {
      const raw = r.html && r.html[i];
      return `<td class="${columns[i] && columns[i].num ? 'num' : ''}">${raw ? v : escapeHtml(v)}</td>`;
    }).join('');
    return `<tr${cls}>${tds}</tr>`;
  }).join('');
  return `${title ? `<div class="tbl-title">${escapeHtml(title)}</div>` : ''}
    <div class="tbl-wrap"><table class="data"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function registerExport(name, columns, rows) {
  state.exportTables.push({ name, columns: columns.map(c => c.t), rows });
}

const achvHTML = p => p == null ? '<span class="muted">-</span>'
  : `<span class="${p >= 100 ? 'pct-good' : 'pct-bad'}">${p.toFixed(1)}%</span>`;

// %achievement: ใช้ค่าจากไฟล์ก่อน ถ้าไม่มีคำนวณจาก actual/target
function achvOf(fileVal, actual, target) {
  const p = pctVal(fileVal);
  if (p != null && p !== 0) return p;
  return target ? (actual / target) * 100 : null;
}

/* ============================================================
 * MODE 1 — Monthly Sales Analysis
 * ============================================================ */

function groupLabelOf(r, group) {
  if (group === 'district') return `${r.brand ?? '-'} · ${r.district ?? '-'}`;
  if (group === 'segment') return String(r.segment ?? '-');
  if (group === 'store') return `${r.hfm} ${r.name ?? ''}`.trim();
  return 'รวมทั้งหมด';
}

function runMonthly() {
  const view = optVal('opt-view');
  const group = optVal('opt-group') || 'total';
  const recs = state.monthly;
  const months = uniqueMonths(recs);
  const realMonths = months.filter(m => m !== 0);
  state.exportTables = [];

  if (view === 'mom') {
    if (realMonths.length < 2) {
      return runMonthlyCompare('target', group, realMonths[realMonths.length - 1] ?? 0,
        'ไฟล์นี้มีข้อมูลเดือนเดียว — แสดงผลเทียบ Target แทนเทรนด์ MoM');
    }
    if (group === 'total') {
      const agg = new Map();
      for (const r of recs) {
        const k = monthKeyOf(r);
        const a = agg.get(k) || { eor: 0, o2o: 0, cfau: 0, tg: 0, ly: 0 };
        a.eor += r.totalEor; a.o2o += r.o2o; a.cfau += r.cfau; a.tg += r.cfauTG; a.ly += r.cfauLY;
        agg.set(k, a);
      }
      const ds = realMonths.map(k => agg.get(k) || { eor: 0, o2o: 0, cfau: 0, tg: 0, ly: 0 });
      const chart = {
        type: 'bar',
        data: {
          labels: realMonths.map(monthLabel),
          datasets: [
            { label: 'E-Ordering', data: ds.map(d => d.eor), backgroundColor: C.blue, stack: 's' },
            { label: 'O2O', data: ds.map(d => d.o2o), backgroundColor: C.cyan, stack: 's' },
            { label: 'CFAU Target', data: ds.map(d => d.tg), type: 'line', borderColor: C.orange, backgroundColor: C.orange, borderDash: [6, 4], pointRadius: 3, fill: false },
          ],
        },
        options: { scales: { x: { stacked: true }, y: { stacked: true } } },
      };
      const cols = [{ t: 'เดือน' }, { t: 'E-Ordering (฿)', num: 1 }, { t: 'O2O (฿)', num: 1 },
        { t: 'CFAU (฿)', num: 1 }, { t: 'Target (฿)', num: 1 }, { t: '%Achv', num: 1 }, { t: 'vs LY', num: 1 }];
      const rows = realMonths.map((k, i) => {
        const d = ds[i];
        const achv = d.tg ? d.cfau / d.tg * 100 : null;
        const vsLY = d.ly ? (d.cfau / d.ly - 1) * 100 : null;
        return {
          cells: [monthLabel(k), fmtBaht(d.eor), fmtBaht(d.o2o), fmtBaht(d.cfau), fmtBaht(d.tg),
            achvHTML(achv), vsLY == null ? '-' : (vsLY >= 0 ? '+' : '') + vsLY.toFixed(1) + '%'],
          html: [0, 0, 0, 0, 0, 1, 0],
        };
      });
      registerExport('Monthly MoM', cols, realMonths.map((k, i) => {
        const d = ds[i];
        return { cells: [monthLabel(k), Math.round(d.eor), Math.round(d.o2o), Math.round(d.cfau), Math.round(d.tg),
          d.tg ? +(d.cfau / d.tg * 100).toFixed(1) : null, d.ly ? +((d.cfau / d.ly - 1) * 100).toFixed(1) : null] };
      }));
      showResults('📈 Monthly Trend (MoM) — รวมทั้งหมด', { chart, html: tableHTML('', cols, rows) });
    } else {
      // line ต่อกลุ่ม (CFAU) — จำกัด 12 กลุ่มแรกตามยอดรวม
      const agg = new Map();
      for (const r of recs) {
        const gl = groupLabelOf(r, group);
        const m = agg.get(gl) || new Map();
        const k = monthKeyOf(r);
        m.set(k, (m.get(k) || 0) + r.cfau);
        agg.set(gl, m);
      }
      const ranked = [...agg.entries()]
        .map(([gl, m]) => [gl, [...m.values()].reduce((a, b) => a + b, 0), m])
        .sort((a, b) => b[1] - a[1]);
      const top = ranked.slice(0, 12);
      const chart = {
        type: 'line',
        data: {
          labels: realMonths.map(monthLabel),
          datasets: top.map(([gl, , m], i) => ({
            label: gl, data: realMonths.map(k => m.get(k) || 0),
            borderColor: PALETTE[i % PALETTE.length], backgroundColor: PALETTE[i % PALETTE.length],
            fill: false, tension: 0.2,
          })),
        },
      };
      const cols = [{ t: group === 'store' ? 'สาขา' : group === 'segment' ? 'Segment' : 'District' },
        ...realMonths.map(k => ({ t: monthLabel(k), num: 1 }))];
      const rows = ranked.map(([gl, , m]) => ({
        cells: [gl, ...realMonths.map(k => fmtBaht(m.get(k) || 0))],
      }));
      registerExport('Monthly MoM by group', cols, ranked.map(([gl, , m]) => ({
        cells: [gl, ...realMonths.map(k => Math.round(m.get(k) || 0))],
      })));
      showResults(`📈 CFAU Trend รายเดือน — แยกตาม ${group}`, {
        chart, html: tableHTML('', cols, rows),
        note: ranked.length > 12 ? `กราฟแสดง 12 อันดับแรก (ตารางแสดงครบ ${ranked.length} กลุ่ม)` : '',
      });
    }
  } else {
    const sel = optVal('opt-month');
    const chosen = sel != null ? +sel : (realMonths[realMonths.length - 1] ?? 0);
    runMonthlyCompare(view, group, chosen, '');
  }
}

function runMonthlyCompare(view, group, chosen, note) {
  const vsTarget = view === 'target';
  const recs = state.monthly.filter(r => monthKeyOf(r) === chosen);
  const agg = new Map();
  for (const r of recs) {
    const gl = groupLabelOf(r, group);
    const a = agg.get(gl) || { eor: 0, o2o: 0, cfau: 0, tg: 0, ly: 0 };
    a.eor += r.totalEor; a.o2o += r.o2o; a.cfau += r.cfau;
    a.tg += r.cfauTG; a.ly += r.cfauLY;
    agg.set(gl, a);
  }
  const entries = [...agg.entries()].sort((a, b) => b[1].cfau - a[1].cfau);
  const chartEntries = entries.slice(0, 20);
  const compareOf = d => vsTarget ? d.tg : d.ly;
  const chart = {
    type: 'bar',
    data: {
      labels: chartEntries.map(([gl]) => gl),
      datasets: [
        {
          label: 'CFAU Actual', data: chartEntries.map(([, d]) => d.cfau),
          backgroundColor: chartEntries.map(([, d]) => {
            const cmp = compareOf(d);
            return cmp && d.cfau < cmp ? C.red : C.green;
          }),
        },
        { label: vsTarget ? 'Target' : 'Last Year', data: chartEntries.map(([, d]) => compareOf(d)), backgroundColor: C.gray },
      ],
    },
    options: group === 'total' ? {} : { indexAxis: 'y' },
  };
  const cmpName = vsTarget ? 'Target' : 'LY';
  const cols = [{ t: group === 'total' ? '' : group === 'store' ? 'สาขา' : group === 'segment' ? 'Segment' : 'District' },
    { t: 'E-Ordering (฿)', num: 1 }, { t: 'O2O (฿)', num: 1 }, { t: 'CFAU (฿)', num: 1 },
    { t: `${cmpName} (฿)`, num: 1 }, { t: vsTarget ? '%Achievement' : '%Growth vs LY', num: 1 }];
  const rows = entries.map(([gl, d]) => {
    const cmp = compareOf(d);
    const p = vsTarget ? (cmp ? d.cfau / cmp * 100 : null) : (cmp ? d.cfau / cmp * 100 : null);
    return {
      cells: [gl, fmtBaht(d.eor), fmtBaht(d.o2o), fmtBaht(d.cfau), fmtBaht(cmp), achvHTML(p)],
      html: [0, 0, 0, 0, 0, 1],
    };
  });
  registerExport(`CFAU vs ${cmpName}`, cols, entries.map(([gl, d]) => {
    const cmp = compareOf(d);
    return { cells: [gl, Math.round(d.eor), Math.round(d.o2o), Math.round(d.cfau), Math.round(cmp),
      cmp ? +(d.cfau / cmp * 100).toFixed(1) : null] };
  }));
  showResults(`${vsTarget ? '🎯 CFAU vs Target' : '🕰️ CFAU vs Last Year'} — ${monthLabel(chosen)}`,
    { chart, html: tableHTML('', cols, rows), note });
}

/* ============================================================
 * MODE 2 — District Performance Summary (MTD)
 * ============================================================ */

function runDistrict() {
  const months = uniqueMonths(state.monthly).filter(m => m !== 0);
  const sel = optVal('opt-month');
  const chosen = sel != null ? +sel : (months[months.length - 1] ?? 0);
  const brandFilter = optVal('opt-brand') || 'all';

  let recs = state.monthly.filter(r => monthKeyOf(r) === chosen);
  if (brandFilter !== 'all') recs = recs.filter(r => norm(r.brand) === brandFilter);
  state.exportTables = [];

  const adoMonth = state.adoption && state.adoption.months.length
    ? state.adoption.months[state.adoption.months.length - 1] : null;
  const adoOf = hfm => {
    if (!state.adoption || adoMonth == null) return null;
    const s = state.adoption.byStore.get(hfm);
    return s ? s.months.get(adoMonth) ?? null : null;
  };
  const adoPct = m => {
    if (!m) return null;
    if (typeof m.pct === 'number') return m.pct;
    if (typeof m.total === 'number' && m.total > 0 && typeof m.used === 'number') return m.used / m.total;
    return null;
  };

  const groups = new Map();
  for (const r of recs) {
    const k = districtKey(r.brand, r.district);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }

  const expCols = [{ t: 'Brand' }, { t: 'District' }, { t: 'Store' }, { t: 'EOR (฿)', num: 1 },
    { t: 'O2O (฿)', num: 1 }, { t: 'CFAU (฿)', num: 1 }, { t: 'CFAU Target (฿)', num: 1 },
    { t: '%Achievement', num: 1 }, { t: 'Total Staff', num: 1 }, { t: 'Staff Used', num: 1 },
    { t: '%Adoption', num: 1 }, { t: 'Adoption TG', num: 1 }, { t: 'Ticket', num: 1 }, { t: 'Mystery Score', num: 1 }];
  const expRows = [];

  // เรียง district ตาม %achievement (มาก→น้อย)
  const sorted = [...groups.entries()].map(([k, list]) => {
    const tot = list.reduce((a, r) => ({
      eor: a.eor + r.totalEor, o2o: a.o2o + r.o2o, cfau: a.cfau + r.cfau, tg: a.tg + r.cfauTG,
    }), { eor: 0, o2o: 0, cfau: 0, tg: 0 });
    return { k, list, tot, achv: tot.tg ? tot.cfau / tot.tg * 100 : null };
  }).sort((a, b) => (b.achv ?? -1) - (a.achv ?? -1));

  let html = '';
  for (const { k, list, tot, achv } of sorted) {
    const [brand, district] = k.split('|');
    const storeCount = list.length + (list.some(r => r.hfm === MERGED_AYUTTHAYA_HFM) ? 1 : 0);

    // adoption เฉลี่ยจากผลรวม staff, mystery เฉลี่ยเฉพาะสาขาที่ตรวจแล้ว (0 นับรวม, blank ไม่นับ)
    let staffTotal = 0, staffUsed = 0;
    const mysteryVals = [];
    for (const r of list) {
      const m = adoOf(r.hfm);
      if (m) { staffTotal += num(m.total); staffUsed += num(m.used); }
      const mv = state.mystery ? state.mystery.get(r.hfm) : null;
      if (typeof mv === 'number') mysteryVals.push(mv);
    }
    const adoAvg = staffTotal ? staffUsed / staffTotal : null;
    const mysteryAvg = mysteryVals.length ? mysteryVals.reduce((a, b) => a + b, 0) / mysteryVals.length : null;

    const salesRows = list.slice().sort((a, b) => b.cfau - a.cfau).map(r => {
      const p = achvOf(r.cfauAchv, r.cfau, r.cfauTG);
      return {
        cells: [`${r.hfm} ${r.name ?? ''}`, fmtBaht(r.totalEor), fmtBaht(r.o2o), fmtBaht(r.cfau), fmtBaht(r.cfauTG), achvHTML(p)],
        html: [0, 0, 0, 0, 0, 1],
      };
    });
    const adoRows = list.map(r => {
      const m = adoOf(r.hfm);
      const p = adoPct(m);
      const tg = getAdoptionTarget(r.segment);
      const tk = state.tickets ? state.tickets.get(r.hfm) : null;
      let color = null;
      if (p != null) color = p >= tg ? 'green' : (p >= tg * 0.8 ? 'yellow' : 'red');
      return {
        cells: [`${r.hfm} ${r.name ?? ''}`, m ? fmtBaht(m.total) : '-', m ? fmtBaht(m.used) : '-',
          p == null ? '-' : (p * 100).toFixed(1) + '%', (tg * 100).toFixed(1) + '%',
          typeof tk === 'number' ? fmtBaht(tk) : '-'],
        color,
      };
    });
    const mysRows = list.map(r => {
      const mv = state.mystery ? state.mystery.get(r.hfm) : null;
      const isNum = typeof mv === 'number';
      return {
        cells: [`${r.hfm} ${r.name ?? ''}`, isNum ? String(mv) : 'N/A (ยังไม่ตรวจ)'],
        color: isNum ? null : null,
      };
    });

    for (const r of list) {
      const m = adoOf(r.hfm); const p = adoPct(m);
      const mv = state.mystery ? state.mystery.get(r.hfm) : null;
      const tk = state.tickets ? state.tickets.get(r.hfm) : null;
      expRows.push({ cells: [brand, district, `${r.hfm} ${r.name ?? ''}`,
        Math.round(r.totalEor), Math.round(r.o2o), Math.round(r.cfau), Math.round(r.cfauTG),
        r.cfauTG ? +(r.cfau / r.cfauTG * 100).toFixed(1) : null,
        m ? num(m.total) : null, m ? num(m.used) : null,
        p == null ? null : +(p * 100).toFixed(1), +(getAdoptionTarget(r.segment) * 100).toFixed(1),
        typeof tk === 'number' ? tk : null, typeof mv === 'number' ? mv : null] });
    }

    const badge = norm(brand) === 'rbs' ? 'rbs' : 'cds';
    html += `<details class="district-card">
      <summary>
        <span class="brand-badge ${badge}">${escapeHtml(brand)}</span>
        <span class="district-name">${escapeHtml(district)}</span>
        <span class="district-kpi">สาขา<b>${storeCount}</b></span>
        <span class="district-kpi">CFAU<b>${fmtBaht(tot.cfau)}</b></span>
        <span class="district-kpi">Target<b>${fmtBaht(tot.tg)}</b></span>
        <span class="district-kpi">%Achv<b>${achvHTML(achv)}</b></span>
        <span class="district-kpi">Adoption<b>${adoAvg == null ? '-' : (adoAvg * 100).toFixed(1) + '%'}</b></span>
        <span class="district-kpi">Mystery<b>${mysteryAvg == null ? '<span class="muted">N/A</span>' : mysteryAvg.toFixed(1)}</b></span>
      </summary>
      <div class="district-body">
        <h4>💰 Axis 1 — Sales Performance</h4>
        ${tableHTML('', [{ t: 'Store' }, { t: 'EOR (฿)', num: 1 }, { t: 'O2O (฿)', num: 1 }, { t: 'CFAU (฿)', num: 1 }, { t: 'Target (฿)', num: 1 }, { t: '%Achv', num: 1 }], salesRows)}
        <h4>👥 Axis 2 — Staff Adoption + Ticket ${adoMonth != null ? `(ข้อมูลเดือน ${monthLabel(serialToDate(adoMonth).getTime())})` : ''}</h4>
        ${tableHTML('', [{ t: 'Store' }, { t: 'Total Staff', num: 1 }, { t: 'Staff Used', num: 1 }, { t: '%Adoption', num: 1 }, { t: 'Adoption TG', num: 1 }, { t: 'Ticket', num: 1 }], adoRows)}
        <h4>🕵️ Axis 3 — Mystery Shopper</h4>
        ${tableHTML('', [{ t: 'Store' }, { t: 'Score' }], mysRows)}
      </div>
    </details>`;
  }

  registerExport('District Summary', expCols, expRows);

  const chart = {
    type: 'bar',
    data: {
      labels: sorted.map(s => s.k.replace('|', ' · ')),
      datasets: [{
        label: '%Achievement (CFAU)',
        data: sorted.map(s => s.achv),
        backgroundColor: sorted.map(s => (s.achv ?? 0) >= 100 ? C.green : C.red),
      }],
    },
    options: { indexAxis: 'y', plugins: { legend: { display: false } } },
  };
  showResults(`🗺️ District Performance Summary — ${monthLabel(chosen)}`, {
    chart, html,
    note: 'คลิกที่การ์ดแต่ละ District เพื่อดูรายสาขา (3 แกน: Sales / Adoption / Mystery Shopper)',
  });
}

/* ============================================================
 * MODE 3 — Staff Adoption by Store
 * ============================================================ */

function runAdoption() {
  const sel = optVal('opt-month');
  const month = sel != null ? +sel : state.adoption.months[state.adoption.months.length - 1];
  state.exportTables = [];

  const rows = [];
  for (const [hfm, s] of state.adoption.byStore) {
    const m = s.months.get(month);
    if (!m) continue;
    const sl = state.stores ? state.stores.get(hfm) : null;
    const brand = s.brand ?? (sl ? sl.brand : null);
    const name = s.name ?? (sl ? sl.name : null);
    const segment = s.segment ?? (sl ? sl.segment : null);
    let pct = null;
    if (typeof m.pct === 'number') pct = Math.abs(m.pct) <= 5 ? m.pct : m.pct / 100;
    else if (typeof m.total === 'number' && m.total > 0) pct = num(m.used) / m.total;
    const tg = getAdoptionTarget(segment);
    let status = null;
    if (pct != null) status = pct >= tg ? 'green' : (pct >= tg * 0.8 ? 'yellow' : 'red');
    rows.push({ hfm, brand, name, segment, total: m.total ?? null, used: m.used ?? null, pct, tg, status });
  }
  rows.sort((a, b) => (a.pct ?? Infinity) - (b.pct ?? Infinity)); // แย่สุดขึ้นก่อน

  const cols = [{ t: 'Brand' }, { t: 'HFM' }, { t: 'Location' }, { t: 'Segment' },
    { t: 'Total Staff', num: 1 }, { t: 'Staff Usage', num: 1 }, { t: 'TG (%)', num: 1 },
    { t: '%Staff Adoption', num: 1 }, { t: 'Status' }];
  const statusChip = s => s === 'green' ? '<span class="status-chip green">🟢 ผ่าน Target</span>'
    : s === 'yellow' ? '<span class="status-chip yellow">🟡 80–99% ของ Target</span>'
    : s === 'red' ? '<span class="status-chip red">🔴 ต่ำกว่า 80%</span>'
    : '<span class="muted">-</span>';

  const toRows = list => list.map(r => ({
    cells: [r.brand ?? '-', r.hfm, r.name ?? '-', r.segment ?? '-',
      r.total != null ? fmtBaht(r.total) : '-', r.used != null ? fmtBaht(r.used) : '-',
      (r.tg * 100).toFixed(1) + '%', r.pct == null ? '-' : (r.pct * 100).toFixed(1) + '%',
      statusChip(r.status)],
    html: [0, 0, 0, 0, 0, 0, 0, 0, 1],
    color: r.status,
  }));
  const toExpRows = list => list.map(r => ({
    cells: [r.brand ?? '', r.hfm, r.name ?? '', r.segment ?? '',
      r.total, r.used, +(r.tg * 100).toFixed(1), r.pct == null ? null : +(r.pct * 100).toFixed(2),
      r.status === 'green' ? 'ผ่าน Target' : r.status === 'yellow' ? '80-99% ของ Target' : r.status === 'red' ? 'ต่ำกว่า 80%' : ''],
    color: r.status,
  }));

  const cds = rows.filter(r => norm(r.brand) === 'cds');
  const rbs = rows.filter(r => norm(r.brand) === 'rbs');
  const other = rows.filter(r => norm(r.brand) !== 'cds' && norm(r.brand) !== 'rbs');

  let html = '';
  if (cds.length) { html += tableHTML(`🏬 CDS — Central Department Store (${cds.length} สาขา)`, cols, toRows(cds)); registerExport('CDS Adoption', cols, toExpRows(cds)); }
  if (rbs.length) { html += tableHTML(`🏬 RBS — Robinson (${rbs.length} สาขา)`, cols, toRows(rbs)); registerExport('RBS Adoption', cols, toExpRows(rbs)); }
  if (other.length) { html += tableHTML(`อื่นๆ (${other.length} สาขา)`, cols, toRows(other)); registerExport('Other Adoption', cols, toExpRows(other)); }

  // กราฟ: 15 สาขาที่ adoption ต่ำสุด เทียบ target
  const worst = rows.filter(r => r.pct != null).slice(0, 15);
  const chart = worst.length ? {
    type: 'bar',
    data: {
      labels: worst.map(r => `${r.brand ?? ''} ${r.hfm} ${r.name ?? ''}`.trim()),
      datasets: [
        {
          label: '%Adoption', data: worst.map(r => +(r.pct * 100).toFixed(2)),
          backgroundColor: worst.map(r => r.status === 'green' ? C.green : r.status === 'yellow' ? '#FBC02D' : C.red),
        },
        { label: 'Target', data: worst.map(r => +(r.tg * 100).toFixed(2)), backgroundColor: C.gray },
      ],
    },
    options: { indexAxis: 'y' },
  } : null;

  showResults(`👥 Staff Adoption by Store — ${monthLabel(serialToDate(month).getTime())}`, {
    chart, html,
    note: 'เรียงจาก % Adoption น้อย → มาก · 🟢 ≥ Target · 🟡 80–99% ของ Target · 🔴 < 80% ของ Target (Target ตาม Segment)',
  });
}

/* ============================================================
 * MODE 4/5 — Top 10 Department / Brand
 * ============================================================ */

function runTop(groupField) {
  const period = optVal('opt-period') || 'ytd';
  const channel = optVal('opt-channel') || 'total';
  const sortBy = optVal('opt-sort') || 'sales';
  const deptFilter = groupField === 'brandGroup' ? (optVal('opt-dept') || 'all') : 'all';
  state.exportTables = [];

  let recs = state.pivot;
  if (period !== 'ytd') recs = recs.filter(r => monthKeyOf(r) === +period);
  if (deptFilter !== 'all') recs = recs.filter(r => String(r.dept) === deptFilter);

  const chOf = r => {
    if (channel === 'eor') {
      return { sales: r.eor.sales + r.lead.sales, tickets: r.eor.tickets + r.lead.tickets };
    }
    return r[channel] || { sales: 0, tickets: 0 };
  };

  const agg = new Map();
  for (const r of recs) {
    const key = r[groupField];
    if (key == null || key === '') continue;
    const a = agg.get(key) || { sales: 0, tickets: 0 };
    const ch = chOf(r);
    a.sales += ch.sales; a.tickets += ch.tickets;
    agg.set(key, a);
  }
  const ranked = [...agg.entries()]
    .filter(([, a]) => a.sales !== 0 || a.tickets !== 0)
    .sort((a, b) => b[1][sortBy] - a[1][sortBy]);
  const top = ranked.slice(0, 10);

  if (!top.length) {
    showResults('ไม่พบข้อมูล', { html: '<div class="warn-box">ไม่มีข้อมูลตามเงื่อนไขที่เลือก ลองเปลี่ยน Channel หรือช่วงเวลา</div>' });
    return;
  }

  const isDept = groupField === 'dept';
  const chName = channel === 'eor' ? 'E-Ordering' : channel === 'o2o' ? 'O2O' : 'รวม (CFAU)';
  const periodName = period === 'ytd' ? 'YTD' : monthLabel(+period);

  const chart = {
    type: 'bar',
    data: {
      labels: top.map(([k]) => String(k)),
      datasets: [{
        label: sortBy === 'sales' ? `ยอดขาย ${chName} (฿)` : `Ticket ${chName}`,
        data: top.map(([, a]) => Math.round(a[sortBy])),
        backgroundColor: top.map((_, i) => PALETTE[i % PALETTE.length]),
      }],
    },
    options: { indexAxis: 'y', plugins: { legend: { display: false } } },
  };

  const cols = [{ t: 'อันดับ', num: 1 }, { t: isDept ? 'Department' : 'Brand Group' },
    { t: 'ยอดขาย (฿)', num: 1 }, { t: 'Ticket', num: 1 }, { t: '% ของยอดรวม', num: 1 }];
  const grand = ranked.reduce((s, [, a]) => s + a[sortBy], 0);
  const rows = top.map(([k, a], i) => ({
    cells: [String(i + 1), String(k), fmtBaht(a.sales), fmtBaht(a.tickets),
      grand ? (a[sortBy] / grand * 100).toFixed(1) + '%' : '-'],
  }));
  registerExport(`Top10 ${isDept ? 'Dept' : 'Brand'}`, cols, top.map(([k, a], i) => ({
    cells: [i + 1, String(k), Math.round(a.sales), Math.round(a.tickets),
      grand ? +(a[sortBy] / grand * 100).toFixed(1) : null],
  })));

  // bottom 10 ใส่ไว้ในตารางที่สอง (เฉพาะกรณีมีมากกว่า 10 กลุ่ม)
  let bottomHTML = '';
  if (ranked.length > 10) {
    const bottom = ranked.slice(-10).reverse();
    bottomHTML = tableHTML('Bottom 10', cols, bottom.map(([k, a], i) => ({
      cells: [String(ranked.length - i), String(k), fmtBaht(a.sales), fmtBaht(a.tickets),
        grand ? (a[sortBy] / grand * 100).toFixed(1) + '%' : '-'],
    })));
  }

  showResults(`${isDept ? '🏬 Top 10 Department' : '🏷️ Top 10 Brand'} — ${chName} · ${periodName} · เรียงตาม${sortBy === 'sales' ? 'ยอดขาย' : ' Ticket'}${deptFilter !== 'all' ? ' · ' + deptFilter : ''}`,
    { chart, html: tableHTML('Top 10', cols, rows) + bottomHTML });
}

/* ============================================================
 * Export — Excel (ExcelJS, มีสี) / PowerPoint (PptxGenJS)
 * ============================================================ */

const FILLS = {
  green: 'FF92D050', yellow: 'FFFFE599', red: 'FFFF9999', header: 'FFD9E2F3',
};

async function exportExcel() {
  if (!state.exportTables.length) return;
  const wb = new ExcelJS.Workbook();
  const usedNames = new Set();
  for (const t of state.exportTables) {
    let name = t.name.replace(/[\\\/\*\?\[\]:]/g, '').slice(0, 28) || 'Sheet';
    let n = name, i = 2;
    while (usedNames.has(n)) n = `${name} ${i++}`;
    usedNames.add(n);
    const ws = wb.addWorksheet(n);
    const head = ws.addRow(t.columns);
    head.font = { bold: true };
    head.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: FILLS.header } }; });
    for (const r of t.rows) {
      const row = ws.addRow(r.cells);
      if (r.color && FILLS[r.color]) {
        row.eachCell({ includeEmpty: false }, c => {
          c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: FILLS[r.color] } };
        });
      }
    }
    // ปรับความกว้าง column คร่าวๆ
    ws.columns.forEach((col, i2) => {
      let w = String(t.columns[i2] ?? '').length;
      for (const r of t.rows.slice(0, 50)) w = Math.max(w, String(r.cells[i2] ?? '').length);
      col.width = Math.min(Math.max(w + 2, 8), 45);
    });
  }
  const buf = await wb.xlsx.writeBuffer();
  downloadBlob(buf, `${state.lastTitle.replace(/[\\\/:*?"<>|]/g, '')}.xlsx`,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}

async function exportPptx() {
  if (!state.exportTables.length && !state.chart) return;
  const pres = new PptxGenJS();
  pres.defineLayout({ name: 'WIDE', width: 13.33, height: 7.5 });
  pres.layout = 'WIDE';
  const title = state.lastTitle;

  // slide แรก: title + กราฟ
  const s1 = pres.addSlide();
  s1.addText(title, { x: 0.5, y: 0.25, w: 12.3, fontSize: 22, bold: true, color: '1A2332' });
  if (state.chart) {
    s1.addImage({ data: $('chart').toDataURL('image/png'), x: 0.7, y: 1.1, w: 11.9, h: 5.8 });
  } else {
    s1.addText('ดูตารางข้อมูลในสไลด์ถัดไป', { x: 0.5, y: 1.2, fontSize: 14, color: '546E7A' });
  }

  const ROWS_PER_SLIDE = 14;
  for (const t of state.exportTables) {
    for (let off = 0; off < t.rows.length; off += ROWS_PER_SLIDE) {
      const slide = pres.addSlide();
      const part = t.rows.length > ROWS_PER_SLIDE ? ` (${off / ROWS_PER_SLIDE + 1}/${Math.ceil(t.rows.length / ROWS_PER_SLIDE)})` : '';
      slide.addText(`${title} — ${t.name}${part}`, { x: 0.5, y: 0.25, w: 12.3, fontSize: 16, bold: true, color: '1A2332' });
      const header = t.columns.map(c => ({
        text: String(c), options: { bold: true, fill: { color: 'D9E2F3' }, color: '1565C0' },
      }));
      const body = t.rows.slice(off, off + ROWS_PER_SLIDE).map(r => r.cells.map(v => {
        const opts = {};
        if (r.color === 'green') opts.fill = { color: '92D050' };
        else if (r.color === 'yellow') opts.fill = { color: 'FFE599' };
        else if (r.color === 'red') opts.fill = { color: 'FF9999' };
        return { text: v == null ? '-' : (typeof v === 'number' ? v.toLocaleString('en-US') : String(v)), options: opts };
      }));
      slide.addTable([header, ...body], {
        x: 0.5, y: 0.9, w: 12.3, fontSize: 10, fontFace: 'Sarabun',
        border: { pt: 0.5, color: 'CCCCCC' }, valign: 'middle',
      });
    }
  }
  await pres.writeFile({ fileName: `${title.replace(/[\\\/:*?"<>|]/g, '')}.pptx` });
}

function downloadBlob(buf, filename, mime) {
  const blob = new Blob([buf], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/* ---------- Wire up ---------- */

function analyze() {
  if (!state.mode) return;
  try {
    if (state.mode === 'monthly') runMonthly();
    else if (state.mode === 'district') runDistrict();
    else if (state.mode === 'adoption') runAdoption();
    else if (state.mode === 'dept') runTop('dept');
    else if (state.mode === 'brand') runTop('brandGroup');
  } catch (err) {
    console.error(err);
    showResults('เกิดข้อผิดพลาด', {
      html: `<div class="error-box">วิเคราะห์ไม่สำเร็จ: ${escapeHtml(err.message)}<br>
        โครงสร้าง sheet อาจต่างจากที่คาดไว้ — ลองตรวจสอบไฟล์หรือเลือกโหมดอื่น</div>`,
    });
  }
}

initUpload();
$('analyze-btn').addEventListener('click', analyze);
$('export-xlsx').addEventListener('click', () => exportExcel().catch(e => alert('Export Excel ไม่สำเร็จ: ' + e.message)));
$('export-pptx').addEventListener('click', () => exportPptx().catch(e => alert('Export PowerPoint ไม่สำเร็จ: ' + e.message)));
