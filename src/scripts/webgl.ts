/* Utilidades compartidas por los efectos que se dibujan con un shader. */

const VERTEX = `
attribute vec2 a;
void main() { gl_Position = vec4(a, 0., 1.); }`;

/** Ruido suave en GLSL: `noise(p)` y `fbm(p)`, ambos entre 0 y 1. */
export const NOISE = `
float hash(vec2 p) {
	vec3 q = fract(vec3(p.xyx) * .1031);
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	f = f * f * (3. - 2. * f);
	return mix(
		mix(hash(i), hash(i + vec2(1, 0)), f.x),
		mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

float fbm(vec2 p) {
	float v = 0., a = .5;
	for (int i = 0; i < 5; i++) {
		v += a * noise(p);
		p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3;
		a *= .5;
	}
	return v;
}
`;

/**
 * Prepara un lienzo que se pinta entero con `fragment`. Después basta con
 * `gl.drawArrays(gl.TRIANGLES, 0, 3)`. Devuelve null si no hay WebGL.
 */
export function shaderCanvas(
	canvas: HTMLCanvasElement,
	fragment: string,
	{ alpha = false, extension = '' } = {},
) {
	const gl = canvas.getContext('webgl', { alpha, antialias: false });
	if (!gl || (extension && !gl.getExtension(extension))) return null;

	const program = gl.createProgram()!;
	for (const [type, source] of [
		[gl.VERTEX_SHADER, VERTEX],
		[gl.FRAGMENT_SHADER, fragment],
	] as const) {
		const shader = gl.createShader(type)!;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		gl.attachShader(program, shader);
	}
	gl.linkProgram(program);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
		console.error('No se pudo compilar el shader', gl.getProgramInfoLog(program));
		return null;
	}
	gl.useProgram(program);

	gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
	const corner = gl.getAttribLocation(program, 'a');
	gl.enableVertexAttribArray(corner);
	gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

	return { gl, uniform: (name: string) => gl.getUniformLocation(program, name) };
}
