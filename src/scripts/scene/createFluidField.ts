import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

// A flat rectangle of the scene, in world units along its own two axes.
export interface FluidPlane {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Half width of the path that the cursor opens. */
  stroke: number;
  /** How hard the cursor pushes. Wide strokes add up, so they need less. */
  push: number;
  /** How much the flow rolls into eddies, from still (0) to liquid (1). */
  swirl: number;
  /** Share of the speed lost each second. */
  drag: number;
  /** Top speed, in world units per second. */
  pace: number;
}

const common = `
varying vec2 coord;
uniform sampler2D flow;
uniform sampler2D parcels;
uniform vec2 texel;
uniform vec2 size;
uniform vec2 cursor;
uniform vec2 stroke;
uniform float strokeWidth;
uniform float force;
uniform float swirl;
uniform float drag;
uniform float pace;
uniform float dt;
uniform float clock;
uniform bool reset;

vec2 backtrace(vec2 velocity) {
  return coord - velocity * dt / size;
}
`;

const neighbors = `
  vec4 l = texture2D(flow, coord - vec2(texel.x, 0.0));
  vec4 r = texture2D(flow, coord + vec2(texel.x, 0.0));
  vec4 b = texture2D(flow, coord - vec2(0.0, texel.y));
  vec4 t = texture2D(flow, coord + vec2(0.0, texel.y));
  vec4 cell = texture2D(flow, coord);
`;

// Momentum follows the entire stroke, including the space between frames.
const advect = `
float curlAt(vec2 p) {
  return 0.5 * (texture2D(flow, p + vec2(texel.x, 0.0)).y - texture2D(flow, p - vec2(texel.x, 0.0)).y
              - texture2D(flow, p + vec2(0.0, texel.y)).x + texture2D(flow, p - vec2(0.0, texel.y)).x);
}

// Vorticity confinement: a coarse grid blurs small eddies away, so push
// the flow back around each vortex core to keep it rolling.
vec2 confinement() {
  vec2 rise = vec2(
    abs(curlAt(coord + vec2(texel.x, 0.0))) - abs(curlAt(coord - vec2(texel.x, 0.0))),
    abs(curlAt(coord + vec2(0.0, texel.y))) - abs(curlAt(coord - vec2(0.0, texel.y))));
  rise /= length(rise) + 0.04;
  return vec2(rise.y, -rise.x) * curlAt(coord);
}

void main() {
  vec2 v = vec2(0.0);
  if (!reset) {
    vec2 prev = texture2D(flow, coord).xy;
    v = texture2D(flow, backtrace(prev)).xy * exp(-drag * dt);
    v += confinement() * dt * 5.0 * swirl;
  }
  // Sweep a narrow edge along the stroke, parting the mist on both sides.
  float distanceMoved = length(stroke);
  vec2 axis = stroke / max(distanceMoved, 1e-5);
  vec2 normal = vec2(-axis.y, axis.x);
  vec2 d = coord * size - cursor;
  float along = dot(d, axis);
  float width = max(strokeWidth, 1.6 * texel.y * size.y);
  float side = dot(d, normal) / width;
  float tip = max(along, 0.0) / width;
  float tail = min(along + distanceMoved, 0.0) / (3.0 * width);
  float envelope = exp(-tip*tip - tail*tail);
  float core = exp(-side*side);
  float edge = exp(-0.42*side*side);
  float impulse = force * distanceMoved * envelope / (1.0 + 0.095 * distanceMoved);
  v += impulse * (axis * (5.4*core + 1.0*edge) + normal * side * edge * 2.6);
  // Carry the cleared center and compressed flanks through pressure projection.
  float cut = impulse * (0.5*edge - 1.4*core) * 0.17;
  // Curl of a moving stream function, strongest in already disturbed air.
  vec2 p = coord * size * 0.7 + clock * vec2(-0.7, 0.43);
  vec2 curl = vec2(sin(p.x)*cos(p.y), -cos(p.x)*sin(p.y));
  v += curl * min(length(v), 9.0) * dt * 1.45 * swirl;
  gl_FragColor = vec4(v / max(1.0, length(v) / pace), 0.0, cut);
}
`;

// Cells are square. Pressure is scaled by cell size so the grid spacing
// cancels out of the divergence, Jacobi and gradient steps.
const pressure = `
void main() {
  ${neighbors}
  float divergence = 0.5 * (r.x - l.x + t.y - b.y);
  float pressure = 0.25 * (l.z + r.z + t.z + b.z - divergence);
  gl_FragColor = vec4(cell.xy, pressure, cell.w);
}
`;

const project = `
void main() {
  ${neighbors}
  vec2 gradient = 0.5 * vec2(r.z - l.z, t.z - b.z);
  gl_FragColor = vec4(cell.xy - gradient, 0.0, cell.w);
}
`;

