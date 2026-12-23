import { NOISE, shaderCanvas } from './webgl';

/*
 * Lluvia de tinta y sangre guiada por el scroll. Caen gotas sueltas, luego
 * regueros, hasta que la pantalla queda cubierta. Tapada del todo, aparece la
 * sección siguiente y la tinta se escurre hacia abajo para descubrirla.
 */

/* En alturas de pantalla; 0 es cuando la sección siguiente llega arriba del todo */
const FALL = [-2.5, -0.1];
const DRAIN = [0, 0.85];
const MAX_PIXELS = 800_000;

const FRAGMENT = `
#extension GL_OES_standard_derivatives : enable
precision highp float;
uniform vec2 uSize;
uniform float uTime;
uniform float uFall;  // 0 seco, 1 todo cubierto
uniform float uDrain; // 0 cubierto, 1 descubierto
${NOISE}
const float BLEND = 52.; // cuánto se funden entre sí las gotas cercanas

// x = suma para la unión suave, y = parte roja
void add(inout vec2 acc, float d, float red) {
	float w = exp(-max(d, -.25) * BLEND);
	acc += vec2(w, w * red);
}
float merged(vec2 acc) { return -log(max(acc.x, 1e-20)) / BLEND; }

float rnd(float cell, float layer, float k) { return hash(vec2(cell * 1.37 + k * 17.1, layer * 9.7 + k * 3.3)); }

void main() {
	vec2 p = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y) / uSize.y;
	float x = p.x + (noise(p * vec2(7., 3.5)) - .5) * .014;
	vec2 ink = vec2(1e-20, 0.);
	vec2 rest = vec2(1e-20, 0.);

	float wave = noise(vec2(p.x * 3.1, 3.)) * .7 + noise(vec2(p.x * 8., 9.)) * .3 - .5;
	float front = -.2 + 1.6 * smoothstep(.5, 1., uFall) + wave * .4;
	add(ink, p.y - front, 0.);
	float edge = -.3 + 2.2 * uDrain * uDrain + wave * .3;
	add(rest, edge - p.y, 0.);

	for (int j = 0; j < 3; j++) {
		float layer = float(j);
		float size = pow(.52, layer);

		// Regueros que bajan desde arriba, más gruesos en la punta
		float n = 4.5 / size;
		for (int o = -1; o <= 1; o++) {
			float c = floor(x * n) + float(o);
			float cx = (c + .2 + .6 * rnd(c, layer, 1.)) / n;
			float r = .042 * size * (.55 + .7 * rnd(c, layer, 2.));
			float red = step(.8, rnd(c, layer, 5.));
			float start = .2 + .5 * rnd(c, layer, 3.);
			float grow = clamp((uFall - start) / (.97 - start), 0., 1.);
			float tip = -.12 + 1.6 * pow(grow, 1.6) * (.5 + .8 * rnd(c, layer, 4.));
			float rr = r * (.74 + .26 * smoothstep(tip - .22, tip - r, p.y));
			add(ink, length(vec2(x - cx, max(p.y - tip + rr, 0.))) - rr, red);

			// Al escurrirse deja hilos colgando por detrás
			float tail = edge - (.06 + .5 * rnd(c, layer, 6.)) * min(uDrain * 4., 1.);
			float tr = r * (.12 + .7 * smoothstep(tail, edge + .05, p.y));
			add(rest, length(vec2(x - cx, max(tail + tr - p.y, 0.))) - tr, red);
		}

		// Gotas sueltas que caen acelerando
		n = 3.6 / size;
		for (int o = -1; o <= 1; o++) {
			float c = floor(p.x * n) + float(o);
			float period = 1.2 + 1.5 * rnd(c, layer, 7.);
			float clock = uTime / period + rnd(c, layer, 8.) * 9.;
			float turn = floor(clock), t = clock - turn;
			float chance = hash(vec2(c + turn * 7.7, layer * 5.1 + 2.));
			if (chance > .05 + .95 * smoothstep(0., .5, uFall)) continue;
			float cx = (c + .15 + .7 * hash(vec2(c * 3.1, turn + layer))) / n;
			float r = .017 * size * (.6 + .6 * hash(vec2(turn, c)));
			float y = -.12 + 1.45 * t * t;
			float len = r * (2.2 + 7. * t);
			float k = clamp((y - p.y) / len, 0., 1.);
			float red = step(.64, hash(vec2(c * 5.3 + layer, turn * 2.9)));
			add(ink, length(vec2(p.x - cx, p.y - y + k * len)) - r * (1. - k * .92), red);
		}
	}

	float d = merged(ink);
	float red = ink.y / ink.x;
	if (uFall >= 1.) d = min(d, -.2);
	if (uDrain > 0.) {
		float e = merged(rest);
		if (e > d) { d = e; red = mix(red, rest.y / rest.x, .7); }
	}

	float px = 1. / uSize.y;
	float alpha = smoothstep(px, -px, d) * step(.0005, uFall);

	// Volumen: el borde se curva y recoge luz, el interior queda plano y mojado
	float slope = 1. - clamp(-d / .013, 0., 1.);
	vec2 g = vec2(dFdx(d), dFdy(d)) * uSize.y;
	g /= max(length(g), 1.);
	vec3 normal = normalize(vec3(g * slope, sqrt(1. - slope * slope * .96)));
	float shine = pow(max(dot(normal, normalize(vec3(-.42, .6, 1.25))), 0.), 70.);
	float rim = pow(1. - normal.z, 2.);
	float sheen = smoothstep(.55, .9, noise(vec2(x * 9., p.y * 1.6 - uTime * .35))) * .018;

	red = smoothstep(.25, .75, red);
	vec3 color = mix(vec3(.016, .016, .014), vec3(.34, .012, .012), red);
	color += shine * step(-.03, d) * mix(vec3(.5, .5, .47), vec3(.75, .32, .28), red);
	color += rim * mix(vec3(.13, .13, .12), vec3(.2, .02, .02), red) + sheen;
	gl_FragColor = vec4(color * alpha, alpha);
}`;

