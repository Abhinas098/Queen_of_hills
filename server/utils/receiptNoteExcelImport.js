// Receipt Note (Purchase) Excel Import: checks the rows read from the sheet and groups them into
// invoices. One sheet row is one item line; rows with the same Party and Invoice No make one Receipt
// Note. Nothing here touches the database.

const MAX_ROWS = 2000;

// Only plain text and numbers are read as text; an object or array becomes "".
const text = (value) => (typeof value === "string" || typeof value === "number" ? String(value).trim() : "");
const key = (value) => text(value).toLowerCase().replace(/\s+/g, " ");

const YES = new Set(["yes", "y", "true", "1"]);
const NO = new Set(["", "no", "n", "false", "0"]);

// "2026-12-01", "01/12/2026" or "01-12-2026" (day first) as a Date at 00:00 UTC; null when it is not a real day.
function readDay(value) {
  const raw = text(value);
  let year;
  let month;
  let day;
  let match = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) [, year, month, day] = match;
  else if ((match = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/))) [, day, month, year] = match;
  else return null;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  const real = date.getUTCFullYear() === Number(year) && date.getUTCMonth() === Number(month) - 1 && date.getUTCDate() === Number(day);
  return real ? date : null;
}

const NUMBER = (value) => (text(value) === "" ? null : Number(text(value)));

// Reads and checks one sheet row. Returns { line } or { error }.
// A row of the Bar sheet (raw.bar): bought by the bottle, so the item is named with its size, the
// category is Bar and the unit PCS. Returns { row } in the Food sheet's shape, or { error }.
function barRow(raw) {
  const size = Number(text(raw.bottleSizeMl));
  const bottles = Number(text(raw.quantity));
  const name = text(raw.item);
  if (name && !(size > 0)) return { error: "Bottle Size (ML) must be a number above 0" };
  if (!Number.isInteger(bottles) || bottles <= 0) return { error: "Bottles must be a whole number above 0" };
  if (!text(raw.subCategory)) return { error: "Sub Category is required" };
  const sized = new RegExp(`\\b${size}\\s*ml$`, "i").test(name) ? name : `${name} ${size} ML`;
  return { row: { ...raw, item: name && sized, category: "Bar", unit: "PCS", gstRate: 0 } };
}

function readLine(input, { units, itemTypes, locations }) {
  let raw = input;
  if (input.bar === true) {
    const read = barRow(input);
    if (read.error) return read;
    raw = read.row;
  }
  const party = text(raw.party);
  const invoiceNo = text(raw.invoiceNo);
  const invoiceDate = readDay(raw.invoiceDate);
  const itemName = text(raw.item);
  const category = text(raw.category);
  const location = text(raw.location);
  const unit = text(raw.unit);

  if (!party) return { error: "Party is required" };
  if (party.length > 150) return { error: "Party is too long (150 characters at most)" };
  if (!invoiceNo) return { error: "Invoice No is required" };
  if (invoiceNo.length > 60) return { error: "Invoice No is too long (60 characters at most)" };
  if (!invoiceDate) return { error: "Invoice Date must be a real date, for example 2026-12-01 or 01/12/2026" };
  if (!itemName) return { error: "Item is required" };
  if (!location) return { error: "Location is required" };
  if (!unit) return { error: "Unit is required" };

  // A master with no entries accepts any text; one with entries accepts only those names.
  const pick = (name, master) => (!name || !master.size ? name : master.get(key(name)) || null);
  const place = pick(location, locations);
  if (!place) return { error: `Location "${location}" is not in the Location Master` };
  const measure = pick(unit, units);
  if (!measure) return { error: `Unit "${unit}" is not in the Unit Master` };
  const type = pick(category, itemTypes);
  if (category && !type) return { error: `Category "${category}" is not in the Item Type Master` };

  const quantity = NUMBER(raw.quantity);
  const rate = NUMBER(raw.rate);
  const discount = NUMBER(raw.discount) ?? 0;
  const gstRate = NUMBER(raw.gstRate) ?? 0;
  if (quantity === null || !Number.isFinite(quantity) || quantity <= 0) return { error: "Quantity must be a number above 0" };
  if (rate === null || !Number.isFinite(rate) || rate < 0) return { error: "Rate must be a number, 0 or more" };
  if (!Number.isFinite(discount) || discount < 0) return { error: "Discount must be a number, 0 or more" };
  if (discount > quantity * rate) return { error: "Discount is more than Quantity x Rate" };
  if (!Number.isFinite(gstRate) || gstRate < 0 || gstRate > 100) return { error: "GST % must be a number from 0 to 100" };

  const flag = key(raw.interstate);
  if (!YES.has(flag) && !NO.has(flag)) return { error: 'Interstate must be "yes" or "no"' };

  return {
    line: {
      header: {
        party,
        invoiceNo,
        invoiceDate,
        gstNumber: text(raw.gstNumber).toUpperCase(),
        interstate: YES.has(flag),
        address: text(raw.address),
        state: text(raw.state),
        stateCode: text(raw.stateCode),
        pincode: text(raw.pincode),
        contactNumber: text(raw.contactNumber),
      },
      item: { itemName, category: type || "", subCategory: raw.bar === true ? text(raw.subCategory) : "", location: place, unit: measure, quantity, rate, discount, gstRate },
    },
  };
}

