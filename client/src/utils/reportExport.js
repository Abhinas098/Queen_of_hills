// Shared PDF/Excel export for hotel report pages (agent.md — reused across reports rather than
// each page reinventing its own export, so every report's PDF and Excel look and behave the same
// way). "PDF" here means the same pattern already used everywhere else in this app (bills,
// registration cards): open a styled, bordered HTML print window and let the browser's own Print
// dialog produce the PDF — there is no PDF-generation library in this project. "Excel" uses
// `exceljs` (NOT the `xlsx` package already used in HotelBilling.jsx) because `xlsx`'s free/
// community build cannot write cell styling — borders, fills, bold — only raw values. exceljs can,
// which is the whole point: the Excel file's borders should visually match the PDF's table.

import ExcelJS from 'exceljs';

// ─── Shared date/print helpers ─────────────────────────────────────────────────
function todayStr() {
  return new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

// Shared by exportReportToExcel and exportMultiSectionExcel below.
const THIN_BORDER = {
  top: { style: 'thin', color: { argb: 'FF999999' } },
  left: { style: 'thin', color: { argb: 'FF999999' } },
  bottom: { style: 'thin', color: { argb: 'FF999999' } },
  right: { style: 'thin', color: { argb: 'FF999999' } },
};

// ─── PDF (styled print window) ─────────────────────────────────────────────────
// columns: [{ header, align? }]   rows: [[cell, cell, ...]]   totalsRow?: [cell, ...] (optional, bold)
// groupByColumnIndex? — for reports whose rows fall into named sections (Day End Report's Rate/
// Food & Beverage/Other Sales/Taxes/Collections/Summary): instead of repeating the section name as
// its own column on every row (confusing — see the on-screen table, which uses a full-width
// section header bar instead, never a repeated column), pass the index of that column here. It's
// pulled OUT of the normal column/cell rendering and rendered once as a full-width header row
// whenever its value changes from the previous row — matching the on-screen layout exactly,
// instead of a flat spreadsheet-style table. Every other report call site (18 others, none pass
// this) is completely unaffected — same flat rendering as before.
export function printReport({ printConfig, title, subtitle, columns, rows, totalsRow, orientation = 'landscape', accent = '#0d1b2a', groupByColumnIndex }) {
  const pc = printConfig || {};
  const dateStr = todayStr();

  const grouped = groupByColumnIndex != null;
  const displayColumns = grouped ? columns.filter((_, i) => i !== groupByColumnIndex) : columns;
  const stripGroup = (r) => (grouped ? r.filter((_, i) => i !== groupByColumnIndex) : r);

  const colgroup = displayColumns.map(() => '<col />').join('');
  const thead = displayColumns
    .map((c) => `<th style="text-align:${c.align || 'left'}">${c.header}</th>`)
    .join('');

  let tbody = '';
  let prevGroup;
  rows.forEach((r) => {
    if (grouped) {
      const groupVal = r[groupByColumnIndex];
      if (groupVal !== prevGroup) {
        tbody += `<tr class="group-row"><td colspan="${displayColumns.length}">${groupVal}</td></tr>`;
        prevGroup = groupVal;
      }
    }
    const cells = stripGroup(r);
    tbody += `<tr>${cells.map((cell, i) => `<td style="text-align:${displayColumns[i]?.align || 'left'}">${cell ?? '—'}</td>`).join('')}</tr>`;
  });

  const tfoot = totalsRow
    ? `<tfoot><tr>${stripGroup(totalsRow).map((cell, i) => `<td style="text-align:${displayColumns[i]?.align || 'left'}">${cell ?? ''}</td>`).join('')}</tr></tfoot>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>${title}</title>
<style>
  @page { size: A4 ${orientation}; margin: 12mm; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 9pt; color: #111; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .hdr { text-align: center; border-bottom: 3px double #333; padding-bottom: 8px; margin-bottom: 8px; }
  .hdr-name { font-size: 18pt; font-weight: bold; letter-spacing: 1px; color: ${accent}; text-transform: uppercase; }
  .hdr-meta { font-size: 8.5pt; color: #333; margin-top: 3px; }
  .title-bar { color: ${accent}; font-size: 12pt; font-weight: bold; text-align: center; letter-spacing: 1.5px;
    text-transform: uppercase; padding: 5px 0; margin: 8px 0; border-top: 2px solid ${accent}; border-bottom: 2px solid ${accent}; }
  .subtitle { text-align: center; font-size: 9pt; color: #555; margin-bottom: 8px; }
  table { width: 100%; border-collapse: collapse; font-size: 8pt; }
  th, td { border: 1px solid #999; padding: 4px 6px; word-break: break-word; }
  th { background: ${accent}; color: #fff; font-weight: bold; white-space: nowrap; }
  tbody tr:nth-child(even):not(.group-row) { background: #f5f5f5; }
  tfoot td { font-weight: bold; background: #e8eaf6; }
  .group-row td { background: ${accent}; color: #fff; font-weight: bold; text-transform: uppercase; letter-spacing: 0.5px; padding: 5px 6px; }
  .footer-note { text-align: center; font-size: 7.5pt; color: #888; margin-top: 10px; border-top: 1px solid #ddd; padding-top: 5px; }
  @media print { .no-print { display: none !important; } }
</style>
</head>
<body>
  <div class="hdr">
    <div class="hdr-name">${pc.name || 'Hotel'}</div>
    <div class="hdr-meta">
      ${[pc.address, pc.city].filter(Boolean).join(', ')}
      ${pc.tel ? `&nbsp;·&nbsp; Tel: ${pc.tel}` : ''}
      ${pc.gstin ? `&nbsp;·&nbsp; GSTIN: ${pc.gstin}` : ''}
    </div>
  </div>
  <div class="title-bar">${title}</div>
  ${subtitle ? `<div class="subtitle">${subtitle}</div>` : ''}
  <table>
    <colgroup>${colgroup}</colgroup>
    <thead><tr>${thead}</tr></thead>
    <tbody>${tbody}</tbody>
    ${tfoot}
  </table>
  <div class="footer-note">${pc.name || ''} &nbsp;·&nbsp; Report generated on ${dateStr} &nbsp;·&nbsp; This is a computer-generated document.</div>
  <script>window.onload = function () { setTimeout(function () { window.print(); }, 350); };</script>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=1100,height=800,scrollbars=yes,resizable=yes');
  if (!win) {
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    window.open(URL.createObjectURL(blob), '_blank');
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
}

// ─── Excel (real bordered .xlsx via exceljs) ───────────────────────────────────
// columns: [{ header, key, width?, align? }]   rows: [{ [key]: value, ... }]
// totalsRow?: { [key]: value, ... } (optional, bold, rendered as the last row)
// groupByKey? — same idea as printReport's groupByColumnIndex above: the named column `key` is
// pulled out of the normal grid and rendered as its own merged, full-width, styled row whenever
// its value changes, instead of being repeated in every data row. Opt-in — every other report call
// site is unaffected.
export async function exportReportToExcel({ fileName, title, subtitle, columns, rows, totalsRow, sheetName = 'Report', groupByKey }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'ServeOps';
  wb.created = new Date();
  const ws = wb.addWorksheet(sheetName);

  const displayColumns = groupByKey ? columns.filter((c) => c.key !== groupByKey) : columns;
  const colCount = displayColumns.length;

  // Title row
  ws.addRow([title]);
  ws.mergeCells(1, 1, 1, colCount);
  ws.getCell(1, 1).font = { bold: true, size: 14 };
  ws.getCell(1, 1).alignment = { horizontal: 'center' };

  // Subtitle row
  if (subtitle) {
    ws.addRow([subtitle]);
    ws.mergeCells(2, 1, 2, colCount);
    ws.getCell(2, 1).font = { italic: true, size: 10, color: { argb: 'FF555555' } };
    ws.getCell(2, 1).alignment = { horizontal: 'center' };
  }
  ws.addRow([]); // spacer

  // Header row
  const headerRowIdx = subtitle ? 4 : 3;
  const headerRow = ws.addRow(displayColumns.map((c) => c.header));
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0D1B2A' } };
    cell.border = THIN_BORDER;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });

  // Data rows
  let prevGroup;
  rows.forEach((r, i) => {
    if (groupByKey && r[groupByKey] !== prevGroup) {
      prevGroup = r[groupByKey];
      const groupRow = ws.addRow([prevGroup]);
      ws.mergeCells(groupRow.number, 1, groupRow.number, colCount);
      const cell = groupRow.getCell(1);
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0D1B2A' } };
      cell.border = THIN_BORDER;
      cell.alignment = { horizontal: 'left', vertical: 'middle' };
    }
    const row = ws.addRow(displayColumns.map((c) => r[c.key] ?? ''));
    row.eachCell((cell, colNum) => {
      cell.border = THIN_BORDER;
      cell.alignment = { horizontal: displayColumns[colNum - 1]?.align || 'left', vertical: 'middle' };
      if (i % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F5F5' } };
    });
  });

  // Totals row
  if (totalsRow) {
    const row = ws.addRow(displayColumns.map((c) => totalsRow[c.key] ?? ''));
    row.eachCell((cell, colNum) => {
      cell.border = THIN_BORDER;
      cell.font = { bold: true };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8EAF6' } };
      cell.alignment = { horizontal: displayColumns[colNum - 1]?.align || 'left', vertical: 'middle' };
    });
  }

  displayColumns.forEach((c, i) => {
    ws.getColumn(i + 1).width = c.width || Math.max(12, (c.header || '').length + 4);
  });
  ws.views = [{ state: 'frozen', ySplit: headerRowIdx }];

  await downloadWorkbook(wb, fileName);
}

async function downloadWorkbook(wb, fileName) {
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ─── Multi-section Excel — for pages whose export is several small tables stacked in one sheet
//    (e.g. SaleDashboard.jsx's Summary/By Order Type/By Menu Category, each with its own column
//    set), rather than one flat table `exportReportToExcel` above assumes. Each section gets its
//    own heading bar, header row, data rows, and optional totals row — same visual style
//    (borders/fills) as exportReportToExcel, just repeated per section instead of once. ───────────
// sections: [{ heading, columns: [{header,key,width?,align?}], rows: [{[key]:value}], totalsRow? }]
export async function exportMultiSectionExcel({ fileName, title, subtitle, sections, sheetName = 'Report' }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'ServeOps';
  wb.created = new Date();
  writeSectionsSheet(wb, { title, subtitle, sections, sheetName });
  await downloadWorkbook(wb, fileName);
}

// ─── Multi-SHEET Excel (2026-10-04, GST Reports) — one workbook, one tab per report, each tab laid
//    out exactly like exportMultiSectionExcel's single sheet (same helper below). ──────────────────
// sheets: [{ sheetName, title, subtitle?, sections }]  (sheetName ≤ 31 chars, Excel's own limit)
export async function exportMultiSheetExcel({ fileName, sheets }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'ServeOps';
  wb.created = new Date();
  sheets.forEach((sh) => writeSectionsSheet(wb, sh));
  await downloadWorkbook(wb, fileName);
}

// Shared by exportMultiSectionExcel / exportMultiSheetExcel — extracted unchanged from the former.
function writeSectionsSheet(wb, { title, subtitle, sections, sheetName = 'Report' }) {
  const ws = wb.addWorksheet(String(sheetName).slice(0, 31));

  const maxCols = Math.max(1, ...sections.map((s) => s.columns.length));

  const titleRow = ws.addRow([title]);
  ws.mergeCells(titleRow.number, 1, titleRow.number, maxCols);
  titleRow.getCell(1).font = { bold: true, size: 14 };
  titleRow.getCell(1).alignment = { horizontal: 'center' };

  if (subtitle) {
    const subtitleRow = ws.addRow([subtitle]);
    ws.mergeCells(subtitleRow.number, 1, subtitleRow.number, maxCols);
    subtitleRow.getCell(1).font = { italic: true, size: 10, color: { argb: 'FF555555' } };
    subtitleRow.getCell(1).alignment = { horizontal: 'center' };
  }
  ws.addRow([]); // spacer

  sections.forEach((section) => {
    const headingRow = ws.addRow([section.heading]);
    ws.mergeCells(headingRow.number, 1, headingRow.number, maxCols);
    headingRow.getCell(1).font = { bold: true, size: 12, color: { argb: 'FF0D1B2A' } };
    headingRow.getCell(1).alignment = { horizontal: 'left' };

    const headerRow = ws.addRow(section.columns.map((c) => c.header));
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0D1B2A' } };
      cell.border = THIN_BORDER;
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    });

    section.rows.forEach((r, i) => {
      const row = ws.addRow(section.columns.map((c) => r[c.key] ?? ''));
      row.eachCell((cell, colNum) => {
        cell.border = THIN_BORDER;
        cell.alignment = { horizontal: section.columns[colNum - 1]?.align || 'left', vertical: 'middle' };
        if (i % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F5F5' } };
      });
    });

    if (section.totalsRow) {
      const row = ws.addRow(section.columns.map((c) => section.totalsRow[c.key] ?? ''));
      row.eachCell((cell, colNum) => {
        cell.border = THIN_BORDER;
        cell.font = { bold: true };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8EAF6' } };
        cell.alignment = { horizontal: section.columns[colNum - 1]?.align || 'left', vertical: 'middle' };
      });
    }

    ws.addRow([]); // spacer between sections
  });

  for (let i = 1; i <= maxCols; i += 1) {
    const widths = sections.map((s) => s.columns[i - 1]?.width).filter(Boolean);
    ws.getColumn(i).width = widths.length ? Math.max(...widths) : 14;
  }
}
