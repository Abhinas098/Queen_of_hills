// Stock Item Master Excel Import: builds the demo sheet and reads the filled one. The rows are checked and
// saved on the server (server/utils/stockItemExcelImport.js).
import ExcelJS from 'exceljs';

const SHEET = 'Stock Items';
const MAX_ROWS = 2000;
export const DEMO_FILE = 'stock-item-demo.xlsx';

// The Liquor Item column is only part of the sheet for a company with the Bar Module.
export function stockItemColumns(withLiquor) {
  return [
    { key: 'name', header: 'Item Name', width: 32, required: true, help: 'Name of the raw material. Each item once.' },
    { key: 'category', header: 'Category', width: 20, help: 'Optional. Must be an Item Type from the Item Type Master, for example Meat.' },
    { key: 'unit', header: 'Unit', width: 12, help: 'Optional. Must be a unit from the Unit Master, for example KG, GM, L, ML, PCS.' },
    { key: 'reorderLevel', header: 'Reorder Level', width: 16, help: 'Optional. A number, in the unit above. Empty means no threshold.' },
    ...(withLiquor ? [{ key: 'isLiquor', header: 'Liquor Item', width: 14, help: 'Optional. yes or no. Empty means no.' }] : [])
  ];
}

const EXAMPLES = [
  ['Chicken Breast', 'Meat', 'KG', 5, 'no'],
  ['Butter', 'Dairy', 'KG', 2, 'no'],
  ['Royal Stag 750', 'Liquor', 'PCS', 12, 'yes']
];

function fillSheet(sheet, columns, rows) {
  sheet.columns = columns.map((column) => ({ header: column.header, width: column.width }));
  rows.forEach((row) => sheet.addRow(row));
  sheet.getRow(1).eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF9A3412' } };
  });
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
}

export async function downloadDemoSheet(withLiquor) {
  const columns = stockItemColumns(withLiquor);
  const workbook = new ExcelJS.Workbook();
  fillSheet(workbook.addWorksheet(SHEET), columns, []);
  // Examples are on their own sheet; only the Stock Items sheet is imported.
  fillSheet(
    workbook.addWorksheet('Example'),
    columns,
    EXAMPLES.map((row) => row.slice(0, columns.length))
  );
  const help = workbook.addWorksheet('Instructions');
  fillSheet(
    help,
    [
      { header: 'Column', width: 20 },
      { header: 'Required', width: 12 },
      { header: 'What to write', width: 80 }
    ],
    columns.map((column) => [column.header, column.required ? 'Yes' : 'No', column.help])
  );
  help.addRow([]);
  help.addRow([`Fill the "${SHEET}" sheet only. Do not rename its column headings.`]);
  help.addRow(['A stock item whose name is already in the master is skipped, not changed.']);

  const buffer = await workbook.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = DEMO_FILE;
  link.click();
  URL.revokeObjectURL(url);
}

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

const plain = (header) => header.toLowerCase().replace(/\s+/g, '');

// The filled rows of the Stock Items sheet, each with its Excel row number. Throws a message for the user.
export async function readSheet(data, withLiquor) {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(data);
  } catch {
    throw new Error('This file could not be read. Upload an .xlsx file.');
  }
  const sheet = workbook.getWorksheet(SHEET) || workbook.worksheets[0];
  if (!sheet) throw new Error('The file has no sheet.');

  const columns = stockItemColumns(withLiquor);
  const positions = new Map();
  sheet.getRow(1).eachCell((cell, column) => positions.set(plain(cellText(cell.value)), column));
  const missing = columns.filter((column) => column.required && !positions.has(plain(column.header)));
  if (missing.length) throw new Error(`Column missing: ${missing.map((column) => column.header).join(', ')}. Use the demo sheet.`);

  const rows = [];
  sheet.eachRow((row, number) => {
    if (number === 1) return;
    const entry = { row: number };
    let filled = false;
    columns.forEach((column) => {
      const position = positions.get(plain(column.header));
      entry[column.key] = position ? cellText(row.getCell(position).value) : '';
      if (entry[column.key]) filled = true;
    });
    if (filled) rows.push(entry);
  });
  if (!rows.length) throw new Error(`The "${SHEET}" sheet has no item rows.`);
  if (rows.length > MAX_ROWS) throw new Error(`The sheet has too many rows. Import at most ${MAX_ROWS} rows at a time.`);
  return rows;
}
