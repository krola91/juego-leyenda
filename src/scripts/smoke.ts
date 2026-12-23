import { NOISE, shaderCanvas } from './webgl';

/* Humo oscuro que deriva despacio. Es difuso, así que se dibuja a poca resolución. */

const SCALE = 0.5; // resolución respecto al tamaño en pantalla
const FRAME = 1000 / 30; // a 30 fps basta para un movimiento tan lento
const SPEED = 1; // 2 = el doble de rápido
const DENSITY = 0.17; // cuánto aclara el fondo

const FRAGMENT = `
precision highp float;
uniform vec2 uSize;
uniform float uTime;
${NOISE}
void main() {
	vec2 p = gl_FragCoord.xy / min(uSize.x, uSize.y) * 1.5;
	float t = uTime * .035;

	// El humo sube y se enrosca sobre sí mismo
	vec2 drift = vec2(t * .35, -t);
	vec2 curl = vec2(fbm(p * 1.1 + drift), fbm(p * 1.1 + drift.yx + 19.4)) - .48;
	vec2 q = p + curl * 1.7;
	vec2 fold = vec2(fbm(q * 1.6 - drift * .8 + 5.2), fbm(q * 1.6 + drift + 41.)) - .48;
	float smoke = fbm(q * vec2(1.5, 1.1) + fold * 1.5 + drift);

	smoke = smoothstep(.36, .82, smoke);
	vec3 color = vec3(7., 7., 5.) / 255. + smoke * ${DENSITY.toFixed(3)} * vec3(1., .97, .9);
	// Grano mínimo para que el degradado oscuro no haga bandas
	color += (hash(gl_FragCoord.xy + fract(uTime) * 61.) - .5) * 1.6 / 255.;
	gl_FragColor = vec4(color, 1.);
}`;

export function startSmoke(canvas: HTMLCanvasElement) {
	const shader = shaderCanvas(canvas, FRAGMENT);
	if (!shader) {
		canvas.remove(); // sin WebGL queda el negro liso
		return;
	}
	const { gl, uniform } = shader;
	const uSize = uniform('uSize');
	const uTime = uniform('uTime');

	let time = 40;
	let last = 0;
	let frame = 0;

	const draw = () => {
		gl.uniform1f(uTime, time);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	};

	const tick = (now: number) => {
		frame = requestAnimationFrame(tick);
		const dt = now - last;
		if (dt < FRAME - 4) return;
		last = now;
		// Mientras el papel sigue entero no hay nada que dibujar
		if (getComputedStyle(canvas).visibility === 'hidden') return;
		time += (Math.min(dt, 100) / 1000) * SPEED;
		draw();
	};

	new ResizeObserver(() => {
		canvas.width = Math.max(1, Math.round(canvas.clientWidth * SCALE));
		canvas.height = Math.max(1, Math.round(canvas.clientHeight * SCALE));
		gl.viewport(0, 0, canvas.width, canvas.height);
		gl.uniform2f(uSize, canvas.width, canvas.height);
		draw();
	}).observe(canvas);

	if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; // humo quieto

	new IntersectionObserver(([entry]) => {
		cancelAnimationFrame(frame);
		if (entry.isIntersecting) frame = requestAnimationFrame(tick);
	}).observe(canvas);
}
