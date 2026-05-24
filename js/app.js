/* ============================================================
   PRICING DATA
   ============================================================ */
const PRICING = {
  'ล้างแอร์': {
    '9,000 BTU':  650,
    '12,000 BTU': 750,
    '18,000 BTU': 900,
    '24,000 BTU': 1100,
    '36,000 BTU': 1500,
  },
  'ซ่อมแอร์': {
    '9,000 BTU':  800,
    '12,000 BTU': 900,
    '18,000 BTU': 1100,
    '24,000 BTU': 1400,
    '36,000 BTU': 1800,
  },
  'ติดตั้งแอร์': {
    '9,000 BTU':  1500,
    '12,000 BTU': 1800,
    '18,000 BTU': 2200,
    '24,000 BTU': 2800,
    '36,000 BTU': 3500,
  },
};

const DISTANCE_OPTIONS = [
  { label: 'ไม่เกิน 5 กม.',   fee: 0 },
  { label: '6 – 10 กม.',      fee: 150 },
  { label: '11 – 20 กม.',     fee: 250 },
  { label: '21 – 30 กม.',     fee: 400 },
  { label: '31 – 50 กม.',     fee: 600 },
  { label: 'มากกว่า 50 กม.', fee: 800 },
];

const BADGE_CLASS = {
  'ล้างแอร์':   'badge-blue',
  'ซ่อมแอร์':  'badge-orange',
  'ติดตั้งแอร์': 'badge-green',
};

/* ============================================================
   STATE
   ============================================================ */
const state = {
  items: [],          // { type, size, quantity, unitPrice }
  distanceIndex: null,
};

let activeBooking = null;

/* ============================================================
   INIT
   ============================================================ */
document.addEventListener('DOMContentLoaded', () => {
  renderDistanceGrid();
  setDateMin();
  bindPricePreview();
  renderItems();
  renderSummary();
});

function renderDistanceGrid() {
  const grid = document.getElementById('distance-grid');
  grid.innerHTML = DISTANCE_OPTIONS.map((opt, i) => `
    <div class="distance-option" data-idx="${i}" onclick="selectDistance(${i})">
      <div class="distance-label">${opt.label}</div>
      <div class="distance-fee">${opt.fee === 0 ? 'ฟรี' : '+฿ ' + fmt(opt.fee)}</div>
    </div>
  `).join('');
}

function setDateMin() {
  const el = document.getElementById('service-date');
  const now = new Date();
  el.min = now.toISOString().slice(0, 10);
}

function bindPricePreview() {
  const typeEl = document.getElementById('select-type');
  const sizeEl = document.getElementById('select-size');
  const qtyEl  = document.getElementById('input-qty');
  const preview = document.getElementById('price-preview');
  const display = document.getElementById('unit-price-display');

  function update() {
    const type = typeEl.value;
    const size = sizeEl.value;
    const qty  = parseInt(qtyEl.value) || 1;
    if (type && size && PRICING[type]?.[size]) {
      const unit = PRICING[type][size];
      display.textContent = `฿ ${fmt(unit)} / เครื่อง  →  รวม ${qty} เครื่อง = ฿ ${fmt(unit * qty)}`;
      preview.style.display = 'block';
    } else {
      preview.style.display = 'none';
    }
  }

  typeEl.addEventListener('change', update);
  sizeEl.addEventListener('change', update);
  qtyEl.addEventListener('input', update);
}

/* ============================================================
   ACTIONS
   ============================================================ */
