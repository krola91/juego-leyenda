import { NOISE, shaderCanvas } from './webgl';

/*
 * Manchas de tinta en agua. Cada gota se expande con bordes deformados por
 * ruido y se dibuja como luz absorbida, para multiplicarla sobre el papel.
 */

export interface Blot {
	/** Centro, de 0 a 1 respecto a la sección (0,0 = arriba a la izquierda) */
	x: number;
	y: number;
	/** Radio final, respecto al lado corto de la sección */
	size: number;
	/** 0 = solo negra, 1 = solo roja */
	red: number;
	/** Segundo en que cae la gota */
	at: number;
}

const WIDE: Blot[] = [
	{ x: 0.64, y: 0.83, size: 0.21, red: 0.35, at: 0.2 },
	{ x: 0.87, y: 0.47, size: 0.24, red: 1, at: 1.1 },
	{ x: 0.1, y: 0.89, size: 0.16, red: 0.15, at: 2.0 },
	{ x: 0.45, y: 0.15, size: 0.11, red: 0.4, at: 2.8 },
	{ x: 0.33, y: 0.87, size: 0.06, red: 1, at: 3.5 },
	{ x: 0.69, y: 0.22, size: 0.05, red: 0, at: 4.1 },
	{ x: 0.06, y: 0.17, size: 0.07, red: 0.7, at: 4.6 },
];

const TALL: Blot[] = [
	{ x: 0.66, y: 0.87, size: 0.3, red: 0.35, at: 0.2 },
	{ x: 0.84, y: 0.47, size: 0.27, red: 1, at: 1.1 },
	{ x: 0.24, y: 0.17, size: 0.2, red: 0.3, at: 2.0 },
	{ x: 0.14, y: 0.85, size: 0.12, red: 1, at: 2.8 },
	{ x: 0.7, y: 0.14, size: 0.08, red: 0, at: 3.5 },
	{ x: 0.32, y: 0.95, size: 0.06, red: 0.2, at: 4.1 },
];

const SPREAD = 7; // segundos que tarda cada gota en terminar de abrirse
const MAX_PIXELS = 500_000;

const FRAGMENT = `
precision highp float;
uniform vec2 uSize;        // tamaño en px del lienzo
uniform vec4 uBlot;        // x, y, radio (px), rojo
uniform vec3 uState;       // semilla, avance del frente, intensidad

${NOISE}
// El remolino pliega la nube sobre sí misma a medida que se abre
vec2 swirl(vec2 p, float grow, float seed) {
	vec2 s = vec2(seed * 17.3, seed * 9.1);
	vec2 q = p + (vec2(fbm(p * 1.5 + s), fbm(p * 1.5 + s + 31.7)) - .48) * 2.1 * grow;
	return q + (vec2(fbm(q * 3.4 + s + 11.), fbm(q * 3.4 + s + 53.)) - .48) * .85 * grow;
}

// Densidad de una nube de tinta de radio 1 cuyo frente ha llegado a "grow"
float plume(vec2 q, float grow, float seed) {
	vec2 s = vec2(seed * 17.3, seed * 9.1);
	float d = length(q);
	float body = 1. - smoothstep(grow * .1, grow * 1.05, d);
	body *= mix(1., body, grow * .8);
	float veins = 1. - abs(2. * fbm(q * 4.2 + s) - .96) * 2.4;
	float wash = fbm(q * 2.3 - s);
	// Reborde más oscuro donde la tinta se detiene
	float rim = exp(-pow((d - grow * .8) / .07, 2.)) * smoothstep(.1, .6, grow);

	return body * (.55 + 1.5 * wash * wash + .75 * clamp(veins, 0., 1.)) + rim * .22 * wash;
}

void main() {
	vec2 px = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y);
	float seed = uState.x, reach = uState.y, strength = uState.z, tint = uBlot.w;
	vec2 q = swirl((px - uBlot.xy) / uBlot.z, reach, seed);
	float black = 0., red = 0.;

	if (tint < 1.) black = plume(q, reach, seed) * strength * (1. - tint * .35);
	if (tint > 0.) {
		// En las mixtas el rojo asoma por un lado de la negra
		vec2 off = tint < 1. ? vec2(cos(seed * 2.4), sin(seed * 2.4)) * .5 * reach : vec2(0.);
		red = plume(q - off, reach, seed + 20.) * strength * mix(.75, 1., tint);
	}

	gl_FragColor = vec4(exp(-black * vec3(2.3, 2.35, 2.3) - red * vec3(.3, 2.1, 2.)), 1.);
}`;

