/**
 * Document viewer — preview-URL coverage.
 *
 * Two defects met in the preview pane:
 *
 *   - the iframe pointed at a cross-origin S3 URL, and `frame-src 'self'
 *     https://js.stripe.com https://cdn.plaid.com` blocked it outright. Every
 *     PDF preview was an empty box with a CSP violation in the console.
 *   - the URL it used was `document.url`, the SEVEN-DAY presigned link cached
 *     in `s3_url`. That put a week-long bearer credential to someone's tax
 *     return into the page source, the history and any referrer.
 *
 * The preview now asks `/api/documents/[id]/download` for a five-minute link,
 * which the route already minted and nothing was using.
 *
 * ON MOCKING: MSW handler override, not `global.fetch`.
 */

import { render, screen, cleanup, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { rest } from "msw";

import { server } from "@/__tests__/mocks/server";
import DocumentViewer from "../DocumentViewer";

jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "u-1" }, loading: false }),
}));

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), refresh: jest.fn() }),
}));

const DOC_ID = "11111111-1111-4111-8111-111111111111";
const DOCS = "http://localhost/api/documents";
const DOWNLOAD = `http://localhost/api/documents/${DOC_ID}/download`;

/** The seven-day link cached on the row. Must never reach the DOM. */
const CACHED_URL = "https://bucket.s3.us-east-1.amazonaws.com/k/1?X-Amz-Expires=604800";
const FRESH_URL = "https://bucket.s3.us-east-1.amazonaws.com/k/1?X-Amz-Expires=300";

function doc(over: Record<string, unknown> = {}) {
  return {
    id: DOC_ID,
    userId: "u-1",
    name: "return.pdf",
    originalName: "return.pdf",
    type: "supporting_doc",
    mimeType: "application/pdf",
    size: 2048,
    s3Key: "k/1",
    url: CACHED_URL,
    uploadedAt: "2026-09-01T00:00:00.000Z",
    tags: [],
    metadata: {},
    ...over,
  };
}

function serve({
  document = doc(),
  downloadStatus = 200,
  downloadBody = { url: FRESH_URL, expiresAt: "2026-09-01T00:05:00.000Z", fileName: "return.pdf" },
}: Record<string, unknown> = {}) {
  server.use(
    rest.get(DOCS, (_req, res, ctx) => res(ctx.json({ document }))),
    rest.get(DOWNLOAD, (_req, res, ctx) =>
      res(ctx.status(downloadStatus as number), ctx.json(downloadBody as object)),
    ),
  );
}

afterEach(cleanup);

describe("DocumentViewer preview", () => {
  it("previews a PDF with the freshly minted link", async () => {
    serve();

    render(<DocumentViewer documentId={DOC_ID} />);

    const frame = await waitFor(() => {
      const el = screen.getByTitle("return.pdf");
      expect(el).toHaveAttribute("src", FRESH_URL);
      return el;
    });

    expect(frame.tagName.toLowerCase()).toBe("iframe");
  });

  it("never puts the seven-day cached link in the DOM", async () => {
    serve();

    const { container } = render(<DocumentViewer documentId={DOC_ID} />);

    await screen.findByTitle("return.pdf");
    expect(container.innerHTML).not.toContain("604800");
    expect(container.innerHTML).not.toContain(CACHED_URL);
  });

  it("previews an image with the freshly minted link too", async () => {
    serve({ document: doc({ mimeType: "image/png", originalName: "scan.png" }) });

    render(<DocumentViewer documentId={DOC_ID} />);

    const image = await screen.findByAltText("scan.png");

    expect(image).toHaveAttribute("src", FRESH_URL);
  });

  it("shows the fallback rather than a broken frame when the link cannot be minted", async () => {
    // The metadata already rendered; only the preview pane is affected.
    serve({ downloadStatus: 404, downloadBody: { error: "Document not found" } });

    render(<DocumentViewer documentId={DOC_ID} />);

    await waitFor(() =>
      expect(screen.queryByTitle("return.pdf")).not.toBeInTheDocument(),
    );
  });

  it("reports a document that could not be loaded at all", async () => {
    server.use(
      rest.get(DOCS, (_req, res, ctx) =>
        res(ctx.status(404), ctx.json({ error: "Document not found" })),
      ),
    );

    render(<DocumentViewer documentId={DOC_ID} />);

    expect(await screen.findByText(/document not found/i)).toBeInTheDocument();
  });
});
