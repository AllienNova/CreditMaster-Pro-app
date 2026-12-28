/**
 * Microphone capture for live sessions: 16 kHz mono PCM in base64 chunks.
 *
 * One owner for the tracks, the processor and the audio context, so a caller
 * cannot release one and leave the microphone recording.
 */

const SAMPLE_RATE = 16_000;
const BUFFER_SIZE = 2048;
export const MIC_MIME_TYPE = `audio/pcm;rate=${SAMPLE_RATE}`;

export interface MicCapture {
	stop: () => void;
}

export function createAudioContext(sampleRate: number): AudioContext | null {
	const Ctx =
		window.AudioContext ||
		(window as unknown as { webkitAudioContext?: typeof AudioContext })
			.webkitAudioContext;
	return Ctx ? new Ctx({ sampleRate }) : null;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
	let binary = "";
	for (const byte of new Uint8Array(buffer)) {
		binary += String.fromCharCode(byte);
	}
	return btoa(binary);
}

function toPcmBase64(input: Float32Array): string {
	const pcm = new Int16Array(input.length);
	for (let i = 0; i < input.length; i++) {
		const sample = Math.max(-1, Math.min(1, input[i]));
		pcm[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
	}
	return arrayBufferToBase64(pcm.buffer);
}

function stopTracks(stream: MediaStream): void {
	for (const track of stream.getTracks()) {
		track.stop();
	}
}

/** Rejects when permission is denied or audio is unavailable. */
export async function startMicCapture(
	onChunk: (base64Pcm: string) => void,
): Promise<MicCapture> {
	const stream = await navigator.mediaDevices.getUserMedia({
		audio: {
			channelCount: 1,
			sampleRate: SAMPLE_RATE,
			echoCancellation: true,
			noiseSuppression: true,
		},
	});
	try {
		const context = createAudioContext(SAMPLE_RATE);
		if (!context) throw new Error("Audio is not supported in this browser.");
		const processor = context.createScriptProcessor(BUFFER_SIZE, 1, 1);
		processor.onaudioprocess = (event) =>
			onChunk(toPcmBase64(event.inputBuffer.getChannelData(0)));
		context.createMediaStreamSource(stream).connect(processor);
		processor.connect(context.destination);
		return {
			stop: () => {
				processor.onaudioprocess = null;
				processor.disconnect();
				stopTracks(stream);
				void context.close();
			},
		};
	} catch (error) {
		stopTracks(stream);
		throw error;
	}
}
