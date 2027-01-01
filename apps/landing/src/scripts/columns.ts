/** The shape of one column and the two small programs that draw all of them. */

const CORNER = 0.09;
const BEVEL = 0.07;
/** A side ends below everything that could uncover it. */
const DEPTH = 4;

/**
 * A hexagon with the round corners of the logo, as few triangles as the eye accepts. The light runs
 * smoothly around its corners and breaks sharply at the three steps of its upper edge.
 */
export function columnShape(radius: number) {
  const corner = (index: number) => {
    const angle = Math.PI / 2 + (index * Math.PI) / 3;
    return [Math.cos(angle) * radius, -Math.sin(angle) * radius] as const;
  };
  /** Both ends of each side, with the direction that the side looks in. */
  const outline = Array.from({ length: 6 }, (_, index) => {
    const [[ax, az], [bx, bz]] = [corner(index), corner(index + 1)];
    const angle = Math.PI / 2 + ((index + 0.5) * Math.PI) / 3;
    const out = [Math.cos(angle), -Math.sin(angle)] as const;
    return [CORNER, 1 - CORNER].map((part) => ({
      x: ax + (bx - ax) * part,
      z: az + (bz - az) * part,
      out,
    }));
  }).flat();

  const vertices: number[] = [];
  /** `at` is the place on the edge and `facing` the direction of the light, in degrees from the side. */
  const ring = (at: number, facing: number, down = 0) => {
    const [side, up] = [Math.cos((at * Math.PI) / 180), Math.sin((at * Math.PI) / 180)];
    const [flat, high] = [Math.cos((facing * Math.PI) / 180), Math.sin((facing * Math.PI) / 180)];
    for (const { x, z, out } of outline) {
      vertices.push(x + out[0] * BEVEL * side, BEVEL * up - down, z + out[1] * BEVEL * side);
      vertices.push(out[0] * flat, high, out[1] * flat);
    }
  };
  ring(90, 90);
  for (const step of [75, 45, 15]) {
    ring(step + 15, step);
    ring(step - 15, step);
  }
  ring(0, 0);
  ring(0, 0, DEPTH);

  const count = outline.length;
  const cap = (from: number) =>
    Array.from({ length: count - 2 }, (_, index) => [from, from + index + 1, from + index + 2]);
  const wall = (from: number) =>
    Array.from({ length: count }, (_, index) => {
      const [a, b] = [from + index, from + ((index + 1) % count)];
      return [a, a + count, b, b, a + count, b + count];
    });
  const full = [cap(0), ...[1, 3, 5, 7].map((step) => wall(count * step))].flat(2);
  // A shadow doesn't show the bevel.
  const plain = [cap(count * 7), wall(count * 7)].flat(2);
  return {
    vertices: new Float32Array(vertices),
    indices: new Uint16Array([...full, ...plain]),
    full: full.length,
    plain: plain.length,
  };
}

/** How high a column stands. Rings of an island share a height; the rest of the field ripples. */
const HEIGHT = `
uniform float rings[15];
uniform vec4 waves[3]; // x, z, phase, loudness
float height(vec4 column) {
  if (column.z >= 0.) return rings[int(column.z + .5)];
  float sum = -.25 * column.w;
  for (int index = 0; index < 3; index++) {
    vec4 wave = waves[index];
    float far = distance(column.xy, wave.xy) - 3.6;
    sum += sin(far * 1.5 - wave.z) * .34 * wave.w * exp(far / -4.5);
  }
  return sum;
}`;

export const SHADOW_VERTEX = `#version 300 es
layout(location = 0) in vec3 position;
layout(location = 2) in vec4 column; // x, z, ring or -1, chance
uniform mat4 light;
${HEIGHT}
void main() {
  gl_Position = light * vec4(position + vec3(column.x, height(column), column.y), 1.);
}`;
export const SHADOW_FRAGMENT = `#version 300 es
precision lowp float;
void main() {}`;

export const VERTEX = `#version 300 es
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec4 column;
layout(location = 3) in vec3 color;
uniform mat4 view;
uniform mat4 light;
uniform vec3 eye;
uniform vec2 fog;
${HEIGHT}
out vec3 vNormal;
out vec3 vEye;
out vec3 vShadow;
out vec3 vColor;
out float vDepth;
out float vFog;
void main() {
  vec3 world = position + vec3(column.x, height(column), column.y);
  gl_Position = view * vec4(world, 1.);
  vNormal = normal;
  vEye = eye - world;
  vec4 lit = light * vec4(world + normal * .07, 1.);
  vShadow = lit.xyz * .5 + .5;
  vColor = color;
  vDepth = -position.y / 2.6;
  vFog = smoothstep(fog.x, fog.y, gl_Position.w);
}`;

export const FRAGMENT = `#version 300 es
precision highp float;
precision mediump sampler2DShadow;
in vec3 vNormal;
in vec3 vEye;
in vec3 vShadow;
in vec3 vColor;
in float vDepth;
in float vFog;
uniform sampler2DShadow shadows;
uniform vec3 sun;
uniform vec3 ground;
out vec4 pixel;
const vec3 SUN = vec3(1., .939, .791) * .875;
const vec3 SKY = vec3(.905, 1., .947) * .462;
const vec3 FLOOR = vec3(.275, .423, .238) * .462;
void main() {
  vec3 n = normalize(vNormal);
  float facing = max(dot(n, sun), 0.);
  float open = 0.;
  if (facing > 0.) {
    vec3 at = vec3(vShadow.xy, vShadow.z - .0012);
    const float S = 1.1 / 1024.;
    open = .25 * (texture(shadows, at + vec3(-S, -S * .4, 0)) + texture(shadows, at + vec3(S * .4, -S, 0))
      + texture(shadows, at + vec3(S, S * .4, 0)) + texture(shadows, at + vec3(-S * .4, S, 0)));
  }
  // Columns get darker downwards, as if they shaded each other.
  vec3 color = vColor * (1. - .62 * pow(clamp(vDepth, 0., 1.), .7));
  vec3 toEye = normalize(vEye);
  vec3 middle = normalize(sun + toEye);
  float nh = max(dot(n, middle), 0.);
  float nv = max(dot(n, toEye), .001);
  const float A = .0311;
  float d = nh * nh * (A - 1.) + 1.;
  float shine = A / (3.14159 * d * d) * .5
    / (facing * sqrt(A + (1. - A) * nv * nv) + nv * sqrt(A + (1. - A) * facing * facing) + .0001)
    * (.04 + .96 * pow(1. - max(dot(sun, middle), 0.), 5.));
  vec3 light = color * mix(FLOOR, SKY, .5 * n.y + .5)
    + SUN * facing * open * (color + .027 + shine * 3.14159);
  vec3 shown = mix(light * 12.92, 1.055 * pow(light, vec3(1. / 2.4)) - .055, step(.0031308, light));
  pixel = vec4(mix(shown, ground, vFog), 1.);
}`;
