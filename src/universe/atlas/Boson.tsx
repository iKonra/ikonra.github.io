import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import type { Quality } from '../quality'
import { Stop, skyHead, sphere, useShell, type StopState } from './common'

// Estrella de bosones: sin superficie y transparente, una sola onda cuántica del tamaño de un astro.
// Se dibuja la densidad |ψ|² de esa onda (capas = nodos de la parte radial, lóbulos = la parte angular)
// y el color es su fase, que gira en el tiempo aunque la densidad casi no cambie.

const R = 5.2, RV = 4.1

const fragment = /* glsl */ `
uniform float uFade, uTime;
varying vec3 vW, vC;
${skyHead}
void main(){
  vec3 rd = normalize(vW - cameraPosition), o = cameraPosition - vC;
  float b; vec3 d = bend(o, rd, .1, ${R.toFixed(1)} * .92, b);
  vec3 col = atlasSkyAt(normalize(d));
  float B = dot(o, rd), h = B * B - dot(o, o) + ${(RV * RV).toFixed(2)};
  vec3 em = vec3(0.);
  if(h > 0.){
    float sq = sqrt(h), t0 = max(-B - sq, 0.), t1 = -B + sq;
    if(t1 > 0.){
      float dt = (t1 - t0) / float(STEPS), j = hash21(gl_FragCoord.xy + fract(uTime) * 17.);
      float cr = cos(uTime * .11), sr = sin(uTime * .11), ca = cos(uTime * .7), sa = sin(uTime * .7);
      // turquesa → violeta → magenta → dorado: la paleta es un coseno de la fase, así que alcanza con proyectar ψ (sin arcotangentes)
      vec3 ph = 6.2832 * vec3(.47, .67, .87) + uTime * 1.25, pc = cos(ph), ps = sin(ph);
      for(int i = 0; i < STEPS; i++){
        vec3 p = o + rd * (t0 + (float(i) + j) * dt);
        p.xz = mat2(cr, -sr, sr, cr) * p.xz;
        p.xy = mat2(.92, -.39, .39, .92) * p.xy;
        vec3 p2 = p * p; float r2 = p2.x + p2.y + p2.z + 1e-6, r = sqrt(r2);
        float kr = 2.95 * r;
        float radial = sin(kr) / kr * exp(-r2 / 7.5);
        // un modo con simetría de eje y otro que rota: la superposición dibuja anillos y lóbulos
        // (el ángulo doble sale de x² − z² y 2xz)
        float C = p2.x - p2.z, S = 2. * p.x * p.z;
        vec2 psi = radial / r2 * vec2(1.5 * p2.y - .5 * r2 + .95 * (C * ca + S * sa), .95 * (S * ca - C * sa));
        float amp = length(psi);
        em += (.52 * amp + .48 * (psi.x * pc - psi.y * ps)) * amp * dt;
      }
    }
  }
  col += em * 3.4;
  float cover = smoothstep(${R.toFixed(1)} * .95, ${R.toFixed(1)} * .7, b);
  gl_FragColor = vec4(col * cover * uFade, cover * uFade);
}`

export default function Boson({ i, q }: { i: number; q: Quality }) {
  const state = useMemo<StopState>(() => ({ k: 0, d: 9 }), [])
  const mat = useShell(fragment, {}, { STEPS: q.detail >= 5 ? 44 : 26 })
  useFrame(() => { mat.uniforms.uFade.value = state.k })
  return (
    <Stop i={i} state={state} solid={() => R * 0.7}>
      <mesh geometry={sphere()} material={mat} scale={R} renderOrder={6} />
    </Stop>
  )
}
