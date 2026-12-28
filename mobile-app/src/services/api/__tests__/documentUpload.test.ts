/**
 * documentApi.upload sends the file to the API the client uses, under the
 * field names POST /documents/upload reads, and never reports a file that was
 * not sent as sent.
 */

const mockGetIsOnline = jest.fn();
const mockGetSession = jest.fn();

jest.mock("../client", () => ({
  api: {},
  API_BASE_URL: "https://example.test/api",
}));
jest.mock("../../offline-sync", () => ({
  offlineSyncService: { getIsOnline: () => mockGetIsOnline() },
}));
jest.mock("../../supabase", () => ({
  supabase: { auth: { getSession: () => mockGetSession() } },
}));

import { documentApi } from "../user";

const file = { uri: "file:///a.pdf", name: "a.pdf", type: "application/pdf" };
const originalFetch = global.fetch;
const mockFetch = jest.fn();
let append: jest.SpyInstance;

beforeEach(() => {
  mockGetIsOnline.mockReturnValue(true);
  mockGetSession.mockResolvedValue({
    data: { session: { access_token: "token" } },
  });
  global.fetch = mockFetch as unknown as typeof fetch;
  append = jest
    .spyOn(FormData.prototype, "append")
    .mockImplementation(() => undefined);
});

afterEach(() => {
  global.fetch = originalFetch;
});

const answer = (status: number, body: unknown) => ({
  ok: status < 400,
  status,
  json: async () => body,
});

it("posts to the client's base URL with the type the route accepts", async () => {
  mockFetch.mockResolvedValue(answer(200, { document: { id: "d1" } }));
  const res = await documentApi.upload(file, "other");
  expect(mockFetch.mock.calls[0][0]).toBe(
    "https://example.test/api/documents/upload",
  );
  expect(append).toHaveBeenCalledWith("documentType", "supporting_doc");
  expect(res).toEqual({ success: true, data: { id: "d1" } });
});

it("reports the route's own refusal", async () => {
  mockFetch.mockResolvedValue(
    answer(400, { error: "File size exceeds 10MB limit" }),
  );
  const res = await documentApi.upload(file, "identity");
  expect(res.success).toBe(false);
  expect(res.error?.message).toBe("File size exceeds 10MB limit");
});

it("treats an answer without a document as a failure", async () => {
  mockFetch.mockResolvedValue(answer(200, {}));
  expect((await documentApi.upload(file, "other")).success).toBe(false);
});

it("reports a lost connection as a failure", async () => {
  mockFetch.mockRejectedValue(new Error("offline"));
  const res = await documentApi.upload(file, "other");
  expect(res.error?.code).toBe("NETWORK_ERROR");
});

it("does not promise a later upload when offline", async () => {
  mockGetIsOnline.mockReturnValue(false);
  const res = await documentApi.upload(file, "other");
  expect(res.success).toBe(false);
  expect(res.error?.message).toMatch(/upload the file again/);
  expect(mockFetch).not.toHaveBeenCalled();
});
