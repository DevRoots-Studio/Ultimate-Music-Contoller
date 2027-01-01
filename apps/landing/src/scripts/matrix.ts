/** The little mathematics that a camera needs. Matrices are written column by column, like in WebGL. */
export type Matrix = Float32Array;
type Point = readonly [number, number, number];

export function multiply(a: Matrix, b: Matrix): Matrix {
  const result = new Float32Array(16);
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      let sum = 0;
      for (let part = 0; part < 4; part += 1) sum += a[part * 4 + row]! * b[column * 4 + part]!;
      result[column * 4 + row] = sum;
    }
  }
  return result;
}

export function perspective(degrees: number, ratio: number, near: number, far: number): Matrix {
  const scale = 1 / Math.tan((degrees * Math.PI) / 360);
  const depth = near - far;
  return new Float32Array([
    ...[scale / ratio, 0, 0, 0],
    ...[0, scale, 0, 0],
    ...[0, 0, (far + near) / depth, -1],
    ...[0, 0, (2 * far * near) / depth, 0],
  ]);
}

export function orthographic(
  left: number,
  right: number,
  bottom: number,
  top: number,
  near: number,
  far: number,
): Matrix {
  return new Float32Array([
    ...[2 / (right - left), 0, 0, 0],
    ...[0, 2 / (top - bottom), 0, 0],
    ...[0, 0, 2 / (near - far), 0],
    (left + right) / (left - right),
    (bottom + top) / (bottom - top),
    (near + far) / (near - far),
    1,
  ]);
}

const cross = ([ax, ay, az]: Point, [bx, by, bz]: Point): Point => [
  ay * bz - az * by,
  az * bx - ax * bz,
  ax * by - ay * bx,
];
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function unit([x, y, z]: Point): Point {
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
}

/** The world as seen from one point towards another. */
export function look(eye: Point, goal: Point): Matrix {
  const back = unit([eye[0] - goal[0], eye[1] - goal[1], eye[2] - goal[2]]);
  const right = unit(cross([0, 1, 0], back));
  const up = cross(back, right);
  return new Float32Array([
    ...[right[0], up[0], back[0], 0],
    ...[right[1], up[1], back[1], 0],
    ...[right[2], up[2], back[2], 0],
    ...[-dot(right, eye), -dot(up, eye), -dot(back, eye), 1],
  ]);
}

/** Where a point is on the screen, from -1 to 1, and how far away it is. */
export function project(matrix: Matrix, [x, y, z]: Point) {
  const at = (row: number) =>
    matrix[row]! * x + matrix[row + 4]! * y + matrix[row + 8]! * z + matrix[row + 12]!;
  const depth = at(3);
  return { x: at(0) / depth, y: at(1) / depth, depth };
}
