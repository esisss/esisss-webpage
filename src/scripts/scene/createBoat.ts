import { animate, motionValue } from "motion";
import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three-stdlib";
import boatUrl from "../../assets/3D/boat.glb?url";
import lampUrl from "../../assets/3D/lamp.glb?url";

import { applyMoonRim } from "./applyMoonRim";
import { createHullProfile } from "./createHullProfile";
import { glowLayer } from "./renderLayers";

const LAMP_SCALE = 0.7;
// Bottom of the lamp model in lamp-anchor space, and where it rests on the
// front bench in boat-group space.
const LAMP_BASE_IN_ANCHOR = new THREE.Vector3(0, -3, 3);
const LAMP_BASE_ON_BENCH = new THREE.Vector3(0, 3.1, 3);

export interface BoatController {
	hullProfile: THREE.DataTexture;
	boatGroup: THREE.Group;
	fireLight: THREE.PointLight;
	update: (veil?: number) => void;
}

function createGlowTexture() {
	const canvas = document.createElement("canvas");
	canvas.width = 256;
	canvas.height = 256;

	const context = canvas.getContext("2d");
	if (!context) {
		const fallback = new THREE.Texture();
		fallback.needsUpdate = true;
		return fallback;
	}

	const gradient = context.createRadialGradient(128, 128, 0, 128, 128, 128);
	gradient.addColorStop(0.0, "rgba(255, 247, 210, 1)");
	gradient.addColorStop(0.25, "rgba(255, 230, 165, 0.95)");
	gradient.addColorStop(0.58, "rgba(255, 198, 108, 0.5)");
	gradient.addColorStop(1.0, "rgba(255, 168, 80, 0)");

	context.fillStyle = gradient;
	context.fillRect(0, 0, 256, 256);

	const texture = new THREE.CanvasTexture(canvas);
	texture.needsUpdate = true;
	return texture;
}

async function loadLampModel(loader: GLTFLoader) {
	try {
		const gltf = await loader.loadAsync(lampUrl);
		const lampModel = gltf.scene;
		// Transmissive glass makes three.js draw the scene, and the lake mirror
		// inside it, a second time. Plain blending looks the same at this size.
		lampModel.traverse((child) => {
			if (!(child instanceof THREE.Mesh)) return;
			const glass = child.material;
			if (glass instanceof THREE.MeshPhysicalMaterial && glass.transmission > 0) {
				glass.opacity *= 1 - glass.transmission * 0.6;
				glass.transmission = 0;
				// Lit from behind by the flame, the panes glow as a whole.
				glass.emissive.set(0xffa540);
				glass.emissiveIntensity = 1.6;
			}
		});

		const maxSide = 5;
		const initialBounds = new THREE.Box3().setFromObject(lampModel);
		const initialSize = initialBounds.getSize(new THREE.Vector3());
		const largestSide =
			Math.max(initialSize.x, initialSize.y, initialSize.z) || 1;
		const scale = maxSide / largestSide;
		lampModel.scale.setScalar(scale);

		const centeredBounds = new THREE.Box3().setFromObject(lampModel);
		const center = centeredBounds.getCenter(new THREE.Vector3());
		lampModel.position.sub(center);

		// const groundedBounds = new THREE.Box3().setFromObject(lampModel);
		lampModel.position.y -= 0.5;
		lampModel.position.z += 3;
		applyMoonRim(lampModel, { rim: 0.1 });
		return lampModel;
	} catch (error) {
		console.error("Failed to load lamp asset:", error);
		return null;
	}
}

