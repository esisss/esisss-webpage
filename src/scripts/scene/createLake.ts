import * as THREE from "three";
import { Reflector } from "three/addons/objects/Reflector.js";

import type { BoatController } from "./createBoat";
import { moonlight, moonPosition } from "./createSky";

const contactShader = `
uniform sampler2D hullProfile;
uniform mat4 boatInverse;
uniform bool hasBoat;

float hullDistance(vec3 point) {
  if (!hasBoat) return 10.0;
  vec3 local = (boatInverse * vec4(point, 1.0)).xyz;
  if (abs(local.z) > 16.0 || abs(local.x) > 9.0) return 10.0;
  vec2 widths = texture2D(hullProfile, vec2(local.z / 32.0 + 0.5, local.y / 2.0)).rg * 6.0;
  float radius = local.x > 0.0 ? widths.r : widths.g;
  return abs(local.x) - radius + 6.0 * (1.0 - smoothstep(0.0, 0.32, radius));
}
`;

// Deep-water dispersion in scene units. Each component returns height and
// the two derivatives of that same height field.
const waveShader = `
uniform float time;
vec3 waveAt(vec2 p, vec2 k, float amplitude, float phase) {
  float angle = dot(p, k) - sqrt(2.1 * length(k)) * time + phase;
  return amplitude * vec3(sin(angle), k * cos(angle));
}

vec3 swellAt(vec2 p) {
  return waveAt(p, vec2(0.14, 0.42), 0.096, 0.0)
       + waveAt(p, vec2(-0.37, 0.31), 0.059, 1.7)
       + waveAt(p, vec2(0.43, 0.83), 0.032, 4.2)
       + waveAt(p, vec2(-0.18, 1.36), 0.019, 2.5);
}

float wakeHeight(float gap, vec2 p) {
  float phase = gap * 6.3 - time * 1.75 + sin(dot(p, vec2(0.63, 0.34)) - time*0.52);
  return 0.085 * exp(-gap * 3.1)
       + 0.031 * smoothstep(0.0, 0.4, gap) * exp(-0.86*gap) * sin(phase);
}
`;

const vertexShader = `
${contactShader}
${waveShader}
uniform mat4 textureMatrix;
varying vec4 mirrorCoord;
varying vec3 world;
varying float draftGap;

void main() {
  mirrorCoord = textureMatrix * vec4(position, 1.0);
  world = (modelMatrix * vec4(position, 1.0)).xyz;
  vec3 swell = swellAt(world.xz);
  world.y += swell.x;
  draftGap = max(hullDistance(world), 0.0);
  world.y += wakeHeight(draftGap, world.xz);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

const fragmentShader = `
${contactShader}
${waveShader}
uniform sampler2D tDiffuse;
uniform vec3 moon;
uniform vec3 moonColor;
uniform vec3 windows[4];
uniform int windowCount;
uniform vec3 lamp;
uniform float lampPower;
varying vec4 mirrorCoord;
varying vec3 world;
varying float draftGap;

float hash(vec2 p) {
  vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x),
             mix(hash(i+vec2(0,1)), hash(i+vec2(1)), f.x), f.y) - 0.5;
}

// Wind ripples spread the reflection more in elevation than in azimuth.
float highlight(vec3 reflected, vec3 light, vec2 roughness) {
  vec3 across = normalize(vec3(-light.z, 0.0, light.x));
  vec3 along = cross(light, across);
  vec2 error = vec2(dot(reflected, across), dot(reflected, along)) / roughness;
  float d = dot(error, error);
  float facing = smoothstep(0.6, 0.95, dot(reflected, light));
  return facing * (exp(-d) + 0.055 * exp(-0.12*d));
}

