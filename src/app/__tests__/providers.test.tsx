import { render, screen } from "@testing-library/react";
import { Providers } from "../providers";

const mockPathname = jest.fn<string | null, []>();

jest.mock("next/navigation", () => ({
	usePathname: () => mockPathname(),
	useRouter: () => ({ push: jest.fn() }),
}));
jest.mock("@/components/voice-assistant/VoiceAssistant", () => ({
	__esModule: true,
	default: () => <div data-testid="voice-assistant" />,
}));

describe("Providers floating voice assistant", () => {
	const renderAt = (path: string | null) => {
		mockPathname.mockReturnValue(path);
		render(
			<Providers>
				<p>page</p>
			</Providers>,
		);
		expect(screen.getByText("page")).toBeInTheDocument();
	};

	it("floats over signed-in app pages", () => {
		renderAt("/dashboard");
		expect(screen.getByTestId("voice-assistant")).toBeInTheDocument();
	});

	it("is left off the chat page, where it would cover the Send button", () => {
		renderAt("/chat");
		expect(screen.queryByTestId("voice-assistant")).not.toBeInTheDocument();
	});

	it.each(["/", "/pricing", "/auth/login", null])("is left off chromeless route %s", (path) => {
		renderAt(path);
		expect(screen.queryByTestId("voice-assistant")).not.toBeInTheDocument();
	});
});
