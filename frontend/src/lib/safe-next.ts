export const DEFAULT_PATH = "/dashboard";

const BASE = "http://internal.invalid";
/** Destinations that make no sense right after signing in. */
const EXCLUDED = /^\/(login|init|api)(\/|$)/;
const UNSAFE_CHARACTERS = /[\\\u0000-\u001f\u007f]/;

/**
 * Returns a same-origin path to visit after login. Anything that is not
 * provably a local path falls back to the default destination.
 */
export function safeNextPath(value: unknown): string {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    UNSAFE_CHARACTERS.test(value)
  ) {
    return DEFAULT_PATH;
  }

  let url: URL;
  try {
    url = new URL(value, BASE);
  } catch {
    return DEFAULT_PATH;
  }
  // Dot segments can normalize into a protocol-relative path ("/.//host").
  if (
    url.origin !== BASE ||
    url.pathname.startsWith("//") ||
    EXCLUDED.test(url.pathname)
  ) {
    return DEFAULT_PATH;
  }
  return `${url.pathname}${url.search}${url.hash}`;
}
