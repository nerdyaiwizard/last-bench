import "./style.css";
import { Game } from "./game.ts";

const canvas = document.querySelector<HTMLCanvasElement>("#desk")!;
const overlay = document.querySelector<HTMLElement>("#overlay")!;
const touch = document.querySelector<HTMLElement>("#touch")!;
const hudActions = document.querySelector<HTMLElement>("#hud-actions")!;
new Game(canvas, overlay, touch, hudActions);
