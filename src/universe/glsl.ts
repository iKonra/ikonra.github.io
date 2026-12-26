// Fragmentos GLSL compartidos por los shaders del universo.

export const hash = /* glsl */ `
float hash11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
vec3 hash33(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
`

/** Volumen de ruido horneado (noise.ts): 32 celdas por lado, 4 muestras por celda. La ventana arranca en NOISE_MIN. */
export const NOISE_CELLS = 32
export const NOISE_SIZE = NOISE_CELLS * 4
export const NOISE_MIN = -12

/** Ruido de gradiente 3D exacto. Es el de siempre (hash33 en las 8 esquinas), pero con las cuentas factorizadas:
 *  lo que depende de un solo eje se calcula una vez y las esquinas van de a cuatro. Mismo dibujo, un tercio menos de operaciones.
 *  `wrap` repite la red cada tantas celdas (solo para hornear el volumen). */
const gradient = (name: string, wrap = '') => /* glsl */ `
float ${name}(vec3 x){
  vec3 i = floor(x), f = x - i, u = f * f * f * (f * (f * 6. - 15.) + 10.), j = i + 1.;
  ${wrap}
  const vec3 K = vec3(.1031, .1030, .0973);
  vec3 a = fract(i * K), b = fract(j * K), g = f - 1.;
  vec4 X = vec4(a.x, b.x, a.x, b.x), Y = vec4(a.y, a.y, b.y, b.y), D = 2. * X * Y + 33.33 * (X + Y);
  vec4 dx = vec4(f.x, g.x, f.x, g.x), dy = vec4(f.y, f.y, g.y, g.y), dxy = dx + dy;
  vec4 s = D + a.z * (a.z + 33.33), px = X + s, py = Y + s, pz = a.z + s;
  vec4 n0 = 2. * (fract((px + py) * pz) * dx + fract(2. * px * py) * dy + fract((py + px) * px) * f.z) - dxy - f.z;
  s = D + b.z * (b.z + 33.33); px = X + s; py = Y + s; pz = b.z + s;
  vec4 n1 = 2. * (fract((px + py) * pz) * dx + fract(2. * px * py) * dy + fract((py + px) * px) * g.z) - dxy - g.z;
  vec4 m = mix(n0, n1, u.z);
  vec2 q = mix(m.xy, m.zw, u.y);
  return mix(q.x, q.y, u.x);
}`

/** El mismo ruido, repetido cada NOISE_CELLS: es lo que se guarda en el volumen. */
export const noiseBake = gradient('wnoise', `const float N = ${NOISE_CELLS.toFixed(1)}, M = ${NOISE_MIN.toFixed(1)}; i = mod(i - M, N) + M; j = mod(j - M, N) + M;`)

/** Ruido de gradiente 3D, fbm y fbm con crestas. Necesita el uniform `uNoise` (ver noise.ts).
 *  - `vnoise`: exacto. - `tnoise`: una sola lectura del volumen; idéntico dentro de la ventana y repetido afuera.
 *  En fbm las dos primeras octavas (las formas que se reconocen) son exactas; el detalle sale del volumen. */
export const noise3 = /* glsl */ `
uniform highp sampler3D uNoise;
${gradient('vnoise')}
float tnoise(vec3 x){ return textureLod(uNoise, (x - (${NOISE_MIN.toFixed(1)})) * ${(1 / NOISE_CELLS).toFixed(5)}, 0.).r; }
float fbm(vec3 p, int oct){
  float a = .5, s = 0.;
  for(int i = 0; i < 8; i++){ if(i >= oct) break; s += a * (i < 2 ? vnoise(p) : tnoise(p)); p = p * 2.03 + 17.17; a *= .5; }
  return s;
}
/** Todo exacto: donde el detalle dibuja un borde que se reconoce (una costa). */
float xfbm(vec3 p, int oct){
  float a = .5, s = 0.;
  for(int i = 0; i < 8; i++){ if(i >= oct) break; s += a * vnoise(p); p = p * 2.03 + 17.17; a *= .5; }
  return s;
}
/** Todo del volumen: para rayos que se integran o detalle que nadie mira quieto. */
float tfbm(vec3 p, int oct){
  float a = .5, s = 0.;
  for(int i = 0; i < 8; i++){ if(i >= oct) break; s += a * tnoise(p); p = p * 2.03 + 17.17; a *= .5; }
  return s;
}
float ridged(vec3 p, int oct){
  float a = .5, s = 0.;
  for(int i = 0; i < 8; i++){ if(i >= oct) break; float n = 1. - abs(i < 2 ? vnoise(p) : tnoise(p)) * 2.; s += a * n * n; p = p * 2.05 + 11.3; a *= .5; }
  return s;
}
`

