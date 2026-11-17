class AppError extends Error {
  constructor(statusCode, message, code) {
    super(message);
    this.statusCode = statusCode;
    this.code = code || 'APP_ERROR';
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

const badRequest = (m) => new AppError(400, m, 'BAD_REQUEST');
const unauthorized = (m) => new AppError(401, m, 'UNAUTHORIZED');
const forbidden = (m) => new AppError(403, m, 'FORBIDDEN');
const notFound = (m) => new AppError(404, m, 'NOT_FOUND');
const conflict = (m) => new AppError(409, m, 'CONFLICT');

// Bungkus handler async supaya error otomatis masuk middleware error Express.
const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

module.exports = {
  AppError,
  asyncHandler,
  badRequest,
  unauthorized,
  forbidden,
  notFound,
  conflict
};
