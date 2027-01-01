import { columnShape, FRAGMENT, SHADOW_FRAGMENT, SHADOW_VERTEX, VERTEX } from "./columns";
import { look, multiply, orthographic, perspective, project, type Matrix } from "./matrix";

/** One channel in the field: an island of coloured columns that moves to its own song. */
export interface Island {
  color: string;
  bpm: number;
  label: HTMLElement;
}

const GROUND = "#1ad688";
const RADIUS = 0.46;
const RINGS = 4;
const SHADOWS = 1024;
/** More pixels than this cost time and don't look better. */
const MOST_PIXELS = 2_800_000;
/** Where the islands are, for wide and for tall screens, and how the camera sees them. */
const LAYOUTS = {
  wide: {
    places: [
      [-7.2, 0.8],
      [0, 2.4],
      [7.3, 0.2],
    ],
    camera: [10.8, 20, -5.3],
    fog: [21, 33],
    size: [24, 10, -16],
  },
  tall: {
    places: [
      [-3, -3.6],
      [3, 0.4],
      [-2.6, 4.6],
    ],
    camera: [19, 22, -4.6],
    fog: [30, 41],
    size: [13, 12, -16],
  },
} as const;

const SUN = [-9, 15, 5].map((part) => part / Math.hypot(-9, 15, 5));
const LIGHT = multiply(orthographic(-19, 19, -15, 17, 1, 45), look([-9, 15, 5], [0, 0, 0]));

const channels = (color: string) =>
  [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16) / 255);
const linear = (color: string) =>
  channels(color).map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));

/** What an island looks like while nobody listens: a beat in the speed of its song. */
function pulse(ring: number, seconds: number, bpm: number) {
  const beats = (seconds * bpm) / 60;
  const beat = beats % 1;
  const kick = Math.exp(-beat * 4.5);
  const swell = 0.5 + 0.5 * Math.sin(beats * 0.8 + ring * 1.7);
  return ring === 0 ? 0.35 + 0.65 * kick : 0.2 + 0.35 * swell + 0.35 * kick * (1 - ring / 6);
}

