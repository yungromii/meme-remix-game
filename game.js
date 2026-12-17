(() => {
  const element = id => document.getElementById(id);
  const canvas = element("preview");
  const incoming = element("incoming");
  const size = canvas.width;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const stages = [
    {label: "Head", group: "Heads"},
    {label: "Face", group: "Faces"},
    {label: "Prop", group: "Props", optional: true},
    {label: "Caption", group: "Captions", optional: true},
    {label: "Done"},
  ];
  for (const stage of stages) {
    if (stage.group) stage.items = library.definitions.filter(asset => asset.group === stage.group);
  }

  let step = 0;
  let furthest = 0;
  let selections = [null, null, null, null];
  let positions = [0, 0, 0, 0];
  let previewRevision = 0;
  let sliding = false;
  let queuedDirection = 0;
  let animations = [];
  let lastSwipe = -Infinity;
  const thumbs = new Map();
  const captions = new WeakMap();
  const isDone = () => step === stages.length - 1;
  const currentPart = () => stages[step].items?.[positions[step]];
  const status = message => { element("status").textContent = message; };

  function button(label, action) {
    const control = document.createElement("button");
    control.type = "button";
    control.textContent = label;
    control.addEventListener("click", action);
    return control;
  }

  function thumbnail(asset) {
    if (!thumbs.has(asset.id)) {
      const result = library.extract(asset.id).then(image => {
        const small = document.createElement("canvas");
        const factor = Math.min(1, 180 / Math.max(image.width, image.height));
        small.width = Math.max(1, Math.round(image.width * factor));
        small.height = Math.max(1, Math.round(image.height * factor));
        small.getContext("2d").drawImage(image, 0, 0, small.width, small.height);
        return small.toDataURL();
      }).catch(error => { thumbs.delete(asset.id); throw error; });
      thumbs.set(asset.id, result);
    }
    return thumbs.get(asset.id);
  }

  function captionImage(image) {
    if (!captions.has(image)) {
      const ink = document.createElement("canvas");
      ink.width = image.width;
      ink.height = image.height;
      const context = ink.getContext("2d");
      context.drawImage(image, 0, 0);
      context.globalCompositeOperation = "source-in";
      context.fillStyle = "#171717";
      context.fillRect(0, 0, ink.width, ink.height);
      captions.set(image, ink);
    }
    return captions.get(image);
  }

  function place(context, image, x, y, width) {
    const height = width * image.height / image.width;
    context.drawImage(image, x - width / 2, y - height / 2, width, height);
  }

  async function loadParts(parts) {
    return Promise.all(parts.map(async asset =>
      asset ? {asset, image: await library.extract(asset.id)} : null));
  }

  function paint(surface, pieces, paper) {
    const context = surface.getContext("2d");
    context.clearRect(0, 0, size, size);
    if (paper) {
      context.fillStyle = "#fff";
      context.fillRect(0, 0, size, size);
    }
    const [head, face, prop, caption] = pieces;
    const headY = prop ? 277 : 307;
    const headW = head ? Math.min(402, 372 * head.image.width / head.image.height) : 0;
    const headH = head ? headW * head.image.height / head.image.width : 0;
    if (prop?.asset.id === "chill-body") {
      const shoulder = headY + headH * .39;
      const width = Math.min(headW * .82, (580 - shoulder) * prop.image.width / prop.image.height);
      const height = width * prop.image.height / prop.image.width;
      place(context, prop.image, 360, shoulder + height / 2, width);
    }
    if (head) place(context, head.image, 360, headY, headW);
    if (face) {
      const [x, y] = head?.asset.faceAnchor ?? [.5, .55];
      const ratio = face.asset.faceRatio ?? (face.asset.id === "wojak-face" ? .54 : .65);
      const width = Math.min(headW * ratio, 2 * headH * Math.min(y - .08, .94 - y) * face.image.width / face.image.height);
      if (width > 0) place(context, face.image, 360 + headW * (x - .5), headY + headH * (y - .5), width);
    }
    if (prop && prop.asset.id !== "chill-body") {
      const width = Math.min(165, 200 * prop.image.width / prop.image.height);
      place(context, prop.image, 360 + headW * .42, headY + headH * .44, width);
    }
    if (caption) {
      const width = Math.min(486, 104 * caption.image.width / caption.image.height);
      place(context, captionImage(caption.image), 360, 637, width);
    }
  }

  function previewParts() {
    const parts = [...selections];
    if (!isDone()) parts[step] = currentPart();
    return parts;
  }

  function clearSlide() {
    for (const animation of animations) animation.cancel();
    animations = [];
    sliding = false;
    incoming.hidden = true;
  }

  async function renderPreview() {
    const revision = ++previewRevision;
    try {
      const pieces = await loadParts(previewParts());
      if (revision === previewRevision) paint(canvas, pieces, false);
    } catch {
      if (revision === previewRevision) status("This part could not load. Try another one.");
    }
  }

  function renderSteps() {
    element("steps").replaceChildren(...stages.map((stage, index) => {
      const control = button(stage.label, () => goTo(index));
      control.disabled = index > furthest;
      if (index === step) control.setAttribute("aria-current", "step");
      return control;
    }));
  }

  function renderChoices() {
    const stage = stages[step];
    const index = positions[step];
    const total = stage.items.length;
    const offsets = total < 3 ? Array.from({length: total}, (_, i) => i - index) : [-1, 0, 1];
    element("options").replaceChildren(...offsets.map(offset => {
      const destination = (index + offset + total) % total;
      const item = stage.items[destination];
      const tile = button("", () => {
        if (performance.now() - lastSwipe < 350) return;
        if (offset !== 0) cycle(Math.sign(offset));
      });
      tile.className = "option";
      tile.setAttribute("aria-label", item.name);
      tile.setAttribute("aria-pressed", String(destination === index));
      const image = document.createElement("img");
      image.alt = "";
      tile.append(image);
      thumbnail(item).then(src => { image.src = src; }).catch(() => {});
      return tile;
    }));
    element("part-name").textContent = currentPart().name;
    element("position").textContent = String(index + 1).padStart(2, "0") + " / " + String(total).padStart(2, "0");
  }

  function refresh() {
    status("");
    const stage = stages[step];
    clearSlide();
    queuedDirection = 0;
    element("choose").textContent = isDone() ? "Download PNG" : "Next";
    element("picker").hidden = isDone();
    element("back").hidden = step === 0;
    element("skip").hidden = !stage.optional;
    element("restart").hidden = !isDone();
    if (!isDone()) renderChoices();
    renderSteps();
    renderPreview();
  }

  function goTo(index) {
    if (index < 0 || index > furthest || index === step) return;
    step = index;
    refresh();
  }

  async function cycle(direction) {
    if (isDone()) return;
    if (sliding) {
      queuedDirection = direction;
      return;
    }
    const previous = previewParts();
    const total = stages[step].items.length;
    positions[step] = (positions[step] + direction + total) % total;
    status("");
    renderChoices();
    if (reducedMotion.matches) return renderPreview();

    const revision = ++previewRevision;
    sliding = true;
    try {
      const [oldPieces, newPieces] = await Promise.all([loadParts(previous), loadParts(previewParts())]);
      if (revision !== previewRevision) return;
      paint(canvas, oldPieces, false);
      paint(incoming, newPieces, false);
      incoming.hidden = false;
      const from = direction * 100;
      const timing = {duration: 325, easing: "cubic-bezier(.22,.68,.32,1)", fill: "both"};
      animations = [
        canvas.animate([{transform: "translateX(0)"}, {transform: `translateX(${-from}%)`}], timing),
        incoming.animate([{transform: `translateX(${from}%)`}, {transform: "translateX(0)"}], timing)
      ];
      await Promise.all(animations.map(animation => animation.finished));
      if (revision === previewRevision) paint(canvas, newPieces, false);
    } catch {
      if (revision === previewRevision) status("This part could not load. Try another one.");
    } finally {
      if (revision === previewRevision) {
        clearSlide();
        const nextDirection = queuedDirection;
        queuedDirection = 0;
        if (nextDirection) cycle(nextDirection);
      }
    }
  }

  function advance(part) {
    selections[step] = part;
    if (step === furthest) furthest++;
    goTo(step + 1);
  }

  async function download() {
    const control = element("choose");
    control.disabled = true;
    try {
      const surface = document.createElement("canvas");
      surface.width = surface.height = size;
      paint(surface, await loadParts([...selections]), true);
      const png = await new Promise(resolve => surface.toBlob(resolve, "image/png"));
      if (!png) throw Error("PNG export failed");
      const url = URL.createObjectURL(png);
      const link = document.createElement("a");
      link.href = url;
      link.download = "meme-remix.png";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      status("PNG downloaded.");
    } catch {
      status("The PNG could not be saved. Try again.");
    } finally {
      control.disabled = false;
    }
  }

  function enableSwipe(surface) {
    let start = null;
    surface.addEventListener("pointerdown", event => {
      if (event.isPrimary && event.button === 0) start = {id: event.pointerId, x: event.clientX, y: event.clientY};
    });
    surface.addEventListener("pointercancel", () => { start = null; });
    surface.addEventListener("pointerup", event => {
      if (start?.id !== event.pointerId) return;
      const x = event.clientX - start.x;
      const y = event.clientY - start.y;
      start = null;
      if (Math.abs(x) >= 28 && Math.abs(x) > Math.abs(y) * 1.25) {
        lastSwipe = performance.now();
        cycle(x < 0 ? 1 : -1);
      }
    });
  }

  element("previous").addEventListener("click", () => cycle(-1));
  element("next").addEventListener("click", () => cycle(1));
  element("choose").addEventListener("click", () => isDone() ? download() : advance(currentPart()));
  element("skip").addEventListener("click", () => advance(null));
  element("back").addEventListener("click", () => goTo(step - 1));
  element("restart").addEventListener("click", () => {
    step = furthest = 0;
    selections = [null, null, null, null];
    positions = [0, 0, 0, 0];
    refresh();
  });
  document.addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey || isDone()) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      cycle(event.key === "ArrowLeft" ? -1 : 1);
    }
  });
  enableSwipe(document.querySelector(".screen"));
  enableSwipe(element("picker"));
  refresh();
})();
