"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, PhoneCall, ShieldAlert, Upload } from "lucide-react";
import { gated } from "@/components/ai/GeminiGate";

interface CallShieldResponseData {
	mediaKind: "audio" | "video";
	transcript: string;
	extraction: {
		summary: string;
		speakers: string[];
		promisedTerms: string[];
		referenceNumbers: string[];
		keyDates: string[];
		followUpActions: string[];
	};
	triage: {
		callCategory: string;
		categoryConfidence: number;
		possibleFdcpaSignal: { probability: number; confidence: number };
		possibleFcraDisputeSignal: { probability: number; confidence: number };
		hiddenFeeOrMisrepresentation: { probability: number; confidence: number };
		urgency: { score: number; confidence: number };
	} | null;
	triageWarning?: string;
}

interface LiveTranscribeHandle {
	sendRealtimeInput: (params: {
		audio?: { data: string; mimeType: string };
		audioStreamEnd?: boolean;
	}) => void;
	close: () => void;
}

function fileToBase64(file: File): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => {
			const res = typeof reader.result === "string" ? reader.result : "";
			resolve(res.replace(/^data:[^;]+;base64,/, ""));
		};
		reader.onerror = () => reject(new Error("Could not read recording"));
		reader.readAsDataURL(file);
	});
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
	const bytes = new Uint8Array(buffer);
	let binary = "";
	for (let i = 0; i < bytes.byteLength; i++) {
		binary += String.fromCharCode(bytes[i]);
	}
	return btoa(binary);
}

