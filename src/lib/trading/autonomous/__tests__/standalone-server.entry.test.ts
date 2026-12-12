/** @jest-environment node */
/**
 * The entry point itself (R-TRD-01): on start it polls through
 * pollAutonomousUsers, the one query that skips halted accounts, with its own
 * service-role client. The module runs main() on import, so the HTTP server,
 * signal handlers and interval are mocked and the module loads in isolation.
 */
const mockCreateClient = jest.fn();
const mockPoll = jest.fn();
const mockListen = jest.fn();
const mockCreateServer = jest.fn();
const mockCreateScheduler = jest.fn();

jest.mock("@supabase/supabase-js", () => ({ createClient: (...a: unknown[]) => mockCreateClient(...a) }));
jest.mock("node:http", () => ({ __esModule: true, default: { createServer: (...a: unknown[]) => mockCreateServer(...a) } }));
jest.mock("../poll-autonomous-users", () => ({ pollAutonomousUsers: (...a: unknown[]) => mockPoll(...a) }));
jest.mock("../autonomous-scheduler", () => ({
  AutonomousScheduler: jest.fn(),
  createAutonomousScheduler: (...a: unknown[]) => mockCreateScheduler(...a),
}));

const ENV_KEYS = ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"] as const;

async function loadEntryPoint(): Promise<void> {
  await jest.isolateModulesAsync(async () => {
    await import("../standalone-server");
  });
  // main() is not awaited by the module; let its promise chain settle.
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

describe("standalone-server entry point", () => {
  const saved: Record<string, string | undefined> = {};
  const client = { tag: "service-role-client" };

  beforeEach(() => {
    jest.useFakeTimers();
    for (const k of ENV_KEYS) saved[k] = process.env[k];
    process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role";
    mockCreateClient.mockReturnValue(client);
    mockListen.mockImplementation((_port: number, cb?: () => void) => cb?.());
    mockCreateServer.mockReturnValue({ listen: mockListen, close: jest.fn() });
    jest.spyOn(process, "on").mockImplementation(() => process);
    jest.spyOn(console, "log").mockImplementation(() => undefined);
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  it("polls through pollAutonomousUsers with its service-role client on start", async () => {
    mockPoll.mockResolvedValue(undefined);
    await loadEntryPoint();

    expect(mockPoll).toHaveBeenCalledTimes(1);
    const deps = mockPoll.mock.calls[0][0];
    expect(deps.supabase).toBe(client);
    expect(deps.schedulers).toBeInstanceOf(Map);
    deps.createScheduler("user-1");
    expect(mockCreateScheduler).toHaveBeenCalledWith("user-1");
  });

  it("logs a failed poll instead of crashing the service", async () => {
    mockPoll.mockRejectedValue(new Error("db down"));
    await loadEntryPoint();

    expect(console.error).toHaveBeenCalledWith("[poll] Unexpected error:", expect.any(Error));
  });
});
