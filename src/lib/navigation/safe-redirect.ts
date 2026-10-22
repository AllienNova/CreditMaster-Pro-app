/**
 * Validate a post-login `?redirect=` / `?next=` target.
 *
 * Only same-origin, absolute paths are allowed: "/dashboard" is fine;
 * "https://evil.example", "//evil.example" (protocol-relative) and
 * "/\\evil.example" (browsers normalise the backslash to a slash) are not.
 * Anything else falls back to the default destination.
 *
 * The value is checked in both its given and its decoded form (so an encoded
 * "%2F%2Fevil" cannot slip through), but returned as given: searchParams.get()
 * has already decoded it once, and decoding again would change its meaning
 * ("/search?q=a%26b" would become "/search?q=a&b").
 */
export function safeRedirectPath(
  raw: string | null | undefined,
  fallback = "/dashboard",
): string {
  if (!raw) return fallback;
  const value = raw.trim();
  let decoded: string;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    decoded = value;
  }
  for (const v of [value, decoded]) {
    if (!v.startsWith("/")) return fallback;
    if (v.startsWith("//") || v.startsWith("/\\")) return fallback;
    if (/[\u0000-\u001f]/.test(v)) return fallback;
  }
  return value;
}
