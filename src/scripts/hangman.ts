import { compose } from './typewriter';

/* Juego del ahorcado. Las palabras llegan del HTML; aquí solo están las reglas. */

interface Word {
	word: string;
	hint: string;
}

const plain = (text: string) =>
	text
		.toUpperCase()
		.replace(/Ñ/g, '\u0001')
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.replace(/\u0001/g, 'Ñ');

export function startHangman(root: HTMLElement) {
	const find = <T extends HTMLElement>(name: string) =>
		root.querySelector<T>(`[data-game-${name}]`)!;
	const words: Word[] = JSON.parse(root.dataset.words!);
	const hint = find('hint');
	const slots = find('slots');
	const status = find('status');
	const again = find<HTMLButtonElement>('again');
	const scene = find('scene');
	const keys = [...root.querySelectorAll<HTMLButtonElement>('[data-key]')];
	const parts = [...root.querySelectorAll<HTMLElement>('[data-part]')];
	const chances = Math.max(...parts.map((part) => Number(part.dataset.part)));

	// El título se escribe una vez; pista y mensajes, cada vez que cambian
	const title = compose(find('title'), undefined, { pace: 90 })();
	const say = (text: string) => compose(status, text, { pace: 16 });

	let bag: Word[] = [];
	let current: Word;
	let misses = 0;
	let over = false;

	const show = () => {
		parts.forEach((part) => part.classList.toggle('on', Number(part.dataset.part) <= misses));
		scene.setAttribute(
			'aria-label',
			misses ? `Dibujo del ahorcado: ${misses} de ${chances} partes` : 'Dibujo del ahorcado, vacío',
		);
	};

	const describe = () => {
		const letters = [...slots.children].map((slot) => slot.textContent || 'vacía');
		slots.setAttribute('aria-label', `Palabra de ${letters.length} letras: ${letters.join(', ')}`);
	};

	const finish = (won: boolean) => {
		over = true;
		root.dataset.result = won ? 'won' : 'lost';
		say(
			won
				? 'Has ganado. Por esta noche, despiertas.'
				: `Has perdido. La palabra era ${current.word.toLowerCase()}, y ya hay alguien en tu cama.`,
		)();
		if (!won) {
			[...slots.children].forEach((slot, i) => {
				if (slot.textContent) return;
				slot.textContent = current.word[i].toUpperCase();
				slot.classList.add('missed');
			});
		}
		describe();
		keys.forEach((key) => (key.disabled = true));
		again.hidden = false;
	};

	const guess = (letter: string) => {
		const key = keys.find((item) => item.dataset.key === letter);
		if (over || !key || key.disabled) return;
		key.disabled = true;

		const answer = [...plain(current.word)];
		if (answer.includes(letter)) {
			key.classList.add('hit');
			answer.forEach((char, i) => {
				if (char === letter) slots.children[i].textContent = current.word[i].toUpperCase();
			});
			describe();
			if ([...slots.children].every((slot) => slot.textContent)) return finish(true);
			say(`La ${letter} está.`)();
		} else {
			key.classList.add('miss');
			misses++;
			show();
			if (misses >= chances) return finish(false);
			const left = chances - misses;
			const rest = left === 1 ? 'Te queda un error' : `Te quedan ${left} errores`;
			say(`La ${letter} no está. ${rest}.`)();
		}
	};

	const deal = () => {
		// Se reparten todas las palabras antes de repetir ninguna
		if (!bag.length) {
			bag = words.filter((item) => item !== current).sort(() => Math.random() - 0.5);
		}
		current = bag.pop()!;
		misses = 0;
		over = false;
		delete root.dataset.result;
		again.hidden = true;
		slots.style.setProperty('--count', String(current.word.length));
		slots.replaceChildren(...[...current.word].map(() => document.createElement('span')));
		describe();
		keys.forEach((key) => {
			key.disabled = false;
			key.classList.remove('hit', 'miss');
		});
		show();
		guess(plain(current.word)[0]); // la primera letra siempre va de regalo

		const writeHint = compose(hint, current.hint, { pace: 30 });
		const writeRules = say(`Puedes fallar ${chances - 1} veces. A la séptima, pierdes.`);
		title.then(writeHint).then(writeRules);
	};

	keys.forEach((key) => key.addEventListener('click', () => guess(key.dataset.key!)));
	again.addEventListener('click', () => {
		deal();
		keys.find((key) => !key.disabled)?.focus({ preventScroll: true });
	});

	// Con teclado físico se puede escribir directamente si el juego está a la vista
	let inView = false;
	new IntersectionObserver(([entry]) => (inView = entry.isIntersecting), {
		rootMargin: '-45% 0px',
	}).observe(root);
	addEventListener('keydown', (event) => {
		if (!inView || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
		if (getComputedStyle(root).visibility === 'hidden') return;
		if (event.key.length === 1) guess(plain(event.key));
	});

	deal();
}
