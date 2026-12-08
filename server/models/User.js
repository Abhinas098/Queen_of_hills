

const mongoose = require("mongoose");
const bcrypt = require("../utils/passwordHash");

const userSchema = new mongoose.Schema(
  {
    empId: { type: String },
    name: { type: String, required: true },
    email: { type: String, lowercase: true, trim: true },
    phone: { type: String, required: true, unique: true },
    password: { type: String, required: true, minlength: 6 },
    tz: { type: String, default: "Asia/Kolkata" },
    plainPassword: { type: String, select: false },
    token: { type: String },
    role: { type: String },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

// Hash password before saving
userSchema.pre("save", async function () {
  if (!this.isModified("password")) return;
  this.password = await bcrypt.hash(this.password, 10);
});

// Compare password method
userSchema.methods.matchPassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

const _User = mongoose.model("Users", userSchema);
module.exports = require("../utils/autoModel")("Users", _User);
