import {
  BufferAttribute,
  Color,
  DirectionalLight,
  ExtrudeGeometry,
  Fog,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  Shape,
  Vector3,
  WebGLRenderer,
} from "three";

/** One channel in the field: an island of coloured columns that moves to its own song. */
export interface Island {
  color: string;
  bpm: number;
  label: HTMLElement;
}

interface Column {
  x: number;
  z: number;
  island: number;
  ring: number;
  rest: number;
}

const GROUND = "#1ad688";
const RADIUS = 0.46;
const RINGS = 4;
const HEIGHT = 7;
/** Where the islands are, for wide and for tall screens. */
const PLACES = {
  wide: [
    [-7.2, 0.8],
    [0, 2.4],
    [7.3, 0.2],
  ],
  tall: [
    [-3, -3.6],
    [3, 0.4],
    [-2.6, 4.6],
  ],
} as const;

/** A hexagon with the round corners of the logo. */
function hexagon(radius: number, corner: number) {
  const shape = new Shape();
  const corners = Array.from({ length: 6 }, (_, index) => {
    const angle = Math.PI / 2 + (index * Math.PI) / 3;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius] as const;
  });
  const between = (from: readonly number[], to: readonly number[], part: number) =>
    [from[0]! + (to[0]! - from[0]!) * part, from[1]! + (to[1]! - from[1]!) * part] as const;
  corners.forEach((point, index) => {
    const before = between(point, corners[(index + 5) % 6]!, corner);
    const after = between(point, corners[(index + 1) % 6]!, corner);
    if (index === 0) shape.moveTo(...before);
    else shape.lineTo(...before);
    shape.quadraticCurveTo(...point, ...after);
  });
  shape.closePath();
  return shape;
}

/** What an island looks like while nobody listens: a beat in the speed of its song. */
function pulse(ring: number, seconds: number, bpm: number) {
  const beats = (seconds * bpm) / 60;
  const beat = beats % 1;
  const kick = Math.exp(-beat * 4.5);
  const swell = 0.5 + 0.5 * Math.sin(beats * 0.8 + ring * 1.7);
  return ring === 0 ? 0.35 + 0.65 * kick : 0.2 + 0.35 * swell + 0.35 * kick * (1 - ring / 6);
}

