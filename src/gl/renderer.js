// WebGL2: one program, one block of numbers, one triangle that covers the screen.
import { VERT, FRAG } from './shader.js';
import { NZ, ZV, FV, F } from '../world/layout.js';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('WebGL2 is not available');
    this.block = new Float32Array((NZ * ZV + FV) * 4);
    this.Z = this.block.subarray(0, NZ * ZV * 4);          // the zones' floats
    this.Fr = this.block.subarray(NZ * ZV * 4);            // the frame's
    this.scale = 1;                                        // the governor's: how much of the canvas is really drawn
    this.dprCap = 2;
    this._build();
    this._mask();
    this.resize();
  }

  _build() {
    const gl = this.gl;
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(s) || '', where = /ERROR: \d+:(\d+)/.exec(log);
        throw new Error(`shader: ${log}${where ? `\n> ${src.split('\n')[+where[1] - 1]}` : ''}`);
      }
      return s;
    };
    const prog = this.prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(`link: ${gl.getProgramInfoLog(prog)}`);
    gl.useProgram(prog);
    this.ubo = gl.createBuffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.ubo);
    gl.bufferData(gl.UNIFORM_BUFFER, this.block.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.ubo);
    gl.uniformBlockBinding(prog, gl.getUniformBlockIndex(prog, 'Block'), 0);
    gl.uniform1i(gl.getUniformLocation(prog, 'uMask'), 0);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);

    // a smaller target the governor can draw into, stretched to the canvas
    this.fbo = gl.createFramebuffer();
    this.fboTex = gl.createTexture();
    this.fboW = this.fboH = 0;
  }

  // Big letters, drawn on a 2D canvas and read by the shader as a mask.
  _mask() {
    const gl = this.gl;
    this.maskCanvas = document.createElement('canvas');
    this.maskCtx = this.maskCanvas.getContext('2d');
    this.maskTex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0]));
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  }

  // draw(ctx, w, h) paints white where the pattern should turn negative.
  setMask(draw) {
    const gl = this.gl, c = this.maskCanvas, w = Math.max(2, Math.round(this.canvas.width / 2)), h = Math.max(2, Math.round(this.canvas.height / 2));
    c.width = w; c.height = h;
    const x = this.maskCtx;
    x.fillStyle = '#000'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#fff'; x.strokeStyle = '#fff';
    if (draw) draw(x, w, h);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, c);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    this._maskDraw = draw;
  }

  resize() {
    const c = this.canvas, dpr = Math.min(window.devicePixelRatio || 1, this.dprCap);
    const w = Math.max(2, Math.round(c.clientWidth * dpr)), h = Math.max(2, Math.round(c.clientHeight * dpr));
    if (c.width !== w || c.height !== h) {
      c.width = w; c.height = h;
      if (this._maskDraw) this.setMask(this._maskDraw);
      return true;
    }
    return false;
  }

  draw() {
    const gl = this.gl, c = this.canvas;
    const w = Math.max(2, Math.round(c.width * this.scale)), h = Math.max(2, Math.round(c.height * this.scale));
    const small = this.scale < 0.999;
    this.Fr[F.res * 4] = w; this.Fr[F.res * 4 + 1] = h; this.Fr[F.res * 4 + 2] = w / h;
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.ubo);
    gl.bufferSubData(gl.UNIFORM_BUFFER, 0, this.block);
    gl.useProgram(this.prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
    if (small) {
      if (this.fboW !== w || this.fboH !== h) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.fboTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.fboTex, 0);
        gl.activeTexture(gl.TEXTURE0);
        this.fboW = w; this.fboH = h;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    } else gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (small) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, c.width, c.height, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
  }
}

// Keeps the frame rate by drawing fewer pixels when it has to, and going back when it can.
export class Governor {
  constructor(R) { this.R = R; this.ema = 16.7; this.slow = 0; this.calm = 0; this.tiers = [1, 0.85, 0.7, 0.58, 0.5]; this.tier = 0; }
  frame(ms) {
    if (ms > 250) return;                    // a tab that was away
    this.ema += (ms - this.ema) * 0.08;
    if (this.ema > 21) { this.slow++; this.calm = 0; } else if (this.ema < 17.5) { this.calm++; this.slow = Math.max(0, this.slow - 1); }
    if (this.slow > 45 && this.tier < this.tiers.length - 1) { this.tier++; this.slow = 0; this.ema = 16.7; }
    if (this.calm > 900 && this.tier > 0) { this.tier--; this.calm = 0; }
    this.R.scale = this.tiers[this.tier];
  }
}

// sRGB hex -> linear rgb, as the shader mixes in linear light.
export function lin(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => Math.pow(v / 255, 2.2));
}