// RG stores travel in world units, B the fraction of disturbed mist, A signed
// density. Carry the displaced wisps downstream and fade their weight, never
// their position. Compression and rolling eddies both gather mist.
const transport = `
void main() {
  ${neighbors}
  vec2 v = cell.xy;
  vec4 old = vec4(0.0);
  if (!reset) old = textureLod(parcels, backtrace(v + vec2(1.3, 0.0)), 0.0);
  float weight = max(old.b * exp(-0.6 * dt), smoothstep(0.057, 0.643, length(v) / pace));
  float carry = min(1.0, old.b / max(weight, 0.001));
  vec2 travel = old.xy * carry + v * dt;
  float perCell = 0.5 / (texel.y * size.y);
  float compression = (l.x - r.x + b.y - t.y) * perCell;
  float spin = abs(r.y - l.y - t.x + b.x) * perCell;
  float density = old.a * exp(-0.62 * dt) + cell.w
                + dt * (compression * 1.1 + 0.1 * swirl * clamp(spin - 0.5, 0.0, 6.0));
  gl_FragColor = vec4(travel, weight, clamp(density, -0.6, 0.45));
}
`;

export type FluidField = ReturnType<typeof createFluidField>;

export function createFluidField(renderer: THREE.WebGLRenderer, plane: FluidPlane) {
  const target = (mipmaps = false) =>
    new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      depthBuffer: false,
      generateMipmaps: mipmaps,
      minFilter: mipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter,
    });
  let flow = target();
  let scratch = target();
  // Coarser levels let the mist be read at the scale it is drawn.
  let parcels = target(true);
  let output = target(true);
  const uniforms = {
    flow: { value: flow.texture },
    parcels: { value: parcels.texture },
    texel: { value: new THREE.Vector2() },
    size: { value: new THREE.Vector2(plane.width, plane.height) },
    cursor: { value: new THREE.Vector2() },
    stroke: { value: new THREE.Vector2() },
    strokeWidth: { value: plane.stroke },
    force: { value: 0 },
    swirl: { value: plane.swirl },
    drag: { value: plane.drag },
    pace: { value: plane.pace },
    dt: { value: 0 },
    clock: { value: 0 },
    reset: { value: true },
  };
  const pass = (body: string) =>
    new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: `
      varying vec2 coord;
      void main() {
        coord = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
        fragmentShader: common + body,
        depthTest: false,
        depthWrite: false,
      }),
    );
  const velocityPass = pass(advect);
  const pressurePass = pass(pressure);
  const projectionPass = pass(project);
  const transportPass = pass(transport);

  function step(quad: FullScreenQuad) {
    uniforms.flow.value = flow.texture;
    renderer.setRenderTarget(scratch);
    quad.render(renderer);
    const tmp = flow;
    flow = scratch;
    scratch = tmp;
  }

  let remaining = 0;

  // Drag the cursor to a point of the plane, given in world units.
  function drag(x: number, y: number, force: number, moving: boolean) {
    const { cursor, stroke } = uniforms;
    const nextX = x - plane.x;
    const nextY = y - plane.y;
    if (moving) stroke.value.set(nextX - cursor.value.x, nextY - cursor.value.y);
    else stroke.value.set(0, 0);
    cursor.value.set(nextX, nextY);
    uniforms.force.value = force * plane.push;
  }

  // Advance the air and return its map, or null once it has settled.
  function update(dt: number, cell: number, iterations: number) {
    const reset = remaining <= 0;
    if (uniforms.force.value > 0 && uniforms.stroke.value.lengthSq() > 0) remaining = 8;
    remaining -= dt;
    if (remaining <= 0) return null;

    const width = Math.round(plane.width / cell);
    const height = Math.round(plane.height / cell);
    uniforms.reset.value = reset || flow.width !== width || flow.height !== height;
    if (uniforms.reset.value) {
      flow.setSize(width, height);
      scratch.setSize(width, height);
      // The mist carried by the flow holds finer curls than the flow itself.
      parcels.setSize(width * 2, height * 2);
      output.setSize(width * 2, height * 2);
      uniforms.texel.value.set(1 / width, 1 / height);
    }
    uniforms.dt.value = dt;
    uniforms.clock.value += dt;
    uniforms.parcels.value = parcels.texture;
    const saved = renderer.getRenderTarget();
    try {
      step(velocityPass);
      for (let i = 0; i < iterations; i++) step(pressurePass);
      step(projectionPass);
      uniforms.flow.value = flow.texture;
      renderer.setRenderTarget(output);
      transportPass.render(renderer);
      const tmp = parcels;
      parcels = output;
      output = tmp;
    } finally {
      renderer.setRenderTarget(saved);
    }
    return parcels.texture;
  }

  return { drag, update };
}
