"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MonitorUp, Mic, MicOff, PhoneOff, Send, Sparkles, Volume2 } from "lucide-react";
import { gated } from "@/components/ai/GeminiGate";
import { postGemini } from "@/components/ai/gemini-request";
import {
	MIC_MIME_TYPE,
	createAudioContext,
	startMicCapture,
	type MicCapture,
} from "@/components/ai/mic-capture";

type ConnectionState = "idle" | "connecting" | "connected" | "error";

interface TranscriptEntry {
	id: string;
	role: "user" | "assistant" | "system";
	text: string;
	timestamp: string;
}

interface LiveToken {
	token: string;
	model: string;
	voiceName: string;
	systemInstruction: string;
}

interface LiveSessionHandle {
	sendRealtimeInput: (params: {
		text?: string;
		audio?: { data: string; mimeType: string };
		video?: { data: string; mimeType: string };
		audioStreamEnd?: boolean;
	}) => void;
	close: () => void;
}

const VOICES = [
	{ id: "Kore", label: "Kore (Warm & Clear)" },
	{ id: "Aoede", label: "Aoede (Conversational)" },
	{ id: "Puck", label: "Puck (Upbeat)" },
	{ id: "Charon", label: "Charon (Calm & Analytical)" },
] as const;

const QUICK_PROMPTS = [
	"Can I put an extra $300 toward my highest-APR card this month?",
	"Walk me through how credit utilization affects my next report.",
	"Compare debt snowball vs avalanche for a variable income.",
];

const IDLE_CLOSE_MS = 110_000; // Close cleanly before the 120s Gemini Live WS timeout

function base64ToFloat32Pcm(base64: string): Float32Array {
	const binary = atob(base64);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) {
		bytes[i] = binary.charCodeAt(i);
	}
	const view = new DataView(bytes.buffer);
	const samples = new Float32Array(bytes.byteLength / 2);
	for (let i = 0; i < samples.length; i++) {
		samples[i] = view.getInt16(i * 2, true) / 32768;
	}
	return samples;
}

