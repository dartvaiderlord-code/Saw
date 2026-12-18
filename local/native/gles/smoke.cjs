// Run from an unpacked native build, using its node.exe.
const assert = require('node:assert/strict')
const path = require('node:path')
const win = require(path.resolve('window.node'))
const native = require(path.resolve('gles.node'))

const width = 720, height = 480
const hwnd = win.open('BREAKWATER · Direct3D 11', width, height)
const gl = native.createWebGLRenderingContext({ hwnd, width, height, majorVersion: 3, minorVersion: 0 })
console.log(gl.getParameter(gl.VERSION), gl.getParameter(gl.RENDERER))
assert.match(gl.getParameter(gl.RENDERER), /Direct3D11/)

function shader(type, source) {
  const shader = gl.createShader(type)
  gl.shaderSource(shader, '#version 300 es\n' + source)
  gl.compileShader(shader)
  assert.ok(gl.getShaderParameter(shader, gl.COMPILE_STATUS), gl.getShaderInfoLog(shader))
  return shader
}

// An oversized triangle fills the entire viewport. Check all four corners,
// including after a real HWND transition to borderless fullscreen and back.
const program = gl.createProgram()
gl.attachShader(program, shader(gl.VERTEX_SHADER, `
  const vec2 v[] = vec2[3](vec2(-1.,-1.), vec2(3.,-1.), vec2(-1.,3.));
  void main() { gl_Position = vec4(v[gl_VertexID], 0., 1.); }
`))
gl.attachShader(program, shader(gl.FRAGMENT_SHADER, `
  precision highp float;
  out vec4 color;
  void main() { color = vec4(1., 0., 0., 1.); }
`))
gl.linkProgram(program)
assert.ok(gl.getProgramParameter(program, gl.LINK_STATUS), gl.getProgramInfoLog(program))
gl.useProgram(program)
for (let mode = 0; mode < 3; mode++) {
  if (mode) assert.equal(win.fullscreen(), mode === 1)
  const { width: w, height: h } = win.poll()
  if (mode !== 1) assert.deepEqual([w, h], [width, height])
  for (let frame = 0; frame < 3; frame++) {
    gl.viewport(0, 0, w, h)
    gl.clearColor(0, 0, 1, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    if (frame === 2) {
      assert.deepEqual([gl.drawingBufferWidth, gl.drawingBufferHeight], [w, h])
      const pixel = new Uint8Array(4)
      for (const x of [0, w - 1]) for (const y of [0, h - 1]) {
        gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
        assert.deepEqual([...pixel], [255, 0, 0, 255])
      }
    }
    assert.equal(gl.getError(), gl.NO_ERROR)
    gl.swap()
  }
  console.log('OK', w, h)
}
win.close()
