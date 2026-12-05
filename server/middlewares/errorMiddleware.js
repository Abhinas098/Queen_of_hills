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

  res.status(err.statusCode).json({
    status: err.statusCode,
    success: false,
    message: err.message,
  });
};
