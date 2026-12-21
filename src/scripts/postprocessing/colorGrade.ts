// Final look of the scene. The buffers hold linear light that is shown as is,
// so this curve is what decides how dark the night gets.
export const ColorGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 color = texel.rgb;
      float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));

      // Hold the night down and let only the moon, the lantern and their
      // reflections reach full brightness.
      float bright = smoothstep(0.22, 0.88, mix(luma, max(color.r, max(color.g, color.b)), 0.45));
      color *= mix(0.47, 1.04, bright);

      // Teal shadows against the amber of the fire, which stays untouched.
      float warm = smoothstep(0.0, 0.18, texel.r - texel.b);
      color *= mix(vec3(0.76, 1.0, 1.08), vec3(1.0), max(warm, bright));
      color = mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, 1.0 + 0.06 * warm);

      vec2 corner = (vUv - vec2(0.5, 0.54)) * vec2(0.92, 1.0);
      color *= 1.0 - 0.42 * smoothstep(0.30, 0.74, length(corner));

      // Dark gradients would show bands in 8 bits without a little noise.
      float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
      gl_FragColor = vec4(max(color, 0.0) + grain / 255.0, texel.a);
    }
  `,
};
