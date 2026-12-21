import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three-stdlib";
import silasUrl from "../../assets/3D/silas.glb?url";
import type { PointerPosition } from "../parallax/pointer";
import { applyMoonRim } from "./applyMoonRim";

export type PassengerAnimation = "Idle" | "Talking" | "Surprise";

export interface BoatPassengerOptions {
	/** Point on top of the bench surface where the passenger sits. */
	seatPosition?: { x: number; y: number; z: number };
	rotation?: { x: number; y: number; z: number };
	scale?: number;
	targetHeight?: number;
	loadingManager?: THREE.LoadingManager;
}

export interface BoatPassengerController {
	passengerGroup: THREE.Group;
	play(name: PassengerAnimation): void;
	/**
	 * Advance animation. With a camera and pointer (NDC, -1 to 1), the head
	 * and neck turn to follow the cursor on top of the playing clip.
	 */
	update(
		deltaSeconds: number,
		camera?: THREE.Camera,
		pointer?: Readonly<PointerPosition>,
	): void;
	/**
	 * Drive the clip from dialogue. The first time Silas speaks he plays
	 * Surprise once; after that he plays Talking while speaking, else Idle.
	 */
	setSpeaking(isSpeaking: boolean): void;
}

const CROSSFADE_SECONDS = 0.22;
const SURPRISE_CROSSFADE_SECONDS = 0.12;
// Silas's origin sits on the floor, this far (metres) below the seat surface.
const SEAT_HEIGHT_METRES = 0.39;
const BUBBLE_HEAD_CLEARANCE = 0.55;

// Cursor head tracking.
const LOOK_MAX_YAW = THREE.MathUtils.degToRad(70);
const LOOK_MAX_PITCH = THREE.MathUtils.degToRad(38);
const LOOK_DAMPING = 6;
// The look target sits on the cursor ray at this fraction of the
// camera-to-head distance, so a cursor over Silas reads as eye contact.
const LOOK_TARGET_DISTANCE_FACTOR = 0.42;
// How fast cursor head tracking fades out during, and back in after, Surprise.
const LOOK_WEIGHT_FADE_SPEED = 8;
// Share of the turn taken by each bone (neck first, then head).
const LOOK_BONE_WEIGHTS: ReadonlyArray<[boneName: string, weight: number]> = [
	["neck", 0.35],
	["head", 0.65],
];

