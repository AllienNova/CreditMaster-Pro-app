/**
 * The contact form must not claim to have sent anything: it hands a filled-in
 * message to the visitor's own email app.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import FynvitaContactPage from "../page";

type Navigator = { _locationObjectNavigate: (url: { scheme: string; path: unknown; query: string }) => void };

/** jsdom's `window.location` cannot be redefined, so watch its navigation step. */
function watchNavigation(): jest.SpyInstance {
	const implSymbol = Object.getOwnPropertySymbols(window.location).find((s) => String(s) === "Symbol(impl)")!;
	const impl = (window.location as unknown as Record<symbol, object>)[implSymbol];
	return jest
		.spyOn(Object.getPrototypeOf(impl) as Navigator, "_locationObjectNavigate")
		.mockImplementation(() => undefined);
}

describe("contact page", () => {
	it("lists only the support email, not a chat or phone line", () => {
		render(<FynvitaContactPage />);
		expect(screen.getByRole("link", { name: "support@fynvita.com" })).toHaveAttribute(
			"href",
			"mailto:support@fynvita.com",
		);
		expect(screen.queryByText(/Phone Support|Chat/)).not.toBeInTheDocument();
	});

	it("opens a prefilled email and says nothing has been sent yet", () => {
		const navigate = watchNavigation();
		const { container } = render(<FynvitaContactPage />);
		const [name, email] = Array.from(container.querySelectorAll("input"));
		fireEvent.change(name, { target: { value: "Ada" } });
		fireEvent.change(email, { target: { value: "ada@example.com" } });
		const topic = container.querySelector("select")!;
		fireEvent.change(topic, { target: { value: topic.options[1].value } });
		fireEvent.change(container.querySelector("textarea")!, { target: { value: "Fees & dates?" } });
		fireEvent.submit(container.querySelector("form")!);

		expect(navigate).toHaveBeenCalledTimes(1);
		const url = navigate.mock.calls[0][0] as { scheme: string; query: string };
		expect(url.scheme).toBe("mailto");
		const query = decodeURIComponent(url.query);
		expect(query).toContain(`subject=[${topic.options[1].value}] from Ada`);
		expect(query).toContain("Fees & dates?\n\n— Ada (ada@example.com)");
		expect(url.query).toContain("Fees%20%26%20dates");

		expect(screen.getByRole("heading", { name: "Finish in your email app" })).toBeInTheDocument();
		expect(screen.queryByText(/Message Sent/i)).not.toBeInTheDocument();

		fireEvent.click(screen.getByRole("button", { name: "Back to the form" }));
		expect(screen.getByRole("heading", { name: "Contact us" })).toBeInTheDocument();
	});

	it("labels the email as general support when no topic was picked", () => {
		const navigate = watchNavigation();
		const { container } = render(<FynvitaContactPage />);
		fireEvent.submit(container.querySelector("form")!);
		const url = navigate.mock.calls[0][0] as { query: string };
		expect(decodeURIComponent(url.query)).toContain("subject=[Support] from ");
	});
});
