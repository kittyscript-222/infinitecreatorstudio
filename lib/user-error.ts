// Only construct this with text written for the user. Do not wrap provider errors.
export class UserError extends Error {}
export function feedback(error: unknown, fallback: string) {
  return error instanceof UserError ? error.message : fallback;
}
