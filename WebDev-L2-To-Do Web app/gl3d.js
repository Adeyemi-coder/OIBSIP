/* =====================================================================
   GL3D: a tiny WebGL2 renderer (no libraries)
   Lit surfaces, a sun with soft shadows, procedural floors, canvas textures.
   Used by playground.js. You normally never edit this file.
   ===================================================================== */
(() => {
  "use strict";

  /* ---------- mat4 (column-major) ---------- */
  const M = {
    ident() { const o = new Float32Array(16); o[0] = o[5] = o[10] = o[15] = 1; return o; },
    mul(a, b) {
      const o = new Float32Array(16);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
      return o;
    },
    translate(x, y, z) { const o = M.ident(); o[12] = x; o[13] = y; o[14] = z; return o; },
    scale(x, y, z) { const o = M.ident(); o[0] = x; o[5] = y; o[10] = z; return o; },
    rotX(a) { const o = M.ident(), c = Math.cos(a), s = Math.sin(a); o[5] = c; o[6] = s; o[9] = -s; o[10] = c; return o; },
    rotY(a) { const o = M.ident(), c = Math.cos(a), s = Math.sin(a); o[0] = c; o[2] = -s; o[8] = s; o[10] = c; return o; },
    rotZ(a) { const o = M.ident(), c = Math.cos(a), s = Math.sin(a); o[0] = c; o[1] = s; o[4] = -s; o[5] = c; return o; },
    persp(fovy, asp, n, f) {
      const o = new Float32Array(16), t = 1 / Math.tan(fovy / 2);
      o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = (2 * f * n) / (n - f); return o;
    },
    ortho(l, r, b, t, n, f) {
      const o = M.ident();
      o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = -2 / (f - n);
      o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -(f + n) / (f - n); return o;
    },
    lookAt(e, c, up) {
      let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2]; let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
      let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx; l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      const o = M.ident();
      o[0] = xx; o[4] = xy; o[8] = xz; o[1] = yx; o[5] = yy; o[9] = yz; o[2] = zx; o[6] = zy; o[10] = zz;
      o[12] = -(xx * e[0] + xy * e[1] + xz * e[2]); o[13] = -(yx * e[0] + yy * e[1] + yz * e[2]); o[14] = -(zx * e[0] + zy * e[1] + zz * e[2]);
      return o;
    },
    invert(m) {
      const inv = new Float32Array(16);
      inv[0] = m[5] * m[10] * m[15] - m[5] * m[11] * m[14] - m[9] * m[6] * m[15] + m[9] * m[7] * m[14] + m[13] * m[6] * m[11] - m[13] * m[7] * m[10];
      inv[4] = -m[4] * m[10] * m[15] + m[4] * m[11] * m[14] + m[8] * m[6] * m[15] - m[8] * m[7] * m[14] - m[12] * m[6] * m[11] + m[12] * m[7] * m[10];
      inv[8] = m[4] * m[9] * m[15] - m[4] * m[11] * m[13] - m[8] * m[5] * m[15] + m[8] * m[7] * m[13] + m[12] * m[5] * m[11] - m[12] * m[7] * m[9];
      inv[12] = -m[4] * m[9] * m[14] + m[4] * m[10] * m[13] + m[8] * m[5] * m[14] - m[8] * m[6] * m[13] - m[12] * m[5] * m[10] + m[12] * m[6] * m[9];
      inv[1] = -m[1] * m[10] * m[15] + m[1] * m[11] * m[14] + m[9] * m[2] * m[15] - m[9] * m[3] * m[14] - m[13] * m[2] * m[11] + m[13] * m[3] * m[10];
      inv[5] = m[0] * m[10] * m[15] - m[0] * m[11] * m[14] - m[8] * m[2] * m[15] + m[8] * m[3] * m[14] + m[12] * m[2] * m[11] - m[12] * m[3] * m[10];
      inv[9] = -m[0] * m[9] * m[15] + m[0] * m[11] * m[13] + m[8] * m[1] * m[15] - m[8] * m[3] * m[13] - m[12] * m[1] * m[11] + m[12] * m[3] * m[9];
      inv[13] = m[0] * m[9] * m[14] - m[0] * m[10] * m[13] - m[8] * m[1] * m[14] + m[8] * m[2] * m[13] + m[12] * m[1] * m[10] - m[12] * m[2] * m[9];
      inv[2] = m[1] * m[6] * m[15] - m[1] * m[7] * m[14] - m[5] * m[2] * m[15] + m[5] * m[3] * m[14] + m[13] * m[2] * m[7] - m[13] * m[3] * m[6];
      inv[6] = -m[0] * m[6] * m[15] + m[0] * m[7] * m[14] + m[4] * m[2] * m[15] - m[4] * m[3] * m[14] - m[12] * m[2] * m[7] + m[12] * m[3] * m[6];
      inv[10] = m[0] * m[5] * m[15] - m[0] * m[7] * m[13] - m[4] * m[1] * m[15] + m[4] * m[3] * m[13] + m[12] * m[1] * m[7] - m[12] * m[3] * m[5];
      inv[14] = -m[0] * m[5] * m[14] + m[0] * m[6] * m[13] + m[4] * m[1] * m[14] - m[4] * m[2] * m[13] - m[12] * m[1] * m[6] + m[12] * m[2] * m[5];
      inv[3] = -m[1] * m[6] * m[11] + m[1] * m[7] * m[10] + m[5] * m[2] * m[11] - m[5] * m[3] * m[10] - m[9] * m[2] * m[7] + m[9] * m[3] * m[6];
      inv[7] = m[0] * m[6] * m[11] - m[0] * m[7] * m[10] - m[4] * m[2] * m[11] + m[4] * m[3] * m[10] + m[8] * m[2] * m[7] - m[8] * m[3] * m[6];
      inv[11] = -m[0] * m[5] * m[11] + m[0] * m[7] * m[9] + m[4] * m[1] * m[11] - m[4] * m[3] * m[9] - m[8] * m[1] * m[7] + m[8] * m[3] * m[5];
      inv[15] = m[0] * m[5] * m[10] - m[0] * m[6] * m[9] - m[4] * m[1] * m[10] + m[4] * m[2] * m[9] + m[8] * m[1] * m[6] - m[8] * m[2] * m[5];
      let det = m[0] * inv[0] + m[1] * inv[4] + m[2] * inv[8] + m[3] * inv[12];
      if (!det) return M.ident();
      det = 1 / det; for (let i = 0; i < 16; i++) inv[i] *= det; return inv;
    },
    /** transform a point (w=1) and return [x,y,z,w] */
    point(m, x, y, z) { return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14], m[3] * x + m[7] * y + m[11] * z + m[15]]; },
  };

  /** "#rrggbb" -> linear [r,g,b] */
  const colorCache = new Map();
  function rgb(hex) {
    if (Array.isArray(hex)) return hex;
    let v = colorCache.get(hex);
    if (!v) {
      const n = parseInt(String(hex).replace("#", ""), 16) || 0;
      v = [Math.pow(((n >> 16) & 255) / 255, 2.2), Math.pow(((n >> 8) & 255) / 255, 2.2), Math.pow((n & 255) / 255, 2.2)];
      colorCache.set(hex, v);
    }
    return v;
  }

  /* ---------- shaders ---------- */
  const VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec2 aUv;
