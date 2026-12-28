"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, PhoneCall, ShieldAlert, Upload } from "lucide-react";
import { fileToBase64 } from "@/components/ai/read-file";
import { gated, useAllowed } from "@/components/ai/GeminiGate";
import { postGemini } from "@/components/ai/gemini-request";
import {
	MIC_MIME_TYPE,
	startMicCapture,
	type MicCapture,
} from "@/components/ai/mic-capture";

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

/** Browsers report some recordings under older names that the server does not list. */
const RECORDING_MIME_ALIASES: Record<string, string> = {
	"audio/x-m4a": "audio/m4a",
	"audio/x-wav": "audio/wav",
	"audio/vnd.wave": "audio/wav",
	"": "audio/mp3",
};

const recordingMimeType = (file: File) => RECORDING_MIME_ALIASES[file.type] ?? file.type;

function GeminiCallShield() {
	const canUpload = useAllowed("documents");
	const [activeTab, setActiveTab] = useState<"upload" | "live">(
		canUpload ? "upload" : "live",
	);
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
	const micRef = useRef<MicCapture | null>(null);
	// Counts starts and stops. Work that began under an older number belongs to
	// a call that has ended, and has to release what it opened.
	const runRef = useRef(0);

	const releaseLiveShield = useCallback(() => {
		runRef.current += 1;
		micRef.current?.stop();
		micRef.current = null;
		const session = sessionRef.current;
		sessionRef.current = null;
		try {
			session?.sendRealtimeInput({ audioStreamEnd: true });
			session?.close();
		} catch {
			// The socket is already closed.
		}
	}, []);

	const stopLiveShield = useCallback(() => {
		releaseLiveShield();
		setInterimCaption("");
		setLiveStatus("idle");
	}, [releaseLiveShield]);

	useEffect(() => releaseLiveShield, [releaseLiveShield]);

	const analyzeRecording = async () => {
		if (!selectedFile) {
			setErrorMsg("Select an audio or portal screen-recording video first.");
			return;
		}
		setLoading(true);
		setErrorMsg(null);

		try {
			const isVideo = selectedFile.type.startsWith("video/");
			const base64Data = await fileToBase64(selectedFile, "Could not read recording");

			const data = await postGemini<CallShieldResponseData>(
				"/api/ai/gemini/transcribe-call",
				{
					mediaKind: isVideo ? "video" : "audio",
					mimeType: recordingMimeType(selectedFile),
					base64Data,
					fileName: selectedFile.name,
					transcriptionMode,
					counterparty: counterparty.trim() || undefined,
				},
				"Failed to analyze recording",
			);

			setResult(data);
		} catch (err) {
			setErrorMsg(
				err instanceof Error ? err.message : "Failed to analyze recording",
			);
		} finally {
			setLoading(false);
		}
	};

	const startLiveShield = async () => {
		releaseLiveShield();
		const run = runRef.current;
		const isCurrent = () => runRef.current === run;
		const fail = (message: string) => {
			if (!isCurrent()) return;
			releaseLiveShield();
			setErrorMsg(message);
			setLiveStatus("error");
		};
		setLiveStatus("connecting");
		setErrorMsg(null);
		try {
			const { token, model } = await postGemini<{
				token: string;
				model: string;
			}>(
				"/api/ai/gemini/live-token",
				{ mode: "live_transcribe" },
				"Unable to start live transcription session",
			);
			const { GoogleGenAI } = await import("@google/genai");
			if (!isCurrent()) return;
			const ai = new GoogleGenAI({
				apiKey: token,
				httpOptions: { apiVersion: "v1beta" },
			});

			const session = (await ai.live.connect({
				model,
				config: {
					responseModalities: ["text"] as unknown as never,
					inputAudioTranscription: {},
				},
				callbacks: {
					onopen: () => {
						if (isCurrent()) setLiveStatus("live");
					},
					onmessage: (msg) => {
						if (!isCurrent()) return;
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
					onerror: (err) => fail(err?.message || "Live transcription error"),
					onclose: () => {
						if (isCurrent()) stopLiveShield();
					},
				},
			})) as unknown as LiveTranscribeHandle;
			if (!isCurrent()) {
				session.close();
				return;
			}
			sessionRef.current = session;

			const mic = await startMicCapture((data) =>
				sessionRef.current?.sendRealtimeInput({
					audio: { data, mimeType: MIC_MIME_TYPE },
				}),
			);
			if (!isCurrent()) {
				mic.stop();
				return;
			}
			micRef.current = mic;
		} catch (err) {
			fail(
				err instanceof Error ? err.message : "Captions could not be started",
			);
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
							Lender and Collector Call Notes
						</h2>
						<p className="text-sm text-gray-600 dark:text-slate-300">
							Get a transcript of a call with each speaker marked, see what was
							promised, or caption a call while it happens.
						</p>
					</div>
				</div>
				{canUpload && (
					<div className="flex gap-2">
						<button
							type="button"
							aria-pressed={activeTab === "upload"}
							onClick={() => setActiveTab("upload")}
							className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold border ${
								activeTab === "upload"
									? "bg-amber-600 border-amber-600 text-white"
									: "bg-white dark:bg-slate-800 border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-200"
							}`}
						>
							Upload a recording
						</button>
						<button
							type="button"
							aria-pressed={activeTab === "live"}
							onClick={() => setActiveTab("live")}
							className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold border ${
								activeTab === "live"
									? "bg-amber-600 border-amber-600 text-white"
									: "bg-white dark:bg-slate-800 border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-200"
							}`}
						>
							Caption a live call
						</button>
					</div>
				)}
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
						Who is the call with? (optional)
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
							<option value="smart">Easy to read (tidied up)</option>
							<option value="verbatim">Word for word</option>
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
						{loading ? "Transcribing…" : "Transcribe and check"}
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
											Possible collector rule problem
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
											Possible credit report error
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
											Possible hidden fee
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
									? "Connecting…"
									: "Start captions"}
							</button>
						) : (
							<button
								type="button"
								onClick={stopLiveShield}
								className="inline-flex items-center gap-2 rounded-lg bg-red-600 hover:bg-red-700 px-5 py-2.5 text-sm font-semibold text-white"
							>
								<MicOff className="w-4 h-4" />
								Stop captions
							</button>
						)}
					</div>
					<div
						aria-live="polite"
						className="min-h-[160px] rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900/50 p-4 space-y-2 text-sm"
					>
						{finalCaptions.length === 0 && !interimCaption ? (
							<p className="text-gray-500 dark:text-slate-400">
								Start captions to turn the call into text as people speak. The
								audio goes to Google while captions are on. Many states need
								everyone on the call to agree first.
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
				These checks can be wrong and are not legal advice. Talk to a lawyer
				before taking legal action, and check the call recording law in your
				state.
			</p>
		</div>
	);
}

export default gated(GeminiCallShield);
