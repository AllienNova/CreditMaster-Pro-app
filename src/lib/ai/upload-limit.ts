import { z } from "zod";
import { MAX_MEDIA_BYTES } from "@/lib/ai/gemini-multimodal-service";

const inMb = (bytes: number) => bytes / (1024 * 1024);

export const TOTAL_UPLOAD_MESSAGE = `Files must total ${inMb(MAX_MEDIA_BYTES)} MB or less`;

/** Base64 is a third larger than the file, plus room for a data URI prefix. */
const BASE64_ALLOWANCE = 1.45;

/** A base64 file in a request body. The message is shown to the user. */
export const uploadedFile = (maxBytes: number) =>
	z
		.string()
		.min(1, "The file is empty")
		.max(Math.ceil(maxBytes * BASE64_ALLOWANCE), `Each file must be ${inMb(maxBytes)} MB or less`);

/** Per-file limits alone would let one request carry many times what the provider accepts inline. */
export function withinTotalUploadLimit(files: ReadonlyArray<{ base64Data: string }>): boolean {
	const bytes = files.reduce((sum, file) => sum + Buffer.byteLength(file.base64Data, "base64"), 0);
	return bytes <= MAX_MEDIA_BYTES;
}
