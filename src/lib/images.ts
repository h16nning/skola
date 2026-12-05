import { m } from '#lib/paraglide/messages.js';

const MAX_SIDE = 1600;
const KEEP_BELOW_BYTES = 500_000;

export async function shrinkImage(file: Blob): Promise<Blob> {
	const bitmap = await createImageBitmap(file);
	const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
	if (scale === 1 && file.size < KEEP_BELOW_BYTES) {
		bitmap.close();
		return file;
	}

	const canvas = document.createElement('canvas');
	canvas.width = Math.round(bitmap.width * scale);
	canvas.height = Math.round(bitmap.height * scale);
	const context = canvas.getContext('2d')!;
	// JPEG has no transparency, so transparent areas would turn black without this.
	context.fillStyle = '#ffffff';
	context.fillRect(0, 0, canvas.width, canvas.height);
	context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
	bitmap.close();

	return new Promise((resolve, reject) =>
		canvas.toBlob(
			(blob) => (blob ? resolve(blob) : reject(new Error(m.lib_could_not_encode_image()))),
			'image/jpeg',
			0.85
		)
	);
}
