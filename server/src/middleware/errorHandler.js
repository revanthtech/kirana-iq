export function notFoundHandler(req, res, _next) {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: `Route ${req.method} ${req.originalUrl} not found`,
    },
  });
}

export function errorHandler(err, _req, res, _next) {
  const statusCode =
    err.statusCode || (err.type === 'entity.parse.failed' ? 400 : 500);
  const isServerError = statusCode >= 500;

  if (isServerError) {
    console.error('[KiranaIQ API Error]', err?.message || 'Unexpected error');
  }

  const payload = {
    error: {
      code:
        err.code ||
        (err.type === 'entity.parse.failed'
          ? 'INVALID_JSON'
          : isServerError
          ? 'INTERNAL_SERVER_ERROR'
          : 'REQUEST_ERROR'),
      message: isServerError
        ? 'An unexpected server error occurred'
        : err.type === 'entity.parse.failed'
        ? 'Malformed JSON request body'
        : err.message,
    },
  };

  if (!isServerError && err.details) {
    payload.error.details = err.details;
  }

  res.status(statusCode).json(payload);
}
