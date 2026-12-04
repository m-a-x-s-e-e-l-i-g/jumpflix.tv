const metadataLabel =
	'credits?|cast(?:\\s*(?:&|and)\\s*crew)?|crew|athletes?|starring|featuring|director|editor|filmmaker|filming|editing|cinematography|production|camera|gear|filmed by|shot by|edited by|produced by|directed by|music(?: by)?|songs?|soundtrack|tracklist|chapters|timestamps|socials?|instagram|tiktok|links?|website|contact|sponsors?';
const metadataHeading = new RegExp(`^(?:${metadataLabel})\\s*:?$`, 'i');
const creditRole = 'film(?:ed|ing)?|shot|edit(?:ed|ing)?|written|directed|produced|music';
const creditLine = new RegExp(
	`^(?:a )?(?:${creditRole})(?:\\s*(?:&|and|/|,)\\s*(?:${creditRole}))* by\\b`,
	'i'
);
const metadataLine = new RegExp(
	`^(?:(?:${metadataLabel})(?:\\s*[:–—]|\\s+-\\s)|(?:follow|subscribe|support) (?:us|me|to)\\b|(?:instagram|tiktok)\\s+@|\\d{1,2}:\\d{2}(?::\\d{2})?\\s)`,
	'i'
);
const markdownLink = /\[([^\]\n]+)\]\((?:https?:\/\/|www\.)[^\s)]+\)/giu;
const parenthesizedLink = /[ \t]*\([ \t]*(?:https?:\/\/|www\.)[^\s)]+[ \t]*\)/giu;
const webLink =
	/[ \t]*\b(?:https?:\/\/|www\.|(?:youtu\.be|youtube\.com|vimeo\.com|instagram\.com|tiktok\.com|facebook\.com|linktr\.ee)\/)[^\s<>"\])]+/giu;

/** Strip metadata without rephrasing the remaining source text. */
export function cleanImportedDescription(source: string): string {
	const lines: string[] = [];
	let metadataBlock = false;

	for (const line of source.split(/\r\n?|\n/)) {
		const text = line.trim();
		if (!text) {
			metadataBlock = false;
			if (lines.length && lines.at(-1) !== '') lines.push('');
			continue;
		}

		const label = text.replace(/^[*#•–—-]+\s*|\s*[*_]+$/gu, '');
		if (metadataHeading.test(label)) {
			metadataBlock = true;
			continue;
		}
		if (metadataBlock || creditLine.test(label) || metadataLine.test(label)) continue;
		if (/^\[[^\]]+\]\((?:https?:\/\/|www\.)[^\s)]+\)$/iu.test(label)) continue;

		const cleaned = line
			.replace(markdownLink, '$1')
			.replace(parenthesizedLink, '')
			.replace(webLink, (link) => link.match(/[.,!?;:]+$/u)?.[0] ?? '')
			.replace(/(?:^|\s)(?:#[\p{L}\p{N}_]+\s*)+$/u, '')
			.trimEnd();
		if (cleaned !== line.trimEnd() && /^[\p{L}\p{N} ]{1,35}:$/u.test(cleaned.trim())) continue;
		if (!/[\p{L}\p{N}]/u.test(cleaned) || /^(?:\s*@[\w.]+)+\s*$/u.test(cleaned)) continue;
		lines.push(cleaned);
	}

	return lines.join('\n').trim();
}
