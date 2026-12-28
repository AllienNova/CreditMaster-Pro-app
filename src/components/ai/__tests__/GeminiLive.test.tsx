import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { GoogleGenAI } from "@google/genai";
import type { LiveCallbacks, LiveServerMessage } from "@google/genai";
import GeminiLiveCoach from "../GeminiLiveCoach";
import GeminiCallShield from "../GeminiCallShield";
import {
	ABC_BASE64,
	REFUSALS,
	chooseFiles,
	failFileReads,
	fetchMock,
	file,
	refusal,
	reply,
	sentBody,
	succeed,
	type,
} from "./utils/geminiHarness";

jest.mock("@/hooks/useGeminiAvailability", () => ({
	useGeminiAvailability: () => ({ tools: true, documents: true, vault: true, consent: true }),
	isGeminiToolOn: () => true,
}));
jest.mock("@google/genai", () => ({
	GoogleGenAI: jest.fn(),
	Modality: { AUDIO: "AUDIO" },
}));

const session = { sendRealtimeInput: jest.fn(), close: jest.fn() };
const connect = jest.fn();
let live: LiveCallbacks;

const track = { stop: jest.fn() };
const stream = { getTracks: () => [track] };
const getUserMedia = jest.fn();
const getDisplayMedia = jest.fn();

const processor = {
	connect: jest.fn(),
	disconnect: jest.fn(),
	onaudioprocess: null as null | ((event: unknown) => void),
};
const closeAudioContext = jest.fn();
const sources: Array<{ start: jest.Mock; stop: jest.Mock; onended: null | (() => void) }> = [];

class FakeAudioContext {
	currentTime = 0;
	close = closeAudioContext;
	destination = {};
	createMediaStreamSource = () => ({ connect: () => undefined });
	createScriptProcessor = () => processor;
	createBuffer = (_channels: number, length: number, rate: number) => {
		const data = new Float32Array(length);
		return { duration: length / rate, getChannelData: () => data };
	};
	createBufferSource = () => {
		const source = {
			buffer: null,
			connect: () => undefined,
			start: jest.fn(),
			stop: jest.fn(),
			onended: null,
		};
		sources.push(source);
		return source;
	};
}

const originalFetch = global.fetch;
const originalAudioContext = window.AudioContext;
const originalDevices = navigator.mediaDevices;

const setDevices = (value: unknown) =>
	Object.defineProperty(navigator, "mediaDevices", { configurable: true, value });
const setAudioContext = (name: "AudioContext" | "webkitAudioContext", value: unknown) =>
	Object.defineProperty(window, name, { configurable: true, writable: true, value });

beforeEach(() => {
	global.fetch = jest.fn();
	session.sendRealtimeInput.mockReset();
	session.close.mockReset();
	connect.mockImplementation(async ({ callbacks }: { callbacks: LiveCallbacks }) => {
		live = callbacks;
		return session;
	});
	jest.mocked(GoogleGenAI).mockImplementation(() => ({ live: { connect } }) as unknown as GoogleGenAI);
	getUserMedia.mockResolvedValue(stream);
	getDisplayMedia.mockResolvedValue(stream);
	closeAudioContext.mockResolvedValue(undefined);
	processor.onaudioprocess = null;
	sources.length = 0;
	setDevices({ getUserMedia, getDisplayMedia });
	setAudioContext("AudioContext", FakeAudioContext);
});

afterEach(() => {
	jest.useRealTimers();
});

afterAll(() => {
	global.fetch = originalFetch;
	setDevices(originalDevices);
	setAudioContext("AudioContext", originalAudioContext);
});

const button = (name: RegExp) => screen.getByRole("button", { name });
const click = (name: RegExp) => fireEvent.click(button(name));
const settle = async (action: () => void) => {
	await act(async () => action());
};
const server = (serverContent?: unknown) =>
	act(() => live.onmessage({ serverContent } as LiveServerMessage));
const pressMic = (samples: number[]) =>
	processor.onaudioprocess?.({ inputBuffer: { getChannelData: () => new Float32Array(samples) } });
