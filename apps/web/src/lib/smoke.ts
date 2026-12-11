/**
 * Slow, dark blue smoke drawn on a canvas with WebGL. The pointer stirs it and
 * lights it up where it passes. Returns a function that stops it. Draws one
 * still frame, without stirring, when the person prefers less motion.
 */
export function startSmoke(canvas: HTMLCanvasElement): () => void {
  const gl = canvas.getContext("webgl", {
    alpha: false,
    antialias: false,
    powerPreference: "low-power",
  });
  if (!gl) return () => {};

  const vertex = `
    attribute vec2 p;
    void main() { gl_Position = vec4(p, 0.0, 1.0); }
  `;
  // Clouds made from layers of noise, each layer bending the next.
  const fragment = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    uniform vec2 size;
    uniform float time;
    uniform vec2 pointer;
    uniform float stir;
    uniform float near;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }
    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
        u.y);
    }
    float clouds(vec2 p) {
      float total = 0.0;
      float amount = 0.5;
      for (int i = 0; i < 5; i++) {
        total += amount * noise(p);
        p = mat2(1.6, 1.2, -1.2, 1.6) * p;
        amount *= 0.5;
      }
      return total;
    }

    void main() {
      vec2 uv = gl_FragCoord.xy / size.y;

      // Near the pointer the smoke turns around it, more the faster it moves.
      vec2 away = gl_FragCoord.xy - pointer;
      float reach = size.y * 0.24;
      float close = exp(-dot(away, away) / (reach * reach)) * near;
      vec2 centre0 = pointer / size.y;
      float turn = stir * 2.2 * close;
      vec2 offset = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * (uv - centre0);
      uv = centre0 + offset * (1.0 - 0.3 * close * stir);
      float t = time * 0.035;
      vec2 q = vec2(clouds(uv * 1.6 + t), clouds(uv * 1.6 - t + 4.0));
      vec2 r = vec2(
        clouds(uv * 1.6 + 2.2 * q + vec2(1.7, 9.2) + t * 1.4),
        clouds(uv * 1.6 + 2.2 * q + vec2(8.3, 2.8) - t));
      float smoke = clouds(uv * 1.6 + 2.6 * r);

      vec3 night = vec3(0.055, 0.047, 0.094);
      vec3 teal = vec3(0.11, 0.33, 0.40);
      vec3 blue = vec3(0.07, 0.24, 0.66);
      vec3 colour = mix(night, teal, smoothstep(0.3, 0.85, smoke));
      colour = mix(colour, blue, smoothstep(0.4, 0.95, r.x) * 0.6);
      // A faint shimmer of green and red, like light on oil.
      colour += vec3(0.05, 0.10, 0.06) * smoothstep(0.72, 0.95, q.y) * 0.6;
      colour += vec3(0.10, 0.02, 0.05) * smoothstep(0.75, 0.98, r.y) * 0.4;

      // A soft light where the pointer is.
      colour += vec3(0.06, 0.20, 0.30) * close * (0.45 + 0.8 * stir);

      // Darker at the edges, so the middle feels lit.
      vec2 centre = gl_FragCoord.xy / size - 0.5;
      colour *= 1.0 - dot(centre, centre) * 0.9;
      // Fine grain, so the gradients do not band.
      colour += (hash(gl_FragCoord.xy + time) - 0.5) * 0.018;
      gl_FragColor = vec4(colour, 1.0);
    }
  `;

  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return shader;
  };
  const program = gl.createProgram()!;
  gl.attachShader(program, compile(gl.VERTEX_SHADER, vertex));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return () => {};
  gl.useProgram(program);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );
  const place = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(place);
  gl.vertexAttribPointer(place, 2, gl.FLOAT, false, 0, 0);
  const size = gl.getUniformLocation(program, "size");
  const time = gl.getUniformLocation(program, "time");
  const pointerAt = gl.getUniformLocation(program, "pointer");
  const stirAt = gl.getUniformLocation(program, "stir");
  const nearAt = gl.getUniformLocation(program, "near");

  // Where the pointer is aimed, and where the stirring has caught up to.
  const aim = { x: -1e4, y: -1e4, inside: false };
  const swirl = { x: -1e4, y: -1e4, stir: 0, near: 0 };
  const onMove = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * canvas.width;
    const y = (1 - (event.clientY - box.top) / box.height) * canvas.height;
    if (!aim.inside) Object.assign(swirl, { x, y });
    const moved = Math.hypot(x - aim.x, y - aim.y);
    if (aim.inside) swirl.stir = Math.min(1, swirl.stir + moved / 140);
    Object.assign(aim, { x, y, inside: true });
  };
  const onLeave = () => (aim.inside = false);

  // Smoke is soft, so half the pixels look the same and cost a quarter.
  const fit = () => {
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * 0.5));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * 0.5));
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(size, canvas.width, canvas.height);
  };
  const draw = (seconds: number) => {
    // The light trails the pointer, and the stirring settles when it stops.
    swirl.x += (aim.x - swirl.x) * 0.12;
    swirl.y += (aim.y - swirl.y) * 0.12;
    swirl.stir *= 0.94;
    swirl.near += ((aim.inside ? 1 : 0) - swirl.near) * 0.08;
    gl.uniform2f(pointerAt, swirl.x, swirl.y);
    gl.uniform1f(stirAt, swirl.stir);
    gl.uniform1f(nearAt, swirl.near);
    gl.uniform1f(time, seconds);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const start = performance.now() - 40_000;
  let frame = 0;
  let last = 0;
  const loop = (now: number) => {
    frame = requestAnimationFrame(loop);
    if (now - last < 33 || document.hidden) return; // about 30 a second
    last = now;
    draw((now - start) / 1000);
  };

  fit();
  const observer = new ResizeObserver(() => {
    fit();
    if (still) draw(40);
  });
  observer.observe(canvas);
  if (still) draw(40);
  else {
    frame = requestAnimationFrame(loop);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
  }

  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    window.removeEventListener("pointermove", onMove);
    document.documentElement.removeEventListener("pointerleave", onLeave);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  };
}
