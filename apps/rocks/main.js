import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js"
import { SimplexNoise } from "three/addons/math/SimplexNoise.js"

class Operation {
	constructor(key) {
	}
}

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

	radius(dx, dy, dz) {
		const r = this.noiseRadius;
		const n = this.generator.gen(dx*r, dy*r, dz*r, time);
    const t = T.MathUtils.clamp((n + 1) / 2, 0, 1);
    return T.MathUtils.lerp(this.minRadius, this.maxRadius, t);
	}

	radiusWithOffset(offsetX, offsetY, offsetZ, dx, dy, dz) {
		const r = this.noiseRadius;
		const n = this.generator.gen(offsetX + dx*r, offsetY + dy*r, offsetZ + dz*r);
    const t = T.MathUtils.clamp((n + 1) / 2, 0, 1);
    return T.MathUtils.lerp(this.minRadius, this.maxRadius, t);
	}
}

class Rock {

	constructor(surfaceMap, offsetX, offsetY, offsetZ) {
		this.surfaceMap = surfaceMap;
		this.geometry = this.createRockGeometry(256, 256, surfaceMap, offsetX, offsetY, offsetZ);
		this.time = 0;
	}

	createRockGeometry(rows, cols, rockSurfaceMap, offsetX, offsetY, offsetZ) {
		const vertices = [];
		const indices = [];

		this.directions = new Float32Array((rows+1) * cols * 3);

		for (let i = 0; i <= rows; i++) {
			const phi = Math.PI * i / rows;

			for (let j = 0; j < cols; j++) {
				const theta = 2 * Math.PI * j / cols;

				// precompute direction vector
				const dx = Math.sin(phi) * Math.cos(theta);
				const dy = Math.sin(phi) * Math.sin(theta);
				const dz = Math.cos(phi);

				const k = (i * cols + j) * 3;
				this.directions[k] = dx;
				this.directions[k+1] = dy;
				this.directions[k+2] = dz;

				const r = rockSurfaceMap.radiusWithOffset(offsetX, offsetY, offsetZ, dx, dy, dz, 0);

				vertices.push(r * dx, r * dy, r * dz);
			}
		}

		for (let i = 0; i < rows; i++) {
			for (let j = 0; j < cols; j++) {
				const next = (j + 1) % cols;

				const a = i * cols + j;
				const b = i * cols + next;
				const c = (i + 1) * cols + j;
				const d = (i + 1) * cols + next;

				if (i !== 0)
					indices.push(a, c, b);

				if (i !== rows - 1)
					indices.push(b, c, d);
			}
		}

		const geometry = new T.BufferGeometry();

		geometry.setAttribute(
			"position",
			new T.Float32BufferAttribute(vertices, 3)
		);

		geometry.setIndex(indices);
		geometry.computeVertexNormals();
		geometry.center();

		return geometry;
	}


	update() {

    const positions = this.geometry.attributes.position;
    const d = this.directions;
		this.time = this.time + 0.1;

    for (let i = 0; i < positions.count; i++) {
        const k = i * 3;

        const dx = d[k];
        const dy = d[k + 1];
        const dz = d[k + 2];

        const r = this.surfaceMap.radius(dx, dy, dz, this.time);

        positions.setXYZ(i, r * dx, r * dy, r * dz);
    }

    positions.needsUpdate = true;

    this.geometry.computeVertexNormals();
    this.geometry.computeBoundingSphere();
    this.geometry.center();
	}

}

function createNoise(seed) {
    T.MathUtils.seededRandom(seed);

    return new SimplexNoise({
        random: T.MathUtils.seededRandom
    });
}

class Env {

