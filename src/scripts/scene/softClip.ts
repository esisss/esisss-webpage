// The scene is drawn into an 8-bit buffer that cuts each channel at one. Bend
// strong light toward that limit as a whole, so fire stays amber, not white.
export const softClip = `
vec3 softClip(vec3 light) {
  float peak = max(light.r, max(light.g, light.b));
  if (peak <= 0.6) return light;
  return light * (0.6 + 0.4 * (1.0 - exp((0.6 - peak) / 0.4))) / peak;
}
`;