const token = succeed({ token: "t", model: "live-model", voiceName: "Puck", systemInstruction: "be kind" });

describe("GeminiLiveCoach", () => {
	const start = async (element = <GeminiLiveCoach />) => {
		fetchMock().mockResolvedValueOnce(token);
		const view = render(element);
		await settle(() => click(/Start Live Coach/));
		await settle(() => live.onopen?.());
		return view;
	};
	const input = () => screen.getByLabelText(/Message the Live Coach/i);

	it("requests a token for the chosen voice and connects with it", async () => {
		fetchMock().mockResolvedValueOnce(token);
		render(<GeminiLiveCoach focusArea="debt" initialContext={"x".repeat(600)} />);
		type(screen.getByLabelText(/Coach voice/), "Puck");
		click(/Start Live Coach/);
		expect(button(/Starting Session/)).toBeDisabled();
		expect(screen.getByText("Connecting…")).toBeInTheDocument();
		await waitFor(() => expect(connect).toHaveBeenCalled());

		expect(sentBody()).toEqual({
			voiceName: "Puck",
			focusArea: "debt",
			contextSummary: "x".repeat(500),
			mode: "coach",
			proactiveVideo: false,
		});
		expect(GoogleGenAI).toHaveBeenCalledWith({ apiKey: "t", httpOptions: { apiVersion: "v1beta" } });
		expect(connect.mock.calls[0][0]).toMatchObject({
			model: "live-model",
			config: { responseModalities: ["AUDIO"] },
		});
		expect(connect.mock.calls[0][0].config).not.toHaveProperty("proactivity");
		await settle(() => live.onopen?.());
		expect(screen.getByText("Live")).toBeInTheDocument();
		expect(screen.getByLabelText(/Coach voice/)).toBeDisabled();
		expect(screen.getByText(/^Connected\. Speak, or type/)).toBeInTheDocument();
	});

	it("turns on proactive video for the screen co-pilot", async () => {
		await start(<GeminiLiveCoach mode="screen_copilot" />);
		expect(connect.mock.calls[0][0].config.proactivity).toEqual({ proactiveVideo: true });
		expect(sentBody()).toMatchObject({ proactiveVideo: true, mode: "screen_copilot" });
	});

	it("sends typed and sample prompts and shows both sides of the conversation", async () => {
		await start();
		type(input(), "  hello  ");
		fireEvent.submit(input().closest("form") as HTMLFormElement);
		expect(session.sendRealtimeInput).toHaveBeenLastCalledWith({ text: "hello" });
		expect(input()).toHaveValue("");
		click(/debt snowball/);
		expect(session.sendRealtimeInput).toHaveBeenLastCalledWith({
			text: "Compare debt snowball vs avalanche for a variable income.",
		});
		const sent = session.sendRealtimeInput.mock.calls.length;
		fireEvent.submit(input().closest("form") as HTMLFormElement);
		expect(session.sendRealtimeInput).toHaveBeenCalledTimes(sent);

		server(undefined);
		server({ inputTranscription: { text: "spoken question" }, interactionStatus: "IN_PROGRESS" });
		expect(screen.getByText("Thinking…")).toBeInTheDocument();
		server({ outputTranscription: { text: "spoken answer" }, interactionStatus: "IDLE" });
		server({ outputTranscription: { text: "   " } });
		expect(screen.getByText("spoken question")).toBeInTheDocument();
		expect(screen.getByText("spoken answer")).toBeInTheDocument();
		expect(screen.getAllByText("assistant")).toHaveLength(1);
	});

	it("queues reply audio in order and drops it when the user interrupts", async () => {
		await start();
		const audio = { modelTurn: { parts: [{ inlineData: { data: "AAD/fw==" } }, {}] } };
		server(audio);
		server(audio);
		expect(sources).toHaveLength(2);
		expect(sources[1].start.mock.calls[0][0]).toBeGreaterThan(sources[0].start.mock.calls[0][0]);
		act(() => sources[0].onended?.());
		sources[1].stop.mockImplementation(() => {
			throw new Error("already stopped");
		});
		server({ interrupted: true });
		expect(sources[0].stop).not.toHaveBeenCalled();
		expect(sources[1].stop).toHaveBeenCalled();
	});

	it("plays reply audio through the prefixed audio context, or not at all", async () => {
		await start();
		const audio = { modelTurn: { parts: [{ inlineData: { data: "AAA=" } }] } };
		setAudioContext("AudioContext", undefined);
		server(audio);
		expect(sources).toHaveLength(0);
		setAudioContext("webkitAudioContext", FakeAudioContext);
		server(audio);
		expect(sources).toHaveLength(1);
		setAudioContext("webkitAudioContext", undefined);
	});

	it("streams the microphone as 16 kHz PCM and stops the tracks on mute", async () => {
		setAudioContext("AudioContext", undefined);
		setAudioContext("webkitAudioContext", FakeAudioContext);
		await start();
		await settle(() => click(/Speak with Mic/));
		pressMic([2, -2]);
		expect(session.sendRealtimeInput).toHaveBeenLastCalledWith({
			audio: { data: "/38AgA==", mimeType: "audio/pcm;rate=16000" },
		});
		click(/Mute Microphone/);
		expect(track.stop).toHaveBeenCalled();
		expect(processor.disconnect).toHaveBeenCalled();
		expect(session.sendRealtimeInput).toHaveBeenLastCalledWith({ audioStreamEnd: true });
		expect(button(/Speak with Mic/)).toBeInTheDocument();
		setAudioContext("webkitAudioContext", undefined);
	});

	it("explains a refused microphone", async () => {
		await start();
		getUserMedia.mockRejectedValueOnce(new Error("NotAllowedError"));
		await settle(() => click(/Speak with Mic/));
		expect(screen.getByRole("alert")).toHaveTextContent("Microphone access was denied");
	});

	it("shares one screen frame and releases the capture", async () => {
		jest.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
		const drawImage = jest.fn();
		jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage } as unknown as null);
		jest.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/jpeg;base64,SkZJRg==");
		await start();
		await settle(() => click(/Share Screen Frame/));
		expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1280, 720);
		expect(session.sendRealtimeInput).toHaveBeenLastCalledWith({
			video: { data: "SkZJRg==", mimeType: "image/jpeg" },
		});
		expect(screen.getByText(/Shared a picture of your screen/)).toBeInTheDocument();
		expect(track.stop).toHaveBeenCalled();
	});

	it("releases the capture when the frame cannot be drawn", async () => {
		jest.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
		jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
		await start();
		await settle(() => click(/Share Screen Frame/));
		expect(screen.getByRole("alert")).toHaveTextContent("Screen snapshot was cancelled or unavailable");
		expect(track.stop).toHaveBeenCalled();
	});

	it("explains a cancelled share and a browser without screen sharing", async () => {
		await start();
		getDisplayMedia.mockRejectedValueOnce(new Error("cancel"));
		await settle(() => click(/Share Screen Frame/));
		expect(screen.getByRole("alert")).toHaveTextContent("Screen snapshot was cancelled");
		setDevices({ getUserMedia });
		await settle(() => click(/Share Screen Frame/));
		expect(screen.getByRole("alert")).toHaveTextContent("not available in this browser");
	});

	it("closes the session and microphone on End Session, even if the socket already died", async () => {
		await start();
		await settle(() => click(/Speak with Mic/));
		session.sendRealtimeInput.mockImplementation(() => {
			throw new Error("closed");
		});
		session.close.mockImplementation(() => {
			throw new Error("closed");
		});
		click(/End Session/);
		expect(session.close).toHaveBeenCalled();
		expect(track.stop).toHaveBeenCalled();
		expect(screen.getByText("Ready")).toBeInTheDocument();
		expect(button(/Start Live Coach/)).toBeEnabled();
	});

	it("releases a session that opens after the page is left", async () => {
		let open: (value: unknown) => void = () => undefined;
		connect.mockReturnValueOnce(new Promise((resolve) => (open = resolve)));
		fetchMock().mockResolvedValueOnce(token);
		const view = render(<GeminiLiveCoach />);
		await settle(() => click(/Start Live Coach/));
		await waitFor(() => expect(connect).toHaveBeenCalled());
		view.unmount();
		await settle(() => open(session));
		expect(session.close).toHaveBeenCalledTimes(1);
	});

	it("releases a microphone that is allowed after the session ended", async () => {
		await start();
		let allow: (value: unknown) => void = () => undefined;
		getUserMedia.mockReturnValueOnce(new Promise((resolve) => (allow = resolve)));
		await settle(() => click(/Speak with Mic/));
		click(/End Session/);
		await settle(() => allow(stream));
		expect(track.stop).toHaveBeenCalled();
		expect(closeAudioContext).toHaveBeenCalled();
	});

	it.each([
		["errors", () => live.onerror?.({ message: "broke" } as ErrorEvent)],
		["closes", () => live.onclose?.({} as CloseEvent)],
	])("stops the microphone when the socket %s", async (_case, end) => {
		await start();
		await settle(() => click(/Speak with Mic/));
		track.stop.mockClear();
		act(end);
		expect(track.stop).toHaveBeenCalled();
	});

	it("ignores a late event from a session that was replaced", async () => {
		await start();
		const old = live;
		click(/End Session/);
		fetchMock().mockResolvedValueOnce(token);
		await settle(() => click(/Start Live Coach/));
		await waitFor(() => expect(connect).toHaveBeenCalledTimes(2));
		await settle(() => live.onopen?.());
		act(() => old.onclose?.({} as CloseEvent));
		expect(screen.getByText("Live")).toBeInTheDocument();
	});

	it("pauses after 110 seconds of silence", async () => {
		jest.useFakeTimers();
		await start();
		await act(async () => {
			await jest.advanceTimersByTimeAsync(110_000);
		});
		expect(screen.getByText(/Session paused after 110 seconds/)).toBeInTheDocument();
		expect(session.close).toHaveBeenCalled();
	});

	it("releases the microphone and socket on unmount", async () => {
		const view = await start();
		await settle(() => click(/Speak with Mic/));
		view.unmount();
		expect(track.stop).toHaveBeenCalled();
		expect(session.close).toHaveBeenCalled();
	});

	it("shows socket errors and keeps the error state after the close", async () => {
		await start();
		act(() => live.onerror?.({ message: "socket broke" } as ErrorEvent));
		expect(screen.getByRole("alert")).toHaveTextContent("socket broke");
		act(() => live.onclose?.({} as CloseEvent));
		expect(screen.getByText("Error")).toBeInTheDocument();
	});

	it("explains a socket error that has no message", async () => {
		await start();
		act(() => live.onerror?.({} as ErrorEvent));
		expect(screen.getByRole("alert")).toHaveTextContent("encountered an error");
	});

	it("returns to Ready when the server closes cleanly", async () => {
		await start();
		act(() => live.onclose?.({} as CloseEvent));
		expect(screen.getByText("Ready")).toBeInTheDocument();
	});

	it.each(REFUSALS)("shows the server message on %i", async (status, message) => {
		fetchMock().mockResolvedValueOnce(refusal(status, message));
		render(<GeminiLiveCoach />);
		await settle(() => click(/Start Live Coach/));
		expect(screen.getByRole("alert")).toHaveTextContent(message);
		expect(connect).not.toHaveBeenCalled();
		expect(button(/Start Live Coach/)).toBeEnabled();
	});

	it("has fallback messages", async () => {
		fetchMock().mockResolvedValueOnce(reply({ success: false }, 500)).mockRejectedValueOnce("offline");
		render(<GeminiLiveCoach />);
		await settle(() => click(/Start Live Coach/));
		expect(screen.getByRole("alert")).toHaveTextContent("Unable to start Live Coach session");
		await settle(() => click(/Start Live Coach/));
		expect(screen.getByRole("alert")).toHaveTextContent("Failed to connect to the live coach");
	});
});

