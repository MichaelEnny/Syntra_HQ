/**
 * Returns a variable's value, or throws an error that names it. The value never
 * appears in the error.
 *
 * Callers pass `process.env.NAME` written out in full, not looked up by name, so
 * Next.js can still inline `NEXT_PUBLIC_*` values.
 */
export function requireEnv(name: string, value: string | undefined): string {
  if (!value) throw new Error(`Missing environment variable ${name}.`);
  return value;
}
