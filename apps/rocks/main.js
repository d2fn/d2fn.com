import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js"
import { SimplexNoise } from "three/addons/math/SimplexNoise.js"

class FractalBrownianMotionGenerator {

	constructor(noise, startFrequency, frequencyMultiplier, amplitudeDecay) {
		this.noise = noise;
		this.startFrequency = startFrequency;
		this.frequencyMultiplier = frequencyMultiplier;
		this.amplitudeDecay = amplitudeDecay;
	}

	gen(x, y, z) {
		let sum = 0;
		let total = 0;
		let amp = 1;
		let freq = this.startFrequency;

		while (amp > 0.01) {
			sum += amp * this.noise.noise4d(
				x*freq, y*freq, z*freq, 0
			);

			total += amp;
			amp *= this.amplitudeDecay;
			freq *= this.frequencyMultiplier;
		}

		return sum / total;
	}
}

class RockSurfaceMap {

	constructor(minRadius, maxRadius, noiseRadius, generator) {
		this.minRadius = minRadius;
		this.maxRadius = maxRadius;
		this.noiseRadius = noiseRadius;
		// FractalBrownianMotionGenerator impl
		this.generator = generator;
	}

	radiusWithOffset(offsetX, offsetY, offsetZ, dx, dy, dz) {
		const r = this.noiseRadius;
		const n = this.generator.gen(offsetX + dx*r, offsetY + dy*r, offsetZ + dz*r);
    const t = T.MathUtils.clamp((n + 1) / 2, 0, 1);
    return T.MathUtils.lerp(this.minRadius, this.maxRadius, t);
	}
}

// The topology is identical for every rock. Share a single index buffer.
function createRockIndices(segments) {
	const count = (segments + 1) * segments;
	const IndexArray = count > 65535 ? Uint32Array : Uint16Array;
	const indices = new IndexArray(6 * segments * (segments - 1));
	let k = 0;
	for (let i = 0; i < segments; i++) {
		for (let j = 0; j < segments; j++) {
			const a = i * segments + j;
			const b = i * segments + (j + 1) % segments;
			const c = a + segments;
			const d = b + segments;
			if (i !== 0) {
				indices[k++] = a;
				indices[k++] = c;
				indices[k++] = b;
			}
			if (i !== segments - 1) {
				indices[k++] = b;
				indices[k++] = c;
				indices[k++] = d;
			}
		}
	}
	return new T.BufferAttribute(indices, 1);
}

function createRockGeometry(segments, indices, surface, offsetX, offsetY) {
	const vertices = new Float32Array((segments + 1) * segments * 3);
	let k = 0;
	for (let i = 0; i <= segments; i++) {
		const phi = Math.PI * i / segments;
		const sinPhi = Math.sin(phi);
		const dz = Math.cos(phi);
		for (let j = 0; j < segments; j++) {
			const theta = 2 * Math.PI * j / segments;
			const dx = sinPhi * Math.cos(theta);
			const dy = sinPhi * Math.sin(theta);
			const r = surface.radiusWithOffset(offsetX, offsetY, 0, dx, dy, dz);
			vertices[k++] = r * dx;
			vertices[k++] = r * dy;
			vertices[k++] = r * dz;
		}
	}
	const geometry = new T.BufferGeometry();
	geometry.setAttribute("position", new T.BufferAttribute(vertices, 3));
	geometry.setIndex(indices);
	geometry.computeVertexNormals();
	geometry.center();
	return geometry;
}

function createNoise(seed) {
    T.MathUtils.seededRandom(seed);

    return new SimplexNoise({
        random: T.MathUtils.seededRandom
    });
}

class Env {

