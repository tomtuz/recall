// The graphics chip behind one canvas: takes a scene's light, draws it at a moment. Runs in light.worker.js,
// or in the page where a browser cannot hand a canvas to a worker.
const TRIANGLE = `#version 300 es
void main(){gl_Position=vec4(vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.,0,1);}`;
const HEAD = `#version 300 es
precision highp float;uniform vec2 size;uniform float time,value;out vec4 colour;
`;

export function chip(canvas) {
  const gl = canvas.getContext("webgl2", { antialias: false, powerPreference: "low-power" });
  if (!gl) return null;
  const known = new Map(); // a card seen again is not translated again
  let now = null;
  const make = (light) => {
    const program = gl.createProgram();
    for (const [kind, source] of [
      [gl.VERTEX_SHADER, TRIANGLE],
      [gl.FRAGMENT_SHADER, HEAD + light],
    ]) {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    const [size, time, value] = ["size", "time", "value"].map((name) => gl.getUniformLocation(program, name));
    return { program, size, time, value };
  };
  return {
    take(light) {
      if (!known.has(light)) known.set(light, make(light));
      now = known.get(light);
      gl.useProgram(now.program);
    },
    draw(width, height, time, value) {
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      gl.uniform2f(now.size, width, height);
      gl.uniform1f(now.time, time);
      gl.uniform1f(now.value, value);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    /** nothing on the canvas: it must not come to the next card with this one's picture */
    wipe() {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },
    end: () => gl.getExtension("WEBGL_lose_context")?.loseContext(),
  };
}
