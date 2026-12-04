export const POSTER_PATH = '/images/posters/';
export const BUNNY_POSTER_BASE = `https://jumpflix-posters.b-cdn.net${POSTER_PATH}`;
export const POSTER_WIDTH = 1024;
const variantWidths = [160, 256, 384, 512, 768, POSTER_WIDTH];

// The original uploads below predate the 1024px-wide poster pipeline.
const originalWidths: Record<string, number> = {
	'6-underground-poster.webp': 2000,
	'amsterdam-is-dead-poster.webp': 800,
	'berlingo-kipa-swedish-parkour-film.webp': 1080,
	'bound-by-movement-poster.webp': 2000,
	'brick-mansions-poster.webp': 1000,
	'capstone-the-england-project-poster.webp': 1134,
	'district-13-ultimatum-poster.webp': 1000,
	'district-b13-poster.webp': 850,
	'enter-the-breach-2021.webp': 2474,
	'fishboy-and-dr-eel-parkour-freerunning-movie-poster.webp': 1393,
	'free-my-way-documentary.webp': 1753,
	'freerunner-poster.webp': 2000,
	'from-here-to-there-poster.webp': 792,
	'gatecrasher-an-all-women-s-parkour-action-film-poster.webp': 1000,
	'gefam-crackstone-parkour-film-poster.webp': 1440,
	'gefam-tape-vol-1.webp': 576,
	'generation-yamakasi-poster.webp': 1480,
	'gizmo-stylebattle-2026-2026.webp': 1080,
	'goodbye-2026.webp': 1030,
	'join-or-die-seneca-schwartz-parkour-documentary.webp': 300,
	'jump-britain-poster.webp': 600,
	'jump-london-poster.webp': 690,
	'mind-the-gap-parkour-film-2022.webp': 1003,
	'my-playground-poster.webp': 1200,
	'neophyte-a-munich-parkour-project-matttma-poster.webp': 1440,
	'norf-lullaby-parkour-freerunning-movie-poster.webp': 1440,
	'parkour-2009-movie-poster.webp': 600,
	'parkour-changed-our-lives-bbc-three-documentary.webp': 1365,
	'people-in-motion-poster.webp': 500,
	'project-nextgen-parkour-film-poster-2023.webp': 550,
	'ravi-pousseur-proteine-parkour-film-poster-xtc-2025.webp': 600,
	'roof-culture-asia-poster.webp': 1176,
	'run-poster.webp': 875,
	'running-a-family-commit-freerun-documentary.webp': 1000,
	'sabai-sabai-parkour-freerunning-movie-poster.webp': 1440,
	'skills-2010-parkour-film.webp': 600,
	'slide-proj-djinn-2024.webp': 1381,
	'sole-destroyer-poster.webp': 751,
	'storror-supertramps-thailand-poster.webp': 550,
	'team-reality-recognition.webp': 1587,
	'the-manpower-stick-2026.webp': 1077,
	'the-motus-projects-hazel-poster-freerunning.webp': 1440,
	'the-motus-projects-sol-poster.webp': 600,
	'the-motus-projects-spitting-in-the-wind-2018.webp': 1131,
	'tracers-poster.webp': 1000,
	'tru-story-2008.webp': 1086,
	'ultimate-tag-2020-series-poster.webp': 600,
	'wizzy-gang-civilisation.webp': 1708,
	'yamakasi-2001.webp': 600
};

export function posterSources(original: string) {
	const filename = original.split(/[?#]/, 1)[0].split('/').at(-1) ?? '';
	const fullWidth = originalWidths[filename] ?? POSTER_WIDTH;
	const variants = variantWidths
		.filter((width) => width < fullWidth)
		.map((width) => ({
			src: original.replace(POSTER_PATH, `${POSTER_PATH}variants/${width}/`),
			width
		}));
	return { variants, fullWidth };
}

export function responsivePoster(original: string | null | undefined, sizes: string) {
	if (!original?.startsWith(BUNNY_POSTER_BASE)) return {};
	const { variants, fullWidth } = posterSources(original);
	const srcset = [...variants, { src: original, width: fullWidth }]
		.map(({ src, width }) => `${src} ${width}w`)
		.join(', ');
	return { srcset, sizes };
}