void main() {
  vec3 view = normalize(cameraPosition - world);
  float t = time * 0.32;
  // Slowly drifting patches of suspended sediment, independent of surface wind.
  vec2 basin = world.xz * vec2(0.057, 0.105) + vec2(t * 0.04, 0.0);
  float drift = noise(basin * 1.8 + vec2(0.0, t * 0.09));
  float silt = noise(basin + drift * 0.85) + 0.32 * drift;
  float cloudy = smoothstep(-0.14, 0.27, silt) * smoothstep(0.045, 0.23, view.y);

  // Ripple trains cross at different angles. Fade each band before its
  // wavelength falls below the pixel footprint at grazing angles.
  vec2 p = world.xz;
  float footprint = length(fwidth(p));
  float wind = time * 0.39;
  float gust = noise(p * vec2(0.078, 0.14) - vec2(t*0.13, t*0.33));
  float chop = 0.78 + 0.52*gust - 0.19*cloudy;
  vec2 q = p + vec2(drift, gust) * 0.68;
  vec2 ripples = waveAt(q, vec2(0.73, 2.48), 0.010, 1.4).yz
               + waveAt(q, vec2(-1.4, 3.54), 0.006, 3.9).yz
               + waveAt(q, vec2(0.38, 5.62), 0.004, 0.6).yz;
  ripples *= 1.0 - smoothstep(0.22, 0.78, footprint);
  vec2 fine = waveAt(q, vec2(-2.94, 9.8), 0.0021, 0.4).yz
            + waveAt(q, vec2(1.9, 14.7), 0.0016, 2.8).yz
            + waveAt(q, vec2(5.64, 21.2), 0.00085, 5.1).yz;
  fine *= 1.0 - smoothstep(0.065, 0.21, footprint);

  // Resolve the direction of the hull normal from the waterline itself.
  vec2 dx = dFdx(p), dy = dFdy(p);
  vec2 dg = vec2(dFdx(draftGap), dFdy(draftGap));
  float det = dx.x*dy.y - dx.y*dy.x;
  vec2 outward = vec2(dg.x*dy.y - dg.y*dx.y, dg.y*dx.x - dg.x*dy.x)
               * sign(det) / max(abs(det), 0.000001);
  outward /= max(1.0, length(outward));
  float gap = draftGap;
  float wakeSlope = (wakeHeight(gap+0.035, p) - wakeHeight(max(0.0,gap-0.035), p)) / 0.07;
  // Evaluate the long-wave slopes per fragment even on the sparse far mesh.
  vec2 slope = swellAt(p).yz * (1.0 - smoothstep(1.5, 6.0, footprint));
  vec2 tilt = slope + chop*(1.18*ripples + 1.32*fine) + outward*wakeSlope;
  vec3 normal = normalize(vec3(-tilt.x, 1.0, -tilt.y));
  float fresnel = 0.0204 + 0.9796 * pow(1.0 - clamp(dot(view, normal), 0.0, 1.0), 5.0);

  // Limit distortion at the contact line and stretch it with reflection depth.
  float contact = exp(-gap * 1.42);
  vec2 uv = mirrorCoord.xy / mirrorCoord.w;
  vec2 distortion = (mat3(viewMatrix) * vec3(tilt.x, 0.0, tilt.y)).xz;
  uv += distortion * vec2(0.165, 0.25) * (1.0 - 0.84 * contact);
  vec2 blur = vec2(0.0018, 0.0045) * (0.25 + cloudy + 0.4*gust);
  vec3 mirror = 0.56 * texture2D(tDiffuse, uv).rgb + 0.22 * (
    texture2D(tDiffuse, uv + blur).rgb + texture2D(tDiffuse, uv - blur).rgb);
  float horizon = 1.0 - smoothstep(0.025, 0.39, view.y);
  vec3 deep = mix(vec3(0.024,0.059,0.079), vec3(0.068,0.126,0.138), cloudy);
  vec3 sky = vec3(0.115,0.21,0.285) + min(mirror, vec3(1.0)) * 0.78;
  float clarity = 1.0 - 0.27*cloudy;
  vec3 water = mix(deep, sky, clarity * (0.10 + 0.81*fresnel));
  water += min(mirror, vec3(1.0)) * 0.39 * clarity * (1.0-fresnel);

  // Unresolved capillary waves broaden the reflected light in the distance.
  float sparkle = noise(vec2(2.4*q.x, 12.0*q.y - 3.1*wind));
  float micro = noise(vec2(1.16*q.x - t, 6.4*q.y + 0.94*q.x + wind));
  water += vec3(0.03, 0.057, 0.078) * (micro + 0.55*sparkle) * chop
           * (1.0-smoothstep(0.085,0.32,footprint));
  vec2 facet = tilt + vec2(0.022, 0.19)*sparkle*(1.0-smoothstep(0.06,0.3,footprint));
  vec3 reflected = reflect(-view, normalize(vec3(-facet.x, 1.0, -facet.y)));
  vec3 moonDir = normalize(moon - world);
  float silver = highlight(reflected, moonDir, vec2(0.021, 0.091 + 0.115*horizon));
  water += clarity * moonColor * silver * 1.38;

  // The ridge hides the mirrored castle. Pick up its distant window light
  // on shallow wave facets just below the shoreline.
  if (view.y < 0.18) {
    float distanceFade = smoothstep(0.04, 0.069, view.y) * (1.0 - smoothstep(0.10, 0.18, view.y));
    float shimmer = noise(vec2(world.x * 0.7, view.y * 460.0 - wind * 1.7));
    float amber = 0.0;
    for (int i = 0; i < 4; i++) {
      if (i >= windowCount) break;
      vec2 bearing = normalize(windows[i].xz - cameraPosition.xz);
      float offset = length(normalize(-view.xz) - bearing + vec2(0.009*shimmer + 0.04*tilt.x, 0.0));
      amber += exp(-offset*offset*32000.0);
    }
    water += vec3(1.0, 0.47, 0.11) * amber * distanceFade * smoothstep(-0.2, 0.42, shimmer);
  }

  vec3 toLamp = lamp - world;
  float falloff = 1.0 / (1.0 + 0.004 * dot(toLamp, toLamp));
  float gold = highlight(reflected, normalize(toLamp), vec2(0.041, 0.092));
  water += clarity * vec3(1.0, 0.54, 0.14) * lampPower * falloff * gold;

  water *= 1.0 - 0.62 * contact;
  water += vec3(0.16, 0.28, 0.35) * smoothstep(0.045, 0.15, wakeSlope) * (0.52 + sparkle);
  gl_FragColor = vec4(water, 1.0);
}
`;

export function createLake() {
  const lakeGroup = new THREE.Group();
  // Concentrate vertices near the boat for the narrow meniscus.
  const geometry = new THREE.PlaneGeometry(800, 500, 320, 240);
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i) / 400;
    const y = positions.getY(i) / 250;
    positions.setXY(
      i,
      -8 + 30 * x + (370 + 8 * x) * x ** 7,
      -75 + 25 * y + (225 + 75 * y) * y ** 7,
    );
  }
  const lake = new Reflector(geometry, {
    textureWidth: 1280,
    textureHeight: 800,
    multisample: 0,
    shader: {
      name: "MoonlitLake",
      vertexShader,
      fragmentShader,
      uniforms: {
        tDiffuse: { value: null },
        textureMatrix: { value: null },
        color: { value: null },
        time: { value: 0 },
        moon: { value: moonPosition },
        moonColor: { value: moonlight },
        windows: { value: Array.from({ length: 4 }, () => new THREE.Vector3()) },
        windowCount: { value: 0 },
        lamp: { value: new THREE.Vector3() },
        lampPower: { value: 0 },
        hullProfile: { value: null },
        boatInverse: { value: new THREE.Matrix4() },
        hasBoat: { value: false },
      },
    },
  });
  lake.rotation.x = -Math.PI / 2;
  lake.position.y = -9.25;
  lakeGroup.add(lake);

  // Reuse the previous planar image between captures. The lake shader still
  // animates its waves, contact and moving highlights on every display frame.
  const capture = lake.onBeforeRender;
  let interval = 0;
  let elapsed = 0;
  lake.onBeforeRender = (...args) => {
    if (!lake.forceUpdate && elapsed < interval) return;
    elapsed = interval ? elapsed % interval : 0;
    capture.apply(lake, args);
  };

  function setReflectionQuality(width: number, height: number, hz: number) {
    lake.getRenderTarget().setSize(width, height);
    interval = hz ? 1 / hz : 0;
    lake.forceUpdate = true;
  }

  const { uniforms } = lake.material as THREE.ShaderMaterial;
  function setBoat({ boatGroup, fireLight: lamp, hullProfile }: BoatController) {
    boatGroup.updateWorldMatrix(true, false);
    uniforms.boatInverse.value.copy(boatGroup.matrixWorld).invert();
    uniforms.hullProfile.value = hullProfile;
    uniforms.hasBoat.value = true;
    lamp.getWorldPosition(uniforms.lamp.value);
    uniforms.lampPower.value = lamp.visible ? lamp.intensity / 180 : 0;
  }

  function update(delta: number) {
    elapsed += delta;
    uniforms.time.value += delta;
  }

  function setCastle(castle: THREE.Group) {
    const windows: THREE.Vector3[] = uniforms.windows.value;
    let count = 0;
    castle.traverse((child) => {
      if (child instanceof THREE.PointLight && count < windows.length) {
        child.getWorldPosition(windows[count++]);
      }
    });
    uniforms.windowCount.value = count;
  }

  return { lakeGroup, update, setBoat, setCastle, setReflectionQuality };
}
