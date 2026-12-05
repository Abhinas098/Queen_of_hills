// Company Master Excel Import: builds the demo sheet and reads the filled one. The rows are checked and
// saved on the server (server/utils/companyExcelImport.js). Same sheet for the restaurant and hotel masters.
import ExcelJS from 'exceljs';

const SHEET = 'Companies';
const MAX_ROWS = 2000;
export const DEMO_FILE = 'company-master-demo.xlsx';

export const COLUMNS = [
  { key: 'name', header: 'Company Name', width: 36, required: true, help: 'Full name of the company. Each company once.' },
  { key: 'gstin', header: 'GST Number', width: 20, help: 'Optional. A company with the same GST number is not added again.' },
  { key: 'address', header: 'Address', width: 40, help: 'Optional.' },
  { key: 'state', header: 'State', width: 18, help: 'Optional.' },
  { key: 'stateCode', header: 'State Code', width: 12, help: 'Optional. For example 19.' },
  { key: 'pincode', header: 'PIN Code', width: 12, help: 'Optional.' },
  { key: 'contactPerson', header: 'Contact Person', width: 22, help: 'Optional.' },
  { key: 'phone', header: 'Phone', width: 16, help: 'Optional.' },
  { key: 'email', header: 'Email', width: 28, help: 'Optional.' }
];

const EXAMPLES = [
  [
    'ASIAN PAINTS LIMITED',
    '19AAACA3622K1ZS',
    '7 Park Street, Kolkata',
    'West Bengal',
    '19',
    '700016',
    'Rahul Das',
    '9830012345',
    'accounts@example.com'
  ],
  ['Alfora Tech Private Limited', '08ABECA6154D1ZV', 'Jaipur', 'Rajasthan', '08', '302001', '', '', '']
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

export async function downloadDemoSheet() {
  const workbook = new ExcelJS.Workbook();
  fillSheet(workbook.addWorksheet(SHEET), COLUMNS, []);
  // Examples are on their own sheet; only the Companies sheet is imported.
  fillSheet(workbook.addWorksheet('Example'), COLUMNS, EXAMPLES);
  const help = workbook.addWorksheet('Instructions');
  fillSheet(
    help,
    [
      { header: 'Column', width: 20 },
      { header: 'Required', width: 12 },
      { header: 'What to write', width: 80 }
    ],
    COLUMNS.map((column) => [column.header, column.required ? 'Yes' : 'No', column.help])
  );
  help.addRow([]);
  help.addRow([`Fill the "${SHEET}" sheet only. Do not rename its column headings.`]);
  help.addRow(['A company already in the master (same GST number, or same name when there is no GST number) is skipped, not changed.']);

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

// The filled rows of the Companies sheet, each with its Excel row number. Throws a message for the user.
export async function readSheet(data) {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(data);
  } catch {
    throw new Error('This file could not be read. Upload an .xlsx file.');
  }
  const sheet = workbook.getWorksheet(SHEET) || workbook.worksheets[0];
  if (!sheet) throw new Error('The file has no sheet.');

  const positions = new Map();
  sheet.getRow(1).eachCell((cell, column) => positions.set(plain(cellText(cell.value)), column));
  const missing = COLUMNS.filter((column) => column.required && !positions.has(plain(column.header)));
  if (missing.length) throw new Error(`Column missing: ${missing.map((column) => column.header).join(', ')}. Use the demo sheet.`);

  const rows = [];
  sheet.eachRow((row, number) => {
    if (number === 1) return;
    const entry = { row: number };
    let filled = false;
    COLUMNS.forEach((column) => {
      const position = positions.get(plain(column.header));
      entry[column.key] = position ? cellText(row.getCell(position).value) : '';
      if (entry[column.key]) filled = true;
    });
    if (filled) rows.push(entry);
  });
  if (!rows.length) throw new Error(`The "${SHEET}" sheet has no company rows.`);
  if (rows.length > MAX_ROWS) throw new Error(`The sheet has too many rows. Import at most ${MAX_ROWS} rows at a time.`);
  return rows;
}
