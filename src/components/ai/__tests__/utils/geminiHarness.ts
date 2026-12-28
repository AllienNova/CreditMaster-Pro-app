import { fireEvent } from "@testing-library/react";

export const fetchMock = () => global.fetch as jest.Mock;

export function reply(body: unknown, status = 200) {
	return { ok: status >= 200 && status < 300, status, json: async () => body };
}

export const succeed = (data: unknown) => reply({ success: true, data });

/** The refusal bodies the Gemini routes actually send (src/lib/ai/gemini-access.ts). */
export const REFUSALS = [
	[404, "This tool isn't available yet."],
	[403, "Turn on AI processing in Privacy settings to use this tool."],
	[502, "The provider failed. Please try again."],
] as const;

export const refusal = (status: number, error: string) =>
	reply({ success: false, error }, status);

export const sentBody = (call = 0): Record<string, unknown> =>
	JSON.parse(fetchMock().mock.calls[call][1].body as string);

export const file = (name: string, type: string) =>
	new File(["abc"], name, { type });

export const ABC_BASE64 = "YWJj";

export function chooseFiles(container: HTMLElement, ...files: File[]) {
	const input = container.querySelector<HTMLInputElement>('input[type="file"]');
	if (!input) throw new Error("No file input on screen");
	fireEvent.change(input, { target: { files } });
}

export function type(element: HTMLElement, value: string) {
	fireEvent.change(element, { target: { value } });
}

export function failFileReads() {
	jest
		.spyOn(FileReader.prototype, "readAsDataURL")
		.mockImplementation(function (this: FileReader) {
			this.onerror?.(new ProgressEvent("error") as ProgressEvent<FileReader>);
		});
}
