import "./style.css";
import { Game } from "./app/game.ts";

const canvas = document.querySelector<HTMLCanvasElement>("#desk")!;
const overlay = document.querySelector<HTMLElement>("#overlay")!;
const touch = document.querySelector<HTMLElement>("#touch")!;
const hudActions = document.querySelector<HTMLElement>("#hud-actions")!;
const hud = document.querySelector<HTMLElement>("#hud")!;
new Game(canvas, overlay, touch, hudActions, hud);

const isNativeCapacitor = Boolean(
  (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.(),
);

if (import.meta.env.PROD && !isNativeCapacitor && "serviceWorker" in navigator) {
  const regSw = () => {
    void navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {
      /* ignore service worker registration errors */
    });
  };
  if (document.readyState === "complete") regSw();
  else window.addEventListener("load", regSw, { once: true });
}
