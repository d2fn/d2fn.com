import * as T from 'three'

const gray = '#e5e5e5', red = '#ef260f', blue = '#1834ed'

function flatScene(canvas, gl) {
  const renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true })
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(0, 1, 1, 0, 0, 10)
  camera.position.z = 1
  const material = new T.MeshBasicMaterial({ depthTest: false })
  const strips = new T.InstancedMesh(new T.PlaneGeometry(), material, 34)
  const triangle = new T.BufferGeometry()
  triangle.setAttribute('position', new T.Float32BufferAttribute([-.5,0,0, .5,0,0, 0,1,0], 3))
  const pointers = new T.InstancedMesh(triangle, new T.MeshBasicMaterial({ color: 0 }), 2)
  strips.frustumCulled = pointers.frustumCulled = false
  scene.add(strips, pointers)
  const matrix = new T.Matrix4()
  const color = new T.Color()
  return {
    resize(w, h, ratio) {
      renderer.setPixelRatio(ratio)
      renderer.setSize(w, h, false)
      camera.right = w
      camera.top = h
      camera.updateProjectionMatrix()
    },
    begin() { strips.count = pointers.count = 0 },
    rect(x, y, w, h, fill) {
      strips.setColorAt(strips.count, color.set(fill))
      strips.setMatrixAt(strips.count++, matrix.makeScale(w,h,1).setPosition(x+w/2,y+h/2,0))
    },
    pointer(x, w) {
      pointers.setMatrixAt(pointers.count++, matrix.makeScale(w,w/2,1).setPosition(x,1,0))
    },
    finish() {
      strips.instanceMatrix.needsUpdate = strips.instanceColor.needsUpdate = true
      pointers.instanceMatrix.needsUpdate = true
      renderer.render(scene, camera)
    }
  }
}

function fallback(canvas) {
  const ctx = canvas.getContext('2d')
  return {
    resize(w, h, ratio) {
      canvas.width = w * ratio
      canvas.height = h * ratio
      ctx.setTransform(ratio, 0, 0, -ratio, 0, canvas.height)
    },
    begin() { ctx.clearRect(0, 0, canvas.width, canvas.height) },
    rect(x, y, w, h, fill) {
      ctx.fillStyle = fill
      ctx.fillRect(x, y, w, h)
    },
    pointer(x, w) {
      ctx.fillStyle = '#000'
      ctx.beginPath()
      ctx.moveTo(x-w/2, 1)
      ctx.lineTo(x+w/2, 1)
      ctx.lineTo(x, 1+w/2)
      ctx.fill()
    },
    finish() {}
  }
}

export function barChart(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true })
  const chart = gl ? flatScene(canvas, gl) : fallback(canvas)
  let width, height, dpr
  return ({ values, i, j, swap, bounds }, progress) => {
    if (width !== canvas.clientWidth || height !== canvas.clientHeight || dpr !== devicePixelRatio) {
      width = canvas.clientWidth
      height = canvas.clientHeight
      dpr = devicePixelRatio
      chart.resize(width, height, dpr)
    }
    chart.begin()
    const pitch = width / values.length
    const baseline = 10
    const edge = k => Math.round(k * pitch * dpr) / dpr
    const t = progress * progress * (3 - 2 * progress)
    values.forEach((value, k) => {
      const from = swap && k === i ? j : swap && k === j ? i : k
      const x = edge(from + (k-from)*t)
      chart.rect(x, baseline, edge(k+1)-edge(k), (height-baseline-2)*value/values.length, gray)
    })
    // Align the markers with the two slots in the original Processing score.
    values.forEach((_, k) => {
      const active = k === i || k === j
      const accent = active && !swap ? red : bounds?.includes(k) ? blue : null
      if (accent) chart.rect(edge(k), baseline, edge(k+1)-edge(k), 3, accent)
      if (active) chart.pointer((k+.5)*pitch, Math.min(10,pitch*.7))
    })
    chart.finish()
  }
}
