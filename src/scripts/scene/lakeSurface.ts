export const lakeLevel = -9.25;

// Deep-water dispersion in scene units. Each component returns height and
// the two derivatives of that same height field.
export const swellShader = `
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
`;
