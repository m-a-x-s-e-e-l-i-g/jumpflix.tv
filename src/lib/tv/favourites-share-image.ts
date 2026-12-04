type Favourite = {
	slot: number;
	card: {
		title: string;
		detail: string;
		thumbnail: string | null;
	};
};

const width = 1080;
const height = 1350;
const ink = '#fff3e7';
const muted = '#d7bebc';
const sans = 'Inter, Arial, sans-serif';
const serif = 'Merriweather, Georgia, serif';

async function loadArtwork(source: string | null, signal: AbortSignal) {
	if (!source) return null;
	try {
		const response = await fetch(source, {
			signal,
			credentials: 'omit',
			referrerPolicy: 'no-referrer'
		});
		return response.ok ? await createImageBitmap(await response.blob()) : null;
	} catch {
		return null;
	}
}

function drawText(
	ctx: CanvasRenderingContext2D,
	value: string,
	x: number,
	y: number,
	maxWidth: number,
	lines = 1
) {
	let rest = value.trim().replace(/\s+/gu, ' ');
	let row = 0;
	for (; row < lines && rest; row++) {
		const characters = Array.from(rest);
		let fit = characters.length;
		while (
			fit > 0 &&
			ctx.measureText(
				characters.slice(0, fit).join('') +
					(row === lines - 1 && fit < characters.length ? '…' : '')
			).width > maxWidth
		) {
			fit--;
		}
		let line = characters.slice(0, fit).join('');
		if (fit < characters.length && row < lines - 1) {
			const breakAt = line.lastIndexOf(' ');
			if (breakAt > 0) line = line.slice(0, breakAt);
		}
		if (row === lines - 1 && line.length < rest.length) line = line.trimEnd() + '…';
		ctx.fillText(line, x, y + row * 37);
		rest = rest.slice(line.length).trimStart();
	}
	return row;
}

export async function renderFavouritesShareImage(
	displayName: string,
	favourites: Favourite[],
	signal: AbortSignal
): Promise<Blob> {
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('Canvas unavailable');

	const picks = [...favourites].sort((a, b) => a.slot - b.slot).slice(0, 4);
	const imageSignal = AbortSignal.any([signal, AbortSignal.timeout(6000)]);
	const [logo, ...artwork] = await Promise.all([
		loadArtwork('/images/jumpflix.webp', imageSignal),
		...picks.map(({ card }) => loadArtwork(card.thumbnail, imageSignal))
	]);

	try {
		signal.throwIfAborted();
		const background = ctx.createLinearGradient(0, 0, width, height);
		background.addColorStop(0, '#39121f');
		background.addColorStop(0.55, '#171421');
		background.addColorStop(1, '#080d18');
		ctx.fillStyle = background;
		ctx.fillRect(0, 0, width, height);
		ctx.textBaseline = 'top';

		ctx.fillStyle = '#ef555d';
		ctx.fillRect(64, 67, 45, 6);
		ctx.fillStyle = ink;
		ctx.font = `700 72px ${serif}`;
		ctx.fillText('Top favourites', 62, 92);
		ctx.fillStyle = muted;
		ctx.font = `500 31px ${sans}`;
		drawText(ctx, displayName, 65, 179, 950);

		const compact = picks.length > 2;
		const posterWidth = compact ? 260 : picks.length === 2 ? 408 : 484;
		const posterHeight = posterWidth * 1.5;
		ctx.textAlign = 'center';
		for (const [index, { slot, card }] of picks.entries()) {
			const isCentered = picks.length === 1 || (picks.length === 3 && index === 2);
			const center = isCentered ? width / 2 : index % 2 === 0 ? 294 : 786;
			const x = center - posterWidth / 2;
			const y = compact ? 233 + 511 * Math.floor(index / 2) : 267;
			const poster = artwork[index];

			ctx.save();
			ctx.beginPath();
			ctx.roundRect(x, y, posterWidth, posterHeight, 14);
			ctx.clip();
			if (poster) {
				const scale = Math.max(posterWidth / poster.width, posterHeight / poster.height);
				const scaledWidth = poster.width * scale;
				const scaledHeight = poster.height * scale;
				ctx.drawImage(
					poster,
					center - scaledWidth / 2,
					y + (posterHeight - scaledHeight) / 2,
					scaledWidth,
					scaledHeight
				);
			} else {
				ctx.fillStyle = '#312530';
				ctx.fillRect(x, y, posterWidth, posterHeight);
				ctx.fillStyle = muted;
				ctx.font = `700 27px ${sans}`;
				ctx.fillText('JUMPFLIX', center, y + posterHeight / 2 - 13);
			}
			ctx.restore();
			ctx.strokeStyle = '#ffffff40';
			ctx.lineWidth = 2;
			ctx.stroke();

			ctx.fillStyle = '#100a12';
			ctx.fillRect(x + 13, y + 13, 46, 44);
			ctx.fillStyle = ink;
			ctx.font = `700 23px ${sans}`;
			ctx.fillText(String(slot), x + 36, y + 24);

			ctx.font = `700 29px ${sans}`;
			const titleY = y + posterHeight + 13;
			const titleLines = drawText(ctx, card.title, center, titleY, 444, 2);
			if (card.detail) {
				ctx.font = `500 20px ${sans}`;
				ctx.fillStyle = muted;
				drawText(ctx, card.detail, center, titleY + titleLines * 37 + 3, 444);
			}
		}

		ctx.fillStyle = '#ffffff40';
		ctx.fillRect(64, 1260, 952, 1);
		if (logo) ctx.drawImage(logo, 66, 1272, 42, 54);
		ctx.textAlign = 'left';
		ctx.fillStyle = ink;
		ctx.font = `800 31px ${sans}`;
		ctx.fillText('JUMPFLIX.TV', logo ? 124 : 65, 1285);

		return await new Promise((resolve, reject) =>
			canvas.toBlob(
				(blob) => (blob ? resolve(blob) : reject(new Error('PNG unavailable'))),
				'image/png'
			)
		);
	} finally {
		logo?.close();
		for (const image of artwork) image?.close();
	}
}
