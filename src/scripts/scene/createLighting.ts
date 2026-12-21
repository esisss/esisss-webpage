import * as THREE from "three";

import { moonGlow, moonPosition } from "./createSky";

export interface SceneLighting {
	lightingGroup: THREE.Group;
	hemiLight: THREE.HemisphereLight;
	dirLight: THREE.DirectionalLight;
	spotLight: THREE.SpotLight;
}

export function createLighting(): SceneLighting {
	const lightingGroup = new THREE.Group();

	// HemisphereLight: Ambient illumination simulating sky and ground bounce
	const skyColor = 0xa4c4d4; // Cool teal night sky
	const groundColor = 0x4f463e; // Warm bounce that opens up the dark wood
	const intensity = 3;
	const hemiLight = new THREE.HemisphereLight(skyColor, groundColor, intensity);
	lightingGroup.add(hemiLight);

	// DirectionalLight: Moon-tinted key light
	const dirLight = new THREE.DirectionalLight(moonGlow, 0.3);
	dirLight.position.copy(moonPosition);
	dirLight.target.position.set(-8, -9.25, 75);
	lightingGroup.add(dirLight.target);
	lightingGroup.add(dirLight);

	// SpotLight: Soft key light for lake response
	const spotLight = new THREE.SpotLight(
		0xfff1da,
		1.7,
		180,
		Math.PI / 6,
		0.45,
		1.5,
	);
	spotLight.position.set(-30, 36, -36);
	spotLight.target.position.set(-8, -10, -62);
	lightingGroup.add(spotLight);
	lightingGroup.add(spotLight.target);

	return { lightingGroup, hemiLight, dirLight, spotLight };
}
