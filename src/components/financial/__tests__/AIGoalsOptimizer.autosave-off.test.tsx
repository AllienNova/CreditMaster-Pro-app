import { render, screen } from "@testing-library/react";
import AIGoalsOptimizer from "../AIGoalsOptimizer";

const mockUser = { id: "user-1" };
const mockToast = { error: jest.fn(), success: jest.fn() };
jest.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock("@/components/ui/Toast", () => ({ useToast: () => mockToast }));

describe("AIGoalsOptimizer with auto-save off", () => {
	const originalFetch = global.fetch;

	beforeEach(() => {
		global.fetch = jest.fn(async () => ({
			ok: true,
			json: async () => ({
				data: {
					autoSaveEnabled: false,
					autoSaveRules: [],
					totalAutoSavings: 0,
					optimizations: [],
					behindSchedule: [],
				},
			}),
		})) as unknown as typeof fetch;
	});

	afterEach(() => {
		global.fetch = originalFetch;
	});

	it("says it is not enabled", async () => {
		render(<AIGoalsOptimizer />);
		expect(await screen.findByText("None set")).toBeInTheDocument();
		expect(screen.queryByRole("region", { name: "Your auto-save rules" })).not.toBeInTheDocument();
	});
});
