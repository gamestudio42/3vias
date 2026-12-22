import * as THREE from 'three';

/**
 * The PS1 look: the scene renders at a low internal resolution and the canvas is
 * enlarged without smoothing (CSS `image-rendering: pixelated`), and every vertex
 * snaps to that resolution's pixel grid, which gives the classic wobble.
 */

/** Internal height in pixels; the width follows the window's aspect. */
export const INTERNAL_HEIGHT = 270;

/** Half the internal resolution, shared by every PS1 material's vertex snap. */
const snap = { value: new THREE.Vector2(240, 135) };

export function setSnapResolution(width: number, height: number): void {
  snap.value.set(width / 2, height / 2);
}

/**
 * The lie of the land (world/relief.ts), as a texture of heights. The world is laid out flat
 * and each vertex goes up by the height of the land under it, so roads, trees, vehicles and
 * paint all follow it. Heights count from the ground at the player, which stays at 0.
 */
const land = {
  heights: { value: null as THREE.Texture | null },
  /** Corner x and z, and one over the width and depth, m. */
  frame: { value: new THREE.Vector4(0, 0, 1, 1) },
  base: { value: 0 },
  on: { value: 0 },
};

export function setLand(heights: Float32Array, width: number, depth: number, x0: number, z0: number, cell: number): void {
  const half = new Uint16Array(heights.length);
  for (let slot = 0; slot < heights.length; slot += 1) half[slot] = THREE.DataUtils.toHalfFloat(heights[slot]!);
  const texture = new THREE.DataTexture(half, width, depth, THREE.RedFormat, THREE.HalfFloatType);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  land.heights.value = texture;
  land.frame.value.set(x0, z0, 1 / (width * cell), 1 / (depth * cell));
  land.on.value = 1;
}
/** The height that is 0 on screen: the ground at the player. */
export function setLandBase(height: number): void {
  land.base.value = height;
}
/** Off for what is drawn apart from the world (the dashboard's miniature). */
export function useLand(on: boolean): void {
  land.on.value = on && land.heights.value ? 1 : 0;
}

/** three's own projection, with the vertex lifted by the land. */
const PROJECT = `
  vec4 mvPosition = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
  #endif
  mvPosition = modelMatrix * mvPosition;
  vec2 landAt = mvPosition.xz;
  #if defined(LAND_AT_FOOT) && defined(USE_INSTANCING)
  landAt = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
  #endif
  if (uLandOn > 0.5) mvPosition.y += textureLod(uLand, (landAt - uLandFrame.xy) * uLandFrame.zw, 0.0).r - uLandBase;
  mvPosition = viewMatrix * mvPosition;
  gl_Position = projectionMatrix * mvPosition;`;

/** Makes a material's vertices follow the land. For every material used in the world. */
export function onLand<T extends THREE.Material>(material: T): T {
  const before = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.uniforms.uLand = land.heights;
    shader.uniforms.uLandFrame = land.frame;
    shader.uniforms.uLandBase = land.base;
    shader.uniforms.uLandOn = land.on;
    shader.vertexShader =
      'uniform sampler2D uLand;\nuniform vec4 uLandFrame;\nuniform float uLandBase;\nuniform float uLandOn;\n' + shader.vertexShader.replace('#include <project_vertex>', PROJECT);
  };
  material.customProgramCacheKey = () => `land ${key}`;
  return material;
}

/**
 * Each instance goes up whole, by the land under its own origin: for a tree's crown, metres wide,
 * which would otherwise lean with the slope and come off its trunk.
 */
export function atFoot<T extends THREE.Material>(material: T): T {
  material.defines = { ...material.defines, LAND_AT_FOOT: '' };
  return material;
}

