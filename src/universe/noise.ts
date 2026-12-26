import * as THREE from 'three'
import { NOISE_CELLS, NOISE_MIN, NOISE_SIZE, fsVertex, noiseBake } from './glsl'

// El ruido procedural es lo más caro de la escena: cada muestra son 8 hashes, y hay objetos que piden más de cien por píxel.
// Acá se calcula una sola vez, en la GPU, y queda en una textura 3D: después cada muestra es una lectura.
// Se guarda la misma red de siempre (no otra parecida), así las formas quedan en su lugar.

/** Uniform compartido: va en todo material que use `noise3`. */
export const N = { value: null as THREE.Texture | null }

/** Un volumen que se dibuja por rebanadas en la GPU. `body` define `vec4 voxel(vec3 u)`, con u en 0…1.
 *  `slices(n)` hornea las próximas n y avisa cuando terminó, para poder repartirlo en varios cuadros. */
export function volume(gl: THREE.WebGLRenderer, S: number, format: THREE.PixelFormat, wrap: THREE.Wrapping, body: string, bits10 = false) {
  const rt = new THREE.WebGL3DRenderTarget(S, S, S, { depthBuffer: false, format, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false })
  const t = rt.texture
  t.wrapS = t.wrapT = t.wrapR = wrap
  // tres canales de 10 bits en 0…1: la mitad de memoria que medio flotante. three no trae constante para este tipo, pero acepta el nombre
  if (bits10) { t.type = 'UNSIGNED_INT_2_10_10_10_REV' as unknown as THREE.TextureDataType; t.internalFormat = 'RGB10_A2' }
  const mat = new THREE.ShaderMaterial({
    vertexShader: fsVertex, depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: { uZ: { value: 0 }, uNoise: N },
    fragmentShader: /* glsl */ `varying vec2 vUv; uniform float uZ; ${body} void main(){ gl_FragColor = voxel(vec3(vUv, uZ)); }`,
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2))
  const quad = new THREE.Mesh(g, mat), scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  quad.frustumCulled = false
  scene.add(quad)
  let z = 0
  return {
    rt, scene, cam, texture: t,
    slices(n: number) {
      const keep = gl.getRenderTarget()
      for (const end = Math.min(S, z + n); z < end; z++) {
        mat.uniforms.uZ.value = (z + 0.5) / S
        gl.setRenderTarget(rt, z)
        gl.render(scene, cam)
      }
      gl.setRenderTarget(keep)
      if (z < S) return false
      mat.dispose()
      g.dispose()
      return true
    },
    dispose() { mat.dispose(); g.dispose(); rt.dispose() },
  }
}

export function bakeNoise(gl: THREE.WebGLRenderer) {
  const v = volume(gl, NOISE_SIZE, THREE.RedFormat, THREE.RepeatWrapping, /* glsl */ `${noiseBake}
vec4 voxel(vec3 u){ return vec4(wnoise(u * ${NOISE_CELLS.toFixed(1)} + (${NOISE_MIN.toFixed(1)})), 0., 0., 1.); }`)
  v.slices(NOISE_SIZE)
  N.value = v.texture
  return () => { if (N.value === v.texture) N.value = null; v.dispose() }
}
