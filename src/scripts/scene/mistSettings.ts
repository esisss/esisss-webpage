export type MistSettings = ReturnType<typeof createMistSettings>;

// The look of the mist in one place. The development panel edits it live.
export function createMistSettings() {
  return {
    // Mantle on the lake, in world units above the water.
    thickness: 1.95,
    waves: 1.35,
    billows: 1.1,
    waveSpeed: 0.85,
    density: 0.2,
    // Share of that density kept on the water behind the boat.
    farDensity: 0.5,
    wisps: 0.5,
    // How far it sinks around the boat, as a fraction of its height.
    hullDip: 0.3,

    // Response to the cursor.
    furrow: 1.65,
    eddies: 0.85,
    eddyHeight: 6,
    airWake: 0.9,

    // Mist crossing behind the castle. Altitude scales its height.
    highMist: 1,
    highAltitude: 1,
    highSpeed: 1,

    // Banks standing over the lake, and the light all the mist receives.
    banks: 1,
    passing: 1,
    speed: 1.65,
    tint: { r: 0.41, g: 0.5, b: 0.535 },
    moonlight: 1.3,
    lantern: 0.6,
  };
}
