// The main camera only sees layer 0. The lake mirror sees all three.
// Glows are composited after the mist, in their own pass.
export const glowLayer = 1;
// A cheaper copy of the mist that exists only in the reflection.
export const mirrorMistLayer = 2;
