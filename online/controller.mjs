import { openRelay } from "./relay.mjs";

const status = document.querySelector("[role=status]");
const buttons = [...document.querySelectorAll("button")];
const room = location.hash.slice(1);
let relay;
let online = false;
let lastReply = 0;

function showState() {
  const paired = online && Date.now() - lastReply < 12000;
  for (const button of buttons) button.disabled = !paired;
  status.textContent = paired ? "" : online ? "Open the game’s phone controller and keep it open." : "Connecting…";
}

async function start() {
  showState();
  if (!/^[a-f0-9]{32}$/.test(room)) {
    status.textContent = "Scan the QR code from the laptop game.";
    return;
  }
  try {
    relay = await openRelay(room, "phone", message => {
      if (message !== "ready") return;
      lastReply = Date.now();
      showState();
    }, connected => {
      online = connected;
      if (!connected) lastReply = 0;
      showState();
      if (connected) relay?.send("hello");
    });
    setInterval(() => {
      if (online) relay.send("hello");
      showState();
    }, 2500);
    for (const button of buttons) {
      button.addEventListener("click", () => relay.send(button.dataset.key));
    }
  } catch {
    status.textContent = "Could not load the controller. Reload this page.";
  }
}

start();
