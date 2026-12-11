import type { ApiError } from '@dropvault/shared';
import type { FastifyInstance } from 'fastify';
import { AppError } from '../errors.js';

function body(code: ApiError['error']['code'], message: string): ApiError {
  return { error: { code, message } };
}

/** Every error reply has the shared shape `{ error: { code, message } }`. */
export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.status).send(body(error.code, error.message));
    }
    // Fastify's own client errors, for example a body that is not valid JSON.
    const status = (error as { statusCode?: number }).statusCode;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      return reply.status(400).send(body('invalid_request', 'The request is not valid.'));
    }
    request.log.error(error);
    return reply.status(500).send(body('invalid_request', 'Something went wrong on the server.'));
  });

  app.setNotFoundHandler((_request, reply) => {
    return reply.status(404).send(body('not_found', 'Not found.'));
  });
}
