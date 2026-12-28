/** Freeze status and identity-theft reads: exact paths, and no queued writes. */

const mockApi = { get: jest.fn(), put: jest.fn() };
jest.mock("../client", () => ({
  api: {
    get: (...args: unknown[]) => mockApi.get(...args),
    put: (...args: unknown[]) => mockApi.put(...args),
  },
}));

import { creditFreezeApi, identityTheftApi } from "../creditBuilder";

beforeEach(() => jest.clearAllMocks());

it("reads the recorded freeze status", async () => {
  await creditFreezeApi.getStatus();
  expect(mockApi.get).toHaveBeenCalledWith("/credit-builder/freeze-status");
});

it("records a freeze the person made, without queueing it offline", async () => {
  const record = { bureau: "equifax", status: "frozen" } as const;
  await creditFreezeApi.record(record);
  expect(mockApi.put).toHaveBeenCalledWith(
    "/credit-builder/freeze-status",
    record,
    { offlineSupport: false },
  );
});

it("reads the reported fraud accounts", async () => {
  await identityTheftApi.getReportedAccounts();
  expect(mockApi.get).toHaveBeenCalledWith(
    "/credit-builder/identity-theft/accounts",
  );
});
