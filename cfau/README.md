# CFAU Performance Analysis (Web App)

เว็บแอปวิเคราะห์ไฟล์ **"Can't Find Ask Us performance"** (E-Ordering Performance ของ Central/Robinson)
ทำงานฝั่ง browser ทั้งหมด — ไม่มี server, ไฟล์ไม่ถูกอัปโหลดไปที่ใด

## วิธีใช้

เปิด `index.html` ในเบราว์เซอร์ (หรือ serve ด้วย `python3 -m http.server`) แล้ว:

1. 📤 อัปโหลดไฟล์ CFAU Performance (.xlsx) — แอปแสดง sheet ที่พบ + เดือนล่าสุด
2. 🎯 เลือกโหมดวิเคราะห์ (5 โหมด)
3. ⚙️ ตั้งค่า (เดือน / channel / sort / filter)
4. 📊 กด Analyze — ดูกราฟ + ตาราง (สี 🟢🟡🔴 ตาม target)
5. 💾 Export เป็น Excel (พร้อมสี) หรือ PowerPoint

## โหมดวิเคราะห์

| โหมด | รายละเอียด |
|---|---|
| 📈 Monthly Sales | เทรนด์รายเดือน MoM / vs Target / vs LY — แยกตาม รวม/District/Segment/สาขา |
| 🗺️ District Summary | การ์ดราย District 3 แกน: Sales / Staff Adoption + Ticket / Mystery Shopper |
| 👥 Staff Adoption | ตาราง CDS / RBS แยกกัน เรียงน้อย→มาก สีตาม target รายเซกเมนต์ |
| 🏬 Top 10 Department | จัดอันดับตามยอดขาย/Ticket เลือก YTD/รายเดือน + channel |
| 🏷️ Top 10 Brand | เหมือน Department + filter by Department ได้ |

## Business rules ที่ฝังไว้

- **Ayutthaya guard**: ข้ามแถว HFM `20118`/`20188` ใช้แถวรวม `20000` แทน (นับเป็น 2 สาขา)
- **Staff adoption target ตาม segment**: Affordable 8.5% · Core S 8.0% · Core M 7.0% · Core L 6.5% · Core XL/Flagship/Luxury 6.0%
- **Mystery Shopper**: คะแนน 0 = ตรวจแล้ว (รวมในค่าเฉลี่ย), ว่าง/ขีด = ยังไม่ตรวจ (แสดง N/A ไม่รวมเฉลี่ย)
- **District key** = (Brand, District) เพราะชื่อ district ซ้ำกันระหว่าง CDS/RBS ได้
- % ที่อ่านมาเป็น decimal (เช่น 0.0156) → คูณ 100 ก่อนแสดง
- Header เดือนแบบ Excel serial date → แปลงด้วย epoch 1899-12-30

## Libraries (โหลดจาก CDN)

- [SheetJS (xlsx)](https://sheetjs.com/) — อ่านไฟล์ .xlsx
- [Chart.js](https://www.chartjs.org/) — กราฟ
- [ExcelJS](https://github.com/exceljs/exceljs) — export Excel พร้อม conditional fill สี
- [PptxGenJS](https://gitbrent.github.io/PptxGenJS/) — export PowerPoint (กราฟเป็นรูป + ตาราง)
