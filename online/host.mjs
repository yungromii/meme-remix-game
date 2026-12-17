import { keys, newRoom, openRelay } from "./relay.mjs?v=phone-transform";

const style = document.createElement("link");
style.rel = "stylesheet";
style.href = new URL("./host.css", import.meta.url);
document.head.append(style);

const panel = document.createElement("aside");
panel.className = "online-controller";
panel.innerHTML = `<a href="#phone-controller" class="online-pair">Phone controller</a>
  <dialog aria-label="Pair a phone controller">
    <form method="dialog"><button type="submit" aria-label="Close">×</button></form>
    <img alt="Scan to open the phone controller" hidden>
    <p role="status">Connecting…</p>
    <a class="online-link" target="_blank" rel="noopener noreferrer" hidden>Open controller</a>
    <button type="button" class="online-stop" hidden>Disconnect controller</button>
  </dialog>`;
document.body.append(panel);
const launch = panel.querySelector(".online-pair");
const dialog = panel.querySelector("dialog");
const image = panel.querySelector("img");
const link = panel.querySelector(".online-link");
const status = panel.querySelector("[role=status]");
const disconnect = panel.querySelector(".online-stop");
let relay;
let starting = false;
let paired = false;
let stateTimer;
let pendingState;

window.addEventListener("meme-transform-state", event => {
  if (!relay) return;
  pendingState = event.detail;
  if (stateTimer) return;
  stateTimer = setTimeout(() => {
    stateTimer = undefined;
    relay?.send({type: "state", transform: pendingState});
  }, 45);
});

launch.addEventListener("click", async event => {
  event.preventDefault();
  if (!dialog.open) dialog.showModal();
  if (relay || starting) return;
  starting = true;
  status.textContent = "Connecting…";
  try {
    const {default: qrcode} = await import("./vendor/qrcode.mjs");
    const room = newRoom();
    const controller = new URL("./controller.html", import.meta.url);
    controller.hash = room;
    const code = qrcode(0, "M");
    code.addData(controller.href);
    code.make();
    image.src = code.createDataURL(5, 20);
    link.href = controller.href;
    relay = await openRelay(room, "host", message => {
      if (message === "hello") {
        relay?.send("ready");
        window.dispatchEvent(new Event("meme-transform-query"));
        if (!paired) status.textContent = "Phone ready";
        return;
      }
      if (message?.type === "transform") {
        window.dispatchEvent(new CustomEvent("meme-transform-edit", {detail: message}));
        return;
      }
      if (!keys.has(message)) return;
      if (!paired && dialog.open) dialog.close();
      paired = true;
      status.textContent = "Phone connected";
      launch.textContent = "Phone connected";
      document.body.dispatchEvent(new KeyboardEvent("keydown", {key: message, bubbles: true, cancelable: true}));
    }, connected => {
      image.hidden = link.hidden = !connected;
      status.textContent = connected ? "Scan with your phone" : "Trying to reach the test relay…";
      if (!connected) {
        paired = false;
        launch.textContent = "Phone controller";
      }
    });
    disconnect.hidden = false;
  } catch {
    status.textContent = "Could not start phone pairing. Close and try again.";
  } finally {
    starting = false;
  }
});

disconnect.addEventListener("click", () => {
  clearTimeout(stateTimer);
  stateTimer = undefined;
  relay?.close();
  relay = undefined;
  paired = false;
  image.hidden = link.hidden = disconnect.hidden = true;
  launch.textContent = "Phone controller";
  dialog.close();
});
