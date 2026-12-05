// Reads a recipe workbook: one sheet per menu item, with "Item Name", "No. Portions" and a table headed
// S.N. / Ingredients Name / Recipe Unit / Quantity (Wastage % and Purchase Rate are optional columns).
// The columns may start anywhere. The checks are on the server (server/utils/recipeExcelImport.js).
import ExcelJS from 'exceljs';

function cellText(value) {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'object') return String(value).trim();
  if (value.richText)
    return value.richText
      .map((part) => part.text)
      .join('')
      .trim();
  if ('result' in value) return cellText(value.result);
  return cellText(value.text);
}

function readOne(sheet) {
  const result = { sheet: sheet.name, itemName: '', portions: '', lines: [] };
  let columns = null;
  sheet.eachRow((row, number) => {
    const cells = [];
    row.eachCell((cell, column) => {
      const value = cellText(cell.value);
      if (value) cells.push({ column, value });
    });
    if (!columns) {
      const label = (pattern) => cells.findIndex((cell) => pattern.test(cell.value));
      const nameAt = label(/^(item|itme) ?name/i);
      if (nameAt >= 0) result.itemName = cells[nameAt + 1]?.value || '';
      const portionAt = label(/portion/i);
      if (portionAt >= 0) result.portions = cells[portionAt + 1]?.value || '';
      const find = (pattern) => cells.find((cell) => pattern.test(cell.value))?.column;
      const name = find(/^ingr/i);
      if (name) columns = { name, unit: find(/unit/i), quantity: find(/^(quantity|qty)/i), wastage: find(/wastage/i), rate: find(/rate/i) };
      return;
    }
    const get = (column) => (column ? cellText(row.getCell(column).value) : '');
    const line = {
      row: number,
      name: get(columns.name),
      unit: get(columns.unit),
      quantity: get(columns.quantity),
      wastage: get(columns.wastage),
      rate: get(columns.rate)
    };
    // Numbered but empty rows are blank lines of the form.
    if (line.name || line.quantity) result.lines.push(line);
  });
  return columns ? result : null;
}

export async function readRecipeFile(data) {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(data);
  } catch {
    throw new Error('This file could not be read. Upload an .xlsx file.');
  }
  const sheets = workbook.worksheets.map(readOne).filter(Boolean);
  if (!sheets.length) throw new Error('No sheet has an "Ingredients Name" table.');
  return sheets;
}

async function save(file, sheetName, headers, rows) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(sheetName);
  sheet.columns = headers.map((header) => ({ header, width: 32 }));
  rows.forEach((row) => sheet.addRow(row));
  sheet.getRow(1).font = { bold: true };
  const url = URL.createObjectURL(new Blob([await workbook.xlsx.writeBuffer()]));
  const link = document.createElement('a');
  link.href = url;
  link.download = file;
  link.click();
  URL.revokeObjectURL(url);
}

export const downloadMistakes = (items) =>
  save(
    'recipe-mistakes.xlsx',
    'Mistakes',
    ['Sheet', 'Item Name', 'Mistake'],
    items.flatMap((item) => item.errors.map((message) => [item.sheet, item.name, message]))
  );

// In the layout of the Stock Item Master import, so it can be checked and uploaded there.
export function downloadMissingStock(items) {
  const found = new Map();
  items.forEach((item) => item.missing.forEach((entry) => found.set(entry.name.toLowerCase(), entry)));
  const rows = [...found.values()].sort((a, b) => a.name.localeCompare(b.name)).map((entry) => [entry.name, '', entry.unit, '']);
  return save('missing-stock-items.xlsx', 'Stock Items', ['Item Name', 'Category', 'Unit', 'Reorder Level'], rows);
}

const DEMO = [
  [
    'PANEER BUTTER MASALA',
    [
      ['PANEER', 'KG', 0.18, 5, 400],
      ['BUTTER', 'KG', 0.02, 0, 550],
      ['TOMATO', 'KG', 0.1, 10, 40],
      ['CREAM', 'L', 0.03, 0, 220]
    ]
  ],
  [
    'CHICKEN BIRYANI',
    [
      ['CHICKEN', 'KG', 0.2, 8, 280],
      ['BASMATI RICE', 'KG', 0.15, 0, 120],
      ['ONION', 'KG', 0.08, 10, 35],
      ['EGG', 'PCS', 1, 0, 7]
    ]
  ]
];

// One sheet per item, in the layout readRecipeFile reads. The item and ingredient names are examples.
export function buildRecipeDemo() {
  const workbook = new ExcelJS.Workbook();
  DEMO.forEach(([item, lines]) => {
    const sheet = workbook.addWorksheet(item);
    sheet.columns = [8, 30, 14, 12, 12, 16].map((width) => ({ width }));
    sheet.addRow(['Item Name:', item]);
    sheet.addRow(['No. Portions:', 1]);
    sheet.addRow([]);
    const header = sheet.addRow(['S.N.', 'Ingredients Name', 'Recipe Unit', 'Quantity', 'Wastage %', 'Purchase Rate']);
    header.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF9A3412' } };
    });
    lines.forEach((line, index) => sheet.addRow([index + 1, ...line]));
  });
  return workbook.xlsx.writeBuffer();
}

export async function downloadRecipeDemo() {
  const url = URL.createObjectURL(new Blob([await buildRecipeDemo()]));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'recipe-demo.xlsx';
  link.click();
  URL.revokeObjectURL(url);
}
