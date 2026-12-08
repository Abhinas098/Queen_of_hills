// bcrypt for passwords. The native module hashes off the main thread (a login rush no longer freezes
// every other request) and is several times faster; if its binary cannot load on a machine, the pure
// JavaScript bcryptjs is used instead. Hashes are the same format, so old and new passwords work in both.
let impl;
try {
  impl = require("bcrypt");
} catch {
  impl = require("bcryptjs");
}

module.exports = {
  hash: (plain, rounds) => impl.hash(plain, rounds),
  compare: (plain, hashed) => impl.compare(plain, hashed),
};
