import { AppError } from './errors.js';

export function parseInput(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new AppError('Invalid request data', 400, 'VALIDATION_ERROR');
  }
  return result.data;
}
