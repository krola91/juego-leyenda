/*
 * Rasgadura de papel guiada por el scroll. Primero aparece una grieta vertical
 * en el centro y después los dos bordes se separan hasta salir de la pantalla.
 */

/* Tramos de la escena, en alturas de pantalla recorridas con el scroll */
const RIP = 2.6; // rasgar el papel y mostrar al demonio entero
const ASIDE = [2.7, 3.5]; // el demonio se aparta
const TELL = [3.25, 4.35]; // aparece el texto

const STEP = 6; // px entre puntos del borde
const CRACK_END = 0.22; // tramo del scroll en que solo crece la grieta
const OPEN_START = 0.14;
const OPEN_END = 0.78; // a partir de aquí se ve al demonio entero

const clamp = (value: number) => Math.min(Math.max(value, 0), 1);
const between = (value: number, [from, to]: number[]) => clamp((value - from) / (to - from));
const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/* Ruido con semilla: el borde es siempre el mismo y no tiembla al hacer scroll. */
function randomFrom(seed: number) {
	let s = seed;
	return () => {
		s = (s * 16807) % 2147483647;
		return s / 2147483647;
	};
}

/* Paseo aleatorio amortiguado, más o menos entre -1 y 1. */
function wander(length: number, seed: number, memory: number) {
	const random = randomFrom(seed);
	const gain = Math.sqrt(1 - memory * memory) * 1.6;
	let value = 0;
	return Array.from({ length }, () => (value = value * memory + (random() - 0.5) * gain));
}

export function startRip(root: HTMLElement) {
	const find = <T extends Element>(name: string) => root.querySelector<T>(`[data-rip-${name}]`)!;
	const page = find<HTMLElement>('page');
	const stage = find<HTMLElement>('stage');
	const hole = find<HTMLElement>('hole');
	const gloom = find<HTMLElement>('gloom');
	const shade = find<SVGPathElement>('shade');
	const fibre = find<SVGPathElement>('fibre');

	root.dataset.live = '';

	let width = 0;
	let height = 0;
	let count = 0;
	let spine: number[] = [];
	let sides: { wave: number[]; jag: number[]; fray: number[] }[] = [];

	const measure = () => {
		root.style.setProperty('--page-height', `${page.offsetHeight}px`);
		width = stage.clientWidth;
		height = stage.clientHeight;
		const needed = Math.ceil(height / STEP) + 3;
		if (needed === count) return;
		count = needed;
		spine = wander(count, 4021, 0.985);
		sides = [913, 5557].map((seed) => ({
			wave: wander(count, seed, 0.96),
			jag: wander(count, seed + 71, 0.55),
			fray: wander(count, seed + 193, 0.8).map(Math.abs),
		}));
	};

	/* Devuelve el hueco y el borde exterior de fibras como trazados SVG. */
	const outline = (halfWidth: number, halfHeight: number) => {
		const middle = height / 2;
		const inner: string[][] = [[], []];
		const outer: string[][] = [[], []];

		for (let i = 0; i < count; i++) {
			const y = (i - 1) * STEP;
			const t = Math.abs(y - middle) / halfHeight;
			if (t >= 1) continue;
			const open = halfWidth * (1 - t ** 1.8);
			const rough = Math.min(open / 26, 1);
			const centre = width / 2 + spine[i] * Math.min(width * 0.035, 46);

			sides.forEach(({ wave, jag, fray }, side) => {
				const direction = side ? 1 : -1;
				const reach = open + (wave[i] * 26 + jag[i] * 7) * rough;
				const fringe = (3 + fray[i] * 26) * rough;
				inner[side].push(`${(centre + direction * reach).toFixed(1)} ${y}`);
				outer[side].push(`${(centre + direction * (reach + fringe)).toFixed(1)} ${y}`);
			});
		}

		const close = ([left, right]: string[][]) =>
			left.length > 1 ? `M${left.concat(right.reverse()).join('L')}Z` : '';
		return { inner: close(inner), outer: close(outer) };
	};

	const paint = (screens: number) => {
		const progress = clamp(screens / RIP);
		const crack = clamp(progress / CRACK_END);
		const open = clamp((progress - OPEN_START) / (OPEN_END - OPEN_START));
		const started = progress > 0.002;
		const finished = open >= 1;

		hole.style.visibility = started ? 'visible' : 'hidden';

		if (!started || finished) {
			hole.style.clipPath = 'none';
			shade.setAttribute('d', '');
			fibre.setAttribute('d', '');
		} else {
			const halfHeight = height * (0.44 * (1 - (1 - crack) ** 2) + 1.4 * open ** 1.5);
			const halfWidth = 4 + crack * 12 + width * 0.72 * open ** 2.1 + 60 * open;
			const { inner, outer } = outline(halfWidth, halfHeight);
			hole.style.clipPath = inner ? `path('${inner}')` : 'inset(50%)';
			shade.setAttribute('d', outer);
			fibre.setAttribute('d', outer + inner);
		}

		// El demonio avanza desde el fondo mientras el hueco se abre
		const arrive = 1 - (1 - clamp(progress / 0.85)) ** 2;
		hole.style.setProperty('--arrive', arrive.toFixed(4));
		hole.style.setProperty('--aside', smooth(between(screens, ASIDE)).toFixed(4));
		const tell = between(screens, TELL);
		hole.style.setProperty('--tell', tell.toFixed(3));
		hole.style.setProperty('--telling', tell > 0 ? 'visible' : 'hidden');
		gloom.style.opacity = (0.5 * (1 - arrive)).toFixed(3);
	};

	let current = -1;
	let target = 0;
	let frame = 0;
	let last = 0;

	const tick = (now: number) => {
		const dt = Math.min(now - last, 50);
		last = now;
		current += (target - current) * (1 - Math.exp(-dt / 90));
		if (Math.abs(target - current) < 0.001) current = target;
		paint(current);
		frame = current === target ? 0 : requestAnimationFrame(tick);
	};

	const update = () => {
		const runway = root.lastElementChild as HTMLElement;
		const left = root.getBoundingClientRect().bottom - height;
		target = Math.max(0, Math.min(runway.offsetHeight, runway.offsetHeight - left) / height);
		if (current < 0) paint((current = target));
		if (frame || current === target) return;
		last = performance.now();
		frame = requestAnimationFrame(tick);
	};

	const resize = () => {
		measure();
		update();
		paint(current);
	};

	const observer = new ResizeObserver(resize);
	observer.observe(page);
	observer.observe(stage);
	addEventListener('scroll', update, { passive: true });
	resize();
}
