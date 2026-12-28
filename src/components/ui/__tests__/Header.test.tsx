import { fireEvent, render, screen } from "@testing-library/react";
import Header from "../Header";

jest.mock("next/navigation", () => ({ usePathname: () => "/" }));
jest.mock("@/contexts/ThemeContext", () => ({
	useTheme: () => ({ theme: "light", resolvedTheme: "light", setTheme: jest.fn(), toggleTheme: jest.fn() }),
}));

describe("Header", () => {
	it("links the product areas", () => {
		render(<Header />);
		const expected = [
			["Credit", "/credit"],
			["Money", "/financial-hub"],
			["Investing", "/invest"],
			["Student Loans", "/loans"],
			["AI tools", "/ai-tools"],
			["Features", "/features"],
			["Pricing", "/pricing"],
		];
		for (const [name, href] of expected) {
			expect(screen.getAllByRole("link", { name })[0]).toHaveAttribute("href", href);
		}
	});

	it("offers sign in and sign up by default", () => {
		const { container } = render(<Header />);
		expect(container.querySelector('a[href="/auth/login"]')).toBeInTheDocument();
		expect(container.querySelector('a[href="/auth/signup"]')).toBeInTheDocument();
	});

	it("offers neither when auth actions are hidden", () => {
		const { container } = render(<Header showAuth={false} />);
		expect(container.querySelector('a[href="/auth/login"]')).not.toBeInTheDocument();
		expect(container.querySelector('a[href="/auth/signup"]')).not.toBeInTheDocument();
	});

	it("closes the mobile menu on Escape but not on other keys", () => {
		render(<Header />);
		const menu = screen.getByRole("navigation", { name: "Menu", hidden: true });
		fireEvent.click(screen.getByRole("button", { name: /open menu/i }));
		expect(menu).toHaveClass("visible");
		fireEvent.keyDown(document, { key: "a" });
		expect(menu).toHaveClass("visible");
		fireEvent.keyDown(document, { key: "Escape" });
		expect(menu).toHaveClass("invisible");
	});
});
