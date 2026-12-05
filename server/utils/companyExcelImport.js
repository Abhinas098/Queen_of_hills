// Company Master Excel Import: checks the rows read from the sheet and plans the import. Used for both
// the restaurant Company Master (SupplierMasters) and the hotel one (HotelCompanies), which have the
// same fields. Nothing here touches the database.

const MAX_ROWS = 2000;
const FIELDS = ["name", "gstin", "address", "state", "stateCode", "pincode", "contactPerson", "phone", "email"];
const LIMITS = { name: 150, gstin: 30, address: 300, state: 60, stateCode: 5, pincode: 12, contactPerson: 100, phone: 30, email: 120 };
const LABELS = {
  name: "Company Name", gstin: "GST Number", address: "Address", state: "State", stateCode: "State Code",
  pincode: "PIN Code", contactPerson: "Contact Person", phone: "Phone", email: "Email",
};

// Only plain text and numbers are read as text; an object or array becomes "".
const text = (value) => (typeof value === "string" || typeof value === "number" ? String(value).trim() : "");
const key = (value) => text(value).toLowerCase().replace(/\s+/g, " ");

// `rows`: [{ row, name, gstin, ... }] from the sheet. `existing`: [{ name, gstin }] already in the master.
// Returns one entry per row: { row, name, status: "new" | "exists" | "error", reason, data }.
// A company is "exists" when its GST number (or, with no GST number, its name) is already in the master
// or earlier in the same file. Those rows are skipped, never updated.
function planCompanies(rows, existing) {
  const gstins = new Set(existing.map((c) => key(c.gstin)).filter(Boolean));
  const namesWithoutGstin = new Set(existing.filter((c) => !key(c.gstin)).map((c) => key(c.name)));

  return rows.map((raw) => {
    const data = {};
    for (const field of FIELDS) data[field] = text(raw[field]);
    data.gstin = data.gstin.toUpperCase();
    const entry = { row: raw.row, name: data.name, status: "new", reason: "", data };
    const fail = (reason) => Object.assign(entry, { status: "error", reason });

    if (!data.name) return fail("Company Name is required");
    const tooLong = FIELDS.find((field) => data[field].length > LIMITS[field]);
    if (tooLong) return fail(`${LABELS[tooLong]} is too long (${LIMITS[tooLong]} characters at most)`);
    if (data.email && !/^\S+@\S+\.\S+$/.test(data.email)) return fail("Email is not valid");

    const gstinKey = key(data.gstin);
    const nameKey = key(data.name);
    if (gstinKey ? gstins.has(gstinKey) : namesWithoutGstin.has(nameKey)) {
      return Object.assign(entry, { status: "exists", reason: gstinKey ? "GST number already in the master" : "Name already in the master" });
    }
    if (gstinKey) gstins.add(gstinKey);
    else namesWithoutGstin.add(nameKey);
    return entry;
  });
}

module.exports = { MAX_ROWS, FIELDS, planCompanies };
