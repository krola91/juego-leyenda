/*
 * Máquina de escribir. El texto ocupa su sitio desde el principio y las letras
 * se van destapando, así que nada se mueve mientras se escribe. Los lectores de
 * pantalla reciben la frase entera de una vez.
 */

interface Options {
	/** Milisegundos por letra */
	pace?: number;
	/** Si devuelve true, escribe mucho más rápido */
	hurry?: () => boolean;
}

const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const latest = new WeakMap<HTMLElement, symbol>();

const span = (className: string, text = '') => {
	const element = document.createElement('span');
	element.className = className;
	element.textContent = text;
	return element;
};

/* Resuelve cuando el elemento está en pantalla y ninguna transición lo oculta. */
function onScreen(element: HTMLElement) {
	return new Promise<void>((resolve) => {
		let timer = 0;
		const observer = new IntersectionObserver(
			([entry]) => {
				clearInterval(timer);
				if (!entry.isIntersecting) return;
				const check = () => {
					if (getComputedStyle(element).visibility === 'hidden') return;
					clearInterval(timer);
					observer.disconnect();
					resolve();
				};
				timer = window.setInterval(check, 120);
				check();
			},
			{ rootMargin: '0px 0px -12% 0px' },
		);
		observer.observe(element);
	});
}

/**
 * Coloca `text` en el elemento, todavía invisible, y devuelve la función que lo
 * escribe. Si entretanto se coloca otro texto, la función antigua no hace nada.
 */
export function compose(
	element: HTMLElement,
	text = element.textContent!.trim().replace(/\s+/g, ' '),
	{ pace = 36, hurry }: Options = {},
) {
	const id = Symbol();
	latest.set(element, id);
	element.dataset.composed = '';

	if (still) {
		element.textContent = text;
		return async () => {};
	}

	const chars: HTMLElement[] = [];
	const visual = span('typed');
	visual.setAttribute('aria-hidden', 'true');
	text.split(' ').forEach((word, i) => {
		if (i) visual.append(' ');
		const group = span('word');
		for (const letter of word) {
			const char = span('char', letter);
			char.style.setProperty('--n', String(chars.length));
			chars.push(char);
			group.append(char);
		}
		visual.append(group);
	});
	element.replaceChildren(span('sr-only', text), visual);

	return async () => {
		await onScreen(element);
		await new Promise<void>((resolve) => {
			let next = 0;
			let wait = 0;
			let last = performance.now();

			const tick = (now: number) => {
				if (latest.get(element) !== id) return resolve();
				wait -= Math.min(now - last, 100) * (hurry?.() ? 5 : 1);
				last = now;
				while (wait <= 0 && next < chars.length) {
					chars[next - 1]?.classList.remove('now');
					const char = chars[next++];
					char.classList.add('on', 'now');
					// Ritmo humano: irregular y con pausas en la puntuación
					wait += pace * (0.6 + Math.random() * 0.8);
					if (/[.:]/.test(char.textContent!)) wait += pace * 9;
					else if (char.textContent === ',') wait += pace * 4;
				}
				if (next < chars.length || wait > 0) return requestAnimationFrame(tick);
				chars[next - 1]?.classList.remove('now');
				resolve();
			};
			requestAnimationFrame(tick);
		});
	};
}

/** Escribe varios textos seguidos, cada uno cuando acaba el anterior. */
export async function typeInOrder(elements: Iterable<HTMLElement>, options?: Options) {
	const plays = [...elements].map((element) => compose(element, undefined, options));
	for (const play of plays) await play();
}