function GeminiCallShield() {
	const [activeTab, setActiveTab] = useState<"upload" | "live">("upload");
	const [selectedFile, setSelectedFile] = useState<File | null>(null);
	const [transcriptionMode, setTranscriptionMode] = useState<
		"smart" | "verbatim"
	>("smart");
	const [counterparty, setCounterparty] = useState("");
	const [loading, setLoading] = useState(false);
	const [errorMsg, setErrorMsg] = useState<string | null>(null);
	const [result, setResult] = useState<CallShieldResponseData | null>(null);

	// Live Call Shield WebSocket state
	const [liveStatus, setLiveStatus] = useState<
		"idle" | "connecting" | "live" | "error"
	>("idle");
	const [interimCaption, setInterimCaption] = useState("");
	const [finalCaptions, setFinalCaptions] = useState<string[]>([]);
	const sessionRef = useRef<LiveTranscribeHandle | null>(null);
	const streamRef = useRef<MediaStream | null>(null);
	const processorRef = useRef<ScriptProcessorNode | null>(null);

	const stopLiveShield = useCallback(() => {
		if (processorRef.current) {
			processorRef.current.disconnect();
			processorRef.current = null;
		}
		if (streamRef.current) {
			for (const track of streamRef.current.getTracks()) {
				track.stop();
			}
			streamRef.current = null;
		}
		if (sessionRef.current) {
			try {
				sessionRef.current.sendRealtimeInput({ audioStreamEnd: true });
				sessionRef.current.close();
			} catch {
				// already closed
			}
			sessionRef.current = null;
		}
		setLiveStatus("idle");
	}, []);

	useEffect(() => {
		return () => {
			stopLiveShield();
		};
	}, [stopLiveShield]);

	const analyzeRecording = async () => {
		if (!selectedFile) {
			setErrorMsg("Select an audio or portal screen-recording video first.");
			return;
		}
		setLoading(true);
		setErrorMsg(null);

		try {
			const isVideo = selectedFile.type.startsWith("video/");
			const base64Data = await fileToBase64(selectedFile);

			const res = await fetch("/api/ai/gemini/transcribe-call", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					mediaKind: isVideo ? "video" : "audio",
					mimeType: selectedFile.type || (isVideo ? "video/mp4" : "audio/mp3"),
					base64Data,
					fileName: selectedFile.name,
					transcriptionMode,
					counterparty: counterparty.trim() || undefined,
				}),
			});

			const payload = (await res.json()) as {
				success: boolean;
				error?: string;
				data?: CallShieldResponseData;
			};

			if (!res.ok || !payload.success || !payload.data) {
				throw new Error(payload.error || "Failed to analyze recording");
			}

			setResult(payload.data);
		} catch (err) {
			setErrorMsg(
				err instanceof Error ? err.message : "Failed to analyze recording",
			);
		} finally {
			setLoading(false);
		}
	};

	const startLiveShield = async () => {
		setLiveStatus("connecting");
		setErrorMsg(null);
		try {
			const res = await fetch("/api/ai/gemini/live-token", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					mode: "live_transcribe",
					focusArea: counterparty.trim() || "lender or collector call",
				}),
			});
			const payload = (await res.json()) as {
				success: boolean;
				error?: string;
				data?: { token: string; model: string };
			};
			if (!res.ok || !payload.success || !payload.data) {
				throw new Error(
					payload.error || "Unable to start live transcription session",
				);
			}

			const { GoogleGenAI } = await import("@google/genai");
			const ai = new GoogleGenAI({
				apiKey: payload.data.token,
				httpOptions: { apiVersion: "v1beta" },
			});

			const session = await ai.live.connect({
				model: payload.data.model,
				config: {
					responseModalities: ["text"] as unknown as never,
					inputAudioTranscription: {},
				},
				callbacks: {
					onopen: () => setLiveStatus("live"),
					onmessage: (msg) => {
						const sc = msg.serverContent as
							| {
									interimInputTranscription?: { text?: string };
									inputTranscription?: { text?: string };
							  }
							| undefined;
						if (sc?.interimInputTranscription?.text) {
							setInterimCaption(sc.interimInputTranscription.text);
						}
						if (sc?.inputTranscription?.text) {
							const text = sc.inputTranscription.text.trim();
							setInterimCaption("");
							if (text) {
								setFinalCaptions((prev) => [...prev, text]);
							}
						}
					},
					onerror: (err) => {
						setErrorMsg(err?.message || "Live transcription error");
						setLiveStatus("error");
					},
					onclose: () => setLiveStatus("idle"),
				},
			});

			sessionRef.current = session as unknown as LiveTranscribeHandle;

			const mediaStream = await navigator.mediaDevices.getUserMedia({
				audio: {
					channelCount: 1,
					sampleRate: 16000,
					echoCancellation: true,
					noiseSuppression: true,
				},
			});
			streamRef.current = mediaStream;
			const Ctx =
				window.AudioContext ||
				(window as unknown as { webkitAudioContext: typeof AudioContext })
					.webkitAudioContext;
			const micCtx = new Ctx({ sampleRate: 16000 });
			const source = micCtx.createMediaStreamSource(mediaStream);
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
		} catch (err) {
			setErrorMsg(
				err instanceof Error ? err.message : "Could not start Live Call Shield",
			);
			setLiveStatus("error");
		}
	};

	return (
		<div className="p-6 space-y-6">
			<div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-200 dark:border-slate-700 pb-4">
				<div className="flex items-center gap-3">
					<div className="w-10 h-10 rounded-xl bg-amber-600 text-white flex items-center justify-center">
						<PhoneCall className="w-5 h-5" />
					</div>
					<div>
						<h2 className="text-lg font-bold text-gray-900 dark:text-white">
							Lender / Collector Call &amp; Live Shield
						</h2>
						<p className="text-sm text-gray-600 dark:text-slate-300">
							Diarized call transcription (Gemini 3.5 Transcribe), portal
							walkthrough video review, and real-time Live STT captions.
						</p>
					</div>
				</div>
				<div className="flex gap-2">
					<button
						type="button"
						onClick={() => setActiveTab("upload")}
						className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold border ${
							activeTab === "upload"
								? "bg-amber-600 border-amber-600 text-white"
								: "bg-white dark:bg-slate-800 border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-200"
						}`}
					>
						Upload Recording
					</button>
					<button
						type="button"
						onClick={() => setActiveTab("live")}
						className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold border ${
							activeTab === "live"
								? "bg-amber-600 border-amber-600 text-white"
								: "bg-white dark:bg-slate-800 border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-200"
						}`}
					>
						Live Call Shield
					</button>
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

			<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
				<div>
					<label
						htmlFor="call-counterparty"
						className="block text-sm font-medium text-gray-800 dark:text-slate-200 mb-1.5"
					>
						Counterparty or lender name (optional)
					</label>
					<input
						id="call-counterparty"
						type="text"
						value={counterparty}
						onChange={(e) => setCounterparty(e.target.value)}
						placeholder="e.g., Servicer, Debt Collector, Credit Bureau"
						className="w-full rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-gray-900 dark:text-white"
					/>
				</div>

				{activeTab === "upload" && (
					<div>
						<label
							htmlFor="transcription-mode"
							className="block text-sm font-medium text-gray-800 dark:text-slate-200 mb-1.5"
						>
							Transcription mode
						</label>
						<select
							id="transcription-mode"
							value={transcriptionMode}
							onChange={(e) =>
								setTranscriptionMode(e.target.value as "smart" | "verbatim")
							}
							className="w-full rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-gray-900 dark:text-white"
						>
							<option value="smart">Smart (Cleaned &amp; Punctuated)</option>
							<option value="verbatim">Verbatim (Word-for-Word)</option>
						</select>
					</div>
				)}
			</div>

			{activeTab === "upload" ? (
				<div className="space-y-4">
					<label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-gray-300 dark:border-slate-600 bg-gray-50 dark:bg-slate-900/40 p-6 cursor-pointer hover:border-amber-600">
						<Upload className="w-7 h-7 text-amber-600 mb-2" />
						<span className="text-sm font-semibold text-gray-800 dark:text-slate-100">
							{selectedFile
								? selectedFile.name
								: "Choose call audio (.mp3, .wav, .m4a) or portal video (.mp4, .webm)"}
						</span>
						<input
							type="file"
							accept="audio/*,video/mp4,video/webm,video/quicktime"
							onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
							className="sr-only"
						/>
					</label>

					<button
						type="button"
						onClick={analyzeRecording}
						disabled={loading || !selectedFile}
						className="inline-flex items-center gap-2 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 px-5 py-2.5 text-sm font-semibold text-white"
					>
						<ShieldAlert className="w-4 h-4" />
						{loading ? "Transcribing & Scoring..." : "Transcribe & Check Signals"}
					</button>

					{result && (
						<div className="space-y-4 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900/50 p-5">
							<p className="text-sm text-gray-800 dark:text-slate-100">
								{result.extraction.summary}
							</p>
							{result.triage && (
								<div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
									<div className="rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3">
										<span className="font-semibold text-gray-700 dark:text-slate-300">
											FDCPA Review Signal
										</span>
										<p className="text-base font-bold text-gray-900 dark:text-white mt-1">
											{Math.round(
												result.triage.possibleFdcpaSignal.probability * 100,
											)}
											%
										</p>
									</div>
									<div className="rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3">
										<span className="font-semibold text-gray-700 dark:text-slate-300">
											FCRA Dispute Signal
										</span>
										<p className="text-base font-bold text-gray-900 dark:text-white mt-1">
											{Math.round(
												result.triage.possibleFcraDisputeSignal.probability *
													100,
											)}
											%
										</p>
									</div>
									<div className="rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3">
										<span className="font-semibold text-gray-700 dark:text-slate-300">
											Hidden Fee / Discrepancy
										</span>
										<p className="text-base font-bold text-gray-900 dark:text-white mt-1">
											{Math.round(
												result.triage.hiddenFeeOrMisrepresentation
													.probability * 100,
											)}
											%
										</p>
									</div>
								</div>
							)}
							{result.transcript && (
								<div className="rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 text-xs text-gray-800 dark:text-slate-200 whitespace-pre-wrap max-h-[240px] overflow-y-auto">
									{result.transcript}
								</div>
							)}
						</div>
					)}
				</div>
			) : (
				<div className="space-y-4">
					<div className="flex flex-wrap gap-3">
						{liveStatus !== "live" ? (
							<button
								type="button"
								onClick={startLiveShield}
								disabled={liveStatus === "connecting"}
								className="inline-flex items-center gap-2 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 px-5 py-2.5 text-sm font-semibold text-white"
							>
								<Mic className="w-4 h-4" />
								{liveStatus === "connecting"
									? "Connecting Live STT..."
									: "Start Live Call Captioning"}
							</button>
						) : (
							<button
								type="button"
								onClick={stopLiveShield}
								className="inline-flex items-center gap-2 rounded-lg bg-red-600 hover:bg-red-700 px-5 py-2.5 text-sm font-semibold text-white"
							>
								<MicOff className="w-4 h-4" />
								Stop Live Captioning
							</button>
						)}
					</div>
					<div
						aria-live="polite"
						className="min-h-[160px] rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900/50 p-4 space-y-2 text-sm"
					>
						{finalCaptions.length === 0 && !interimCaption ? (
							<p className="text-gray-500 dark:text-slate-400">
								Start Live Call Captioning to stream audio to Gemini 3.5
								Transcribe Live. Always follow local two-party call recording
								consent laws.
							</p>
						) : (
							<>
								{finalCaptions.map((line, i) => (
									<p key={`cap-${i}`} className="text-gray-900 dark:text-white">
										{line}
									</p>
								))}
								{interimCaption && (
									<p className="italic text-gray-500 dark:text-slate-400">
										{interimCaption}
									</p>
								)}
							</>
						)}
					</div>
				</div>
			)}

			<p className="text-xs text-gray-500 dark:text-slate-400">
				Informational FDCPA/FCRA signal indicators only—not legal advice. Consult
				a qualified attorney before taking legal action, and verify call
				recording consent laws in your jurisdiction.
			</p>
		</div>
	);
}

export default gated(GeminiCallShield);
