"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MonitorUp, Mic, MicOff, PhoneOff, Send, Sparkles, Volume2 } from "lucide-react";
import { gated } from "@/components/ai/GeminiGate";

type ConnectionState = "idle" | "connecting" | "connected" | "error";

interface TranscriptEntry {
	id: string;
	role: "user" | "assistant" | "system";
	text: string;
	timestamp: string;
}

interface LiveTokenResponse {
	success: boolean;
	error?: string;
	data?: {
		token: string;
		model: string;
		apiVersion: "v1beta";
		voiceName: string;
		systemInstruction: string;
		inactivityTimeoutSeconds: number;
	};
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

function arrayBufferToBase64(buffer: ArrayBuffer): string {
	const bytes = new Uint8Array(buffer);
	let binary = "";
	for (let i = 0; i < bytes.byteLength; i++) {
		binary += String.fromCharCode(bytes[i]);
	}
	return btoa(binary);
}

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
	const mediaStreamRef = useRef<MediaStream | null>(null);
	const audioCtxRef = useRef<AudioContext | null>(null);
	const processorRef = useRef<ScriptProcessorNode | null>(null);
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
			const Ctx =
				window.AudioContext ||
				(window as unknown as { webkitAudioContext: typeof AudioContext })
					.webkitAudioContext;
			if (!Ctx) return;
			audioCtxRef.current = new Ctx({ sampleRate: 24000 });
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
		if (processorRef.current) {
			processorRef.current.disconnect();
			processorRef.current = null;
		}
		if (mediaStreamRef.current) {
			for (const track of mediaStreamRef.current.getTracks()) {
				track.stop();
			}
			mediaStreamRef.current = null;
		}
		if (sessionRef.current) {
			try {
				sessionRef.current.sendRealtimeInput({ audioStreamEnd: true });
			} catch {
				// ignore if closing
			}
		}
		setMicActive(false);
	}, []);

	const disconnect = useCallback(() => {
		if (idleTimerRef.current) {
			clearTimeout(idleTimerRef.current);
			idleTimerRef.current = null;
		}
		stopMic();
		clearPlaybackQueue();
		if (sessionRef.current) {
			try {
				sessionRef.current.close();
			} catch {
				// already closed
			}
			sessionRef.current = null;
		}
		setInteractionStatus("IDLE");
		setStatus("idle");
	}, [clearPlaybackQueue, stopMic]);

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
		setStatus("connecting");
		setErrorMsg(null);
		try {
			const res = await fetch("/api/ai/gemini/live-token", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					voiceName,
					focusArea,
					contextSummary: initialContext?.slice(0, 500),
					mode,
					proactiveVideo: mode === "screen_copilot",
				}),
			});
			const payload = (await res.json()) as LiveTokenResponse;
			if (!res.ok || !payload.success || !payload.data) {
				throw new Error(payload.error || "Unable to start Live Coach session");
			}

			const { token, model, systemInstruction, voiceName: resolvedVoice } =
				payload.data;
			const { GoogleGenAI, Modality } = await import("@google/genai");
			const ai = new GoogleGenAI({
				apiKey: token,
				httpOptions: { apiVersion: "v1beta" },
			});

			const session = await ai.live.connect({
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
						setStatus("connected");
						resetIdleTimer();
						appendTranscript(
							"system",
							`Connected to Gemini 4 Live (${resolvedVoice}). Speak or type a financial question below.`,
						);
					},
					onmessage: (msg) => {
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
					onerror: (err) => {
						setErrorMsg(
							err?.message || "Live audio connection encountered an error.",
						);
						setStatus("error");
					},
					onclose: () => {
						setMicActive(false);
						setInteractionStatus("IDLE");
						setStatus((prev) => (prev === "error" ? "error" : "idle"));
					},
				},
			});

			sessionRef.current = session as unknown as LiveSessionHandle;
		} catch (err) {
			setErrorMsg(
				err instanceof Error
					? err.message
					: "Failed to connect to Gemini Live Coach",
			);
			setStatus("error");
		}
	};

	const toggleMicrophone = async () => {
		if (micActive) {
			stopMic();
			return;
		}
		if (!sessionRef.current || status !== "connected") return;
		try {
			const stream = await navigator.mediaDevices.getUserMedia({
				audio: {
					channelCount: 1,
					sampleRate: 16000,
					echoCancellation: true,
					noiseSuppression: true,
				},
			});
			mediaStreamRef.current = stream;
			const Ctx =
				window.AudioContext ||
				(window as unknown as { webkitAudioContext: typeof AudioContext })
					.webkitAudioContext;
			const micCtx = new Ctx({ sampleRate: 16000 });
			const source = micCtx.createMediaStreamSource(stream);
			const processor = micCtx.createScriptProcessor(2048, 1, 1);
			processor.onaudioprocess = (event) => {
				if (!sessionRef.current) return;
				const input = event.inputBuffer.getChannelData(0);
				const pcm = new Int16Array(input.length);
				for (let i = 0; i < input.length; i++) {
					const s = Math.max(-1, Math.min(1, input[i]));
					pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
				}
				sessionRef.current.sendRealtimeInput({
					audio: {
						data: arrayBufferToBase64(pcm.buffer),
						mimeType: "audio/pcm;rate=16000",
					},
				});
			};
			source.connect(processor);
			processor.connect(micCtx.destination);
			processorRef.current = processor;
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
			resetIdleTimer();
			sessionRef.current.sendRealtimeInput({
				video: { data: base64, mimeType: "image/jpeg" },
			});
			appendTranscript("system", "Shared a live screen snapshot with Gemini 4 Live.");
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
									? "Gemini 4 Live Screen & Chart Co-Pilot"
									: "Gemini 4 Live Voice Coach")}
						</h2>
						<p className="text-sm text-gray-600 dark:text-slate-300">
							Bidirectional voice &amp; text session with ephemeral auth token
							security.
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
								? "Reasoning..."
								: "Live"
							: status === "connecting"
								? "Connecting..."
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
