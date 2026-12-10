// The 3D scene behind the sign-up page. It follows the scroll position:
//   0  you are lost in a storm of paper
//   1  you ask a question, and the storm opens up
//   2  the paper falls away, and one page is left with its answer glowing
//   3  the page moves aside for the sign-up form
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

/** Draws a page. With `glow`, draws only the answer's light on black. */
function drawPage(glow: boolean) {
  const canvas = document.createElement("canvas");
  canvas.width = 1100;
  canvas.height = 1556;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = glow ? "#000" : "#f2e8d8";
  ctx.fillRect(0, 0, 1100, 1556);

  const left = 110;
  const width = 880;
  let y = 130;
  const write = (text: string, font: string, leading: number) => {
    ctx.font = font;
    for (const line of wrap(ctx, text, width)) {
      if (!glow) ctx.fillText(line, left, y);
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
  if (glow) {
    ctx.fillStyle = "#ff9a2e";
    ctx.fillRect(left - 18, y - 12, width + 36, ANSWER.length * 54 + 14);
  }
  ctx.fillStyle = glow ? "#000" : PAPER_INK;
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

/** A soft round light. */
function drawHalo() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const fill = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  fill.addColorStop(0, "rgba(255,176,90,0.55)");
  fill.addColorStop(0.4, "rgba(255,150,80,0.16)");
  fill.addColorStop(1, "rgba(255,140,80,0)");
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(canvas);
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

/** Where the scroll is, in scenes: 0 at the first, 1 at the second… */
function scrollScene(sections: HTMLElement[]) {
  const middle = window.innerHeight / 2;
  const centres = sections.map((section) => {
    const box = section.getBoundingClientRect();
    // A section taller than the screen counts from its first screenful.
    return box.top + Math.min(box.height, window.innerHeight) / 2;
  });
  for (let i = centres.length - 1; i >= 0; i--) {
    if (centres[i]! <= middle + 1) {
      const next = centres[i + 1];
      if (next === undefined) return i;
      return i + clamp((middle - centres[i]!) / (next - centres[i]!));
    }
  }
  return 0;
}

export function startPaperScene(
  canvas: HTMLCanvasElement,
  sections: HTMLElement[],
) {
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

  const pageTexture = drawPage(false);
  const glowTexture = drawPage(true);
  const haloTexture = drawHalo();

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
    fallDelay: Math.random() * 0.35,
    size: 0.7 + Math.random() * 0.6,
  }));

  // The one page that matters
  const pageGeometry = bentSheet(3.2, 4.526, 0.12);
  const pageMaterial = new THREE.MeshStandardMaterial({
    map: pageTexture,
    emissiveMap: glowTexture,
    emissive: 0xffffff,
    emissiveIntensity: 0,
    side: THREE.DoubleSide,
    roughness: 1,
    fog: false,
  });
  const page = new THREE.Mesh(pageGeometry, pageMaterial);
  scene.add(page);
  const haloMaterial = new THREE.SpriteMaterial({
    map: haloTexture,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const halo = new THREE.Sprite(haloMaterial);
  halo.scale.set(9, 7, 1);
  // Behind the page, so it never washes out the words.
  halo.position.set(0, -0.1, -0.8);
  page.add(halo);

  const pointer = { x: 0.35, y: 0.3 };
  const onPointer = (event: PointerEvent) => {
    pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
    pointer.y = 1 - (event.clientY / window.innerHeight) * 2;
  };
  window.addEventListener("pointermove", onPointer);

  let wide = true;
  const resize = () => {
    const { innerWidth: w, innerHeight: h } = window;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    wide = w >= 1024 && w / h > 1.1;
  };
  resize();
  window.addEventListener("resize", resize);

  const dummy = new THREE.Object3D();
  const clock = { time: 0, last: performance.now() };
  let at = scrollScene(sections);

  function draw(now: number) {
    const step = Math.min(0.05, (now - clock.last) / 1000);
    clock.last = now;
    if (!still) clock.time += step;
    const time = clock.time;
    const target = scrollScene(sections);
    at = still ? target : at + (target - at) * (1 - Math.exp(-step * 6));

    const open = smooth(at, 0.2, 1);
    for (let i = 0; i < count; i++) {
      const s = sheets[i]!;
      const z =
        6 - ((((s.z + DEPTH - time * 0.5 - at * 5) % DEPTH) + DEPTH) % DEPTH);
      const angle = s.angle + time * s.drift + at * 0.5;
      const radius = s.radius * (1 + open * 0.3);
      const fall = smooth(at, 1.1 + s.fallDelay, 1.65 + s.fallDelay);
      dummy.position.set(
        Math.cos(angle) * radius,
        Math.sin(angle) * radius * 0.8 - fall * (7 + (8 - z) * 0.5),
        z,
      );
      dummy.quaternion.setFromAxisAngle(
        s.turn,
        s.start + time * s.spin + fall * 3,
      );
      // Shrinks away at both ends, so sheets never pop in or out.
      const edge = smooth(z, -36, -30) * (1 - smooth(z, 2, 3.8));
      dummy.scale.setScalar(Math.max(0.0001, s.size * edge));
      dummy.updateMatrix();
      storm.setMatrixAt(i, dummy.matrix);
    }
    storm.instanceMatrix.needsUpdate = true;
    storm.visible = at < 2.05;

    const arrive = smooth(at, 1.15, 1.9);
    const aside = smooth(at, 2.1, 2.9);
    page.visible = arrive > 0;
    const sway = still ? 0 : Math.sin(time * 0.5) * 0.02;
    if (wide) {
      page.position.set(2.1 - aside * 4.3, -7 * (1 - arrive) + sway * 3, 0.4);
      page.rotation.set(
        -0.9 * (1 - arrive) + pointer.y * 0.04,
        -0.3 + aside * 0.62 + pointer.x * 0.08,
        0.05 - aside * 0.09 + sway,
      );
      page.scale.setScalar(0.98);
    } else {
      // On a phone the page rises out of the way of the form.
      page.position.set(0, 1.15 - 7 * (1 - arrive) + aside * 6, 0);
      page.rotation.set(-0.9 * (1 - arrive), -0.12, sway);
      page.scale.setScalar(Math.min(0.7, camera.aspect * 1.15));
    }
    const found = smooth(at, 1.65, 2);
    pageMaterial.emissiveIntensity = found * 0.45;
    haloMaterial.opacity = found * 0.7;

    lamp.position.set(
      pointer.x * 5 + Math.sin(time * 0.4) * 0.6,
      pointer.y * 3 + Math.cos(time * 0.33) * 0.4,
      3.4,
    );
    lamp.intensity = 20 - smooth(at, 1.2, 2) * 6;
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
      pageGeometry,
      pageMaterial,
      haloMaterial,
      pageTexture,
      glowTexture,
      haloTexture,
      renderer,
    ]) {
      item.dispose();
    }
  };
}