function addItem() {
  const type = document.getElementById('select-type').value;
  const size = document.getElementById('select-size').value;
  const qty  = parseInt(document.getElementById('input-qty').value) || 1;

  if (!type) { toast('กรุณาเลือกประเภทบริการ', 'error'); return; }
  if (!size) { toast('กรุณาเลือกขนาดแอร์', 'error'); return; }
  if (qty < 1 || qty > 20) { toast('จำนวนต้องอยู่ระหว่าง 1-20 เครื่อง', 'error'); return; }

  const unitPrice = PRICING[type][size];
  const existing  = state.items.findIndex(it => it.type === type && it.size === size);

  if (existing >= 0) {
    state.items[existing].quantity += qty;
    toast(`เพิ่มจำนวน ${type} (${size}) เป็น ${state.items[existing].quantity} เครื่อง`, 'success');
  } else {
    state.items.push({ type, size, quantity: qty, unitPrice });
    toast(`เพิ่ม ${type} (${size}) ×${qty} แล้ว`, 'success');
  }

  document.getElementById('select-type').value = '';
  document.getElementById('select-size').value = '';
  document.getElementById('input-qty').value = '1';
  document.getElementById('price-preview').style.display = 'none';

  renderItems();
  renderSummary();
}

function removeItem(idx) {
  state.items.splice(idx, 1);
  renderItems();
  renderSummary();
}

function selectDistance(idx) {
  state.distanceIndex = idx;
  document.querySelectorAll('.distance-option').forEach((el, i) => {
    el.classList.toggle('selected', i === idx);
  });
  renderSummary();
}

function confirmBooking() {
  if (state.items.length === 0) {
    toast('กรุณาเพิ่มรายการบริการอย่างน้อย 1 รายการ', 'error'); return;
  }
  if (state.distanceIndex === null) {
    toast('กรุณาเลือกระยะทาง', 'error'); return;
  }

  const name    = document.getElementById('customer-name').value.trim();
  const phone   = document.getElementById('customer-phone').value.trim();
  const lineId  = document.getElementById('customer-line').value.trim();
  const address = document.getElementById('customer-address').value.trim();
  const note    = document.getElementById('customer-note').value.trim();
  const date    = document.getElementById('service-date').value;
  const time    = document.getElementById('service-time').value;

  if (!name)    { highlightError('customer-name');    toast('กรุณากรอกชื่อ-นามสกุลลูกค้า', 'error'); return; }
  if (!phone)   { highlightError('customer-phone');   toast('กรุณากรอกเบอร์โทรศัพท์', 'error'); return; }
  if (!address) { highlightError('customer-address'); toast('กรุณากรอกที่อยู่ให้บริการ', 'error'); return; }
  if (!date)    { highlightError('service-date');     toast('กรุณาเลือกวันที่นัดหมาย', 'error'); return; }
  if (!time)    { highlightError('service-time');     toast('กรุณาเลือกเวลา', 'error'); return; }

  const subtotal   = calcSubtotal();
  const travelFee  = DISTANCE_OPTIONS[state.distanceIndex].fee;
  const total      = subtotal + travelFee;

  activeBooking = {
    bookingNumber: generateBookingNumber(),
    createdAt:     new Date().toISOString(),
    customer:      { name, phone, lineId, address, note },
    serviceDate:   date,
    serviceTime:   time,
    items:         [...state.items],
    distanceOpt:   DISTANCE_OPTIONS[state.distanceIndex],
    subtotal,
    travelFee,
    total,
  };

  buildPrintSection(activeBooking);
  showModal(activeBooking);
}

function handleOverlayClick(e) {
  if (e.target === document.getElementById('modal-overlay')) closeModal();
}

function closeModal() {
  document.getElementById('modal-overlay').style.display = 'none';
}

function newBooking() {
  closeModal();
  state.items = [];
  state.distanceIndex = null;

  ['customer-name', 'customer-phone', 'customer-line',
   'customer-address', 'customer-note', 'service-date'].forEach(id => {
    document.getElementById(id).value = '';
  });
  document.getElementById('service-time').value = '';

  document.querySelectorAll('.distance-option').forEach(el => el.classList.remove('selected'));
  renderItems();
  renderSummary();
}

function downloadQuotation() {
  buildPrintSection(activeBooking);
  window.print();
}

/* ============================================================
   RENDER
   ============================================================ */
