// Menu Excel Import: builds the demo sheet and reads the filled one. The rows are checked on the
// server (server/utils/menuExcelImport.js).
import ExcelJS from 'exceljs';

const SHEET = 'Items';
const MAX_ROWS = 2000;

export const SHEETS = {
  food: {
    file: 'menu-food-demo.xlsx',
    columns: [
      { key: 'name', header: 'Item Name', width: 32, required: true, help: 'The name shown on the menu. Each name only once.' },
      { key: 'category', header: 'Category', width: 20, required: true, help: 'For example Starter, Main Course, Rice.' },
      { key: 'subCategory', header: 'Sub Category', width: 20, required: true, help: 'For example Paneer, Biryani.' },
      { key: 'price', header: 'Price', width: 12, required: true, help: 'Numbers only, above 0.' },
      { key: 'dietaryType', header: 'Veg/Non-Veg', width: 15, choices: ['veg', 'non-veg'], help: 'veg or non-veg. Empty means veg.' },
      { key: 'shortName', header: 'Short Name', width: 16, help: 'Optional. KOT short name.' },
      { key: 'hsn', header: 'HSN', width: 12, help: 'Optional.' },
      { key: 'stockGroup', header: 'Stock Group', width: 20, help: 'Optional. The name of a Stock Group already made. Its rate is the item tax.' }
    ],
    examples: [
      ['Paneer Butter Masala', 'Main Course', 'Paneer', 220, 'veg', 'PBM', '996331', ''],
      ['Chicken Biryani', 'Rice', 'Biryani', 250, 'non-veg', '', '996331', '']
    ],
    notes: []
  },
  bar: {
    file: 'menu-bar-demo.xlsx',
    columns: [
      { key: 'name', header: 'Item Name', width: 32, required: true, help: 'Rows with the same name become one menu item.' },
      { key: 'subCategory', header: 'Sub Category', width: 20, required: true, help: 'For example Whisky, Rum, Beer.' },
      { key: 'bottleSizeMl', header: 'Bottle Size (ML)', width: 18, required: true, help: 'Size of the stock bottle, for example 750.' },
      {
        key: 'saleSize',
        header: 'Sale Size',
        width: 16,
        required: true,
        choices: ['30 ML', '60 ML', '90 ML', '180 ML', 'Full Bottle'],
        help: 'Full Bottle, or any size in ML. You can also type another size such as 45 ML.'
      },
      { key: 'price', header: 'Price', width: 12, required: true, help: 'Price of this sale size. Numbers only, above 0.' },
      { key: 'stockGroup', header: 'Stock Group', width: 20, help: 'Optional. The name of a Stock Group already made. Its rate is the item tax.' }
    ],
    examples: [
      ['Royal Stag', 'Whisky', 750, '30 ML', 120],
      ['Royal Stag', 'Whisky', 750, '60 ML', 230],
      ['Royal Stag', 'Whisky', 750, 'Full Bottle', 2400],
      ['Old Monk', 'Rum', 750, '45 ML', 150],
      ['Kingfisher Strong', 'Beer', 650, 'Full Bottle', 280]
    ],
    notes: [
      'Write one row for each sale size of an item.',
      'The Category of every bar item is "bar". It is set during the import.',
      'One item name has one bottle size. For another bottle size use another name, for example "Royal Stag 375".',
      'A Full Bottle sale takes 1 bottle from the bar stock. An ML sale takes that many ML.'
    ]
  }
};

function fillSheet(sheet, columns, rows) {
  sheet.columns = columns.map((column) => ({ header: column.header, width: column.width }));
  rows.forEach((row) => sheet.addRow(row));
  sheet.getRow(1).eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF9A3412' } };
  });
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
}

export async function buildDemoSheet(type) {
  const { columns, examples, notes } = SHEETS[type];
  const workbook = new ExcelJS.Workbook();

  const items = workbook.addWorksheet(SHEET);
  fillSheet(items, columns, []);
  columns.forEach((column, index) => {
    if (!column.choices) return;
    for (let row = 2; row <= 501; row += 1) {
      items.getCell(row, index + 1).dataValidation = {
        type: 'list',
        allowBlank: true,
        formulae: [`"${column.choices.join(',')}"`],
        // Sale Size also takes a typed value such as 45 ML.
        showErrorMessage: column.key !== 'saleSize'
      };
    }
  });

  // Examples are on their own sheet; only the Items sheet is imported.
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
  [`Fill the "${SHEET}" sheet only. Do not rename its column headings.`, ...notes].forEach((note) => help.addRow([note]));

  return workbook.xlsx.writeBuffer();
}

export async function downloadDemoSheet(type) {
  const buffer = await buildDemoSheet(type);
  const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = SHEETS[type].file;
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

// The filled rows of the Items sheet, each with its Excel row number. Throws a message for the user.
export async function readSheet(type, data) {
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
  const { columns } = SHEETS[type];
  const missing = columns.filter((column) => column.required && !positions.has(plain(column.header)));
  if (missing.length) {
    throw new Error(`Column missing: ${missing.map((column) => column.header).join(', ')}. Use the ${type} demo sheet.`);
  }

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