// `rows`: [{ row, party, invoiceNo, invoiceDate, item, ... }] from the sheet.
// `existing`: Receipt Notes already saved ({ partyName, supplierInvoiceNumber }, active ones only).
// `masters`: { units, itemTypes, locations } as Maps of lower-case name -> name; an empty master accepts any text.
// Returns { invoices, skipped, errors }:
//   invoices: [{ party, invoiceNo, firstRow, header, items }] ready to save,
//   skipped: an invoice already in Receipt Notes, errors: rows with a mistake. An invoice with any bad row is
//   not saved at all (half an invoice would give wrong totals); its good rows are listed as not imported.
function planReceiptNotes(rows, existing, masters) {
  const saved = new Set(existing.map((note) => `${key(note.partyName)}|${key(note.supplierInvoiceNumber)}`));
  const errors = [];
  const groups = new Map();

  for (const raw of rows) {
    const read = readLine(raw, masters);
    const id = `${key(raw.party)}|${key(raw.invoiceNo)}`;
    if (!groups.has(id)) groups.set(id, { id, party: text(raw.party), invoiceNo: text(raw.invoiceNo), firstRow: raw.row, lines: [], bad: [] });
    const group = groups.get(id);
    if (read.error) {
      group.bad.push({ row: raw.row, reason: read.error });
    } else {
      group.lines.push({ row: raw.row, ...read.line });
    }
  }

  const invoices = [];
  const skipped = [];
  for (const group of groups.values()) {
    const label = { party: group.party, invoiceNo: group.invoiceNo };
    // An invoice's rows must agree on its header.
    const head = group.lines[0]?.header;
    const clash =
      head &&
      group.lines.find(
        (line) =>
          line.header.invoiceDate.getTime() !== head.invoiceDate.getTime() ||
          line.header.interstate !== head.interstate ||
          (line.header.gstNumber && head.gstNumber && line.header.gstNumber !== head.gstNumber)
      );
    if (clash) group.bad.push({ row: clash.row, reason: "This row has a different Invoice Date, Interstate or GST Number than the other rows of the same invoice" });

    if (group.bad.length) {
      errors.push(...group.bad.map((bad) => ({ ...label, ...bad })));
      const badRows = new Set(group.bad.map((bad) => bad.row));
      group.lines
        .filter((line) => !badRows.has(line.row))
        .forEach((line) => errors.push({ ...label, row: line.row, reason: "Not imported: another row of this invoice has a mistake" }));
      continue;
    }
    if (saved.has(group.id)) {
      skipped.push({ ...label, row: group.firstRow, reason: "This invoice is already in Receipt Notes" });
      continue;
    }
    // Contact details come from the first row that has them.
    const header = { ...head };
    for (const field of ["gstNumber", "address", "state", "stateCode", "pincode", "contactNumber"]) {
      header[field] = group.lines.map((line) => line.header[field]).find(Boolean) || "";
    }
    invoices.push({ ...label, firstRow: group.firstRow, header, items: group.lines.map((line) => line.item) });
  }
  errors.sort((a, b) => a.row - b.row);
  return { invoices, skipped, errors };
}

module.exports = { MAX_ROWS, planReceiptNotes };