describe("GeminiCallShield", () => {
	const analysis = {
		mediaKind: "audio",
		transcript: "Speaker 1: pay today.",
		extraction: { summary: "Collector asked for payment." },
		triage: {
			possibleFdcpaSignal: { probability: 0.62 },
			possibleFcraDisputeSignal: { probability: 0.21 },
			hiddenFeeOrMisrepresentation: { probability: 0.09 },
		},
	};
	const transcribe = /Transcribe and check/;
	const upload = (media: File) => {
		const view = render(<GeminiCallShield />);
		chooseFiles(view.container, media);
		click(transcribe);
		return view;
	};

	it("sends a recording with its mode and counterparty, then shows signals and transcript", async () => {
		fetchMock().mockResolvedValueOnce(succeed(analysis));
		const view = render(<GeminiCallShield />);
		expect(button(transcribe)).toBeDisabled();
		type(screen.getByLabelText(/Who is the call with/), " Acme ");
		type(screen.getByLabelText(/Transcription mode/), "verbatim");
		chooseFiles(view.container, file("call.wav", "audio/wav"));
		click(transcribe);
		expect(button(/Transcribing…/)).toBeDisabled();

		expect(await screen.findByText("Collector asked for payment.")).toBeInTheDocument();
		expect(sentBody()).toEqual({
			mediaKind: "audio",
			mimeType: "audio/wav",
			base64Data: ABC_BASE64,
			fileName: "call.wav",
			transcriptionMode: "verbatim",
			counterparty: "Acme",
		});
		for (const pct of ["62%", "21%", "9%"]) expect(screen.getByText(pct)).toBeInTheDocument();
		expect(screen.getByText("Speaker 1: pay today.")).toBeInTheDocument();
		chooseFiles(view.container);
		expect(button(transcribe)).toBeDisabled();
	});

	it.each([
		["portal.mp4", "video/mp4", "video", "video/mp4"],
		["untyped", "", "audio", "audio/mp3"],
		["iphone.m4a", "audio/x-m4a", "audio", "audio/m4a"],
	])("labels %s correctly and copes without triage", async (name, mime, mediaKind, mimeType) => {
		fetchMock().mockResolvedValueOnce(succeed({ ...analysis, triage: null, transcript: "" }));
		upload(file(name, mime));
		expect(await screen.findByText("Collector asked for payment.")).toBeInTheDocument();
		expect(sentBody()).toMatchObject({ mediaKind, mimeType });
		expect(screen.queryByText("Possible collector rule problem")).not.toBeInTheDocument();
	});

	it.each(REFUSALS)("shows the server message on %i", async (status, message) => {
		fetchMock().mockResolvedValueOnce(refusal(status, message));
		upload(file("call.wav", "audio/wav"));
		expect(await screen.findByRole("alert")).toHaveTextContent(message);
		expect(button(transcribe)).toBeEnabled();
	});

	it("has fallback messages", async () => {
		fetchMock().mockResolvedValueOnce(reply({ success: false }, 500)).mockRejectedValueOnce("offline");
		upload(file("call.wav", "audio/wav"));
		expect(await screen.findByRole("alert")).toHaveTextContent("Failed to analyze recording");
		click(transcribe);
		await waitFor(() => expect(fetchMock()).toHaveBeenCalledTimes(2));
		expect(await screen.findByRole("alert")).toHaveTextContent("Failed to analyze recording");
	});

	it("reports a recording that cannot be read", async () => {
		failFileReads();
		upload(file("call.wav", "audio/wav"));
		expect(await screen.findByRole("alert")).toHaveTextContent("Could not read recording");
	});

	const startLive = async () => {
		fetchMock().mockResolvedValueOnce(token);
		const view = render(<GeminiCallShield />);
		click(/Caption a live call/);
		await settle(() => click(/Start captions/));
		await settle(() => live.onopen?.());
		return view;
	};

	it("captions the call: interim text is replaced by the final line", async () => {
		await startLive();
		expect(sentBody()).toEqual({ mode: "live_transcribe" });
		pressMic([1, -1]);
		expect(session.sendRealtimeInput).toHaveBeenLastCalledWith({
			audio: { data: "/38AgA==", mimeType: "audio/pcm;rate=16000" },
		});
		server(undefined);
		server({ interimInputTranscription: { text: "we will" } });
		expect(screen.getByText("we will")).toBeInTheDocument();
		server({ inputTranscription: { text: " we will call back " } });
		expect(screen.queryByText("we will")).not.toBeInTheDocument();
		expect(screen.getByText("we will call back")).toBeInTheDocument();
		server({ inputTranscription: { text: "  " } });

		click(/Stop captions/);
		expect(track.stop).toHaveBeenCalled();
		expect(processor.disconnect).toHaveBeenCalled();
		expect(session.sendRealtimeInput).toHaveBeenLastCalledWith({ audioStreamEnd: true });
		expect(session.close).toHaveBeenCalled();
		const sent = session.sendRealtimeInput.mock.calls.length;
		pressMic([0]);
		expect(session.sendRealtimeInput).toHaveBeenCalledTimes(sent);
		expect(button(/Start captions/)).toBeEnabled();
	});

	it("uses the prefixed audio context and survives a dead socket on stop", async () => {
		setAudioContext("AudioContext", undefined);
		setAudioContext("webkitAudioContext", FakeAudioContext);
		await startLive();
		session.sendRealtimeInput.mockImplementation(() => {
			throw new Error("closed");
		});
		click(/Stop captions/);
		expect(track.stop).toHaveBeenCalled();
		expect(button(/Start captions/)).toBeEnabled();
		setAudioContext("webkitAudioContext", undefined);
	});

	it("closes the socket when the microphone is refused", async () => {
		getUserMedia.mockRejectedValueOnce(new Error("Permission denied"));
		fetchMock().mockResolvedValueOnce(token);
		render(<GeminiCallShield />);
		click(/Caption a live call/);
		await settle(() => click(/Start captions/));
		await waitFor(() => expect(session.close).toHaveBeenCalled());
		expect(screen.getByRole("alert")).toHaveTextContent("Permission denied");
		expect(button(/Start captions/)).toBeEnabled();
	});

	it("stops the microphone and socket on unmount", async () => {
		const view = await startLive();
		view.unmount();
		expect(track.stop).toHaveBeenCalled();
		expect(session.close).toHaveBeenCalled();
	});

	it.each([
		[{ message: "stt broke" }, "stt broke"],
		[{}, "Live transcription error"],
	])("shows a socket error (%p) and can start again", async (event, message) => {
		await startLive();
		act(() => live.onerror?.(event as ErrorEvent));
		expect(screen.getByRole("alert")).toHaveTextContent(message);
		expect(track.stop).toHaveBeenCalled();
		expect(button(/Start captions/)).toBeEnabled();
	});

	it("resets when the socket closes", async () => {
		await startLive();
		act(() => live.onclose?.({} as CloseEvent));
		expect(button(/Start captions/)).toBeEnabled();
	});

	it.each(REFUSALS)("shows the live-token message on %i", async (status, message) => {
		fetchMock().mockResolvedValueOnce(refusal(status, message));
		render(<GeminiCallShield />);
		click(/Caption a live call/);
		await settle(() => click(/Start captions/));
		expect(screen.getByRole("alert")).toHaveTextContent(message);
		expect(getUserMedia).not.toHaveBeenCalled();
	});

	it("has live fallback messages and can return to upload", async () => {
		fetchMock().mockResolvedValueOnce(reply({ success: false }, 500)).mockRejectedValueOnce("offline");
		render(<GeminiCallShield />);
		click(/Caption a live call/);
		await settle(() => click(/Start captions/));
		expect(screen.getByRole("alert")).toHaveTextContent("Unable to start live transcription session");
		await settle(() => click(/Start captions/));
		expect(screen.getByRole("alert")).toHaveTextContent("Captions could not be started");
		click(/Upload a recording/);
		expect(button(transcribe)).toBeInTheDocument();
	});
});
