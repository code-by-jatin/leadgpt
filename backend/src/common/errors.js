export class AppError extends Error {
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR') {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function asyncHandler(handler) {
  return (request, response, next) => Promise.resolve(handler(request, response, next)).catch(next);
}

export function errorHandler(error, request, response, next) {
  const status = error.statusCode || error.status || (error.code === 'LIMIT_FILE_SIZE' ? 400 : 500);
  if (status >= 500) request.log?.error({ err: error }, 'Request failed');
  response.status(status).json({
    success: false,
    message: status >= 500 ? 'Something went wrong' : error.message,
    code: error.code || 'INTERNAL_ERROR'
  });
}
