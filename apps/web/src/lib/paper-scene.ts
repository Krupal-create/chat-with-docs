// The 3D scene behind the sign-up page: a storm of paper, lit by a warm lamp
// that follows the pointer.
import * as THREE from "three";

const NIGHT = 0x140d20;
const LAMP = 0xffc27a;
const PAPER_INK = "#120c18";
const ANSWER = [
  "The tenant may end this agreement early, at no cost,",
  "by giving the landlord 60 days’ notice in writing.",
];
const BODY = [
  "The rent is payable on the first working day of each month. If that day is a public holiday, payment is due on the next working day. The landlord will give a receipt for any payment made in cash.",
  "The tenant agrees to keep the interior of the property in good repair, and to report any damage within seven days of noticing it. Reasonable wear and tear is not considered damage.",
  "The deposit is held for the length of the agreement and returned within thirty days of the tenant leaving, less the cost of any repairs agreed by both parties in writing.",
  "The landlord may visit the property after giving two days’ notice, except in an emergency. Visits will take place at a time that is reasonable for the tenant.",
];

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const smooth = (n: number, from: number, to: number) => {
  const x = clamp((n - from) / (to - from));
  return x * x * (3 - 2 * x);
};

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const lines = [""];
  for (const word of text.split(" ")) {
    const last = lines[lines.length - 1]!;
    const next = last ? `${last} ${word}` : word;
    if (ctx.measureText(next).width > width && last) lines.push(word);
    else lines[lines.length - 1] = next;
  }
  return lines;
}

function drawPage() {
  const canvas = document.createElement("canvas");
  canvas.width = 1100;
  canvas.height = 1556;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#f2e8d8";
  ctx.fillRect(0, 0, 1100, 1556);

  const left = 110;
  const width = 880;
  let y = 130;
  const write = (text: string, font: string, leading: number) => {
    ctx.font = font;
    for (const line of wrap(ctx, text, width)) {
      ctx.fillText(line, left, y);
      y += leading;
    }
  };

  ctx.fillStyle = PAPER_INK;
  ctx.textBaseline = "top";
  write("Tenancy agreement", "26px Georgia, serif", 80);
  write("11. Rent and repairs", "bold 42px Georgia, serif", 78);
  for (const text of BODY.slice(0, 2)) {
    write(text, "29px Georgia, serif", 45);
    y += 28;
  }
  y += 24;
  write("12. Leaving early", "bold 42px Georgia, serif", 82);
  ctx.font = "bold 35px Georgia, serif";
  for (const line of ANSWER) {
    ctx.fillText(line, left, y, width);
    y += 54;
  }
  y += 40;
  for (const text of BODY.slice(2)) {
    write(text, "29px Georgia, serif", 45);
    y += 28;
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** A sheet with a slight natural bend. */
function bentSheet(width: number, height: number, bend: number) {
  const geometry = new THREE.PlaneGeometry(width, height, 10, 10);
  const p = geometry.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / width;
    const y = p.getY(i) / height;
    p.setZ(i, bend * (Math.sin(x * 2.6 + 0.6) * 0.6 + x * y * 1.6));
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function startPaperScene(canvas: HTMLCanvasElement) {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(NIGHT);
  scene.fog = new THREE.Fog(NIGHT, 7, 38);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 80);
  camera.position.z = 8;

  scene.add(new THREE.HemisphereLight(0x8a6fd0, 0x2a1640, 0.9));
  const lamp = new THREE.PointLight(LAMP, 20, 0, 1.3);
  scene.add(lamp);

  const pageTexture = drawPage();

  // The storm
  const count = window.innerWidth < 768 ? 130 : 280;
  const stormGeometry = bentSheet(1, 1.414, 0.22);
  const stormMaterial = new THREE.MeshStandardMaterial({
    map: pageTexture,
    side: THREE.DoubleSide,
    roughness: 1,
  });
  const storm = new THREE.InstancedMesh(stormGeometry, stormMaterial, count);
  storm.frustumCulled = false;
  scene.add(storm);
  const DEPTH = 42;
  const sheets = Array.from({ length: count }, () => ({
    angle: Math.random() * Math.PI * 2,
    // Nothing near the middle, so the words stay readable.
    radius: 3.9 + Math.random() ** 1.4 * 7,
    z: Math.random() * DEPTH,
    drift: 0.02 + Math.random() * 0.04,
    turn: new THREE.Vector3().randomDirection(),
    spin: 0.1 + Math.random() * 0.35,
    start: Math.random() * 10,
    size: 0.7 + Math.random() * 0.6,
  }));

  const pointer = { x: 0.35, y: 0.3 };
  const onPointer = (event: PointerEvent) => {
    pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
    pointer.y = 1 - (event.clientY / window.innerHeight) * 2;
  };
  window.addEventListener("pointermove", onPointer);

  const resize = () => {
    const { innerWidth: w, innerHeight: h } = window;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();
  window.addEventListener("resize", resize);

  const dummy = new THREE.Object3D();
  const clock = { time: 0, last: performance.now() };

  function draw(now: number) {
    const step = Math.min(0.05, (now - clock.last) / 1000);
    clock.last = now;
    if (!still) clock.time += step;
    const time = clock.time;
    for (let i = 0; i < count; i++) {
      const s = sheets[i]!;
      const z = 6 - ((((s.z + DEPTH - time * 0.5) % DEPTH) + DEPTH) % DEPTH);
      const angle = s.angle + time * s.drift;
      dummy.position.set(
        Math.cos(angle) * s.radius,
        Math.sin(angle) * s.radius * 0.8,
        z,
      );
      dummy.quaternion.setFromAxisAngle(s.turn, s.start + time * s.spin);
      // Shrinks away at both ends, so sheets never pop in or out.
      const edge = smooth(z, -36, -30) * (1 - smooth(z, 2, 3.8));
      dummy.scale.setScalar(Math.max(0.0001, s.size * edge));
      dummy.updateMatrix();
      storm.setMatrixAt(i, dummy.matrix);
    }
    storm.instanceMatrix.needsUpdate = true;

    lamp.position.set(
      pointer.x * 5 + Math.sin(time * 0.4) * 0.6,
      pointer.y * 3 + Math.cos(time * 0.33) * 0.4,
      3.4,
    );
    camera.position.x += (pointer.x * 0.3 - camera.position.x) * 0.04;
    camera.position.y += (pointer.y * 0.2 - camera.position.y) * 0.04;
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
  }
  renderer.setAnimationLoop(draw);

  return () => {
    renderer.setAnimationLoop(null);
    window.removeEventListener("pointermove", onPointer);
    window.removeEventListener("resize", resize);
    for (const item of [
      storm,
      stormGeometry,
      stormMaterial,
      pageTexture,
      renderer,
    ]) {
      item.dispose();
    }
  };
}