uniform mat4 uModel, uVP, uLVP;
out vec3 vW; out vec3 vN; out vec2 vUv; out vec4 vL;
void main(){
  vec4 w = uModel * vec4(aPos,1.0);
  vW = w.xyz; vN = mat3(transpose(inverse(uModel))) * aNor; vUv = aUv;
  vL = uLVP * vec4(w.xyz + normalize(vN) * 0.05, 1.0); gl_Position = uVP * w;
}`;
  const FS = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 vW; in vec3 vN; in vec2 vUv; in vec4 vL;
uniform vec3 uColor, uSunDir, uSunCol, uSky, uGround, uCam, uFog;
uniform float uSpec, uEmis, uFogD, uShadowOn;
uniform int uPat, uUseTex;
uniform sampler2D uTex; uniform sampler2DShadow uShadow;
out vec4 o;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float shadow(){
  if (uShadowOn < 0.5) return 1.0;
  vec3 p = vL.xyz / vL.w * 0.5 + 0.5;
  if (p.x<0.0||p.x>1.0||p.y<0.0||p.y>1.0||p.z>1.0) return 1.0;
  float s = 0.0; float tx = 1.0/2048.0;
  for (int x=-1;x<=1;x++) for (int y=-1;y<=1;y++) s += texture(uShadow, vec3(p.xy + vec2(x,y)*tx*1.5, p.z - 0.0006));
  return s/9.0;
}
void main(){
  vec3 n = normalize(vN);
  vec3 base = uColor;
  if (uPat == 1) {            // carpet tiles
    vec2 g = vW.xz; vec2 id = floor(g); vec2 f = fract(g);
    float seam = smoothstep(0.0,0.02,f.x) * smoothstep(0.0,0.02,f.y);
    float t = 0.93 + 0.1*hash(id) + 0.05*noise(g*40.0);
    base *= t * mix(0.78, 1.0, seam);
  } else if (uPat == 2) {     // wood planks
    vec2 g = vec2(vW.x*3.0, vW.z*0.7); float row = floor(g.y*2.2); float off = hash(vec2(row,3.0));
    float plank = floor(vW.x*0.6 + off*5.0);
    float line = smoothstep(0.0,0.03,fract(g.y*2.2)) * smoothstep(0.0,0.015,fract(vW.x*0.6+off*5.0));
    float grain = 0.9 + 0.12*noise(vec2(vW.x*8.0, vW.z*60.0)+row*9.0) + 0.08*hash(vec2(plank,row));
    base *= grain * mix(0.7,1.0,line);
  } else if (uPat == 3) {     // fine fabric / matte noise
    base *= 0.975 + 0.05*noise(vW.xz*30.0 + vW.y*20.0);
  }
  if (uUseTex == 1) { vec4 t = texture(uTex, vUv); base = t.rgb; }
  float diff = max(dot(n, uSunDir), 0.0);
  float sh = shadow();
  vec3 hemi = mix(uGround, uSky, n.y*0.5+0.5);
  float ao = mix(0.72, 1.0, smoothstep(0.0, 0.5, vW.y));
  vec3 lit = base * (hemi*ao + uSunCol*diff*sh);
  vec3 V = normalize(uCam - vW); vec3 H = normalize(uSunDir + V);
  lit += uSunCol * uSpec * pow(max(dot(n,H),0.0), 48.0) * sh * 0.6;
  lit += base * uEmis * 1.6;
  float d = length(uCam - vW); float fog = 1.0 - exp(-d*uFogD);
  lit = mix(lit, uFog, clamp(fog,0.0,0.6));
  lit = vec3(1.0) - exp(-lit*1.25);
  o = vec4(pow(lit, vec3(1.0/2.2)), 1.0);
}`;
  const DEPTH_VS = `#version 300 es
layout(location=0) in vec3 aPos; uniform mat4 uModel, uLVP; void main(){ gl_Position = uLVP * uModel * vec4(aPos,1.0); }`;
  const DEPTH_FS = `#version 300 es
precision mediump float; out vec4 o; void main(){ o = vec4(1.0); }`;

  /* ---------- geometry ---------- */
  function boxGeo() {
    const p = [], n = [], u = [], idx = [];
    const faces = [
      [[0, 0, 1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], [[0, 0, -1], [1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]],
      [[1, 0, 0], [1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]], [[-1, 0, 0], [-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]],
      [[0, 1, 0], [-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]], [[0, -1, 0], [-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]],
    ];
    const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
    faces.forEach((f, fi) => {
      for (let i = 1; i <= 4; i++) { p.push(f[i][0] / 2, f[i][1] / 2, f[i][2] / 2); n.push(...f[0]); u.push(...uv[i - 1]); }
      const b = fi * 4; idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    });
    return { p, n, u, idx };
  }
  function sphereGeo(lat = 14, lon = 22) {
    const p = [], n = [], u = [], idx = [];
    for (let i = 0; i <= lat; i++) {
      const th = (i / lat) * Math.PI;
      for (let j = 0; j <= lon; j++) {
        const ph = (j / lon) * Math.PI * 2;
        const x = Math.sin(th) * Math.cos(ph), y = Math.cos(th), z = Math.sin(th) * Math.sin(ph);
        p.push(x / 2, y / 2, z / 2); n.push(x, y, z); u.push(j / lon, i / lat);
      }
    }
    for (let i = 0; i < lat; i++) for (let j = 0; j < lon; j++) { const a = i * (lon + 1) + j, b = a + lon + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    return { p, n, u, idx };
  }
  function cylGeo(seg = 24) {
    const p = [], n = [], u = [], idx = [];
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a);
      p.push(x / 2, -0.5, z / 2, x / 2, 0.5, z / 2); n.push(x, 0, z, x, 0, z); u.push(j / seg, 0, j / seg, 1);
    }
    for (let j = 0; j < seg; j++) { const a = j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    for (const [y, ny] of [[0.5, 1], [-0.5, -1]]) {
      const c = p.length / 3; p.push(0, y, 0); n.push(0, ny, 0); u.push(0.5, 0.5);
      for (let j = 0; j <= seg; j++) { const a = (j / seg) * Math.PI * 2; p.push(Math.cos(a) / 2, y, Math.sin(a) / 2); n.push(0, ny, 0); u.push(0.5, 0.5); }
      for (let j = 0; j < seg; j++) ny > 0 ? idx.push(c, c + j + 2, c + j + 1) : idx.push(c, c + j + 1, c + j + 2);
    }
    return { p, n, u, idx };
  }
  function quadGeo() {   // unit quad in the XY plane facing +Z (uv 0..1, v up)
    return { p: [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], n: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], u: [0, 0, 1, 0, 1, 1, 0, 1], idx: [0, 1, 2, 0, 2, 3] };
  }

  /* ---------- renderer ---------- */
  function create(canvas) {
    const gl = canvas.getContext("webgl2", { antialias: true, alpha: false });
    if (!gl) return null;
    const compile = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const program = (vs, fs) => {
      const p = gl.createProgram(); gl.attachShader(p, compile(gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name; u[nm] = gl.getUniformLocation(p, nm); }
      return { p, u };
    };
    const main = program(VS, FS), depth = program(DEPTH_VS, DEPTH_FS);

    const meshes = {};
    const mkMesh = (g) => {
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      const data = new Float32Array(g.p.length / 3 * 8);
      for (let i = 0; i < g.p.length / 3; i++) { data.set(g.p.slice(i * 3, i * 3 + 3), i * 8); data.set(g.n.slice(i * 3, i * 3 + 3), i * 8 + 3); data.set(g.u.slice(i * 2, i * 2 + 2), i * 8 + 6); }
      const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
      const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(g.idx), gl.STATIC_DRAW);
      return { vao, count: g.idx.length };
    };
    meshes.box = mkMesh(boxGeo()); meshes.sph = mkMesh(sphereGeo()); meshes.cyl = mkMesh(cylGeo()); meshes.quad = mkMesh(quadGeo());

    /* shadow map */
    const SM = 2048;
    const shTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, shTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SM, SM, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shTex, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    const blank = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, blank);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));

    const api = {
      gl, meshes, vp: M.ident(), invVP: M.ident(), eye: [0, 0, 0], width: 1, height: 1,
      resize(w, h) { canvas.width = w; canvas.height = h; api.width = w; api.height = h; },
      makeTexture(source) {
        const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return t;
      },
      updateTexture(t, source) {
        gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      },
      /** scene = {draws, eye, target, fov, sun:{dir,col}, sky, ground, bg, fog, shadows, bounds:{cx,cz,r}} */
      render(sc) {
        const aspect = api.width / api.height;
        const proj = M.persp(sc.fov || 0.7, aspect, 0.1, 120);
        const view = M.lookAt(sc.eye, sc.target, [0, 1, 0]);
        api.vp = M.mul(proj, view); api.invVP = M.invert(api.vp); api.eye = sc.eye;
        const b = sc.bounds, sd = sc.sun.dir;
        const lview = M.lookAt([b.cx + sd[0] * 40, sd[1] * 40, b.cz + sd[2] * 40], [b.cx, 0, b.cz], Math.abs(sd[1]) > 0.97 ? [0, 0, 1] : [0, 1, 0]);
        const lvp = M.mul(M.ortho(-b.r, b.r, -b.r, b.r, 1, 90), lview);
        const draws = sc.draws;

        if (sc.shadows) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, SM, SM);
          gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.disable(gl.CULL_FACE); gl.colorMask(false, false, false, false);
          gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2, 4);
          gl.useProgram(depth.p); gl.uniformMatrix4fv(depth.u.uLVP, false, lvp);
          for (const d of draws) {
            if (d.noShadow) continue;
            const m = meshes[d.mesh]; gl.bindVertexArray(m.vao);
            gl.uniformMatrix4fv(depth.u.uModel, false, d.m); gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
          }
          gl.disable(gl.POLYGON_OFFSET_FILL); gl.colorMask(true, true, true, true);
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        }

        gl.viewport(0, 0, api.width, api.height);
        gl.clearColor(sc.bg[0], sc.bg[1], sc.bg[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
        gl.useProgram(main.p);
        const U = main.u;
        gl.uniformMatrix4fv(U.uVP, false, api.vp); gl.uniformMatrix4fv(U.uLVP, false, lvp);
        gl.uniform3fv(U.uSunDir, sd); gl.uniform3fv(U.uSunCol, sc.sun.col); gl.uniform3fv(U.uSky, sc.sky); gl.uniform3fv(U.uGround, sc.ground);
        gl.uniform3fv(U.uCam, sc.eye); gl.uniform3fv(U.uFog, sc.fog || sc.bg); gl.uniform1f(U.uFogD, 0.012); gl.uniform1f(U.uShadowOn, sc.shadows ? 1 : 0);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, shTex); gl.uniform1i(U.uShadow, 1);
        gl.activeTexture(gl.TEXTURE0); gl.uniform1i(U.uTex, 0);
        for (const d of draws) {
          const m = meshes[d.mesh]; gl.bindVertexArray(m.vao);
          gl.uniformMatrix4fv(U.uModel, false, d.m); gl.uniform3fv(U.uColor, d.c);
          gl.uniform1f(U.uSpec, d.spec || 0); gl.uniform1f(U.uEmis, d.emis || 0); gl.uniform1i(U.uPat, d.pat || 0);
          if (d.tex) { gl.bindTexture(gl.TEXTURE_2D, d.tex); gl.uniform1i(U.uUseTex, 1); } else { gl.bindTexture(gl.TEXTURE_2D, blank); gl.uniform1i(U.uUseTex, 0); }
          if (d.twoSided) gl.disable(gl.CULL_FACE); else gl.enable(gl.CULL_FACE);
          gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
        }
      },
      /** world point -> pixel coords inside the canvas (CSS pixels scaled by css ratio) or null if behind camera */
      project(x, y, z) {
        const c = M.point(api.vp, x, y, z); if (c[3] <= 0.01) return null;
        return { x: (c[0] / c[3] * 0.5 + 0.5), y: (1 - (c[1] / c[3] * 0.5 + 0.5)), depth: c[2] / c[3] };   // 0..1 of canvas
      },
      /** normalised screen (0..1, y down) -> ray {o, d} in world space */
      ray(nx, ny) {
        const x = nx * 2 - 1, y = (1 - ny) * 2 - 1;
        const a = M.point(api.invVP, x, y, -1), b = M.point(api.invVP, x, y, 1);
        const o = [a[0] / a[3], a[1] / a[3], a[2] / a[3]], e = [b[0] / b[3], b[1] / b[3], b[2] / b[3]];
        const d = [e[0] - o[0], e[1] - o[1], e[2] - o[2]]; const l = Math.hypot(...d); return { o, d: d.map((v) => v / l) };
      },
    };
    return api;
  }

  window.GL3D = { create, M, rgb };
})();