export function createField(canvas: HTMLCanvasElement, islands: Island[], isStill: boolean) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "low-power" });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene();
  scene.background = new Color(GROUND);
  const fog = new Fog(GROUND);
  scene.fog = fog;
  const camera = new PerspectiveCamera(30, 1, 1, 80);

  const sun = new DirectionalLight("#fff8e6", 2.75);
  sun.position.set(-9, 15, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 3;
  Object.assign(sun.shadow.camera, {
    left: -19,
    right: 19,
    top: 17,
    bottom: -15,
    near: 1,
    far: 45,
  });
  scene.add(sun, new HemisphereLight("#f4fff9", "#8fae86", 1.45));

  const shape = new ExtrudeGeometry(hexagon(RADIUS * 0.87, 0.16), {
    depth: HEIGHT,
    steps: 12,
    bevelThickness: 0.07,
    bevelSize: 0.07,
    bevelSegments: 3,
    curveSegments: 3,
  });
  shape.rotateX(-Math.PI / 2).translate(0, -HEIGHT, 0);
  // Columns get darker downwards, as if they shaded each other.
  const points = shape.getAttribute("position");
  const shade = new Float32Array(points.count * 3);
  for (let index = 0; index < points.count; index += 1) {
    const depth = Math.min(1, Math.max(0, -points.getY(index) / 2.6));
    shade.fill(1 - 0.62 * depth ** 0.7, index * 3, index * 3 + 3);
  }
  shape.setAttribute("color", new BufferAttribute(shade, 3));
  const material = new MeshStandardMaterial({ roughness: 0.42, metalness: 0, vertexColors: true });

  let columns: Column[] = [];
  let places: readonly (readonly [number, number])[] = PLACES.wide;
  let mesh: InstancedMesh | null = null;
  let heights = new Float32Array();
  const matrix = new Matrix4();

  function build(isTall: boolean) {
    places = isTall ? PLACES.tall : PLACES.wide;
    const [halfWidth, front, back] = isTall ? [11, 12, -16] : [21, 10, -16];
    columns = [];
    const stepX = Math.sqrt(3) * RADIUS;
    const stepZ = 1.5 * RADIUS;
    /** The column that is nearest to the wanted place becomes the middle. */
    const middles = places.map(([x, z]) => {
      const row = Math.round(z / stepZ);
      return [
        (Math.round(x / stepX - (row & 1) / 2) + (row & 1) / 2) * stepX,
        row * stepZ,
      ] as const;
    });
    for (let row = Math.floor(back / stepZ); row * stepZ < front; row += 1) {
      for (let cell = Math.floor(-halfWidth / stepX); cell * stepX < halfWidth; cell += 1) {
        const [x, z] = [(cell + (row & 1) / 2) * stepX, row * stepZ];
        let island = -1;
        let ring = 0;
        middles.forEach(([mx, mz], index) => {
          const rows = Math.abs(z - mz) / stepZ;
          const steps = Math.round(Math.max(rows, rows / 2 + Math.abs(x - mx) / stepX));
          if (steps <= RINGS) [island, ring] = [index, steps];
        });
        const random = Math.abs(Math.sin(cell * 127.1 + row * 311.7) * 43758.5453) % 1;
        columns.push({ x, z, island, ring, rest: random });
      }
    }
    mesh?.dispose();
    if (mesh) scene.remove(mesh);
    mesh = new InstancedMesh(shape, material, columns.length);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    const color = new Color();
    columns.forEach(({ island, ring, rest }, index) => {
      color.set(island < 0 ? GROUND : islands[island]!.color);
      color.multiplyScalar(island < 0 ? 0.86 + rest * 0.14 : 1 - (ring % 2) * 0.1);
      mesh!.setColorAt(index, color);
    });
    heights = new Float32Array(columns.length);
    scene.add(mesh);
  }

  let levels: number[] = [0, 0, 0, 0, 0];
  let heard = -1;
  const pointer = { x: 0, y: 0 };
  const view = { x: 0, z: 0, near: 0, tiltX: 0, tiltY: 0 };
  const point = new Vector3();
  let isTall = false;

  function move(seconds: number, step: number) {
    const ease = 1 - Math.exp(-step * 14);
    columns.forEach((column, index) => {
      const { x, z, island, ring, rest } = column;
      let target = -0.25 * rest;
      if (island >= 0) {
        const own =
          heard === island
            ? levels[ring]! * 1.05
            : pulse(ring, seconds, islands[island]!.bpm) * (heard < 0 ? 1 : 0.35);
        target = 0.5 + (RINGS - ring) * 0.22 + own * (2.3 - ring * 0.4);
      } else {
        places.forEach(([px, pz], index2) => {
          const far = Math.hypot(x - px, z - pz) - 3.6;
          const loud = heard < 0 ? 1 : heard === index2 ? 0.8 + levels[0]! : 0.25;
          const speed = islands[index2]!.bpm / 30;
          target += Math.sin(far * 1.5 - seconds * speed) * 0.34 * loud * Math.exp(-far / 4.5);
        });
      }
      heights[index] = heights[index]! + (target - heights[index]!) * ease;
      mesh!.setMatrixAt(index, matrix.makeTranslation(x, heights[index]!, z));
    });
    mesh!.instanceMatrix.needsUpdate = true;
  }

  function look(step: number) {
    const slow = 1 - Math.exp(-step * 3.2);
    const place = heard < 0 ? null : places[heard]!;
    view.x += ((place ? place[0] * 0.16 : 0) - view.x) * slow;
    view.z += ((place ? place[1] * 0.1 : 0) - view.z) * slow;
    view.near += ((place ? 1 : 0) - view.near) * slow;
    view.tiltX += (pointer.x - view.tiltX) * slow;
    view.tiltY += (pointer.y - view.tiltY) * slow;
    const closer = 1 - view.near * 0.05;
    const [height, back, aim] = isTall ? [19, 22, -4.6] : [10.8, 20, -5.3];
    camera.position.set(
      view.x + view.tiltX * 1.3,
      (height - view.tiltY * 0.9) * closer,
      back * closer + view.z,
    );
    camera.lookAt(view.x, 0, aim + view.z);
  }

  function place() {
    const { clientWidth: width, clientHeight: height } = canvas;
    islands.forEach(({ label }, index) => {
      const [x, z] = places[index]!;
      point.set(x, 0, z + RINGS * RADIUS * 1.5 + 1).project(camera);
      const half = label.offsetWidth / 2 + 12;
      const left = Math.min(width - half, Math.max(half, ((point.x + 1) / 2) * width));
      const top = Math.min(height - label.offsetHeight - 24, ((1 - point.y) / 2) * height);
      label.style.transform = `translate(${left - half + 12}px, ${top}px)`;
    });
  }

  let sharpness = Math.min(devicePixelRatio, 1.75);
  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    const wasTall = isTall;
    isTall = width / height < 0.95;
    if (!mesh || wasTall !== isTall) build(isTall);
    renderer.setPixelRatio(sharpness);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.fov = isTall ? 38 : Math.min(40, Math.max(27, 50 / camera.aspect));
    camera.updateProjectionMatrix();
    Object.assign(fog, isTall ? { near: 30, far: 41 } : { near: 21, far: 33 });
    draw(0);
  }

  let clock = 1.2;
  function draw(step: number) {
    clock += step;
    move(clock, step || 10);
    look(step || 10);
    renderer.render(scene, camera);
    place();
  }

  let frame = 0;
  let last = 0;
  let slowFrames = 0;
  let isVisible = true;
  function loop(now: number) {
    const step = Math.min(0.05, (now - last) / 1000);
    // A weak graphics chip gets fewer pixels instead of fewer frames.
    if (now - last > 30 && now - last < 300) slowFrames += 1;
    else slowFrames = Math.max(0, slowFrames - 1);
    last = now;
    if (slowFrames > 25 && sharpness > 0.9) {
      sharpness = Math.max(0.9, sharpness * 0.75);
      slowFrames = 0;
      resize();
    }
    onFrame();
    draw(step);
    frame = requestAnimationFrame(loop);
  }
  let onFrame = () => {};
  function wake() {
    cancelAnimationFrame(frame);
    if (isStill || !isVisible || document.hidden) return;
    last = performance.now();
    frame = requestAnimationFrame(loop);
  }

  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry]) => {
    isVisible = entry!.isIntersecting;
    wake();
  }).observe(canvas);
  document.addEventListener("visibilitychange", wake);
  addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse") return;
    pointer.x = (event.clientX / innerWidth) * 2 - 1;
    pointer.y = (event.clientY / innerHeight) * 2 - 1;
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
