/**
 * Base HTTP-aware application error for consistent Fastify error serialization.
 * `details` is optional extra data (e.g. retryAfterSeconds) returned to the client.
 */
export class AppError extends Error {
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR', details = undefined) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

/**
 * Raised when a requested legal document or resource does not exist or is not published.
 */
export class NotFoundError extends AppError {
  constructor(message = 'Resource not found.', code = 'NOT_FOUND', details) {
    super(message, 404, code, details);
  }
}

/**
 * Raised when query parameters or request arguments fail validation.
 */
export class ValidationError extends AppError {
  constructor(message = 'Invalid request parameters.', code = 'VALIDATION_ERROR', details) {
    super(message, 400, code, details);
  }
}

/**
 * Raised when a request has no valid session or the credentials do not match.
 */
export class UnauthorizedError extends AppError {
  constructor(message = 'Sign in to continue.', code = 'UNAUTHORIZED', details) {
    super(message, 401, code, details);
  }
}

/**
 * Raised when the caller is known but not allowed to perform the action.
 */
export class ForbiddenError extends AppError {
  constructor(message = 'You do not have access to this resource.', code = 'FORBIDDEN', details) {
    super(message, 403, code, details);
  }
}

/**
 * Raised when the request conflicts with existing data (e.g. account already exists).
 */
export class ConflictError extends AppError {
  constructor(message = 'This resource already exists.', code = 'CONFLICT', details) {
    super(message, 409, code, details);
  }
}

/**
 * Raised when a caller must wait before retrying (OTP resend cooldown, login lockout).
 */
export class TooManyRequestsError extends AppError {
  constructor(message = 'Too many requests. Try again later.', code = 'TOO_MANY_REQUESTS', details) {
    super(message, 429, code, details);
  }
}

/**
 * Raised when a dependency the endpoint needs (OTP delivery, Google sign-in) is not configured.
 */
export class ServiceUnavailableError extends AppError {
  constructor(message = 'This service is not available right now.', code = 'SERVICE_UNAVAILABLE', details) {
    super(message, 503, code, details);
  }
}