	constructor(requestRender) {
		const compact = matchMedia("(pointer: coarse)").matches || window.innerWidth <= 768;

		this.camera = new T.PerspectiveCamera(
			50, // field of view
			window.innerWidth / window.innerHeight, // aspect ratio
			0.1, // near clipping plane
			100, // far clipping plane
		);
		this.camera.position.z = 10;

		this.renderer = new T.WebGLRenderer({
			canvas,
			antialias: true,
		});
		this.renderer.shadowMap.enabled = true;
		this.renderer.shadowMap.type = T.PCFShadowMap;

		this.noise = createNoise(42);

		this.controls = new OrbitControls(this.camera, this.renderer.domElement);
		this.controls.enableRotate = false;
		this.controls.enablePan = false;
		this.controls.addEventListener("change", requestRender);

		this.scene = new T.Scene();

		this.backdropGeometry = new T.PlaneGeometry(40, 40);
		this.backdropMaterial = new T.MeshStandardMaterial({
			color: 0xafafaf,
			roughness: 0.1,
			metalness: 0.0,
			side: T.DoubleSide,
		});

		this.backdropMesh = new T.Mesh(this.backdropGeometry, this.backdropMaterial);
		this.backdropMesh.receiveShadow = true;
		this.scene.add(this.backdropMesh);

		const segments = compact ? 64 : 256;
		const indices = createRockIndices(segments);
		const material = new T.MeshStandardMaterial({
			color: 0x232323,
			roughness: 0.7,
			metalness: 0.2,
			side: T.DoubleSide,
		});
		this.rocks = new T.Group();
		let freqMultiplier = 1.5;
		for (let x = -3; x <= 3; x++) {
			const generator = new FractalBrownianMotionGenerator(this.noise, 0.75, freqMultiplier, 0.2);
			let noiseRadius = 0.1;
			for (let y = 3; y >= -3; y--) {
				const surface = new RockSurfaceMap(0.01, 0.65, noiseRadius, generator);
				const geometry = createRockGeometry(segments, indices, surface, 10, 0);
				const mesh = new T.Mesh(geometry, material);
				mesh.position.set(x, y, 0);
				mesh.castShadow = true;
				this.rocks.add(mesh);
				noiseRadius *= 1.3;
			}
			freqMultiplier += 0.6;
		}
		this.scene.add(this.rocks);

		this.light = new T.DirectionalLight(0xffffff, 15);
		this.light.position.set(-5, 5, 4);
		this.light.castShadow = true;
		this.scene.add(this.light);

		const shadow = this.light.shadow;

		shadow.camera.left = -9;
		shadow.camera.right = 9;
		shadow.camera.top = 9;
		shadow.camera.bottom = -9;
		shadow.camera.near = 0.1;
		shadow.camera.far = 30;

		// Bound GPU memory independently of the maximum supported texture size.
		const shadowSize = Math.min(compact ? 2048 : 4096, this.renderer.capabilities.maxTextureSize);
		shadow.mapSize.set(shadowSize, shadowSize);
		shadow.bias = -0.0001;
		shadow.normalBias = 0.002;
		shadow.radius = shadowSize / 1024;
		shadow.camera.updateProjectionMatrix();

		const ambient = new T.AmbientLight(0xffffff, 0.3);
		this.scene.add(ambient);

		let dragging = false;
		let lastX = 0;
		let lastY = 0;

		canvas.addEventListener("pointerdown", (event) => {
			if (event.button != 0 || event.shiftKey) return;
			dragging = true;
			lastX = event.clientX;
			lastY = event.clientY;
			canvas.setPointerCapture(event.pointerId);
		});

		canvas.addEventListener("pointermove", (event) => {
			const dx = event.clientX - lastX;
			const dy = event.clientY - lastY;

			lastX = event.clientX;
			lastY = event.clientY;

			// Shift + mouse: move the light
			if (event.shiftKey) {
				const rect = canvas.getBoundingClientRect();

				const x = (event.clientX - rect.left) / rect.width;
				const y = (event.clientY - rect.top) / rect.height;

				const theta = x * 2 * Math.PI;
				const phi = y * Math.PI / 2;

				const r = 10;

				this.light.position.set(
					r * Math.sin(phi) * Math.cos(theta),
					r * Math.sin(phi) * Math.sin(theta),
					r * Math.cos(phi)
				);

				requestRender();
				return;
			}

			// Click + drag: rotate the rocks
			if (!dragging) return;

			const sensitivity = 0.005;

			for (const mesh of this.rocks.children) {
				mesh.rotateX(dy * sensitivity);
				mesh.rotateY(dx * sensitivity);
			}

			requestRender();
		});

		const stopDragging = () => {
			dragging = false;
		};

		canvas.addEventListener("pointerup", stopDragging);
		canvas.addEventListener("pointercancel", stopDragging);
		canvas.addEventListener("lostpointercapture", stopDragging);
	}

}

const instructions = document.querySelector("#instructions");
const canvas = document.querySelector("#frame");
const help = instructions.innerHTML;
let pending = false;
let env;

// Only camera, light, geometry or viewport changes require a new frame.
function requestRender() {
	if (pending) return;
	pending = true;
	requestAnimationFrame(() => {
		pending = false;
		if (env) env.renderer.render(env.scene, env.camera);
	});
}

function resize() {
	const aspect = window.innerWidth / window.innerHeight;
	env.camera.aspect = aspect;
	// Keep all seven columns visible in portrait without moving the camera.
	env.camera.zoom = Math.min(1, aspect);
	env.camera.updateProjectionMatrix();
	env.renderer.setSize(window.innerWidth, window.innerHeight);
	requestRender();
}

try {
	env = new Env(requestRender);
	window.addEventListener("resize", resize);
	canvas.addEventListener("webglcontextlost", () => {
		instructions.textContent = "Graphics paused. Waiting for WebGL to recover…";
	});
	canvas.addEventListener("webglcontextrestored", () => {
		instructions.innerHTML = help;
		requestRender();
	});
	resize();
} catch (error) {
	console.error(error);
	instructions.textContent = "Could not start Rocks. This app requires WebGL 2.";
}