/** Ruido con su pendiente en una sola evaluación: xyz = gradiente, w = valor. Reemplaza al relieve por diferencias, que pedía
 *  cuatro fbm por píxel. `fbmGrad` los suma por octavas (el gradiente, respecto de p). Necesita `noise3`. */
export const noiseGrad = /* glsl */ `
vec4 noiseGrad(vec3 x){
  vec3 i = floor(x), f = x - i, u = f * f * f * (f * (f * 6. - 15.) + 10.), du = 30. * f * f * (f * (f - 2.) + 1.), j = i + 1.;
  const vec3 K = vec3(.1031, .1030, .0973);
  vec3 a = fract(i * K), b = fract(j * K), g = f - 1.;
  vec4 X = vec4(a.x, b.x, a.x, b.x), Y = vec4(a.y, a.y, b.y, b.y), D = 2. * X * Y + 33.33 * (X + Y);
  vec4 dx = vec4(f.x, g.x, f.x, g.x), dy = vec4(f.y, f.y, g.y, g.y);
  vec4 s = D + a.z * (a.z + 33.33), px = X + s, py = Y + s, pz = a.z + s;
  vec4 x0 = fract((px + py) * pz) * 2. - 1., y0 = fract(2. * px * py) * 2. - 1., z0 = fract((py + px) * px) * 2. - 1.;
  s = D + b.z * (b.z + 33.33); px = X + s; py = Y + s; pz = b.z + s;
  vec4 x1 = fract((px + py) * pz) * 2. - 1., y1 = fract(2. * px * py) * 2. - 1., z1 = fract((py + px) * px) * 2. - 1.;
  vec4 n0 = x0 * dx + y0 * dy + z0 * f.z, n1 = x1 * dx + y1 * dy + z1 * g.z;
  vec4 w = vec4((1. - u.x) * (1. - u.y), u.x * (1. - u.y), (1. - u.x) * u.y, u.x * u.y);
  vec4 m = mix(n0, n1, u.z);
  vec3 grad = vec3(dot(mix(x0, x1, u.z), w), dot(mix(y0, y1, u.z), w), dot(mix(z0, z1, u.z), w));
  vec2 qx = m.yw - m.xz, qy = m.zw - m.xy;
  grad += du * vec3(mix(qx.x, qx.y, u.y), mix(qy.x, qy.y, u.x), dot(n1 - n0, w));
  return vec4(grad, dot(m, w));
}
vec4 fbmGrad(vec3 p, int oct){
  float a = .5, k = 1.; vec4 s = vec4(0.);
  for(int i = 0; i < 8; i++){ if(i >= oct) break; vec4 n = noiseGrad(p); s += a * vec4(n.xyz * k, n.w); p = p * 2.03 + 17.17; a *= .5; k *= 2.03; }
  return s;
}
`

/** Color aproximado de una estrella según su índice B−V. */
export const starColor = /* glsl */ `
vec3 bvColor(float bv){
  float t = clamp((bv + .4) / 2.4, 0., 1.);
  vec3 c = mix(vec3(.50, .66, 1.), vec3(.80, .88, 1.), smoothstep(0., .18, t));
  c = mix(c, vec3(1., .97, .92), smoothstep(.16, .38, t));
  c = mix(c, vec3(1., .80, .56), smoothstep(.36, .62, t));
  return mix(c, vec3(1., .55, .30), smoothstep(.6, 1., t));
}
`

/** Triángulo que cubre la pantalla. */
export const fsVertex = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`

/** Vértice de planeta: normal y posición de mundo. */
export const planetVertex = /* glsl */ `
varying vec2 vUv;
varying vec3 vN;
varying vec3 vW;
varying vec3 vL;
void main(){
  vUv = uv;
  vL = position;
  vec4 w = modelMatrix * vec4(position, 1.);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`