	constructor() {

		this.camera = new T.PerspectiveCamera(
			50, // field of view
			window.innerWidth / window.innerHeight, // aspect ratio
			0.1, // near clipping plane
			100, // far clipping plane
		);
		this.camera.position.z = 10;

		this.renderer = new T.WebGLRenderer({
			canvas: document.querySelector("canvas"),
			antialias: true,
			shadowMap: {
				enabled: true,
				type: T.PCFShadowMap,
			},
		});
		this.renderer.shadowMap.enabled = true;
		this.renderer.shadowMap.type = T.PCFShadowMap;

		this.noise = createNoise(42);

		this.controls = new OrbitControls(this.camera, this.renderer.domElement);
		this.controls.enableRotate = false;
		this.controls.enablePan = false;

		this.scene = new T.Scene();

		this.backdropVertices = new Float32Array([
			// Triangle 1
			-10, -10, 0,
			 10, -10, 0,
			 10,  10, 0,
			// Triangle 2
			-10, -10, 0,
			 10,  10, 0,
			-10,  10, 0,
		]);

		this.backdropGeometry = new T.BufferGeometry();

		this.backdropGeometry.setAttribute(
			"position",
			new T.BufferAttribute(this.backdropVertices, 3)
		);
		this.backdropGeometry.computeVertexNormals();

		this.backdropMaterial = new T.MeshStandardMaterial({
			color: 0xafafaf,
			roughness: 0.1,
			metalness: 0.0,
			side: T.DoubleSide,
		});

		this.backdropMesh = new T.Mesh(this.backdropGeometry, this.backdropMaterial);
		this.backdropMesh.receiveShadow = true;
		this.scene.add(this.backdropMesh);

		this.terrainMaterial = new T.MeshStandardMaterial({
			color: 0xe6c40a,
			roughness: 0.7,
			metalness: 0.0,
			side: T.DoubleSide,
		});

		this.terrainGeometry = new T.PlaneGeometry(5, 5, 160, 160);
		this.terrainGeometry.attributes.position.setUsage(T.DynamicDrawUsage);
		this.terrainGeometry.attributes.normal.setUsage(T.DynamicDrawUsage);

		this.terrain = new T.Mesh(this.terrainGeometry, this.terrainMaterial);
		this.terrain.castShadow = true;
		//this.scene.add(terrain);
		
		let noiseRadius = 0.1;
		let ampDecay = 0.2;
		let noiseTheta = 0;
		this.rockGroups = [];

		const gridSize = 6;  // 10x10

		this.rocks = [];

		this.rockGroupIndex = 0;
		//for (let noiseTheta = 0; noiseTheta <= 2*Math.PI; noiseTheta += Math.PI/256) {
			let freqMultiplier = 1.5;
			this.rockGroups[this.rockGroupIndex] = new T.Group();
			for(let x = -gridSize/2; x <= gridSize/2; x += 1) {
				for(let y = gridSize/2; y >= -gridSize/2; y -= 1) {
					const offsetX = 10*Math.cos(noiseTheta);
					const offsetY = 10*Math.sin(noiseTheta);
					const generator = new FractalBrownianMotionGenerator(this.noise, 0.75, freqMultiplier, ampDecay);
					const rockSurfaceMap = new RockSurfaceMap(0.01, .65, noiseRadius, generator);
					const rock = new Rock(rockSurfaceMap, offsetX, offsetY, 0);
					const rockGeometry = rock.geometry;
					const rockMaterial = new T.MeshStandardMaterial({
						color: 0x232323,
						//color: 0x0066ff,
						//color: 0xafafaf,
						roughness: 0.7,
						metalness: 0.2,
						side: T.DoubleSide,
						receiveShadow: false,
					});
					const rockMesh = new T.Mesh(rockGeometry, rockMaterial);
					rockMesh.position.set(x, y, 0);
					rockMesh.castShadow = true;
					this.rockGroups[this.rockGroupIndex].add(rockMesh);
					noiseRadius *= 1.3;
				}
				noiseRadius = 0.1;
				freqMultiplier += 0.6;
			}
		//	this.rockGroupIndex++;
		//}

		this.rockGroupIndex = 0;
		this.scene.add(this.rockGroups[this.rockGroupIndex]);

		this.light = new T.DirectionalLight(0xffffff, 15);
		this.light.position.set(-5, 5, 4);
		this.light.castShadow = true; 
		this.scene.add(this.light);

		/*

		this.rlight = new T.DirectionalLight(0xff0000, 20);
		this.rlight.position.set(-5, 5, 4);
		this.rlight.castShadow = true; 
		this.scene.add(this.rlight);

		this.glight = new T.DirectionalLight(0x00ff00, 20);
		this.glight.position.set(5, 5, 4);
		this.glight.castShadow = true; 
		this.scene.add(this.glight);

		this.blight = new T.DirectionalLight(0x0000ff, 20);
		this.blight.position.set(0, -5, 4);
		this.blight.castShadow = true; 
		this.scene.add(this.blight);
		*/

		const shadow = this.light.shadow;

		shadow.camera.left = -9;
		shadow.camera.right = 9;
		shadow.camera.top = 9;
		shadow.camera.bottom = -9;
		shadow.camera.near = 0.1;
		shadow.camera.far = 30;

		shadow.camera.updateProjectionMatrix();

		shadow.mapSize.set(Math.pow(2,14), Math.pow(2, 14));

		shadow.bias = -0.0001;
		shadow.normalBias = 0.002;

		//this.renderer.shadowMap.type = T.VSMShadowMap;
		shadow.radius = 16;

		shadow.camera.updateProjectionMatrix();


		const ambient = new T.AmbientLight(0xffffff, 0.3);
		this.scene.add(ambient);

		const helper = new T.DirectionalLightHelper(this.light, 1);
		//this.scene.add(helper);

		const size = 10;
		const divisions = 10;

		const gridHelper = new T.GridHelper( size, divisions );
		gridHelper.rotation.x = Math.PI/2;
		//this.scene.add( gridHelper );

		let dragging = false;
		let lastX = 0;
		let lastY = 0;

		const canvas = this.renderer.domElement;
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

				helper.update();
				return;
			}

