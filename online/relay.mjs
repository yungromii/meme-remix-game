const relayUrl = "wss://broker.emqx.io:8084/mqtt";
const encoder = new TextEncoder();
const decoder = new TextDecoder();
export const keys = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
const fromHex = value => Uint8Array.from(value.match(/../g), byte => parseInt(byte, 16));
export const newRoom = () => hex(crypto.getRandomValues(new Uint8Array(16)));

let paho;
function loadPaho() {
  if (!paho) {
    paho = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = new URL("./vendor/paho-mqtt.min.js", import.meta.url);
      script.onload = () => resolve(window.Paho);
      script.onerror = () => {
        script.remove();
        paho = undefined;
        reject(Error("Unable to load relay client."));
      };
      document.head.append(script);
    });
  }
  return paho;
}

export async function openRelay(room, role, onMessage, onState) {
  if (!/^[a-f0-9]{32}$/.test(room)) throw Error("Invalid room.");
  const secret = fromHex(room);
  const [key, hash, Paho] = await Promise.all([
    crypto.subtle.importKey("raw", secret, "AES-GCM", false, ["encrypt", "decrypt"]),
    crypto.subtle.digest("SHA-256", secret),
    loadPaho(),
  ]);
  const topic = "meme-remix-controller/v1/" + hex(new Uint8Array(hash));
  const host = role === "host";
  const receive = topic + (host ? "/input" : "/reply");
  const publish = topic + (host ? "/reply" : "/input");
  const client = new Paho.Client(relayUrl, "mr-" + newRoom());
  const seen = new Map();
  let ready = false;
  let retry;
  let stopped = false;
  let inputQueue = Promise.resolve();
  let outputQueue = Promise.resolve();

  function offline() {
    ready = false;
    if (stopped) return;
    onState(false);
    clearTimeout(retry);
    retry = setTimeout(connect, 3500);
  }

  function connect() {
    if (stopped) return;
    client.connect({mqttVersion: 4, timeout: 6, keepAliveInterval: 20, cleanSession: true,
      onSuccess: () => {
        if (stopped) return client.disconnect();
        client.subscribe(receive, {qos: 0,
          onSuccess: () => { ready = true; onState(true); },
          onFailure: () => { client.disconnect(); offline(); },
        });
      },
      onFailure: offline,
    });
  }
  client.onConnectionLost = offline;
  client.onMessageArrived = message => {
    inputQueue = inputQueue.then(async () => {
      const payload = message.payloadString;
      if (stopped || message.retained || message.destinationName !== receive ||
          !/^[a-f0-9]{58,800}$/.test(payload) || payload.length % 2) return;
      const bytes = fromHex(payload);
      const id = payload.slice(0, 24);
      if (seen.has(id)) return;
      const plaintext = await crypto.subtle.decrypt({
        name: "AES-GCM", iv: bytes.slice(0, 12), additionalData: encoder.encode(receive),
      }, key, bytes.slice(12));
      const [time, value] = JSON.parse(decoder.decode(plaintext));
      const now = Date.now();
      if (!Number.isFinite(time) || Math.abs(now - time) > 60000 ||
          (typeof value !== "string" && (!value || typeof value !== "object"))) return;
      for (const [token, expiry] of seen) if (expiry < now) seen.delete(token);
      seen.set(id, now + 120000);
      if (!stopped) onMessage(value);
    }).catch(() => {});
  };
  connect();

  return {
    send(value) {
      if (!ready || stopped) return;
      outputQueue = outputQueue.then(async () => {
        if (!ready || stopped) return;
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const ciphertext = await crypto.subtle.encrypt({
          name: "AES-GCM", iv, additionalData: encoder.encode(publish),
        }, key, encoder.encode(JSON.stringify([Date.now(), value])));
        if (ready && !stopped) client.send(publish, hex(iv) + hex(new Uint8Array(ciphertext)), 0, false);
      }).catch(() => {});
    },
    close() {
      stopped = true;
      ready = false;
      clearTimeout(retry);
      if (client.isConnected()) client.disconnect();
    },
  };
}
