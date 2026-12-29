// The world shader: every static surface in the game is drawn by this one material.
// Light is baked per vertex (world/baker.js); the shader adds texture layers, height
// fog, lamp flicker and the soft light around the player. No real-time lights.
import { BackSide, Color, DoubleSide, FrontSide, ShaderChunk, ShaderMaterial, GLSL3, Mesh, SphereGeometry, Vector3 } from 'three'
import { PLAYER_LIGHT } from '../config.js'

export const LIGHT_SCALE = 4 // baked light is stored as value / LIGHT_SCALE in 16 bits

export const worldUniforms = {
  uFogColor: { value: new Color() },
  uFogDensity: { value: 0.02 },
  uFogLow: { value: 0.5 }, // extra fog toward the monster floor
  uPower: { value: 1 }, // 1 = lamps on; drops for a blackout flicker
  uFlicker: { value: 0 }, // 0..1 how far the flickering lamps are off
  uPlayer: { value: new Vector3() },
  uPlayerColor: { value: new Color(PLAYER_LIGHT.color).multiplyScalar(PLAYER_LIGHT.power) },
  uPlayerRadius: { value: PLAYER_LIGHT.radius },
}

// Shared by the world shader and three's own materials (characters, monsters).
const FOG_GLSL = /* glsl */ `
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uFogLow;
  uniform float uPower;
  float hallFog(float dist, float y) {
    float low = clamp((3.0 - y) / 9.6, 0.0, 1.0);
    float d = dist * uFogDensity * (0.82 + uFogLow * low);
    return 1.0 - exp(-d * d * 1.9 - d * 0.14);
  }
  vec3 fogTint(float y) {
    return uFogColor * (0.25 + 0.75 * uPower) * (1.0 + 0.16 * clamp(y / 5.0, -1.0, 1.0));
  }
`

const vertex = /* glsl */ `
  in vec4 light;   // rgb / ${LIGHT_SCALE}.0, a = share that comes from flickering lamps
  in vec4 tint;    // rgb surface colour (sRGB), a = texture layer / 255
  out vec2 vUv;
  out vec4 vLight;
  out vec3 vTint;
  out vec3 vNormalW;
  out vec3 vWorld;
  flat out float vLayer;
  void main() {
    vUv = uv;
    vLight = vec4(light.rgb * ${LIGHT_SCALE}.0, light.a);
    vTint = pow(tint.rgb, vec3(2.2));
    vLayer = floor(tint.a * 255.0 + 0.5);
    vNormalW = normal;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`

const fragment = /* glsl */ `
  precision highp sampler2DArray;
  uniform sampler2DArray uLayers;
  uniform sampler2D uDecals;
  uniform float uFlicker;
  uniform vec3 uPlayer;
  uniform vec3 uPlayerColor;
  uniform float uPlayerRadius;
  ${FOG_GLSL}
  in vec2 vUv;
  in vec4 vLight;
  in vec3 vTint;
  in vec3 vNormalW;
  in vec3 vWorld;
  flat in float vLayer;
  out vec4 outColor;
  #define pc_fragColor outColor
  #define gl_FragColor outColor
  void main() {
    #ifdef DECAL
      vec4 tex = texture(uDecals, vUv);
      if (tex.a < 0.02) discard;
    #else
      vec4 tex = texture(uLayers, vec3(vUv, vLayer));
    #endif
    vec3 surface = tex.rgb * vTint;
    float lampShare = max(max(vLight.r, vLight.g), vLight.b);
    float power = lampShare > 1.9 ? mix(0.35, 1.0, uPower) : uPower;
    vec3 light = vLight.rgb * (1.0 - vLight.a * uFlicker) * power;
    vec3 toPlayer = uPlayer - vWorld;
    float d = length(toPlayer);
    float near = clamp(1.0 - d / uPlayerRadius, 0.0, 1.0);
    float facing = 0.35 + 0.65 * max(0.0, dot(normalize(vNormalW), toPlayer / max(d, 0.001)));
    light += uPlayerColor * near * near * facing;
    vec3 color = surface * light;
    float dist = length(vWorld - cameraPosition);
    float fog = hallFog(dist, vWorld.y);
    // Lamps shine through the fog a little.
    fog *= lampShare > 1.9 ? 0.72 : 1.0;
    color = mix(color, fogTint(vWorld.y), fog);
    outColor = vec4(color, tex.a);
    #include <colorspace_fragment>
  }
`

// The fog behind everything: a dome round the camera, so culled cells never show an edge.
export function createFogDome() {
  const m = new Mesh(
    new SphereGeometry(1, 16, 10),
    new ShaderMaterial({
      uniforms: worldUniforms,
      vertexShader: `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.99999; }`,
      fragmentShader: `varying vec3 vDir; ${FOG_GLSL}
        void main() { gl_FragColor = vec4(fogTint(clamp(cameraPosition.y + normalize(vDir).y * 70.0, -6.6, 5.0)), 1.0);
        #include <colorspace_fragment>
        }`,
      side: BackSide,
      depthWrite: false,
    }),
  )
  m.frustumCulled = false
  m.renderOrder = -10
  return m
}

export function createWorldMaterial(layers) {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: { ...worldUniforms, uLayers: { value: layers }, uDecals: { value: null } },
    side: FrontSide,
  })
}

export function createDecalMaterial(decals) {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    defines: { DECAL: 1 },
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: { ...worldUniforms, uLayers: { value: null }, uDecals: { value: decals } },
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    side: DoubleSide,
  })
}

// three's own materials use the same fog: replace its fog chunks once, before any
// material compiles. `scene.fog` must be set (any Fog) so USE_FOG is defined.
export function installHallFog() {
  ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG\n varying vec3 vFogWorld;\n#endif`
  ShaderChunk.fog_vertex = /* glsl */ `#ifdef USE_FOG
    vec4 fogWorld = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      fogWorld = instanceMatrix * fogWorld;
    #endif
    vFogWorld = (modelMatrix * fogWorld).xyz;
  #endif`
  ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG\n varying vec3 vFogWorld;\n ${FOG_GLSL}\n#endif`
  // Before the colour-space step, so characters fade exactly like the world.
  ShaderChunk.opaque_fragment += /* glsl */ `
  #ifdef USE_FOG
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogTint(vFogWorld.y), hallFog(length(vFogWorld - cameraPosition), vFogWorld.y));
  #endif`
  ShaderChunk.fog_fragment = ''
}
// For things that must stay readable in the fog (monsters): only `share` of it up close,
// all of it again far away, so nothing pops where the world ends.
export function withThinFog(material, share, extra = null) {
  withHallFog(material, (shader) => {
    extra?.(shader)
    const chunk = ShaderChunk.opaque_fragment.replace(
      'hallFog(length(vFogWorld - cameraPosition), vFogWorld.y)',
      `hallFog(length(vFogWorld - cameraPosition), vFogWorld.y) * mix(${share.toFixed(2)}, 1.0, smoothstep(32.0, 56.0, length(vFogWorld - cameraPosition)))`,
    )
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', chunk)
  })
  material.customProgramCacheKey = () => `thin-fog-${share}-${extra?.name ?? ''}`
  return material
}
// Hands a built-in material the shared fog uniforms. Call for every lit/unlit three material in the world.
export function withHallFog(material, extra = null) {
  material.userData.hall = true
  material.onBeforeCompile = (shader) => {
    for (const k of ['uFogColor', 'uFogDensity', 'uFogLow', 'uPower']) shader.uniforms[k] = worldUniforms[k]
    extra?.(shader)
  }
  return material
}
