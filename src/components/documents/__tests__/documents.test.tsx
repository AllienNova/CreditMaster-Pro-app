/**
 * The library sorted JSON dates with Date methods and crashed on two or more
 * documents, showed nothing when its totals failed, handed out seven-day links
 * from Download, and offered a Share link to a page that does not exist.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import { rest } from "msw";
import { server } from "@/__tests__/mocks/server";
import DocumentLibrary from "../DocumentLibrary";
import DocumentStats from "../DocumentStats";
import DocumentUpload from "../DocumentUpload";
import DocumentViewer from "../DocumentViewer";
import { openDocument } from "../open-document";

const mockAuth: { user: { id: string } | null; loading: boolean } = {
  user: { id: "u-1" },
  loading: false,
};
jest.mock("@/hooks/useAuth", () => ({ useAuth: () => mockAuth }));
const mockPush = jest.fn();
const mockRouter = { push: (path: string) => mockPush(path) };
jest.mock("next/navigation", () => ({ useRouter: () => mockRouter }));

const API = "http://localhost/api/documents";
const CACHED = "https://files.example/seven-day";
const FRESH = "https://files.example/five-minute";

function doc(id: string, name: string, uploadedAt: string, size = 2048) {
  return {
    id,
    userId: "u-1",
    name,
    originalName: name,
    type: "evidence",
    mimeType: "text/plain",
    size,
    s3Key: id,
    url: CACHED,
    uploadedAt,
    tags: [],
  };
}
const OLD = doc("d-1", "alpha.txt", "2026-01-01T00:00:00Z", 9000);
const NEW = doc("d-2", "beta.txt", "2026-05-01T00:00:00Z");

function serveList(documents: object[] = [OLD, NEW]) {
  server.use(rest.get(API, (_req, res, ctx) => res(ctx.json({ documents }))));
}
function serveLink(status = 200, body: object = { url: FRESH }) {
  server.use(
    rest.get(`${API}/:id/download`, (_req, res, ctx) =>
      res(ctx.status(status), ctx.json(body)),
    ),
  );
}
function fakeTab() {
  const tab = { opener: {} as unknown, location: { href: "" }, close: jest.fn() };
  jest.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
  return tab;
}
const names = () =>
  screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);

beforeEach(() => {
  mockAuth.user = { id: "u-1" };
  mockAuth.loading = false;
});
afterEach(() => jest.restoreAllMocks());

describe("openDocument", () => {
  it("opens the five-minute link, never the cached one", async () => {
    serveLink();
    const tab = fakeTab();
    await expect(openDocument("d-1")).resolves.toBe(true);
    expect(window.open).toHaveBeenCalledWith("", "_blank");
    expect(tab.location.href).toBe(FRESH);
    expect(tab.opener).toBeNull();
  });

  it.each([
    ["the route refuses", 500, {}],
    ["the answer has no link", 200, {}],
  ])("closes the tab when %s", async (_label, status, body) => {
    serveLink(status, body);
    const tab = fakeTab();
    await expect(openDocument("d-1")).resolves.toBe(false);
    expect(tab.close).toHaveBeenCalled();
  });

  it("reports a blocked pop-up", async () => {
    jest.spyOn(window, "open").mockReturnValue(null);
    await expect(openDocument("d-1")).resolves.toBe(false);
  });
});

describe("DocumentLibrary", () => {
  it("sorts by date, name and size", async () => {
    serveList();
    render(<DocumentLibrary />);
    await screen.findByText("beta.txt");
    expect(names()).toEqual(["beta.txt", "alpha.txt"]);

    const sort = screen.getByRole("combobox", { name: "Sort documents" });
    await userEvent.selectOptions(sort, "name");
    expect(names()).toEqual(["alpha.txt", "beta.txt"]);
    await userEvent.selectOptions(sort, "date");
    await userEvent.selectOptions(sort, "size");
    expect(names()).toEqual(["alpha.txt", "beta.txt"]);
  });

  it("offers View, Download and Delete by name in both layouts, and no Share", async () => {
    serveList([OLD]);
    render(<DocumentLibrary />);
    await screen.findByText("alpha.txt");
    for (const layout of ["Grid view", "List view"]) {
      await userEvent.click(screen.getByRole("button", { name: layout }));
      for (const name of ["View", "Download", "Delete"])
        expect(screen.getByRole("button", { name })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Share" })).toBeNull();
    }
  });

  it("says when a document cannot be opened", async () => {
    serveList([OLD]);
    serveLink(500);
    fakeTab();
    render(<DocumentLibrary />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Download" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not open that document.",
    );
  });

  it("keeps the document when the delete fails, and drops it when it works", async () => {
    jest.spyOn(window, "confirm").mockReturnValue(true);
    serveList([OLD]);
    server.use(rest.delete(API, (_req, res, ctx) => res(ctx.status(500))));
    render(<DocumentLibrary />);
    const remove = await screen.findByRole("button", { name: "Delete" });
    await userEvent.click(remove);
    expect(await screen.findByRole("alert")).toHaveTextContent("still here");

    server.use(rest.delete(API, (_req, res, ctx) => res(ctx.json({}))));
    await userEvent.click(remove);
    expect(
      await screen.findByRole("heading", { level: 2, name: "No documents yet" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("retries a failed load", async () => {
    server.use(rest.get(API, (_req, res, ctx) => res(ctx.status(500))));
    render(<DocumentLibrary />);
    expect(
      await screen.findByRole("heading", {
        level: 2,
        name: "We could not load your documents",
      }),
    ).toBeInTheDocument();
    serveList([OLD]);
    await userEvent.click(screen.getByRole("button", { name: "Try Again" }));
    expect(await screen.findByText("alpha.txt")).toBeInTheDocument();
  });

  it("stops loading when nobody is signed in", async () => {
    mockAuth.user = null;
    render(<DocumentLibrary />);
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  });
});

describe("DocumentStats", () => {
  it("shows the totals the route returns", async () => {
    server.use(
      rest.get(API, (_req, res, ctx) =>
        res(ctx.json({ stats: { total: 7, byType: {}, totalSize: 0 } })),
      ),
    );
    render(<DocumentStats />);
    expect(await screen.findByText("7")).toBeInTheDocument();
  });

  it("says when the totals fail", async () => {
    server.use(rest.get(API, (_req, res, ctx) => res(ctx.status(500))));
    render(<DocumentStats />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not load your document totals.",
    );
  });

  it("shows nothing when nobody is signed in", async () => {
    mockAuth.user = null;
    const { container } = render(<DocumentStats />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});

describe("DocumentUpload", () => {
  const file = new File(["x"], "bill.pdf", { type: "application/pdf" });

  async function toReview(onSuccess = jest.fn(), onClose = jest.fn()) {
    render(<DocumentUpload onSuccess={onSuccess} onClose={onClose} />);
    await userEvent.click(screen.getByRole("button", { name: /^Evidence/ }));
    await userEvent.type(screen.getByLabelText("Tags (optional)"), "water");
    await userEvent.type(
      screen.getByLabelText("Description (optional)"),
      "June",
    );
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.change(screen.getByLabelText("Choose a file"), {
      target: { files: [file] },
    });
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
  }

  it("is a named dialog that takes focus and closes on Escape", async () => {
    const onClose = jest.fn();
    render(<DocumentUpload onSuccess={jest.fn()} onClose={onClose} />);
    expect(
      screen.getByRole("dialog", { name: "Upload Document" }),
    ).toHaveFocus();
    await userEvent.keyboard("a{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("marks the chosen type and refuses to go on without a file", async () => {
    render(<DocumentUpload onSuccess={jest.fn()} onClose={jest.fn()} />);
    expect(
      screen.getByRole("button", { name: /^Credit Report/ }),
    ).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("alert")).toHaveTextContent("select a file");
  });

  it("accepts a dropped file, refuses a large one and can remove it", async () => {
    render(<DocumentUpload onSuccess={jest.fn()} onClose={jest.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    const zone = screen.getByText("Drag and drop your file here, or");
    const big = new File(["x"], "big.pdf");
    Object.defineProperty(big, "size", { value: 11 * 1024 * 1024 });
    fireEvent.drop(zone, { dataTransfer: { files: [big] } });
    expect(screen.getByRole("alert")).toHaveTextContent("10MB");
    fireEvent.drop(zone, { dataTransfer: { files: [file] } });
    expect(screen.getByText("bill.pdf")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(screen.queryByText("bill.pdf")).toBeNull();
    const picker = jest.spyOn(HTMLInputElement.prototype, "click");
    await userEvent.click(
      screen.getByRole("button", { name: "browse to upload" }),
    );
    expect(picker).toHaveBeenCalled();
  });

  it("keeps what was entered when the upload fails, then uploads", async () => {
    const onSuccess = jest.fn();
    server.use(
      rest.post(`${API}/upload`, (_req, res, ctx) => res(ctx.status(500))),
    );
    await toReview(onSuccess);
    await userEvent.click(screen.getByRole("button", { name: "Upload" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Nothing was saved",
    );
    expect(screen.getByText("June")).toBeInTheDocument();

    server.use(
      rest.post(`${API}/upload`, (_req, res, ctx) =>
        res(ctx.json({ document: OLD })),
      ),
    );
    await userEvent.click(screen.getByRole("button", { name: "Upload" }));
    await waitFor(() =>
      expect(onSuccess).toHaveBeenCalledWith(
        expect.objectContaining({ id: "d-1" }),
      ),
    );
  });

  it("waits for sign-in to be known", () => {
    mockAuth.loading = true;
    render(<DocumentUpload onSuccess={jest.fn()} onClose={jest.fn()} />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Checking your sign-in",
    );
  });
});

describe("DocumentViewer actions", () => {
  function serveOne() {
    server.use(
      rest.get(API, (_req, res, ctx) => res(ctx.json({ document: OLD }))),
    );
    serveLink();
  }

  it("downloads with the short link and says when it cannot", async () => {
    serveOne();
    const tab = fakeTab();
    render(<DocumentViewer documentId="d-1" />);
    const button = await screen.findByRole("button", { name: "Download" });
    await userEvent.click(button);
    await waitFor(() => expect(tab.location.href).toBe(FRESH));

    serveLink(500);
    await userEvent.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not open this document.",
    );
    expect(screen.queryByRole("button", { name: "Share" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Print" })).toBeNull();
  });

  it("adds tags, keeping the text when it fails", async () => {
    serveOne();
    server.use(rest.patch(API, (_req, res, ctx) => res(ctx.status(500))));
    render(<DocumentViewer documentId="d-1" />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Add tags" }),
    );
    const input = screen.getByLabelText("Tags (comma-separated)");
    await userEvent.type(input, "home, 2026");
    await userEvent.click(screen.getByRole("button", { name: "Add Tags" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We could not add those tags.",
    );
    expect(input).toHaveValue("home, 2026");

    server.use(
      rest.patch(API, (_req, res, ctx) =>
        res(ctx.json({ document: { ...OLD, tags: ["home", "2026"] } })),
      ),
    );
    await userEvent.click(screen.getByRole("button", { name: "Add Tags" }));
    expect(await screen.findByText("home")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("stays on the page when the delete fails", async () => {
    jest.spyOn(window, "confirm").mockReturnValue(true);
    serveOne();
    server.use(rest.delete(API, (_req, res, ctx) => res(ctx.status(500))));
    render(<DocumentViewer documentId="d-1" />);
    await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("still here");
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("has a level-one heading when the document cannot be read", async () => {
    server.use(rest.get(API, (_req, res, ctx) => res(ctx.status(404))));
    render(<DocumentViewer documentId="d-1" />);
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: "We could not open this document",
      }),
    ).toBeInTheDocument();
  });

  it("closes the tag dialog without saving, and stops when signed out", async () => {
    serveOne();
    const { unmount } = render(<DocumentViewer documentId="d-1" />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Add tags" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    unmount();

    mockAuth.user = null;
    render(<DocumentViewer documentId="d-1" />);
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  });
});

describe("while sign-in is unknown", () => {
  it("keeps each document screen loading", () => {
    mockAuth.user = null;
    mockAuth.loading = true;
    render(
      <>
        <DocumentLibrary />
        <DocumentStats />
        <DocumentViewer documentId="d-1" />
      </>,
    );
    expect(screen.getAllByRole("status")).toHaveLength(3);
  });
});
