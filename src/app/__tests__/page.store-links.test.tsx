/** The landing page reads its store links once, when the module loads. */
import { screen } from "@testing-library/react";

jest.mock("@/components/ui/Header", () => ({ __esModule: true, default: () => <nav /> }));

describe("HomePage app store links", () => {
	const originalEnv = process.env;

	const renderWith = (env: Record<string, string>) => {
		process.env = { ...originalEnv };
		delete process.env.NEXT_PUBLIC_APP_STORE_URL;
		delete process.env.NEXT_PUBLIC_PLAY_STORE_URL;
		Object.assign(process.env, env);
		let markup = "";
		jest.isolateModules(() => {
			// The page, React and the server renderer must come from one registry.
			const React = require("react") as typeof import("react");
			const { renderToStaticMarkup } = require("react-dom/server") as typeof import("react-dom/server");
			const { default: Page } = require("../page") as typeof import("../page");
			markup = renderToStaticMarkup(React.createElement(Page));
		});
		document.body.innerHTML = markup;
	};

	afterAll(() => {
		process.env = originalEnv;
	});

	it("links only the stores that have a listing", () => {
		renderWith({ NEXT_PUBLIC_APP_STORE_URL: "https://apps.example/fynvita" });
		const link = screen.getByRole("link", { name: "Download on the App Store" });
		expect(link).toHaveAttribute("href", "https://apps.example/fynvita");
		expect(link).toHaveAttribute("rel", "noopener noreferrer");
		expect(screen.queryByText("Get it on Google Play")).not.toBeInTheDocument();
		expect(screen.queryByText(/early access/i)).not.toBeInTheDocument();
	});

	it("offers early access while neither store has a listing", () => {
		renderWith({});
		expect(screen.getByRole("link", { name: /early access/i })).toHaveAttribute(
			"href",
			"/auth/signup?source=mobile",
		);
		expect(screen.queryByText("Download on the App Store")).not.toBeInTheDocument();
	});
});
