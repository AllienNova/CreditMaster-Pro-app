import { render, screen } from "@testing-library/react";
import SubscriptionManagement from "../page";
import { COMING_SOON_PLANS } from "@/lib/pricing";

const mockUser = { id: "user-1" };
const mockRouter = { push: jest.fn() };

jest.mock("next/navigation", () => ({ useRouter: () => mockRouter }));
jest.mock("@/hooks/useAuth", () => ({
	useAuth: () => ({ user: mockUser, loading: false }),
}));

const plan = (id: string, name: string) => ({ id, name, price: 30, interval: "month", features: ["A"] });

describe("SubscriptionManagement plan availability", () => {
	const originalFetch = global.fetch;

	beforeEach(() => {
		global.fetch = jest.fn(async () => ({
			ok: true,
			json: async () => ({
				plans: [plan("free", "Free"), plan("pro", "Pro"), plan("family", "Family")],
				subscription: { planId: "free", status: "active", cancelAtPeriodEnd: false },
			}),
		})) as unknown as typeof fetch;
	});

	afterEach(() => {
		global.fetch = originalFetch;
		COMING_SOON_PLANS.clear();
		window.history.replaceState({}, "", "/");
	});

	const renderAt = async (query: string) => {
		window.history.replaceState({}, "", `/billing/subscription${query}`);
		render(<SubscriptionManagement />);
		await screen.findByRole("heading", { name: "Manage subscription" });
	};

	it("prompts to finish the plan chosen on pricing", async () => {
		await renderAt("?plan=pro");
		expect(screen.getByText(/You picked/)).toHaveTextContent("Pro");
		expect(screen.getByRole("button", { name: "Current plan" })).toBeDisabled();
		expect(screen.getAllByRole("button", { name: "Switch to this plan" })).toHaveLength(2);
	});

	it("neither prompts for nor sells a plan that is coming soon", async () => {
		COMING_SOON_PLANS.add("pro");
		await renderAt("?plan=pro");
		expect(screen.queryByText(/You picked/)).not.toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Coming soon" })).toBeDisabled();
		expect(screen.getAllByRole("button", { name: "Switch to this plan" })).toHaveLength(1);
	});
});
