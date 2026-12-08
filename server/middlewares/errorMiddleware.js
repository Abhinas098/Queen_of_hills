const ErrorHandler = require("./errorHandler");

module.exports = (err, req, res, next) => {
  err.statusCode = err.statusCode || 500;
  err.message = err.message || "Internal Server Error";

  if (err.statusCode === 500) {
    console.error(`[Error] ${req.method} ${req.originalUrl}:`, err.stack || err.message);
  }

  if (err.name === "CastError") {
    err = new ErrorHandler(`Resource not found. Invalid: ${err.path}`, 400);
  }

  if (err.code === 11000) {
    const message = `This ${Object.keys(err.keyValue)} already used`;
    err = new ErrorHandler(message, 400);
  }

  if (err.name === "MulterError") {
    err = new ErrorHandler(err.message, 400);
  }

  // A bug or a database failure: its own text names fields and hosts, so it stays in the log above.
  if (process.env.NODE_ENV === "production" && err.statusCode === 500 && /^(TypeError|ReferenceError|RangeError|Mongow*)$/.test(err.name)) {
    err = new ErrorHandler("Something went wrong. Please try again.", 500);
  }

  res.status(err.statusCode).json({
    status: err.statusCode,
    success: false,
    message: err.message,
  });
};
