const mongoose = require('mongoose');

// One document per financial year: { _id: 'bill_26', seq: 1 }
// findOneAndUpdate with $inc is atomic — safe for concurrent requests.
// Note: no { _id: false } option — we declare _id explicitly as a String.
const billSequenceSchema = new mongoose.Schema({
  _id: { type: String },
  seq: { type: Number, default: 0 },
});

const _BillSequence = mongoose.model('BillSequence', billSequenceSchema);
module.exports = require("../utils/autoModel")('BillSequence', _BillSequence);
