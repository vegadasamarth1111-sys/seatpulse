import { ApiError } from './utils.js';

export const validate = (schema, source = 'body') => (req, _res, next) => {
  const result = schema.safeParse(req[source]);
  if (!result.success) {
    return next(
      new ApiError(
        400,
        result.error.issues[0]?.message || 'Please check the information you entered.',
        'VALIDATION_ERROR',
        result.error.flatten(),
      ),
    );
  }
  req[source] = result.data;
  return next();
};
