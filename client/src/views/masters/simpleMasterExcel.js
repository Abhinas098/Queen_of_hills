// Excel Import for the one-name masters (Location, Item Type, Unit): builds the demo sheet and reads the
// filled one. The rows are checked and saved on the server (server/utils/simpleMasterExcelImport.js).
import ExcelJS from 'exceljs';

const MAX_ROWS = 2000;

// `sheet` is the sheet that is imported; `header` is its one column.
export const SIMPLE_MASTERS = {
  location: {
    path: 'locations',
    sheet: 'Locations',
    header: 'Location',
    file: 'location-demo.xlsx',
    title: 'Import Locations',
    noun: 'locations',
    help: 'Name of a Store location or section, for example Main Store, Cold Room.',
    examples: ['Main Store', 'Cold Room', 'Dry Store']
  },
  itemType: {
    path: 'item-types',
    sheet: 'Item Types',
    header: 'Item Type',
    file: 'item-type-demo.xlsx',
    title: 'Import Item Types',
    noun: 'item types',
    help: 'Name of an item type, for example Meat, Dairy, Vegetable.',
    examples: ['Meat', 'Dairy', 'Vegetable']
  },
  unit: {
    path: 'units',
    sheet: 'Units',
    header: 'Unit',
    file: 'unit-demo.xlsx',
    title: 'Import Units',
    noun: 'units',
    help: 'A unit of measure, at most 30 characters. Use KG, GM, L, ML or PCS where they apply.',
    examples: ['KG', 'GM', 'L', 'ML', 'PCS']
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

export async function downloadDemoSheet(kind) {
  const config = SIMPLE_MASTERS[kind];
  const columns = [{ header: config.header, width: 32 }];
  const workbook = new ExcelJS.Workbook();
  fillSheet(workbook.addWorksheet(config.sheet), columns, []);
  // Examples are on their own sheet; only the first sheet is imported.
  fillSheet(
    workbook.addWorksheet('Example'),
    columns,
    config.examples.map((name) => [name])
  );
  const help = workbook.addWorksheet('Instructions');
  fillSheet(
    help,
    [
      { header: 'Column', width: 20 },
      { header: 'Required', width: 12 },
      { header: 'What to write', width: 80 }
    ],
    [[config.header, 'Yes', config.help]]
  );
  help.addRow([]);
  help.addRow([`Fill the "${config.sheet}" sheet only. Do not rename its column heading.`]);
  help.addRow(['A name already in the master (any capital or small letters) is skipped, not changed.']);

  const buffer = await workbook.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = config.file;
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

// The filled rows of the sheet, each with its Excel row number. Throws a message for the user.
export async function readSheet(kind, data) {
  const config = SIMPLE_MASTERS[kind];
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(data);
  } catch {
    throw new Error('This file could not be read. Upload an .xlsx file.');
  }
  const sheet = workbook.getWorksheet(config.sheet) || workbook.worksheets[0];
  if (!sheet) throw new Error('The file has no sheet.');

  let position = 0;
  sheet.getRow(1).eachCell((cell, column) => {
    if (plain(cellText(cell.value)) === plain(config.header)) position = column;
  });
  if (!position) throw new Error(`Column missing: ${config.header}. Use the demo sheet.`);

  const rows = [];
  sheet.eachRow((row, number) => {
    if (number === 1) return;
    const name = cellText(row.getCell(position).value);
    if (name) rows.push({ row: number, name });
  });
  if (!rows.length) throw new Error(`The "${config.sheet}" sheet has no rows.`);
  if (rows.length > MAX_ROWS) throw new Error(`The sheet has too many rows. Import at most ${MAX_ROWS} rows at a time.`);
  return rows;
}