function GeminiLiveCoach({
	focusArea = "holistic financial vitality",
	initialContext,
	mode = "coach",
	title,
}: {
	focusArea?: string;
	initialContext?: string;
	mode?: "coach" | "screen_copilot";
	title?: string;
}) {
	const [status, setStatus] = useState<ConnectionState>("idle");
	const [interactionStatus, setInteractionStatus] = useState<
		"IDLE" | "IN_PROGRESS"
	>("IDLE");
	const [voiceName, setVoiceName] = useState<string>("Kore");
	const [micActive, setMicActive] = useState(false);
	const [textInput, setTextInput] = useState("");
	const [errorMsg, setErrorMsg] = useState<string | null>(null);
	const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);

	const sessionRef = useRef<LiveSessionHandle | null>(null);
	const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const micRef = useRef<MicCapture | null>(null);
	// Counts starts and stops, so work begun for an ended session is released.
	const runRef = useRef(0);
	const audioCtxRef = useRef<AudioContext | null>(null);
	const playbackQueueRef = useRef<AudioBufferSourceNode[]>([]);
	const nextPlayTimeRef = useRef<number>(0);

	const appendTranscript = useCallback(
		(role: TranscriptEntry["role"], text: string) => {
			if (!text.trim()) return;
			setTranscript((prev) => [
				...prev,
				{
					id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
					role,
					text: text.trim(),
					timestamp: new Date().toLocaleTimeString([], {
						hour: "2-digit",
						minute: "2-digit",
					}),
				},
			]);
		},
		[],
	);

	const clearPlaybackQueue = useCallback(() => {
		for (const src of playbackQueueRef.current) {
			try {
				src.stop();
			} catch {
				// already stopped
			}
		}
		playbackQueueRef.current = [];
		if (audioCtxRef.current) {
			nextPlayTimeRef.current = audioCtxRef.current.currentTime;
		}
	}, []);

	const enqueuePcmAudio = useCallback((base64Pcm: string) => {
		if (typeof window === "undefined") return;
		if (!audioCtxRef.current) {
			audioCtxRef.current = createAudioContext(24000);
			if (!audioCtxRef.current) return;
		}
		const ctx = audioCtxRef.current;
		const samples = base64ToFloat32Pcm(base64Pcm);
		const audioBuffer = ctx.createBuffer(1, samples.length, 24000);
		audioBuffer.getChannelData(0).set(samples);

		const source = ctx.createBufferSource();
		source.buffer = audioBuffer;
		source.connect(ctx.destination);

		const startAt = Math.max(ctx.currentTime, nextPlayTimeRef.current);
		source.start(startAt);
		nextPlayTimeRef.current = startAt + audioBuffer.duration;
		playbackQueueRef.current.push(source);
		source.onended = () => {
			playbackQueueRef.current = playbackQueueRef.current.filter(
				(node) => node !== source,
			);
		};
	}, []);

	const stopMic = useCallback(() => {
		if (!micRef.current) return;
		micRef.current.stop();
		micRef.current = null;
		try {
			sessionRef.current?.sendRealtimeInput({ audioStreamEnd: true });
		} catch {
			// The socket is already closed.
		}
		setMicActive(false);
	}, []);

	const releaseSession = useCallback(() => {
		runRef.current += 1;
		if (idleTimerRef.current) {
			clearTimeout(idleTimerRef.current);
			idleTimerRef.current = null;
		}
		stopMic();
		clearPlaybackQueue();
		void audioCtxRef.current?.close();
		audioCtxRef.current = null;
		nextPlayTimeRef.current = 0;
		const session = sessionRef.current;
		sessionRef.current = null;
		try {
			session?.close();
		} catch {
			// The socket is already closed.
		}
		setInteractionStatus("IDLE");
	}, [clearPlaybackQueue, stopMic]);

	const disconnect = useCallback(() => {
		releaseSession();
		setStatus("idle");
	}, [releaseSession]);

	const resetIdleTimer = useCallback(() => {
		if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
		idleTimerRef.current = setTimeout(() => {
			appendTranscript(
				"system",
				"Session paused after 110 seconds of inactivity to prevent timeout.",
			);
			disconnect();
		}, IDLE_CLOSE_MS);
	}, [appendTranscript, disconnect]);

	useEffect(() => {
		return () => {
			disconnect();
		};
	}, [disconnect]);

	const startSession = async () => {
		releaseSession();
		const run = runRef.current;
		const isCurrent = () => runRef.current === run;
		const fail = (message: string) => {
			if (!isCurrent()) return;
			releaseSession();
			setErrorMsg(message);
			setStatus("error");
		};
		setStatus("connecting");
		setErrorMsg(null);
		try {
			const {
				token,
				model,
				systemInstruction,
				voiceName: resolvedVoice,
			} = await postGemini<LiveToken>(
				"/api/ai/gemini/live-token",
				{
					voiceName,
					focusArea,
					contextSummary: initialContext?.slice(0, 500),
					mode,
					proactiveVideo: mode === "screen_copilot",
				},
				"Unable to start Live Coach session",
			);
			const { GoogleGenAI, Modality } = await import("@google/genai");
			if (!isCurrent()) return;
			const ai = new GoogleGenAI({
				apiKey: token,
				httpOptions: { apiVersion: "v1beta" },
			});

			const session = (await ai.live.connect({
				model,
				config: {
					responseModalities: [Modality.AUDIO],
					systemInstruction: { parts: [{ text: systemInstruction }] },
					speechConfig: {
						voiceConfig: {
							prebuiltVoiceConfig: { voiceName: resolvedVoice },
						},
					},
					...(mode === "screen_copilot"
						? { proactivity: { proactiveVideo: true } }
						: {}),
					inputAudioTranscription: {},
					outputAudioTranscription: {},
				},
				callbacks: {
					onopen: () => {
						if (!isCurrent()) return;
						setStatus("connected");
						resetIdleTimer();
						appendTranscript(
							"system",
							`Connected. Speak, or type a question below.`,
						);
					},
					onmessage: (msg) => {
						if (!isCurrent()) return;
						resetIdleTimer();
						const serverContent = msg.serverContent as
							| {
									interrupted?: boolean;
									interactionStatus?: "IN_PROGRESS" | "IDLE";
									turnComplete?: boolean;
									inputTranscription?: { text?: string };
									outputTranscription?: { text?: string };
									modelTurn?: {
										parts?: Array<{
											inlineData?: { data?: string; mimeType?: string };
										}>;
									};
							  }
							| undefined;

						if (!serverContent) return;
						if (serverContent.interactionStatus) {
							setInteractionStatus(serverContent.interactionStatus);
						}
						if (serverContent.interrupted) {
							clearPlaybackQueue();
						}
						if (serverContent.modelTurn?.parts) {
							for (const part of serverContent.modelTurn.parts) {
								if (part.inlineData?.data) {
									enqueuePcmAudio(part.inlineData.data);
								}
							}
						}
						if (serverContent.inputTranscription?.text) {
							appendTranscript("user", serverContent.inputTranscription.text);
						}
						if (serverContent.outputTranscription?.text) {
							appendTranscript(
								"assistant",
								serverContent.outputTranscription.text,
							);
						}
					},
					onerror: (err) =>
						fail(err?.message || "Live audio connection encountered an error."),
					onclose: () => {
						if (isCurrent()) disconnect();
					},
				},
			})) as unknown as LiveSessionHandle;
			if (!isCurrent()) {
				session.close();
				return;
			}
			sessionRef.current = session;
		} catch (err) {
			fail(
				err instanceof Error ? err.message : "Failed to connect to the live coach",
			);
		}
	};

	const toggleMicrophone = async () => {
		if (micActive) {
			stopMic();
			return;
		}
		if (!sessionRef.current || status !== "connected") return;
		const run = runRef.current;
		try {
			const mic = await startMicCapture((data) =>
				sessionRef.current?.sendRealtimeInput({
					audio: { data, mimeType: MIC_MIME_TYPE },
				}),
			);
			if (runRef.current !== run) {
				mic.stop();
				return;
			}
			micRef.current = mic;
			setMicActive(true);
			resetIdleTimer();
		} catch {
			setErrorMsg(
				"Microphone access was denied or unavailable. Use the text input below to continue.",
			);
		}
	};

	const sendTextMessage = (message: string) => {
		const trimmed = message.trim();
		if (!trimmed || !sessionRef.current || status !== "connected") return;
		resetIdleTimer();
		appendTranscript("user", trimmed);
		sessionRef.current.sendRealtimeInput({ text: trimmed });
		setTextInput("");
	};

	const shareScreenSnapshot = async () => {
		if (!sessionRef.current || status !== "connected") return;
		if (!navigator.mediaDevices?.getDisplayMedia) {
			setErrorMsg("Screen sharing is not available in this browser.");
			return;
		}
		let stream: MediaStream | null = null;
		try {
			stream = await navigator.mediaDevices.getDisplayMedia({
				video: true,
				audio: false,
			});
			const video = document.createElement("video");
			video.srcObject = stream;
			video.muted = true;
			await video.play();
			const canvas = document.createElement("canvas");
			canvas.width = Math.min(video.videoWidth || 1280, 1280);
			canvas.height = Math.min(video.videoHeight || 720, 720);
			const ctx = canvas.getContext("2d");
			if (!ctx) {
				throw new Error("Could not initialize frame capture canvas");
			}
			ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
			const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
			const base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, "");
			// The session can end while the browser's share dialog is open.
			if (!sessionRef.current) return;
			resetIdleTimer();
			sessionRef.current.sendRealtimeInput({
				video: { data: base64, mimeType: "image/jpeg" },
			});
			appendTranscript("system", "Shared a picture of your screen.");
		} catch {
			setErrorMsg("Screen snapshot was cancelled or unavailable.");
		} finally {
			if (stream) {
				for (const track of stream.getTracks()) {
					track.stop();
				}
			}
		}
	};

	return (
		<div className="p-6 space-y-6">
			<div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-200 dark:border-slate-700 pb-4">
				<div className="flex items-center gap-3">
					<div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center">
						<Sparkles className="w-5 h-5" />
					</div>
					<div>
						<h2 className="text-lg font-bold text-gray-900 dark:text-white">
							{title ||
								(mode === "screen_copilot"
									? "Screen helper"
									: "Voice coach")}
						</h2>
						<p className="text-sm text-gray-600 dark:text-slate-300">
							Talk or type, and get spoken answers. What you say goes to Google
							while you are connected.
						</p>
					</div>
				</div>

				<div className="flex flex-wrap items-center gap-3">
					<label className="text-sm text-gray-700 dark:text-slate-300 flex items-center gap-2">
						<span>Voice</span>
						<select
							aria-label="Coach voice"
							value={voiceName}
							disabled={status === "connected" || status === "connecting"}
							onChange={(e) => setVoiceName(e.target.value)}
							className="rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm text-gray-900 dark:text-white"
						>
							{VOICES.map((v) => (
								<option key={v.id} value={v.id}>
									{v.label}
								</option>
							))}
						</select>
					</label>

					<span
						className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
							status === "connected"
								? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"
								: status === "error"
									? "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300"
									: "bg-gray-100 text-gray-700 dark:bg-slate-700 dark:text-slate-200"
						}`}
					>
						{status === "connected"
							? interactionStatus === "IN_PROGRESS"
								? "Thinking…"
								: "Live"
							: status === "connecting"
								? "Connecting…"
								: status === "error"
									? "Error"
									: "Ready"}
					</span>
				</div>
			</div>

			{errorMsg && (
				<div
					role="alert"
					className="rounded-lg border border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-900/20 px-4 py-3 text-sm text-red-800 dark:text-red-200"
				>
					{errorMsg}
				</div>
			)}

			<div className="flex flex-wrap items-center gap-3">
				{status !== "connected" ? (
					<button
						type="button"
						onClick={startSession}
						disabled={status === "connecting"}
						className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 px-5 py-2.5 text-sm font-semibold text-white transition-colors"
					>
						<Volume2 className="w-4 h-4" />
						{status === "connecting" ? "Starting Session..." : "Start Live Coach"}
					</button>
				) : (
					<>
						<button
							type="button"
							onClick={toggleMicrophone}
							className={`inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold text-white transition-colors ${
								micActive
									? "bg-amber-600 hover:bg-amber-700"
									: "bg-emerald-700 hover:bg-emerald-800"
							}`}
						>
							{micActive ? (
								<>
									<MicOff className="w-4 h-4" />
									Mute Microphone
								</>
							) : (
								<>
									<Mic className="w-4 h-4" />
									Speak with Mic
								</>
							)}
						</button>
						<button
							type="button"
							onClick={shareScreenSnapshot}
							className="inline-flex items-center gap-2 rounded-lg border border-emerald-600 bg-emerald-50 dark:bg-emerald-900/30 px-4 py-2.5 text-sm font-semibold text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
						>
							<MonitorUp className="w-4 h-4" />
							Share Screen Frame
						</button>
						<button
							type="button"
							onClick={disconnect}
							className="inline-flex items-center gap-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-4 py-2.5 text-sm font-semibold text-gray-800 dark:text-slate-100 hover:bg-gray-50 dark:hover:bg-slate-700"
						>
							<PhoneOff className="w-4 h-4" />
							End Session
						</button>
					</>
				)}
			</div>

			<div>
				<p className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-slate-400 mb-2">
					Sample prompts
				</p>
				<div className="flex flex-wrap gap-2">
					{QUICK_PROMPTS.map((prompt) => (
						<button
							key={prompt}
							type="button"
							disabled={status !== "connected"}
							onClick={() => sendTextMessage(prompt)}
							className="rounded-full border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900/60 px-3 py-1.5 text-xs text-gray-700 dark:text-slate-200 hover:border-emerald-600 disabled:opacity-50"
						>
							{prompt}
						</button>
					))}
				</div>
			</div>

			<div
				aria-live="polite"
				className="min-h-[200px] max-h-[340px] overflow-y-auto rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900/50 p-4 space-y-3"
			>
				{transcript.length === 0 ? (
					<p className="text-sm text-gray-500 dark:text-slate-400">
						Start a Live Coach session to talk hands-free or send text questions
						with real-time spoken responses.
					</p>
				) : (
					transcript.map((entry) => (
						<div
							key={entry.id}
							className={`rounded-lg px-3.5 py-2.5 text-sm ${
								entry.role === "user"
									? "ml-auto max-w-[85%] bg-blue-700 text-white"
									: entry.role === "assistant"
										? "mr-auto max-w-[90%] bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-gray-900 dark:text-slate-100"
										: "bg-emerald-50 dark:bg-emerald-900/20 text-emerald-900 dark:text-emerald-200 text-xs"
							}`}
						>
							<div className="flex items-center justify-between gap-3 mb-1 opacity-80 text-xs">
								<span className="font-semibold capitalize">{entry.role}</span>
								<span>{entry.timestamp}</span>
							</div>
							<p>{entry.text}</p>
						</div>
					))
				)}
			</div>

			<form
				onSubmit={(e) => {
					e.preventDefault();
					sendTextMessage(textInput);
				}}
				className="flex gap-2"
			>
				<label htmlFor="gemini-live-text-input" className="sr-only">
					Message the Live Coach
				</label>
				<input
					id="gemini-live-text-input"
					type="text"
					value={textInput}
					disabled={status !== "connected"}
					onChange={(e) => setTextInput(e.target.value)}
					placeholder={
						status === "connected"
							? "Type a follow-up question..."
							: "Start session above to send messages..."
					}
					className="flex-1 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-gray-900 dark:text-white disabled:opacity-60"
				/>
				<button
					type="submit"
					disabled={status !== "connected" || !textInput.trim()}
					className="inline-flex items-center gap-1.5 rounded-lg bg-gray-900 dark:bg-slate-700 hover:bg-gray-800 disabled:opacity-50 px-4 py-2 text-sm font-semibold text-white"
				>
					<Send className="w-4 h-4" />
					Send
				</button>
			</form>

			<p className="text-xs text-gray-500 dark:text-slate-400">
				Educational guidance only, not financial, tax, or legal advice. Live
				audio sessions automatically pause after 110s of inactivity.
			</p>
		</div>
	);
}

export default gated(GeminiLiveCoach);