			// Click + drag: rotate the rocks
			if (!dragging) return;

			const sensitivity = 0.005;

			for (const mesh of this.rockGroups[0].children) {
				mesh.rotateX(dy * sensitivity);
				mesh.rotateY(dx * sensitivity);
			}

			/*
			this.rockGroups[0].rotateOnWorldAxis(
				new T.Vector3(0, 1, 0),
				dx * sensitivity
			);

			this.rockGroups[0].rotateOnWorldAxis(
				new T.Vector3(1, 0, 0),
				dy * sensitivity
			);
			*/
		});

		const stopDragging = (event) => {
			if (!dragging) return;

			dragging = false;

			console.log("Dragging stopped");

			// Do something here
		};

		canvas.addEventListener("pointerup", stopDragging);
		canvas.addEventListener("pointercancel", stopDragging);
		canvas.addEventListener("lostpointercapture", stopDragging);
	}

	getScene() {
		return this.scene;
	}

	update(time) {

		this.controls.autoRotate = false;
		this.controls.autoRotateSpeed = 2;

		this.controls.update();



		/*
		this.scene.remove(this.rockGroups[this.rockGroupIndex]);
		this.rockGroupIndex = (this.rockGroupIndex + 1) % this.rockGroups.length;
		this.scene.add(this.rockGroups[this.rockGroupIndex]);
		*/
	}
}

const env = new Env();

resize();

var frame = 0;
function animate() {
	env.update(frame++);
	env.renderer.render(env.scene, env.camera);
}
env.renderer.setAnimationLoop(animate);


function resize() {
	env.camera.aspect = window.innerWidth / window.innerHeight;
	env.camera.updateProjectionMatrix();
	env.renderer.setSize(
			window.innerWidth,
			window.innerHeight
	);
}
window.addEventListener("resize", resize);
resize();



window.addEventListener("keydown", (event) => {
	if (event.key == "w") {
		
	}
});

