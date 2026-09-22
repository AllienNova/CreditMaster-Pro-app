/**
 * `s3FrameSrc` — the origin allowed to be iframed for document previews.
 *
 * `/documents/[id]` previews a PDF in an iframe pointed at a presigned S3 URL,
 * and `frame-src 'self' https://js.stripe.com https://cdn.plaid.com` blocked it
 * outright: the preview pane was empty for every PDF, with only a CSP violation
 * in the console to say why.
 *
 * The value goes straight into a security header, so the input assertions here
 * are load-bearing: a bucket name carrying a space would let a caller append an
 * arbitrary origin to `frame-src`.
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { s3FrameSrc } = require("../s3-frame-src");

describe("s3FrameSrc", () => {
  it("builds the virtual-hosted origin the presigner actually signs", () => {
    expect(s3FrameSrc("fynvita-documents", "us-east-1")).toBe(
      "https://fynvita-documents.s3.us-east-1.amazonaws.com",
    );
  });

  it("is an origin only — no path, so it cannot widen to a sibling bucket", () => {
    const value = s3FrameSrc("fynvita-documents", "eu-west-2");

    expect(value.endsWith(".amazonaws.com")).toBe(true);
    expect(value).not.toContain("*");
    expect(new URL(value).pathname).toBe("/");
  });

  it("returns nothing when the bucket is unconfigured", () => {
    // A build without AWS credentials must emit the previous policy unchanged,
    // not a malformed directive.
    expect(s3FrameSrc(undefined, "us-east-1")).toBe("");
    expect(s3FrameSrc("", "us-east-1")).toBe("");
  });

  it("returns nothing when the region is unconfigured", () => {
    expect(s3FrameSrc("fynvita-documents", undefined)).toBe("");
    expect(s3FrameSrc("fynvita-documents", "")).toBe("");
  });

  it("refuses a bucket name that could inject a second origin", () => {
    for (const hostile of [
      "evil.com https://attacker.example",
      "bucket;frame-src *",
      "bucket\nframe-src *",
      "bucket/../other",
      "UPPERCASE",
      "has space",
      "a", // too short to be a valid DNS label pair
    ]) {
      expect(s3FrameSrc(hostile, "us-east-1")).toBe("");
    }
  });

  it("refuses a region that could inject a second origin", () => {
    for (const hostile of [
      "us-east-1 https://attacker.example",
      "us-east-1;x",
      "us_east_1",
    ]) {
      expect(s3FrameSrc("fynvita-documents", hostile)).toBe("");
    }
  });

  it("accepts a dotted bucket name, which S3 permits", () => {
    expect(s3FrameSrc("docs.fynvita.com", "us-east-1")).toBe(
      "https://docs.fynvita.com.s3.us-east-1.amazonaws.com",
    );
  });

  it("reads the environment when called with no arguments", () => {
    const before = {
      bucket: process.env.AWS_S3_BUCKET,
      region: process.env.AWS_REGION,
    };
    process.env.AWS_S3_BUCKET = "env-bucket";
    process.env.AWS_REGION = "ap-south-1";
    try {
      expect(s3FrameSrc()).toBe("https://env-bucket.s3.ap-south-1.amazonaws.com");
    } finally {
      process.env.AWS_S3_BUCKET = before.bucket;
      process.env.AWS_REGION = before.region;
    }
  });
});