const clamp = (value: number) => Math.min(Math.max(value, 0), 1);
const between = (value: number, [from, to]: number[]) => clamp((value - from) / (to - from));

export function startSpill(root: HTMLElement) {
	const canvas = root.querySelector<HTMLCanvasElement>('[data-spill-ink]')!;
	const shader = shaderCanvas(canvas, FRAGMENT, { alpha: true, extension: 'OES_standard_derivatives' });
	if (!shader) {
		canvas.remove(); // sin WebGL las secciones van una detrás de otra
		return;
	}
	const { gl, uniform } = shader;
	const uSize = uniform('uSize');
	const uTime = uniform('uTime');
	const uFall = uniform('uFall');
	const uDrain = uniform('uDrain');

	root.dataset.live = '';

	let position = NaN;
	let frame = 0;
	let last = 0;

	const target = () => -root.getBoundingClientRect().top / canvas.clientHeight;

	const resize = () => {
		const { clientWidth: width, clientHeight: height } = canvas;
		if (!width || !height) return;
		const scale = Math.min(devicePixelRatio, 1.5, Math.sqrt(MAX_PIXELS / (width * height)));
		canvas.width = Math.round(width * scale);
		canvas.height = Math.round(height * scale);
		gl.viewport(0, 0, canvas.width, canvas.height);
		gl.uniform2f(uSize, canvas.width, canvas.height);
	};

	const tick = (now: number) => {
		const goal = target();
		const dt = Math.min(now - last, 50);
		last = now;
		if (Number.isNaN(position)) position = goal;
		position += (goal - position) * (1 - Math.exp(-dt / 110));

		const fall = between(position, FALL);
		const drain = between(position, DRAIN);
		root.toggleAttribute('data-revealed', fall >= 1 || goal > 0.45);

		gl.uniform1f(uTime, (now / 1000) % 600);
		gl.uniform1f(uFall, fall);
		gl.uniform1f(uDrain, drain);
		gl.drawArrays(gl.TRIANGLES, 0, 3);

		const idle = Math.abs(goal - position) < 0.002 && (fall <= 0 || drain >= 1);
		frame = idle ? 0 : requestAnimationFrame(tick);
	};

	const wake = () => {
		if (frame) return;
		last = performance.now();
		frame = requestAnimationFrame(tick);
	};

	new ResizeObserver(() => {
		resize();
		wake();
	}).observe(canvas);
	addEventListener('scroll', wake, { passive: true });
}
