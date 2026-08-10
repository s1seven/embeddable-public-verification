const MAX_PDF_BYTES = 20 * 1024 * 1024;
const EMBEDDED_CERT_NAME = "dmp.json";

// pdfjs-dist v6: getAttachments() returns a Map of metadata; the content is
// fetched separately via doc.getAttachmentContent(key).
type PdfAttachment = { filename: string; content?: Uint8Array };

export type PdfExtractionErrorCode = "not-pdf" | "too-large" | "no-attachment" | "not-json" | "not-found";

export class PdfExtractionError extends Error {
	constructor(readonly code: PdfExtractionErrorCode, message: string) {
		super(message);
		this.name = "PdfExtractionError";
	}
}

function selectCertificateKey(attachments: Map<string, PdfAttachment> | null): string {
	const entries = attachments ? Array.from(attachments.entries()) : [];
	if (entries.length === 0) {
		throw new PdfExtractionError("no-attachment", "This PDF has no embedded certificate.");
	}
	const named = entries.find(([, entry]) => entry.filename === EMBEDDED_CERT_NAME);
	if (named) {
		return named[0];
	}
	const jsonEntries = entries.filter(([, entry]) => entry.filename.toLowerCase().endsWith(".json"));
	if (jsonEntries.length === 1) {
		return jsonEntries[0][0];
	}
	throw new PdfExtractionError("not-found", "Could not find the certificate in this PDF.");
}

/** Extracts the embedded JSON certificate from a notarized PDF and returns it as raw text. */
export async function extractCertificateFromPdf(file: File): Promise<string> {
	const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
	if (!isPdf) {
		throw new PdfExtractionError("not-pdf", "Please upload a PDF certificate.");
	}
	if (file.size > MAX_PDF_BYTES) {
		throw new PdfExtractionError("too-large", "This file is too large to verify here.");
	}

	const pdfjsLib = await import("pdfjs-dist");
	if (import.meta.env?.DEV) {
		// The vite dev server serves the worker straight from node_modules
		pdfjsLib.GlobalWorkerOptions.workerSrc = "/node_modules/pdfjs-dist/build/pdf.worker.min.mjs";
	} else {
		// In production the worker ships next to the built component files; resolve it
		// relative to this chunk. The variable indirection keeps Vite's asset analysis
		// from rewriting `import.meta.url` to `self.location` (page-relative, wrong
		// when the component is served from a different directory than the host page).
		const moduleUrl = import.meta.url;
		pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("pdf.worker.min.mjs", moduleUrl).href;
	}

	const data = new Uint8Array(await file.arrayBuffer());
	const loadingTask = pdfjsLib.getDocument({ data });
	try {
		const doc = await loadingTask.promise;
		const attachments = (await doc.getAttachments()) as Map<string, PdfAttachment> | null;
		const key = selectCertificateKey(attachments);
		const content: Uint8Array | null = attachments.get(key).content ?? (await doc.getAttachmentContent(key));
		if (!content) {
			throw new PdfExtractionError("no-attachment", "This PDF has no embedded certificate.");
		}
		const text = new TextDecoder().decode(content);
		try {
			JSON.parse(text);
		} catch {
			throw new PdfExtractionError("not-json", "The embedded certificate is not valid JSON.");
		}
		return text;
	} finally {
		await loadingTask.destroy();
	}
}
