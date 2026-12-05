const mongoose = require("mongoose");

const staffMemberSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    employeeCode: { type: String, trim: true, uppercase: true, maxlength: 40 },
    avatar: { type: String, trim: true, maxlength: 8, default: "" },
    role: { type: String, required: true, trim: true, maxlength: 80 },
    department: { type: String, required: true, trim: true, maxlength: 120 },
    phoneNumber: { type: String, required: true, trim: true, maxlength: 30 },
    status: { type: String, enum: ["available", "busy", "off-duty"], default: "available" },
    active: { type: Boolean, default: true },
    joinedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

staffMemberSchema.index({ active: 1, status: 1, role: 1 });
staffMemberSchema.index({ name: "text", role: "text", department: "text", phoneNumber: "text" });

const _StaffMember = mongoose.model("StaffMembers", staffMemberSchema);
module.exports = require("../utils/autoModel")("StaffMembers", _StaffMember);
