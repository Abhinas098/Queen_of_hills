// Receipt Note (Purchase) Excel Import: builds the demo sheet and reads the filled one. One sheet row is one
// item line; rows with the same Party and Invoice No become one Receipt Note. The rows are checked and saved
// on the server (server/utils/receiptNoteExcelImport.js).
import ExcelJS from 'exceljs';

const SHEET = 'Purchases';
const MAX_ROWS = 2000;
export const DEMO_FILE = 'purchase-demo.xlsx';

export const COLUMNS = [
  { key: 'party', header: 'Party', width: 28, required: true, help: 'Supplier name. Rows with the same Party and Invoice No are one Receipt Note.' },
  { key: 'invoiceNo', header: 'Invoice No', width: 16, required: true, help: 'Supplier invoice number. An invoice already in Receipt Notes is skipped.' },
  { key: 'invoiceDate', header: 'Invoice Date', width: 16, required: true, help: 'For example 2026-12-01 or 01/12/2026. The same on every row of an invoice.' },
  { key: 'gstNumber', header: 'GST Number', width: 20, help: 'Optional. Supplier GST number.' },
  { key: 'interstate', header: 'Interstate', width: 12, help: 'yes for IGST, no (or empty) for CGST + SGST. The same on every row of an invoice.' },
  { key: 'item', header: 'Item', width: 28, required: true, help: 'Item name. Better written as in the Stock Item Master.' },
  { key: 'category', header: 'Category', width: 16, help: 'Optional. An Item Type from the Item Type Master.' },
  { key: 'location', header: 'Location', width: 16, required: true, help: 'The Store location that receives it, from the Location Master.' },
  { key: 'unit', header: 'Unit', width: 10, required: true, help: 'From the Unit Master, for example KG, GM, L, ML, PCS.' },
  { key: 'quantity', header: 'Quantity', width: 12, required: true, help: 'A number above 0, in the unit.' },
  { key: 'rate', header: 'Rate', width: 12, required: true, help: 'Price for one unit, without GST.' },
  { key: 'discount', header: 'Discount', width: 12, help: 'Optional. Discount amount on this line.' },
  { key: 'gstRate', header: 'GST %', width: 10, help: 'Optional. For example 5, 12, 18. Empty means 0.' },
  { key: 'address', header: 'Address', width: 30, help: 'Optional. Supplier address.' },
  { key: 'state', header: 'State', width: 16, help: 'Optional.' },
  { key: 'stateCode', header: 'State Code', width: 12, help: 'Optional.' },
  { key: 'pincode', header: 'PIN Code', width: 12, help: 'Optional.' },
  { key: 'contactNumber', header: 'Contact Number', width: 16, help: 'Optional.' }
];

const EXAMPLES = [
  ['Sharma Traders', 'INV-101', '2026-12-01', '19AAAAA0000A1Z5', 'no', 'Chicken Breast', 'Meat', 'Main Store', 'KG', 20, 180, 0, 5, 'Kolkata', 'West Bengal', '19', '700001', '9830012345'],
  ['Sharma Traders', 'INV-101', '2026-12-01', '19AAAAA0000A1Z5', 'no', 'Butter', 'Dairy', 'Main Store', 'KG', 5, 520, 50, 12, '', '', '', '', ''],
  ['Royal Wines', 'RW-77', '2026-12-02', '', 'no', 'Royal Stag 750', 'Liquor', 'Main Store', 'PCS', 24, 620, 0, 0, '', '', '', '', '']
];

// The Bar sheet: Category (Bar), Unit (PCS) and anything about GST are not asked.
const barColumn = (key, header, width, required, help) => ({ key, header, width, required, help });
const shared = (key) => COLUMNS.find((column) => column.key === key);
const BAR_COLUMNS = [
  shared('party'),
  shared('invoiceNo'),
  shared('invoiceDate'),
  barColumn('item', 'Item', 28, true, 'Brand name without the size. The size is added to the name.'),
  barColumn('subCategory', 'Sub Category', 18, true, 'For example Whisky, Rum, Beer.'),
  barColumn('bottleSizeMl', 'Bottle Size (ML)', 18, true, 'For example 750, 650, 180.'),
  barColumn('quantity', 'Bottles', 10, true, 'Number of bottles, a whole number.'),
  barColumn('rate', 'Rate', 12, true, 'Price of one bottle.'),
  shared('discount'),
  shared('location'),
  shared('address'),
  shared('state'),
  shared('stateCode'),
  shared('pincode'),
  shared('contactNumber')
];

const BAR_EXAMPLES = [
  ['Royal Wines', 'RW-77', '2026-12-02', 'Royal Stag', 'Whisky', 750, 24, 620, 0, 'Main Store'],
  ['Royal Wines', 'RW-77', '2026-12-02', 'Kingfisher Strong', 'Beer', 650, 60, 140, 0, 'Main Store']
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

async function saveDemo(columns, examples, fileName) {
  const workbook = new ExcelJS.Workbook();
  fillSheet(workbook.addWorksheet(SHEET), columns, []);
  // Examples are on their own sheet; only the Purchases sheet is imported.
  fillSheet(workbook.addWorksheet('Example'), columns, examples);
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
  [
    `Fill the "${SHEET}" sheet only. Do not rename its column headings.`,
    'Write one row for each item. Rows with the same Party and Invoice No become one Receipt Note.',
    'If any row of an invoice has a mistake, that whole invoice is not imported.',
    'Amounts, GST and the voucher number are worked out when you import.'
  ].forEach((note) => help.addRow([note]));

  const buffer = await workbook.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

export const downloadDemoSheet = () => saveDemo(COLUMNS, EXAMPLES, DEMO_FILE);
export const downloadBarDemoSheet = () => saveDemo(BAR_COLUMNS, BAR_EXAMPLES, 'bar-purchase-demo.xlsx');

const pad = (n) => String(n).padStart(2, '0');

function cellText(value) {
  if (value === null || value === undefined) return '';
  // An Excel date cell comes as a Date at midnight UTC; send it as YYYY-MM-DD.
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? '' : `${value.getUTCFullYear()}-${pad(value.getUTCMonth() + 1)}-${pad(value.getUTCDate())}`;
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

// The filled rows of the Purchases sheet, each with its Excel row number. Throws a message for the user.
async function readColumns(data, columns) {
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
  if (!rows.length) throw new Error(`The "${SHEET}" sheet has no purchase rows.`);
  if (rows.length > MAX_ROWS) throw new Error(`The sheet has too many rows. Import at most ${MAX_ROWS} rows at a time.`);
  return rows;
}

export const readSheet = (data) => readColumns(data, COLUMNS);
// A Food sheet uploaded as Bar is refused here: it has no Sub Category or Bottle Size column.
export const readBarSheet = async (data) => (await readColumns(data, BAR_COLUMNS)).map((row) => ({ ...row, bar: true }));