/** The ground: greener in the hollows, dry on the tops, red earth where a bank is steep. */
export function groundMaterial(color: string): THREE.MeshLambertMaterial {
  const material = flatMaterial(color).clone();
  // Unlike what lies on it: from low down, a hill's far side would paint over the near one.
  material.depthWrite = true;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 vLie;\nvarying vec2 vGround;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  vGround = (modelMatrix * vec4(position, 1.0)).xz;
  vec2 spot = ((modelMatrix * vec4(position, 1.0)).xz - uLandFrame.xy) * uLandFrame.zw;
  vec2 reach = uLandFrame.zw * 8.0;
  float here = textureLod(uLand, spot, 0.0).r;
  vec2 slope = vec2(textureLod(uLand, spot + vec2(reach.x, 0.0), 0.0).r - textureLod(uLand, spot - vec2(reach.x, 0.0), 0.0).r,
                    textureLod(uLand, spot + vec2(0.0, reach.y), 0.0).r - textureLod(uLand, spot - vec2(0.0, reach.y), 0.0).r) / 16.0;
  vLie = vec3(slope, here - uLandBase);`,
      );
    shader.fragmentShader =
      'varying vec3 vLie;\nvarying vec2 vGround;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  // Lit from the north-west, more than the sun does, as on a relief map: a bank facing away
  // goes dark, one facing the light bright (owner, 21/12: the slopes did not read).
  float facing = dot(vLie.xy, vec2(0.9, 1.1));
  float light = clamp(1.0 + facing * (facing < 0.0 ? 1.8 : 0.8), 0.42, 1.25);
  // Tufts of grass: chunky metre-square cells, a little lighter or darker, and bigger patches.
  vec2 cell = floor(vGround);
  float tuft = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
  vec2 clumpCell = floor(vGround / 7.0);
  float clump = fract(sin(dot(clumpCell, vec2(39.346, 11.135))) * 24634.6345);
  light *= 0.93 + tuft * 0.1 + (clump - 0.5) * 0.08;
  vec3 dry = mix(diffuseColor.rgb, vec3(0.30, 0.27, 0.11), smoothstep(1.0, 10.0, vLie.z) * 0.55);
  vec3 lie = mix(dry, vec3(0.07, 0.13, 0.04), smoothstep(1.0, 10.0, -vLie.z) * 0.55);
  diffuseColor.rgb = mix(lie, vec3(0.26, 0.11, 0.05), smoothstep(0.3, 0.42, length(vLie.xy))) * light;`,
      );
  };
  material.customProgramCacheKey = () => 'ground';
  return onLand(material);
}

/**
 * A flat-shaded Lambert material whose vertices snap to the low-res grid. A white
 * base colour lets an InstancedMesh tint each instance with setColorAt.
 *
 * `pull` is for paint that sits a few millimetres off a surface (a stripe on a
 * door): the snap moves each vertex up to half a low-res pixel, which shifts the
 * depth of both faces by more than that gap, and they fight (the paint blinks).
 * The vertex moves toward the camera by `pull` of its distance, along its own view
 * ray, so its place on screen does not change and only its depth wins. It is not
 * polygonOffset, which misbehaved on the owner's PC.
 */
export function ps1Material(color: THREE.ColorRepresentation, pull = 0): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ color, flatShading: true, dithering: true });
  const depth = pull > 0 ? `\n  gl_Position = projectionMatrix * vec4(mvPosition.xyz * ${(1 - pull).toFixed(5)}, 1.0);` : '';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSnap = snap;
    shader.vertexShader =
      'uniform vec2 uSnap;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>' +
          depth +
          '\n  // Only in front of the camera: snapping a vertex behind it (w <= 0) tears big triangles.\n  if (gl_Position.w > 0.0) gl_Position.xy = floor(gl_Position.xy / gl_Position.w * uSnap + 0.5) / uSnap * gl_Position.w;',
      );
  };
  // Pulled materials compile to a different shader (and stay out of a baked mesh: car.ts).
  material.userData.pull = pull;
  material.customProgramCacheKey = () => `ps1-pull-${pull}`;
  return onLand(material);
}

const flats = new Map<string, THREE.MeshLambertMaterial>();

/** The material of what lies flat on the ground: no depth, shared by everything of its colour. */
export function flatMaterial(color: string): THREE.MeshLambertMaterial {
  let material = flats.get(color);
  if (!material) {
    material = ps1Material(color);
    material.side = THREE.DoubleSide;
    material.depthWrite = false;
    flats.set(color, material);
  }
  return material;
}
