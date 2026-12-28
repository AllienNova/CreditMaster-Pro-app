interface Envelope<T> {
	success?: boolean;
	data?: T;
	error?: string;
	message?: string;
	details?: string[];
}

/**
 * Calls a Gemini route and returns its data. On refusal it throws the
 * server's explanation (`message`, e.g. which limit was reached, or the first
 * validation problem) before its short label (`error`, e.g. "Too Many Requests").
 */
export async function geminiRequest<T>(
	url: string,
	fallbackMessage: string,
	init?: RequestInit,
): Promise<T> {
	const response = await fetch(url, init);
	const payload = (await response.json().catch(() => null)) as Envelope<T> | null;
	if (!response.ok || !payload?.success || payload.data === undefined) {
		throw new Error(payload?.message || payload?.details?.[0] || payload?.error || fallbackMessage);
	}
	return payload.data;
}

export function postGemini<T>(
	url: string,
	body: unknown,
	fallbackMessage: string,
): Promise<T> {
	return geminiRequest<T>(url, fallbackMessage, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}