export function startInk(canvas: HTMLCanvasElement, { wide = WIDE, tall = TALL } = {}) {
	// Sin WebGL la sección se queda en papel limpio y texto
	const shader = shaderCanvas(canvas, FRAGMENT);
	if (!shader) {
		canvas.remove();
		return;
	}
	const { gl, uniform } = shader;
	const uSize = uniform('uSize');
	const uBlot = uniform('uBlot');
	const uState = uniform('uState');

	// Cada mancha multiplica lo que ya hay debajo, como tinta sobre tinta
	gl.enable(gl.BLEND);
	gl.blendFunc(gl.ZERO, gl.SRC_COLOR);
	gl.clearColor(1, 1, 1, 1);

	let blots = wide;
	let elapsed = 0;
	let last = 0;
	let visible = false;
	let frame = 0;

	const end = () => Math.max(...blots.map((blot) => blot.at)) + SPREAD;

	const draw = () => {
		const { width, height } = canvas;
		const unit = Math.min(width, height);
		gl.disable(gl.SCISSOR_TEST);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.enable(gl.SCISSOR_TEST);

		blots.forEach((blot, i) => {
			const age = Math.min((elapsed - blot.at) / SPREAD, 1);
			if (age <= 0) return;
			const grow = 1 - (1 - age) ** 3.5;
			const reach = 0.06 + 0.94 * grow;
			// Al caer es una gota densa; al abrirse se diluye
			const strength = Math.min(age / 0.03, 1) * (2.6 - 1.5 * grow);
			const x = blot.x * width;
			const y = blot.y * height;
			const radius = blot.size * unit;

			// Solo se calculan los píxeles alrededor de la mancha
			const half = Math.ceil(radius * reach * 2.1);
			gl.scissor(Math.floor(x - half), Math.floor(height - y - half), half * 2, half * 2);
			gl.uniform4f(uBlot, x, y, radius, blot.red);
			gl.uniform3f(uState, i + 1, reach, strength);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		});
	};

	const tick = (now: number) => {
		// Espera si una transición todavía tapa la sección
		if (getComputedStyle(canvas).visibility === 'hidden') last = now;
		elapsed += Math.min((now - last) / 1000, 0.25);
		last = now;
		draw();
		frame = visible && elapsed < end() ? requestAnimationFrame(tick) : 0;
	};

	const play = () => {
		if (frame || !visible || elapsed >= end()) return;
		last = performance.now();
		frame = requestAnimationFrame(tick);
	};

	new ResizeObserver(() => {
		const { clientWidth: width, clientHeight: height } = canvas;
		if (!width || !height) return;
		const scale = Math.min(devicePixelRatio, 1.5, Math.sqrt(MAX_PIXELS / (width * height)));
		canvas.width = Math.round(width * scale);
		canvas.height = Math.round(height * scale);
		blots = width > height ? wide : tall;

		gl.viewport(0, 0, canvas.width, canvas.height);
		gl.uniform2f(uSize, canvas.width, canvas.height);
		draw();
	}).observe(canvas);

	if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
		elapsed = Infinity; // manchas ya abiertas, sin animación
		return;
	}

	// Empieza cuando la hoja ocupa buena parte de la pantalla y se pausa al salir
	new IntersectionObserver(
		([entry]) => {
			visible = entry.isIntersecting;
			play();
		},
		{ rootMargin: '0px 0px -45% 0px' },
	).observe(canvas);
}
