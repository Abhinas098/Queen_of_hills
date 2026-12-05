function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "").trim());
}

function isValidPhone(value) {
  return /^\+?\d{10,15}$/.test(String(value || "").trim());
}

const validateCreateUser = (req, res, next) => {
  const errors = [];
  const { empId, name, email, phone, password, role } = req.body || {};

  if (!String(empId || "").trim()) {
    errors.push({ field: "empId", message: "E.Id is required" });
  }

  if (!String(name || "").trim()) {
    errors.push({ field: "name", message: "Name is required" });
  }

  if (email && !isValidEmail(email)) {
    errors.push({ field: "email", message: "Valid email is required" });
  }

  if (!isValidPhone(phone)) {
    errors.push({ field: "phone", message: "Valid phone number required" });
  }

  if (String(password || "").length < 6) {
    errors.push({ field: "password", message: "Password min length 6" });
  }

  if (!String(role || "").trim()) {
    errors.push({ field: "role", message: "Role is required" });
  }

  if (errors.length) {
    return res.status(400).json({ success: false, status: 400, errors });
  }

  if (email) {
    req.body.email = String(email).trim().toLowerCase();
  }

  req.body.phone = String(phone || "").trim();
  req.body.role = String(role || "").trim();

  return next();
};

module.exports = { validateCreateUser };
