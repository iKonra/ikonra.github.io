import * as THREE from 'three'
import { NOISE_CELLS, NOISE_MIN, NOISE_SIZE, fsVertex, noiseBake } from './glsl'

// El ruido procedural es lo más caro de la escena: cada muestra son 8 hashes, y hay objetos que piden más de cien por píxel.
// Acá se calcula una sola vez, en la GPU, y queda en una textura 3D: después cada muestra es una lectura.
// Se guarda la misma red de siempre (no otra parecida), así las formas quedan en su lugar.

/** Uniform compartido: va en todo material que use `noise3`. */
export const N = { value: null as THREE.Texture | null }

export function bakeNoise(gl: THREE.WebGLRenderer) {
  const S = NOISE_SIZE
  const rt = new THREE.WebGL3DRenderTarget(S, S, S, { depthBuffer: false, format: THREE.RedFormat, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false })
  const t = rt.texture
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping
  const mat = new THREE.ShaderMaterial({
    vertexShader: fsVertex, depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: { uZ: { value: 0 } },
    fragmentShader: /* glsl */ `varying vec2 vUv; uniform float uZ; ${noiseBake} void main(){ gl_FragColor = vec4(wnoise(vec3(vUv, uZ) * ${NOISE_CELLS.toFixed(1)} + (${NOISE_MIN.toFixed(1)})), 0., 0., 1.); }`,
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2))
  const quad = new THREE.Mesh(g, mat), scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  quad.frustumCulled = false
  scene.add(quad)
  const keep = gl.getRenderTarget()
  for (let z = 0; z < S; z++) {
    mat.uniforms.uZ.value = (z + 0.5) / S
    gl.setRenderTarget(rt, z)
    gl.render(scene, cam)
  }
  gl.setRenderTarget(keep)
  mat.dispose()
  g.dispose()
  N.value = t
  return () => { if (N.value === t) N.value = null; rt.dispose() }
}