export function createField(canvas: HTMLCanvasElement, islands: Island[], isStill: boolean) {
  // Without a graphics chip the still picture is the better choice.
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: true,
    failIfMajorPerformanceCaveat: true,
    powerPreference: "low-power",
  });
  if (!gl) throw new Error("no WebGL with a graphics chip");

  function program(vertex: string, fragment: string) {
    const made = gl!.createProgram();
    for (const [type, source] of [
      [gl!.VERTEX_SHADER, vertex],
      [gl!.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl!.createShader(type)!;
      gl!.shaderSource(shader, source);
      gl!.compileShader(shader);
      gl!.attachShader(made, shader);
    }
    gl!.linkProgram(made);
    if (!gl!.getProgramParameter(made, gl!.LINK_STATUS)) {
      throw new Error(gl!.getProgramInfoLog(made) ?? "the shaders don't work here");
    }
    const names = new Map<string, WebGLUniformLocation | null>();
    return {
      use: () => gl!.useProgram(made),
      at(name: string) {
        if (!names.has(name)) names.set(name, gl!.getUniformLocation(made, name));
        return names.get(name)!;
      },
    };
  }
  const shadow = program(SHADOW_VERTEX, SHADOW_FRAGMENT);
  const scene = program(VERTEX, FRAGMENT);

  const shape = columnShape(RADIUS * 0.87);
  const columns = gl.createBuffer();
  gl.bindVertexArray(gl.createVertexArray());
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, shape.indices, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, shape.vertices, gl.STATIC_DRAW);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
  gl.bindBuffer(gl.ARRAY_BUFFER, columns);
  gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 28, 0);
  gl.vertexAttribPointer(3, 3, gl.FLOAT, false, 28, 16);
  for (const place of [0, 1, 2, 3]) gl.enableVertexAttribArray(place);
  gl.vertexAttribDivisor(2, 1);
  gl.vertexAttribDivisor(3, 1);

  const map = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, map);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOWS, SHADOWS);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const target = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, map, 0);

  const ground = channels(GROUND) as [number, number, number];
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  gl.clearColor(...ground, 1);
  shadow.use();
  gl.uniformMatrix4fv(shadow.at("light"), false, LIGHT);
  scene.use();
  gl.uniformMatrix4fv(scene.at("light"), false, LIGHT);
  gl.uniform3fv(scene.at("sun"), SUN);
  gl.uniform3fv(scene.at("ground"), ground);

  let layout: (typeof LAYOUTS)["wide"] | (typeof LAYOUTS)["tall"] = LAYOUTS.wide;
  let count = 0;
  let lens: Matrix = new Float32Array(16);
  const size = { width: 0, height: 0 };

  /** Only the columns that can be seen, the nearest first, so that hidden ones cost nothing. */
  function build() {
    const [halfWidth, front, back] = layout.size;
    const stepX = Math.sqrt(3) * RADIUS;
    const stepZ = 1.5 * RADIUS;
    /** The column that is nearest to the wanted place becomes the middle. */
    const middles = layout.places.map(([x, z]) => {
      const row = Math.round(z / stepZ);
      return [
        (Math.round(x / stepX - (row & 1) / 2) + (row & 1) / 2) * stepX,
        row * stepZ,
      ] as const;
    });
    const colors = islands.map(({ color }) => linear(color));
    const plain = linear(GROUND);
    const resting = camera({ x: 0, z: 0, near: 0, tiltX: 0, tiltY: 0 }).matrix;
    const data: number[] = [];
    for (let row = Math.ceil(front / stepZ) - 1; row >= Math.floor(back / stepZ); row -= 1) {
      for (let cell = Math.floor(-halfWidth / stepX); cell * stepX < halfWidth; cell += 1) {
        const [x, z] = [(cell + (row & 1) / 2) * stepX, row * stepZ];
        const seen = project(resting, [x, 0, z]);
        if (Math.abs(seen.x) > 1.22 || seen.y < -1.5 || seen.depth > layout.fog[1] + 0.8) continue;
        let island = -1;
        let ring = 0;
        middles.forEach(([mx, mz], index) => {
          const rows = Math.abs(z - mz) / stepZ;
          const steps = Math.round(Math.max(rows, rows / 2 + Math.abs(x - mx) / stepX));
          if (steps <= RINGS) [island, ring] = [index, steps];
        });
        const chance = Math.abs(Math.sin(cell * 127.1 + row * 311.7) * 43758.5453) % 1;
        const shade = island < 0 ? 0.86 + chance * 0.14 : 1 - (ring % 2) * 0.1;
        data.push(x, z, island < 0 ? -1 : island * (RINGS + 1) + ring, chance);
        for (const part of island < 0 ? plain : colors[island]!) data.push(part * shade);
      }
    }
    count = data.length / 7;
    gl!.bufferData(gl!.ARRAY_BUFFER, new Float32Array(data), gl!.STATIC_DRAW);
  }

  let levels: number[] = [0, 0, 0, 0, 0];
  let heard = -1;
  let clock = 1.2;
  const pointer = { x: 0, y: 0 };
  const view = { x: 0, z: 0, near: 0, tiltX: 0, tiltY: 0 };
  const rings = new Float32Array(islands.length * (RINGS + 1));
  const waves = new Float32Array(islands.length * 4);

  function move(step: number) {
    const ease = 1 - Math.exp(-step * 14);
    islands.forEach(({ bpm }, island) => {
      for (let ring = 0; ring <= RINGS; ring += 1) {
        const own =
          heard === island
            ? levels[ring]! * 1.05
            : pulse(ring, clock, bpm) * (heard < 0 ? 1 : 0.35);
        const goal = 0.5 + (RINGS - ring) * 0.22 + own * (2.3 - ring * 0.4);
        const at = island * (RINGS + 1) + ring;
        rings[at] = rings[at]! + (goal - rings[at]!) * ease;
      }
      const loud = heard < 0 ? 1 : heard === island ? 0.8 + levels[0]! : 0.25;
      const at = island * 4;
      waves[at] = layout.places[island]![0];
      waves[at + 1] = layout.places[island]![1];
      waves[at + 2] = ((clock * bpm) / 30) % (Math.PI * 2);
      waves[at + 3] = waves[at + 3]! + (loud - waves[at + 3]!) * ease;
    });
  }

  function camera({ x, z, near, tiltX, tiltY }: typeof view) {
    const closer = 1 - near * 0.05;
    const [height, back, aim] = layout.camera;
    const eye = [x + tiltX * 1.3, (height - tiltY * 0.9) * closer, back * closer + z] as const;
    return { eye, matrix: multiply(lens, look(eye, [x, 0, aim + z])) };
  }
  function follow(step: number) {
    const slow = 1 - Math.exp(-step * 3.2);
    const place = heard < 0 ? null : layout.places[heard]!;
    view.x += ((place ? place[0] * 0.16 : 0) - view.x) * slow;
    view.z += ((place ? place[1] * 0.1 : 0) - view.z) * slow;
    view.near += ((place ? 1 : 0) - view.near) * slow;
    view.tiltX += (pointer.x - view.tiltX) * slow;
    view.tiltY += (pointer.y - view.tiltY) * slow;
  }

  /** Sizes are read when they change, because reading them for each picture is slow. */
  const labels = islands.map(({ label }) => ({ label, width: 0, height: 0, x: -1, y: -1 }));
  function measure() {
    for (const entry of labels) {
      entry.width = entry.label.offsetWidth;
      entry.height = entry.label.offsetHeight;
    }
  }
  function place(matrix: Matrix) {
    labels.forEach((entry, index) => {
      const [x, z] = layout.places[index]!;
      const seen = project(matrix, [x, 0, z + RINGS * RADIUS * 1.5 + 1]);
      const half = entry.width / 2 + 12;
      const middle = Math.min(size.width - half, Math.max(half, ((seen.x + 1) / 2) * size.width));
      const left = middle - half + 12;
      const top = Math.min(size.height - entry.height - 24, ((1 - seen.y) / 2) * size.height);
      if (Math.abs(left - entry.x) < 0.1 && Math.abs(top - entry.y) < 0.1) return;
      [entry.x, entry.y] = [left, top];
      entry.label.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`;
    });
  }

  function draw(step: number) {
    clock += step;
    move(step || 10);
    follow(step || 10);
    const { eye, matrix } = camera(view);

    gl!.bindFramebuffer(gl!.FRAMEBUFFER, target);
    gl!.viewport(0, 0, SHADOWS, SHADOWS);
    gl!.clear(gl!.DEPTH_BUFFER_BIT);
    shadow.use();
    gl!.uniform1fv(shadow.at("rings"), rings);
    gl!.uniform4fv(shadow.at("waves"), waves);
    const offset = shape.full * 2;
    gl!.drawElementsInstanced(gl!.TRIANGLES, shape.plain, gl!.UNSIGNED_SHORT, offset, count);

    gl!.bindFramebuffer(gl!.FRAMEBUFFER, null);
    gl!.viewport(0, 0, canvas.width, canvas.height);
    gl!.clear(gl!.COLOR_BUFFER_BIT | gl!.DEPTH_BUFFER_BIT);
    scene.use();
    gl!.uniform1fv(scene.at("rings"), rings);
    gl!.uniform4fv(scene.at("waves"), waves);
    gl!.uniformMatrix4fv(scene.at("view"), false, matrix);
    gl!.uniform3fv(scene.at("eye"), eye);
    gl!.uniform2fv(scene.at("fog"), layout.fog);
    gl!.drawElementsInstanced(gl!.TRIANGLES, shape.full, gl!.UNSIGNED_SHORT, 0, count);
    place(matrix);
  }

  let sharpness = 1.5;
  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    Object.assign(size, { width, height });
    const ratio = width / height;
    const isTall = ratio < 0.95;
    layout = isTall ? LAYOUTS.tall : LAYOUTS.wide;
    lens = perspective(isTall ? 38 : Math.min(40, Math.max(27, 50 / ratio)), ratio, 1, 80);
    const scale = Math.min(devicePixelRatio, sharpness, Math.sqrt(MOST_PIXELS / (width * height)));
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    measure();
    build();
    draw(0);
  }

  let frame = 0;
  let last = 0;
  let drawn = 0;
  let pointed = 0;
  let slowFrames = 0;
  let isVisible = true;
  let isOver = false;
  let onFrame = () => {};
  function loop(now: number) {
    frame = requestAnimationFrame(loop);
    // A weak graphics chip gets fewer pixels instead of fewer pictures, and in the end a still one.
    slowFrames = now - last > 30 && now - last < 300 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
    last = now;
    if (slowFrames > 25) {
      slowFrames = 0;
      if (sharpness < 0.8) {
        isOver = true;
        cancelAnimationFrame(frame);
        return;
      }
      sharpness *= 0.75;
      resize();
    }
    // Calm waves need half as many pictures as music or a moving camera.
    const isLively = heard >= 0 || view.near > 0.01 || now - pointed < 1_200;
    if (now - drawn < (isLively ? 11 : 27)) return;
    onFrame();
    draw(Math.min(0.05, (now - drawn) / 1000));
    drawn = now;
  }
  function wake() {
    cancelAnimationFrame(frame);
    if (isStill || isOver || !isVisible || document.hidden) return;
    last = drawn = performance.now();
    frame = requestAnimationFrame(loop);
  }

  new ResizeObserver(resize).observe(canvas);
  const sizes = new ResizeObserver(measure);
  for (const { label } of islands) sizes.observe(label);
  new IntersectionObserver(([entry]) => {
    isVisible = entry!.isIntersecting;
    wake();
  }).observe(canvas);
  document.addEventListener("visibilitychange", wake);
  addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerType !== "mouse" || !isVisible) return;
      pointer.x = (event.clientX / innerWidth) * 2 - 1;
      pointer.y = (event.clientY / innerHeight) * 2 - 1;
      pointed = performance.now();
    },
    { passive: true },
  );
  canvas.addEventListener("webglcontextlost", () => {
    isOver = true;
    cancelAnimationFrame(frame);
    canvas.hidden = true;
  });
  resize();

  return {
    /** Which island is heard, or -1. */
    listen(index: number) {
      heard = index;
      if (isStill) draw(0);
    },
    /** Called before each picture, to hand over how loud the song is now. */
    follow(read: () => number[]) {
      onFrame = () => {
        if (heard >= 0) levels = read();
      };
    },
  };
}
