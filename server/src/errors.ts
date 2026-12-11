import type { ErrorCode } from '@dropvault/shared';

/** An expected failure with a stable code. The error plugin (Phase 7) turns it into an HTTP reply. */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class NotOpenError extends AppError {
  constructor() {
    super('not_open', 409, 'This drop is not open yet.');
  }
}

export class SoldOutError extends AppError {
  constructor() {
    super('sold_out', 409, 'Not enough units are left.');
  }
}

export class InvalidQuantityError extends AppError {
  constructor() {
    super('invalid_quantity', 400, 'Quantity must be a whole number from 1 to 3.');
  }
}

export class NotFoundError extends AppError {
  constructor(what = 'Not found.') {
    super('not_found', 404, what);
  }
}

export class ReservationNotActiveError extends AppError {
  constructor() {
    super('reservation_not_active', 409, 'This reservation can no longer be paid.');
  }
}

export class PaymentUnavailableError extends AppError {
  constructor() {
    super('payment_unavailable', 502, 'The payment provider is not available. Please try again.');
  }
}

export class InvalidRequestError extends AppError {
  constructor(message = 'The request is not valid.') {
    super('invalid_request', 400, message);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Please log in.') {
    super('unauthorized', 401, message);
  }
}