export async function createBoatPassenger(
	options: BoatPassengerOptions = {},
): Promise<BoatPassengerController> {
	const {
		seatPosition = { x: 0, y: 3.3, z: 0 },
		rotation = { x: 0, y: Math.PI * 0.45, z: 0 },
		scale = 5,
		targetHeight = 2.0,
		loadingManager,
	} = options;

	const loader = new GLTFLoader(loadingManager);
	loader.setMeshoptDecoder(MeshoptDecoder);

	const gltf = await loader.loadAsync(silasUrl);
	// Use the loaded scene directly: a plain clone() would break skinned meshes.
	const passenger = gltf.scene;
	applyMoonRim(passenger, { rim: 1.3, backlight: 10 });

	// Normalize size so positioning on boat is predictable.
	// Bounds are measured in the bind pose (standing), before any clip plays.
	const bounds = new THREE.Box3().setFromObject(passenger);
	const size = bounds.getSize(new THREE.Vector3());

	const currentHeight = Math.max(size.y, 0.0001);
	const normalizeScale = targetHeight / currentHeight;
	passenger.scale.setScalar(normalizeScale * scale);

	// Lower the floor origin so the seated pose rests on the bench surface.
	passenger.position.set(
		seatPosition.x,
		seatPosition.y - SEAT_HEIGHT_METRES * passenger.scale.y,
		seatPosition.z,
	);
	passenger.rotation.set(rotation.x, rotation.y, rotation.z);

	passenger.traverse((child) => {
		if (child instanceof THREE.Mesh) {
			child.castShadow = true;
			child.receiveShadow = true;
		}
	});

	const mixer = new THREE.AnimationMixer(passenger);
	const actions = new Map<string, THREE.AnimationAction>(
		gltf.animations.map((clip) => [clip.name, mixer.clipAction(clip)]),
	);
	let activeAction: THREE.AnimationAction | null = null;

	const play = (name: PassengerAnimation) => {
		const nextAction = actions.get(name);
		if (!nextAction) {
			console.error(`Boat passenger is missing animation "${name}"`);
			return;
		}

		const playOnce = name === "Surprise";
		if (nextAction === activeAction && !playOnce) {
			return;
		}

		nextAction.reset();
		nextAction.setLoop(
			playOnce ? THREE.LoopOnce : THREE.LoopRepeat,
			playOnce ? 1 : Number.POSITIVE_INFINITY,
		);
		nextAction.clampWhenFinished = playOnce;
		nextAction.play();

		if (activeAction && activeAction !== nextAction) {
			activeAction.crossFadeTo(
				nextAction,
				playOnce ? SURPRISE_CROSSFADE_SECONDS : CROSSFADE_SECONDS,
				false,
			);
		}

		activeAction = nextAction;
	};

	let isSpeaking = false;
	let hasGreeted = false;

	// The one-shot Surprise hands over to whatever the dialogue needs now.
	mixer.addEventListener("finished", (event) => {
		if (event.action === activeAction) {
			play(isSpeaking ? "Talking" : "Idle");
		}
	});

	const setSpeaking = (speaking: boolean) => {
		isSpeaking = speaking;

		if (speaking && !hasGreeted) {
			hasGreeted = true;
			play("Surprise");
			return;
		}

		// Let a running Surprise finish; the listener above picks the next clip.
		if (activeAction === actions.get("Surprise") && activeAction?.isRunning()) {
			return;
		}

		play(speaking ? "Talking" : "Idle");
	};

	// Start Idle (seated) before the first visible frame to avoid the A-pose.
	play("Idle");
	mixer.update(0);

	// Invisible anchor used by React HUD bubble tracking, placed above the
	// seated head. Offset is in model units (metres before scaling).
	const ralofBubbleAnchor = new THREE.Object3D();
	ralofBubbleAnchor.name = "ralof-bubble-anchor";
	const headBone = passenger.getObjectByName("head");
	if (headBone) {
		passenger.updateMatrixWorld(true);
		const headPosition = headBone.getWorldPosition(new THREE.Vector3());
		passenger.worldToLocal(headPosition);
		ralofBubbleAnchor.position.set(
			0,
			headPosition.y + BUBBLE_HEAD_CLEARANCE,
			0,
		);
	} else {
		ralofBubbleAnchor.position.set(0, size.y + BUBBLE_HEAD_CLEARANCE, 0);
	}
	passenger.add(ralofBubbleAnchor);

	const lookBones = LOOK_BONE_WEIGHTS.flatMap(([boneName, weight]) => {
		const bone = passenger.getObjectByName(boneName);
		return bone?.parent ? [{ bone, weight }] : [];
	});
	const lookRaycaster = new THREE.Raycaster();
	const lookPointer = new THREE.Vector2();
	const lookCameraPosition = new THREE.Vector3();
	const lookHeadPosition = new THREE.Vector3();
	const lookTarget = new THREE.Vector3();
	const lookEuler = new THREE.Euler(0, 0, 0, "YXZ");
	const lookOffset = new THREE.Quaternion();
	const lookRootQuaternion = new THREE.Quaternion();
	const lookParentQuaternion = new THREE.Quaternion();
	const lookInverseQuaternion = new THREE.Quaternion();
	let lookYaw = 0;
	let lookPitch = 0;
	let lookWeight = 1;

	const applyHeadLook = (
		deltaSeconds: number,
		camera: THREE.Camera,
		pointer: Readonly<PointerPosition>,
	) => {
		if (!headBone || lookBones.length === 0) {
			return;
		}

		headBone.getWorldPosition(lookHeadPosition);
		camera.getWorldPosition(lookCameraPosition);
		lookPointer.set(pointer.x, pointer.y);
		lookRaycaster.setFromCamera(lookPointer, camera);
		lookRaycaster.ray.at(
			lookCameraPosition.distanceTo(lookHeadPosition) *
				LOOK_TARGET_DISTANCE_FACTOR,
			lookTarget,
		);

		// Direction from head to target in model space (+Z forward, +Y up).
		passenger.worldToLocal(lookTarget);
		passenger.worldToLocal(lookHeadPosition);
		lookTarget.sub(lookHeadPosition);

		const desiredYaw = THREE.MathUtils.clamp(
			Math.atan2(lookTarget.x, lookTarget.z),
			-LOOK_MAX_YAW,
			LOOK_MAX_YAW,
		);
		const desiredPitch = THREE.MathUtils.clamp(
			Math.atan2(lookTarget.y, Math.hypot(lookTarget.x, lookTarget.z)),
			-LOOK_MAX_PITCH,
			LOOK_MAX_PITCH,
		);
		const smoothing = 1 - Math.exp(-LOOK_DAMPING * deltaSeconds);
		lookYaw += (desiredYaw - lookYaw) * smoothing;
		lookPitch += (desiredPitch - lookPitch) * smoothing;

		// Let the Surprise clip own the head while it plays.
		const isSurprised = activeAction === actions.get("Surprise");
		const weightSmoothing =
			1 - Math.exp(-LOOK_WEIGHT_FADE_SPEED * deltaSeconds);
		lookWeight += ((isSurprised ? 0 : 1) - lookWeight) * weightSmoothing;

		// The mixer rewrites these bones every frame, so the offset never
		// accumulates. Convert the model-space offset into each bone's parent
		// space: parent^-1 * root * offset * root^-1 * parent.
		passenger.getWorldQuaternion(lookRootQuaternion);
		for (const { bone, weight } of lookBones) {
			const boneWeight = weight * lookWeight;
			lookEuler.set(-lookPitch * boneWeight, lookYaw * boneWeight, 0);
			lookOffset.setFromEuler(lookEuler);
			bone.parent?.getWorldQuaternion(lookParentQuaternion);
			lookInverseQuaternion.copy(lookRootQuaternion).invert();
			lookOffset
				.premultiply(lookRootQuaternion)
				.multiply(lookInverseQuaternion);
			lookInverseQuaternion.copy(lookParentQuaternion).invert();
			lookOffset
				.premultiply(lookInverseQuaternion)
				.multiply(lookParentQuaternion);
			bone.quaternion.premultiply(lookOffset);
		}
	};

	return {
		passengerGroup: passenger,
		play,
		setSpeaking,
		update(deltaSeconds, camera, pointer) {
			mixer.update(deltaSeconds);
			if (camera && pointer) {
				applyHeadLook(deltaSeconds, camera, pointer);
			}
		},
	};
}