function renderItems() {
  const container = document.getElementById('items-list');

  if (state.items.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">🔧</div>
        <p>ยังไม่มีรายการบริการ<br>กรุณาเพิ่มรายการด้านบน</p>
      </div>`;
    return;
  }

  container.innerHTML = state.items.map((item, idx) => `
    <div class="item-row">
      <div class="item-info">
        <span class="item-badge ${BADGE_CLASS[item.type]}">${item.type}</span>
        <span class="item-size">${item.size}</span>
        <span class="item-qty">× ${item.quantity} เครื่อง</span>
        <span class="item-unit-price">(฿ ${fmt(item.unitPrice)} / เครื่อง)</span>
      </div>
      <div class="item-price-right">
        <span class="item-price-value">฿ ${fmt(item.unitPrice * item.quantity)}</span>
        <button class="btn-remove" onclick="removeItem(${idx})" title="ลบรายการนี้">✕</button>
      </div>
    </div>
  `).join('');
}

function renderSummary() {
  const subtotal  = calcSubtotal();
  const travel    = state.distanceIndex !== null ? DISTANCE_OPTIONS[state.distanceIndex].fee : 0;
  const total     = subtotal + travel;
  const distLabel = state.distanceIndex !== null ? DISTANCE_OPTIONS[state.distanceIndex].label : 'เลือกระยะทาง';

  const summaryItems = document.getElementById('summary-items');
  if (state.items.length === 0) {
    summaryItems.innerHTML = '<p class="summary-empty">ยังไม่มีรายการ</p>';
  } else {
    summaryItems.innerHTML = state.items.map(item => `
      <div class="summary-item-row">
        <span class="summary-item-name">${item.type} (${item.size}) ×${item.quantity}</span>
        <span class="summary-item-price">฿ ${fmt(item.unitPrice * item.quantity)}</span>
      </div>
    `).join('');
  }

  document.getElementById('summary-subtotal').textContent = `฿ ${fmt(subtotal)}`;
  document.getElementById('summary-travel').textContent   = `฿ ${fmt(travel)}`;
  document.getElementById('summary-total').textContent    = `฿ ${fmt(total)}`;
  document.getElementById('summary-distance').textContent = distLabel;
}

function showModal(booking) {
  const box = document.getElementById('modal-box');

  box.innerHTML = `
    <div class="modal-header">
      <div class="modal-success-icon">✓</div>
      <h2 class="modal-title">จองบริการสำเร็จ!</h2>
      <div class="booking-number-badge">${booking.bookingNumber}</div>
    </div>

    <div class="modal-body">

      <div class="modal-section">
        <div class="modal-section-title">ข้อมูลลูกค้า</div>
        <div class="info-grid">
          <div class="info-item">
            <div class="info-label">ชื่อ-นามสกุล</div>
            <div class="info-value">${esc(booking.customer.name)}</div>
          </div>
          <div class="info-item">
            <div class="info-label">เบอร์โทรศัพท์</div>
            <div class="info-value">${esc(booking.customer.phone)}</div>
          </div>
          ${booking.customer.lineId ? `
          <div class="info-item">
            <div class="info-label">Line ID</div>
            <div class="info-value">${esc(booking.customer.lineId)}</div>
          </div>` : ''}
          <div class="info-item full-width">
            <div class="info-label">ที่อยู่ให้บริการ</div>
            <div class="info-value">${esc(booking.customer.address)}</div>
          </div>
          <div class="info-item">
            <div class="info-label">วันที่นัดหมาย</div>
            <div class="info-value">${thaiDate(booking.serviceDate)}</div>
          </div>
          <div class="info-item">
            <div class="info-label">เวลา</div>
            <div class="info-value">${booking.serviceTime} น.</div>
          </div>
          ${booking.customer.note ? `
          <div class="info-item full-width">
            <div class="info-label">หมายเหตุ</div>
            <div class="info-value">${esc(booking.customer.note)}</div>
          </div>` : ''}
        </div>
      </div>

      <div class="modal-section">
        <div class="modal-section-title">รายการบริการ</div>
        <table class="service-table">
          <thead>
            <tr>
              <th>#</th>
              <th>บริการ</th>
              <th>ขนาด</th>
              <th class="text-center">จำนวน</th>
              <th class="text-right">ต่อเครื่อง</th>
              <th class="text-right">รวม (บาท)</th>
            </tr>
          </thead>
          <tbody>
            ${booking.items.map((item, i) => `
              <tr>
                <td>${i + 1}</td>
                <td><span class="item-badge ${BADGE_CLASS[item.type]}">${item.type}</span></td>
                <td>${item.size}</td>
                <td class="text-center">${item.quantity}</td>
                <td class="text-right">฿ ${fmt(item.unitPrice)}</td>
                <td class="text-right fw-700">฿ ${fmt(item.unitPrice * item.quantity)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <div class="price-summary-box">
          <div class="price-line">
            <span>ค่าบริการรวม</span>
            <span>฿ ${fmt(booking.subtotal)}</span>
          </div>
          <div class="price-line">
            <span>ค่าเดินทาง (${booking.distanceOpt.label})</span>
            <span>฿ ${fmt(booking.travelFee)}</span>
          </div>
          <div class="price-total-line">
            <span>ยอดรวมทั้งสิ้น</span>
            <span>฿ ${fmt(booking.total)}</span>
          </div>
          <div class="price-vat-note">* ราคายังไม่รวม VAT 7%</div>
        </div>
      </div>

    </div><!-- /modal-body -->

    <div class="modal-footer">
      <button class="btn btn-success" onclick="downloadQuotation()">
        ⬇ ดาวน์โหลดใบเสนอราคา
      </button>
      <button class="btn btn-ghost" onclick="closeModal()">
        ปิด
      </button>
      <button class="btn btn-primary" onclick="newBooking()">
        + จองใหม่
      </button>
    </div>
  `;

  document.getElementById('modal-overlay').style.display = 'flex';
}

/* ============================================================
   PRINT / QUOTATION
   ============================================================ */
function buildPrintSection(booking) {
  const badgeStyle = {
    'ล้างแอร์':    'background:#1E88E5;color:white;padding:2px 10px;border-radius:20px;font-size:12px;font-weight:700;display:inline-block',
    'ซ่อมแอร์':   'background:#FB8C00;color:white;padding:2px 10px;border-radius:20px;font-size:12px;font-weight:700;display:inline-block',
    'ติดตั้งแอร์': 'background:#43A047;color:white;padding:2px 10px;border-radius:20px;font-size:12px;font-weight:700;display:inline-block',
  };

  const today = new Date().toISOString().slice(0, 10);

  const html = `
<div style="font-family:'Sarabun',sans-serif;font-size:14px;color:#1A2332;padding:32px;max-width:800px;margin:0 auto;background:white;">

  <!-- Quotation Header -->
  <div style="display:flex;justify-content:space-between;align-items:flex-start;padding-bottom:18px;border-bottom:3px solid #1565C0;margin-bottom:24px;">
    <div>
      <div style="font-size:26px;font-weight:800;color:#1565C0;margin-bottom:4px;">❄️ ศูนย์บริการแอร์</div>
      <div style="font-size:13px;color:#546E7A;margin-bottom:2px;">CoolCare Air Service Center</div>
      <div style="font-size:12px;color:#90A4AE;">โทร: 02-XXX-XXXX | Line: @coolcare | coolcare.service@email.com</div>
    </div>
    <div style="text-align:right;">
      <div style="font-size:22px;font-weight:800;color:#1565C0;margin-bottom:6px;">ใบเสนอราคา</div>
      <div style="font-size:18px;font-weight:800;font-family:monospace;letter-spacing:2px;background:#E3F2FD;color:#1565C0;padding:4px 14px;border-radius:20px;display:inline-block;">${booking.bookingNumber}</div>
      <div style="font-size:12px;color:#546E7A;margin-top:8px;">วันที่ออก: ${thaiDate(today)}</div>
      <div style="font-size:12px;color:#546E7A;">มีผลถึง: ${thaiDate(dateAddDays(today, 30))}</div>
    </div>
  </div>

  <!-- Customer Info Table -->
  <div style="margin-bottom:22px;">
    <div style="font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.8px;color:#90A4AE;margin-bottom:10px;">ข้อมูลลูกค้า</div>
    <table style="width:100%;border-collapse:collapse;font-size:13px;">
      <tr>
        <td style="padding:5px 0;color:#546E7A;width:140px;vertical-align:top;">ชื่อ-นามสกุล</td>
        <td style="padding:5px 0;font-weight:700;width:260px;">${esc(booking.customer.name)}</td>
        <td style="padding:5px 0;color:#546E7A;width:140px;vertical-align:top;">วันที่นัดหมาย</td>
        <td style="padding:5px 0;font-weight:700;">${thaiDate(booking.serviceDate)}</td>
      </tr>
      <tr>
        <td style="padding:5px 0;color:#546E7A;vertical-align:top;">เบอร์โทรศัพท์</td>
        <td style="padding:5px 0;font-weight:700;">${esc(booking.customer.phone)}${booking.customer.lineId ? ` / Line: ${esc(booking.customer.lineId)}` : ''}</td>
        <td style="padding:5px 0;color:#546E7A;vertical-align:top;">เวลา</td>
        <td style="padding:5px 0;font-weight:700;">${booking.serviceTime} น.</td>
      </tr>
      <tr>
        <td style="padding:5px 0;color:#546E7A;vertical-align:top;">ที่อยู่ให้บริการ</td>
        <td colspan="3" style="padding:5px 0;font-weight:700;">${esc(booking.customer.address)}</td>
      </tr>
      ${booking.customer.note ? `
      <tr>
        <td style="padding:5px 0;color:#546E7A;vertical-align:top;">หมายเหตุ</td>
        <td colspan="3" style="padding:5px 0;">${esc(booking.customer.note)}</td>
      </tr>` : ''}
    </table>
  </div>

  <!-- Service Items Table -->
  <div style="margin-bottom:20px;">
    <div style="font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.8px;color:#90A4AE;margin-bottom:10px;">รายการบริการ</div>
    <table style="width:100%;border-collapse:collapse;font-size:13px;">
      <thead>
        <tr style="background:#F0F4F8;">
          <th style="padding:9px 10px;text-align:left;border:1px solid #E0E6ED;font-weight:700;color:#546E7A;">#</th>
          <th style="padding:9px 10px;text-align:left;border:1px solid #E0E6ED;font-weight:700;color:#546E7A;">ประเภทบริการ</th>
          <th style="padding:9px 10px;text-align:left;border:1px solid #E0E6ED;font-weight:700;color:#546E7A;">ขนาดแอร์</th>
          <th style="padding:9px 10px;text-align:center;border:1px solid #E0E6ED;font-weight:700;color:#546E7A;">จำนวน (เครื่อง)</th>
          <th style="padding:9px 10px;text-align:right;border:1px solid #E0E6ED;font-weight:700;color:#546E7A;">ราคาต่อเครื่อง (บาท)</th>
          <th style="padding:9px 10px;text-align:right;border:1px solid #E0E6ED;font-weight:700;color:#546E7A;">รวม (บาท)</th>
        </tr>
      </thead>
      <tbody>
        ${booking.items.map((item, i) => `
        <tr>
          <td style="padding:9px 10px;border:1px solid #E0E6ED;">${i + 1}</td>
          <td style="padding:9px 10px;border:1px solid #E0E6ED;"><span style="${badgeStyle[item.type]}">${item.type}</span></td>
          <td style="padding:9px 10px;border:1px solid #E0E6ED;">${item.size}</td>
          <td style="padding:9px 10px;border:1px solid #E0E6ED;text-align:center;">${item.quantity}</td>
          <td style="padding:9px 10px;border:1px solid #E0E6ED;text-align:right;">${fmt(item.unitPrice)}</td>
          <td style="padding:9px 10px;border:1px solid #E0E6ED;text-align:right;font-weight:700;">${fmt(item.unitPrice * item.quantity)}</td>
        </tr>
        `).join('')}
      </tbody>
    </table>
  </div>

  <!-- Price Summary -->
  <div style="display:flex;justify-content:flex-end;margin-bottom:32px;">
    <table style="width:300px;border-collapse:collapse;font-size:13px;">
      <tr>
        <td style="padding:7px 14px;color:#546E7A;border-bottom:1px solid #E0E6ED;">ค่าบริการรวม</td>
        <td style="padding:7px 14px;text-align:right;font-weight:700;border-bottom:1px solid #E0E6ED;">${fmt(booking.subtotal)} บาท</td>
      </tr>
      <tr>
        <td style="padding:7px 14px;color:#546E7A;border-bottom:1px solid #E0E6ED;">ค่าเดินทาง (${booking.distanceOpt.label})</td>
        <td style="padding:7px 14px;text-align:right;font-weight:700;border-bottom:1px solid #E0E6ED;">${fmt(booking.travelFee)} บาท</td>
      </tr>
      <tr style="border-top:2px solid #1565C0;">
        <td style="padding:12px 14px;font-size:16px;font-weight:800;color:#1565C0;">ยอดรวมทั้งสิ้น</td>
        <td style="padding:12px 14px;text-align:right;font-size:16px;font-weight:800;color:#1565C0;">${fmt(booking.total)} บาท</td>
      </tr>
    </table>
  </div>
  <div style="font-size:11px;color:#90A4AE;text-align:right;margin-top:-24px;margin-bottom:32px;">* ราคาดังกล่าวยังไม่รวม VAT 7%</div>

  <!-- Footer -->
  <div style="display:flex;justify-content:space-between;padding-top:16px;border-top:1px solid #E0E6ED;font-size:12px;color:#90A4AE;">
    <div>ใบเสนอราคามีอายุ 30 วัน นับจากวันที่ออก &nbsp;|&nbsp; เงื่อนไขการชำระเงิน: ชำระก่อนเริ่มงาน</div>
    <div>ขอบคุณที่ใช้บริการ ❄️</div>
  </div>

  <!-- Signature Area -->
  <div style="display:flex;justify-content:space-between;margin-top:48px;">
    <div style="text-align:center;width:200px;">
      <div style="border-top:1px solid #1A2332;padding-top:8px;font-size:12px;color:#546E7A;">ผู้เสนอราคา</div>
    </div>
    <div style="text-align:center;width:200px;">
      <div style="border-top:1px solid #1A2332;padding-top:8px;font-size:12px;color:#546E7A;">ผู้อนุมัติ / ลูกค้า</div>
    </div>
  </div>

</div>
  `;

  document.getElementById('print-section').innerHTML = html;
}

/* ============================================================
   UTILITIES
   ============================================================ */
function calcSubtotal() {
  return state.items.reduce((sum, it) => sum + it.unitPrice * it.quantity, 0);
}

function fmt(n) {
  return n.toLocaleString('th-TH');
}

function thaiDate(dateStr) {
  if (!dateStr) return '-';
  const MONTHS = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน',
                  'กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
  const [y, m, d] = dateStr.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y + 543}`;
}

function dateAddDays(dateStr, days) {
  const d = new Date(dateStr);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function esc(text) {
  const div = document.createElement('div');
  div.appendChild(document.createTextNode(String(text)));
  return div.innerHTML;
}

function generateBookingNumber() {
  const d    = new Date();
  const ymd  = `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}`;
  const key  = `bk_${ymd}`;
  const seq  = (parseInt(localStorage.getItem(key) || '0')) + 1;
  localStorage.setItem(key, String(seq));
  return `AC-${ymd}-${String(seq).padStart(3, '0')}`;
}

function highlightError(id) {
  const el = document.getElementById(id);
  el.classList.add('has-error');
  el.addEventListener('input', () => el.classList.remove('has-error'), { once: true });
}

let _toastTimer = null;
function toast(msg, type = 'info') {
  document.querySelectorAll('.toast').forEach(el => el.remove());
  clearTimeout(_toastTimer);

  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = msg;
  document.body.appendChild(el);

  _toastTimer = setTimeout(() => {
    el.style.transition = 'opacity .3s';
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 300);
  }, 3200);
}
