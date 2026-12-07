/**
 * Base HTTP-aware application error for consistent Fastify error serialization.
 */
export class AppError extends Error {
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR') {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
  }
}

/**
 * Raised when a requested legal document or resource does not exist or is not published.
 */
export class NotFoundError extends AppError {
  constructor(message = 'Resource not found.', code = 'NOT_FOUND') {
    super(message, 404, code);
  }
}

/**
 * Raised when query parameters or request arguments fail validation.
 */
export class ValidationError extends AppError {
  constructor(message = 'Invalid request parameters.', code = 'VALIDATION_ERROR') {
    super(message, 400, code);
  }
}
