/**
 * The exact S3 origin documents are served from, for `frame-src`.
 *
 * WHY THIS EXISTS. `/documents/[id]` previews a PDF in an iframe pointed at a
 * presigned S3 URL, and `frame-src 'self' https://js.stripe.com
 * https://cdn.plaid.com` blocked it outright — the preview pane was empty for
 * every PDF, with only a CSP violation in the console to say why.
 *
 * Derived from the configured bucket rather than wildcarded, following the
 * same reasoning as `supabaseConnectSrc`: the app can only ever read from the
 * bucket it is configured with, so allowing exactly that host is the tightest
 * policy that still works. `https://*.amazonaws.com` would admit every bucket
 * on AWS, including an attacker's.
 *
 * Returns "" when the bucket is unconfigured, so a build without AWS
 * credentials emits the previous policy unchanged rather than a malformed one.
 *
 * CommonJS on purpose: `next.config.js` cannot import TypeScript, and keeping
 * one definition beats the copy-paste drift that the two CSP blocks already
 * suffer from.
 */

/** Virtual-hosted-style, which is what `@aws-sdk/s3-request-presigner` signs. */
function s3FrameSrc(
  bucket = process.env.AWS_S3_BUCKET,
  region = process.env.AWS_REGION,
) {
  if (!bucket || !region) return "";

  // A bucket name that is not a valid DNS label cannot appear in a
  // virtual-hosted URL anyway, and anything else here would be injected
  // straight into a security header.
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket)) return "";
  if (!/^[a-z0-9-]{1,32}$/.test(region)) return "";

  return `https://${bucket}.s3.${region}.amazonaws.com`;
}

module.exports = { s3FrameSrc };
