export const IMAGE_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export type ImageMimeType = (typeof IMAGE_MIME_TYPES)[number];

/** Some systems give CSV files no type, or Excel's. */
export const documentMimeType = (file: File): string =>
	/\.csv$/i.test(file.name) ? "text/csv" : file.type || "application/pdf";

/** The file's bytes as base64, without the `data:` prefix. */
export function fileToBase64(file: File, failureMessage: string): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => {
			const dataUrl = typeof reader.result === "string" ? reader.result : "";
			resolve(dataUrl.replace(/^data:[^;]+;base64,/, ""));
		};
		reader.onerror = () => reject(new Error(failureMessage));
		reader.readAsDataURL(file);
	});
}

/** Refuses other types: dropping the file quietly would look like it had been used. */
export async function readImageFile(
	file: File,
): Promise<{ mimeType: ImageMimeType; base64Data: string }> {
	const mimeType = IMAGE_MIME_TYPES.find((type) => type === file.type);
	if (!mimeType) throw new Error(`${file.name} can't be used. Choose a PNG, JPEG or WebP image.`);
	return { mimeType, base64Data: await fileToBase64(file, `${file.name} could not be read`) };
}