export async function createBoat(
	loadingManager?: THREE.LoadingManager,
): Promise<BoatController> {
	const loader = new GLTFLoader(loadingManager);
	loader.setMeshoptDecoder(MeshoptDecoder);

	const gltf = await loader.loadAsync(boatUrl);
	const boatModel = gltf.scene;
	applyMoonRim(boatModel, { rim: 0.2, backlight: 3.6 });

	const maxSide = 12;
	const initialBounds = new THREE.Box3().setFromObject(boatModel);
	const initialSize = initialBounds.getSize(new THREE.Vector3());
	const largestSide =
		Math.max(initialSize.x, initialSize.y, initialSize.z) || 1;
	const scale = maxSide / largestSide;
	boatModel.scale.setScalar(scale * 2.5);

	const centeredBounds = new THREE.Box3().setFromObject(boatModel);
	const center = centeredBounds.getCenter(new THREE.Vector3());
	boatModel.position.sub(center);

	const groundedBounds = new THREE.Box3().setFromObject(boatModel);
	boatModel.position.y -= groundedBounds.min.y;

	const hullProfile = createHullProfile(boatModel);
	const boatGroup = new THREE.Group();
	boatGroup.position.set(-8, -10, 75);
	boatGroup.rotation.y = Math.PI * 0.25;
	boatGroup.add(boatModel);

	// The anchor holds the lamp model, flame light and glow, so scaling it
	// resizes all of them together. Its position keeps the lamp base resting
	// on the bench whatever the scale.
	const lampAnchor = new THREE.Group();
	lampAnchor.scale.setScalar(LAMP_SCALE);
	lampAnchor.position
		.copy(LAMP_BASE_ON_BENCH)
		.addScaledVector(LAMP_BASE_IN_ANCHOR, -LAMP_SCALE);
	boatGroup.add(lampAnchor);

	const lampModel = await loadLampModel(loader);
	if (lampModel) {
		lampAnchor.add(lampModel);
	}

	const fireLight = new THREE.PointLight(0xffd68a, 180, 70, 2);
	const flamePosition = new THREE.Vector3(0, -1.3, 3);
	// Lift the light above the flame so it also reaches over the rails.
	fireLight.position.copy(flamePosition).setY(-0.1);

	lampAnchor.add(fireLight);

	const bulbMaterial = new THREE.MeshBasicMaterial({
		color: 0xffe7ae,
		transparent: true,
		opacity: 0.82,
		blending: THREE.AdditiveBlending,
		depthWrite: false,
		depthTest: false,
		toneMapped: false,
		fog: false,
	});
	const bulbMesh = new THREE.Mesh(
		new THREE.CylinderGeometry(0.3, 0.3, 1, 14),
		bulbMaterial,
	);
	bulbMesh.position.copy(flamePosition);
	bulbMesh.renderOrder = 90;
	lampAnchor.add(bulbMesh);

	const glowMaterial = new THREE.SpriteMaterial({
		map: createGlowTexture(),
		color: 0xffc15a,
		transparent: true,
		opacity: 0.75,
		blending: THREE.AdditiveBlending,
		depthWrite: false,
		toneMapped: false,
	});
	const glowSprite = new THREE.Sprite(glowMaterial);
	glowSprite.position.copy(flamePosition);
	glowSprite.scale.set(4, 4, 1);
	glowSprite.renderOrder = 89;
	lampAnchor.add(glowSprite);

	const coreGlowMaterial = new THREE.SpriteMaterial({
		map: createGlowTexture(),
		color: 0xffffff,
		transparent: true,
		opacity: 0.6,
		blending: THREE.AdditiveBlending,
		depthWrite: false,
		depthTest: false,
		toneMapped: false,
		fog: false,
	});
	const coreGlowSprite = new THREE.Sprite(coreGlowMaterial);
	coreGlowSprite.position.copy(flamePosition);
	coreGlowSprite.scale.set(1.15, 1.15, 1);
	coreGlowSprite.renderOrder = 91;
	lampAnchor.add(coreGlowSprite);
	for (const glow of [bulbMesh, glowSprite, coreGlowSprite]) {
		glow.layers.set(glowLayer);
	}

	const basePosition = boatGroup.position.clone();
	const baseRotation = boatGroup.rotation.clone();

	const bobY = motionValue(0);
	const swayX = motionValue(0);
	const surgeZ = motionValue(0);
	const rollZ = motionValue(0);
	const pitchX = motionValue(0);
	const yawY = motionValue(0);
	const fireIntensityMV = motionValue(180);
	const fireColorMV = motionValue(0.5);
	const glowScaleMV = motionValue(2.2);
	const glowOpacityMV = motionValue(0.75);

	const fireCore = new THREE.Color(0xffc27e);
	const fireHot = new THREE.Color(0xffde9f);
	const fireTemp = new THREE.Color();

	// Calmer anchored motion tuned to match gentler lake conditions
	const waveMotionDurationScale = 1.35;

	animate(bobY, [-0.07, 0.13, -0.06, 0.11, -0.07], {
		duration: 4.8 * waveMotionDurationScale,
		ease: "easeInOut",
		repeat: Number.POSITIVE_INFINITY,
	});

	animate(swayX, [-0.06, 0.1, -0.12, 0.07, -0.06], {
		duration: 7.2 * waveMotionDurationScale,
		ease: "easeInOut",
		repeat: Number.POSITIVE_INFINITY,
	});

	animate(surgeZ, [0.04, -0.08, 0.12, -0.05, 0.04], {
		duration: 8.4 * waveMotionDurationScale,
		ease: "easeInOut",
		repeat: Number.POSITIVE_INFINITY,
	});

	animate(rollZ, [-0.009, 0.016, -0.012, 0.01, -0.009], {
		duration: 6.3 * waveMotionDurationScale,
		ease: "easeInOut",
		repeat: Number.POSITIVE_INFINITY,
	});

	animate(pitchX, [0.009, -0.013, 0.01, -0.008, 0.009], {
		duration: 6 * waveMotionDurationScale,
		ease: "easeInOut",
		repeat: Number.POSITIVE_INFINITY,
	});

	animate(yawY, [-0.008, 0.012, -0.015, 0.01, -0.008], {
		duration: 9.6 * waveMotionDurationScale,
		ease: "easeInOut",
		repeat: Number.POSITIVE_INFINITY,
	});

	animate(fireIntensityMV, [600, 660, 625, 670, 645, 675, 635, 660], {
		duration: 1.6,
		ease: "linear",
		repeat: Number.POSITIVE_INFINITY,
	});

	animate(fireColorMV, [0.15, 0.9, 0.35, 0.78, 0.22, 0.88], {
		duration: 1.8,
		ease: "linear",
		repeat: Number.POSITIVE_INFINITY,
	});

	animate(glowScaleMV, [10.4, 11.2, 10.6, 11.4, 10.5, 11.1], {
		duration: 5,
		ease: "easeInOut",
		repeat: Number.POSITIVE_INFINITY,
	});

	animate(glowOpacityMV, [0.3, 0.36, 0.3], {
		duration: 5,
		ease: "easeInOut",
		repeat: Number.POSITIVE_INFINITY,
	});

	const update = (veil = 0) => {
		boatGroup.position.x = basePosition.x + swayX.get();
		boatGroup.position.z = basePosition.z + surgeZ.get();
		boatGroup.position.y = basePosition.y + bobY.get();
		boatGroup.rotation.x = baseRotation.x + pitchX.get();
		boatGroup.rotation.y = baseRotation.y + yawY.get();
		boatGroup.rotation.z = baseRotation.z + rollZ.get();

		const mix = fireColorMV.get();
		fireTemp.lerpColors(fireCore, fireHot, mix);

		fireLight.intensity = fireIntensityMV.get();
		fireLight.color.copy(fireTemp);
		// Mist in front absorbs the flame and spreads what is left of its halo.
		const clear = 1 - veil * 0.85;
		const halo = 1 - veil * 0.35;
		bulbMaterial.color.copy(fireTemp);
		bulbMaterial.opacity = (0.3 + glowOpacityMV.get() * 0.2) * clear;

		glowMaterial.color.copy(fireTemp);
		glowMaterial.opacity = glowOpacityMV.get() * halo;
		const glowScale = glowScaleMV.get();
		const haloScale = glowScale * (1 + veil * 0.6);
		glowSprite.scale.set(haloScale, haloScale, 1);

		coreGlowMaterial.color.copy(fireTemp);
		coreGlowMaterial.opacity = glowOpacityMV.get() * 0.72 * clear;
		const coreScale = glowScale * 0.42;
		coreGlowSprite.scale.set(coreScale, coreScale, 1);
	};

	return { boatGroup, fireLight, hullProfile, update };
}
