import * as T from 'three'

// The timeline uses flat, unlit segments in pixel coordinates. Batch every
// visible run of observations into one draw call, keeping gaps in the data.
export function chart(canvas, capacity) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true })
  if (!gl) {
    const ctx = canvas.getContext('2d')
    return {
      resize(w,h,dpr) {
        canvas.width = w*dpr
        canvas.height = h*dpr
        ctx.scale(dpr,dpr)
      },
      begin() { ctx.clearRect(0,0,canvas.width,canvas.height) },
      draw(x,y,w,h,color) {
        ctx.fillStyle = color
        ctx.fillRect(x,y,w,h)
      },
      end() {}
    }
  }

  const renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true })
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(0,1,1,0,0,2)
  camera.position.z = 1
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(), new T.MeshBasicMaterial(), capacity)
  mesh.frustumCulled = false
  scene.add(mesh)
  const matrix = new T.Matrix4()
  const color = new T.Color()
  return {
    resize(w,h,dpr) {
      renderer.setPixelRatio(dpr)
      renderer.setSize(w,h,false)
      camera.right = w
      camera.top = h
      camera.updateProjectionMatrix()
    },
    begin() { mesh.count = 0 },
    draw(x,y,w,h,fill) {
      mesh.setColorAt(mesh.count, color.set(fill))
      mesh.setMatrixAt(mesh.count++, matrix.makeScale(w,h,1).setPosition(x+w/2,camera.top-y-h/2,0))
    },
    end() {
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      renderer.render(scene,camera)
    }
  }
}
