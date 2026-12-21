import { GUI } from "three/examples/jsm/libs/lil-gui.module.min.js";

import type { MistSettings } from "./scene/mistSettings";

const storageKey = "mist-settings";

function restore(settings: MistSettings) {
  try {
    const { tint, ...values } = JSON.parse(localStorage.getItem(storageKey) ?? "{}");
    Object.assign(settings, values);
    Object.assign(settings.tint, tint);
  } catch (error) {
    console.error("Failed to restore the mist settings:", error);
  }
}

// Development panel to tune the mist live. Values survive a page reload.
export function createMistPanel(settings: MistSettings) {
  const gui = new GUI({ title: "Niebla", width: 300 });
  gui.domElement.style.top = "72px";
  gui.domElement.style.maxHeight = "calc(100% - 72px)";
  // Moving a slider should not stir the mist behind the panel.
  gui.domElement.addEventListener("pointermove", (event) => event.stopPropagation());

  const mantle = gui.addFolder("Manto sobre el agua");
  mantle.add(settings, "thickness", 0, 4, 0.05).name("Grosor");
  mantle.add(settings, "waves", 0, 5, 0.05).name("Altura de las olas");
  mantle.add(settings, "waveSpeed", 0, 3, 0.05).name("Velocidad de las olas");
  mantle.add(settings, "billows", 0, 3, 0.05).name("Nubosidad");
  mantle.add(settings, "wisps", 0, 2.5, 0.05).name("Hilos de vapor");
  mantle.add(settings, "density", 0, 2, 0.02).name("Densidad");
  mantle.add(settings, "farDensity", 0, 1.5, 0.05).name("Densidad a lo lejos");
  mantle.add(settings, "hullDip", 0, 0.9, 0.02).name("Hueco junto a la barca");

  const cursor = gui.addFolder("Cursor");
  cursor.add(settings, "furrow", 0, 2.5, 0.05).name("Fuerza del surco");
  cursor.add(settings, "eddies", 0, 2.5, 0.05).name("Cuerpo de remolinos");
  cursor.add(settings, "eddyHeight", 0.5, 6, 0.1).name("Altura de remolinos");
  cursor.add(settings, "airWake", 0, 2.5, 0.05).name("Estela en el aire");

  const air = gui.addFolder("Ambiente");
  air.add(settings, "banks", 0, 2, 0.05).name("Bancos de fondo");
  air.add(settings, "passing", 0, 1.5, 0.05).name("Banco que cruza");
  air.add(settings, "speed", 0, 3, 0.05).name("Velocidad general");
  air.addColor(settings, "tint").name("Color");
  air.add(settings, "moonlight", 0, 3, 0.05).name("Luz de luna");
  air.add(settings, "lantern", 0, 3, 0.05).name("Luz del farol");

  // Reset returns to the values in the code, so restore only after adding.
  restore(settings);
  for (const controller of gui.controllersRecursive()) controller.updateDisplay();
  gui.onFinishChange(() => localStorage.setItem(storageKey, JSON.stringify(settings)));

  const actions = {
    async copy() {
      try {
        await navigator.clipboard.writeText(JSON.stringify(settings, null, 2));
        copyButton.name("Copiado");
      } catch (error) {
        console.error("Failed to copy the mist settings:", error);
        copyButton.name("No se pudo copiar");
      }
      setTimeout(() => copyButton.name("Copiar valores"), 1500);
    },
    reset() {
      gui.reset();
      localStorage.removeItem(storageKey);
    },
  };
  const copyButton = gui.add(actions, "copy").name("Copiar valores");
  gui.add(actions, "reset").name("Restablecer");
  if (window.innerWidth < 700) gui.close();
}
