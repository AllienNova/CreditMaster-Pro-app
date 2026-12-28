import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { GamifiedDashboard } from "../GamifiedDashboard";

const PROGRESS = {
	xp: { current: 200, totalEarned: 1500, toNextLevel: 500 },
	level: { current: 4, title: "Budget Builder", progress: 40 },
	streak: { days: 3, multiplier: 1, longestStreak: 9 },
};
const badge = (id: string, name: string) => ({
	id,
	name,
	icon: "",
	rarity: "common",
	xpReward: 5,
});
const BADGES = {
	earned: [{ badge: badge("b1", "First budget"), earnedAt: "2026-03-04T12:00:00Z" }],
	inProgress: [{ badge: badge("b2", "Ten day streak"), progressPercent: 35 }],
};
const quest = (id: string, name: string) => ({
	id,
	name,
	description: "Do it",
	xpReward: 15,
});
const QUESTS = {
	today: [
		{ quest: quest("q1", "Review a transaction"), isCompleted: false },
		{ quest: quest("q2", "Open a goal"), isCompleted: true },
	],
};

type Reply = { ok: boolean; body?: unknown };

describe("GamifiedDashboard", () => {
	const originalFetch = global.fetch;
	const calls: string[] = [];

	afterEach(() => {
		global.fetch = originalFetch;
		calls.length = 0;
	});

	const serve = (replies: Record<string, Reply | "offline">) => {
		const all: Record<string, Reply | "offline"> = {
			"GET progress": { ok: true, body: PROGRESS },
			"GET badges": { ok: true, body: BADGES },
			"GET quests": { ok: true, body: QUESTS },
			...replies,
		};
		global.fetch = jest.fn(async (url: unknown, init?: RequestInit) => {
			const key = `${init?.method ?? "GET"} ${String(url).split("/").pop()}`;
			calls.push(`${key} ${init?.body ?? ""}`.trim());
			const reply = all[key];
			if (!reply || reply === "offline") throw new Error("offline");
			return { ok: reply.ok, json: async () => reply.body };
		}) as unknown as typeof fetch;
		render(<GamifiedDashboard />);
	};

	it("shows the level title and XP once progress loads", async () => {
		serve({});
		expect(
			await screen.findByRole("heading", { name: "Level 4: Budget Builder" }),
		).toBeInTheDocument();
		expect(screen.getByText("1,500")).toBeInTheDocument();
		expect(screen.getByText("1 of 2 done")).toBeInTheDocument();
	});

	it("shows the stored badge progress and no other percentage", async () => {
		serve({});
		await screen.findByText("Ten day streak");
		expect(screen.getAllByText(/\d+%/).map((el) => el.textContent)).toEqual(["35%"]);
		expect(
			screen.getByText(new Date("2026-03-04T12:00:00Z").toLocaleDateString()),
		).toBeInTheDocument();
		expect(screen.queryByText("Savings Goal")).not.toBeInTheDocument();
	});

	it("reports each failed read, and never shows zeros in its place", async () => {
		serve({
			"GET progress": { ok: false },
			"GET badges": { ok: false },
			"GET quests": "offline",
		});
		expect(await screen.findAllByRole("alert")).toHaveLength(3);
		expect(screen.queryByText("0")).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: /check in/i }),
		).not.toBeInTheDocument();
	});

	it("says the badge count is unknown when only badges fail, then retries", async () => {
		serve({ "GET badges": { ok: false } });
		expect(await screen.findByText("Unknown")).toBeInTheDocument();
		const before = calls.length;
		fireEvent.click(
			screen.getByRole("button", { name: "Try loading your badges again" }),
		);
		await waitFor(() => expect(calls.length).toBe(before + 3));
	});

	it("shows empty states when there are no quests or badges", async () => {
		serve({
			"GET quests": { ok: true, body: {} },
			"GET badges": { ok: true, body: {} },
		});
		expect(
			await screen.findByText("There are no quests today."),
		).toBeInTheDocument();
		expect(screen.getByText(/not earned a badge yet/)).toBeInTheDocument();
	});

	it("names each quest button and completes the one that is pressed", async () => {
		serve({ "POST quests": { ok: true, body: { xpEarned: 15 } } });
		expect(
			await screen.findByRole("button", { name: "Open a goal: done" }),
		).toBeDisabled();
		fireEvent.click(
			screen.getByRole("button", { name: "Mark done: Review a transaction" }),
		);
		expect(await screen.findByText(/You earned 15 XP/)).toBeInTheDocument();
		expect(calls).toContain('POST quests {"questId":"q1"}');
	});

	it("checks in, and says so when a level is reached", async () => {
		serve({
			"POST progress": {
				ok: true,
				body: { levelUp: true, newLevel: 5, newTitle: "Planner" },
			},
		});
		fireEvent.click(
			await screen.findByRole("button", { name: "Check in for today" }),
		);
		expect(
			await screen.findByText("You reached level 5: Planner."),
		).toBeInTheDocument();
	});

	it("reports the XP of a check-in, and a check-in that failed", async () => {
		serve({ "POST progress": { ok: true, body: { xpEarned: 10 } } });
		fireEvent.click(
			await screen.findByRole("button", { name: "Check in for today" }),
		);
		expect(
			await screen.findByText("Checked in. You earned 10 XP."),
		).toBeInTheDocument();
	});

	it("does not claim XP when the check-in is refused", async () => {
		serve({ "POST progress": { ok: false, body: { error: "no" } } });
		fireEvent.click(
			await screen.findByRole("button", { name: "Check in for today" }),
		);
		const alert = await screen.findByRole("alert");
		expect(within(alert).getByText(/did not go through/)).toBeInTheDocument();
	});
});
