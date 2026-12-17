(() => {
  const element = id => document.getElementById(id);
  const canvas = element("preview");
  const outgoing = element("outgoing");
  const options = element("options");
  const size = canvas.width;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const armIds = ["hair-grow-left-arm", "hair-grow-right-arm"];
  const pairedArms = {id: "hair-grow-arms", name: "Grow Hair — Both Arms", group: "Props", propStyle: "paired-arms"};
  const retiredParts = new Map([
    ["ko-seung-duk-base", null],
    ["emo-makeup", null],
    ["emo-wig-makeup", "emo-wig"],
  ]);
  const newParts = [
    {id: "maga-cap", name: "MAGA Cap", group: "Props", propStyle: "cap", file: "maga-cap.webp"},
    {id: "jagwaegam-caption", name: "자괴감 들고 괴로워", group: "Captions", originalColor: true},
    {id: "background-white", name: "White", group: "Backgrounds"},
    {id: "background-bikini-bottom", name: "Bikini Bottom", group: "Backgrounds", file: "bikini-bottom.webp"},
    {id: "background-backrooms", name: "Backrooms", group: "Backgrounds", file: "backrooms.webp"},
    {id: "background-moonlit-sea", name: "Moonlit Sea", group: "Backgrounds", file: "moonlit-sea.webp"},
  ];
  const newPartsById = new Map(newParts.map(part => [part.id, part]));
  const newPartImages = new Map();
  const definitions = library.definitions.flatMap(asset => {
    if (retiredParts.has(asset.id)) return [];
    if (asset.id === armIds[0]) return [pairedArms];
    return asset.id === armIds[1] ? [] : [asset];
  }).concat(newParts);
  const stages = [
    {label: "Base", group: "Heads"},
    {label: "Face", group: "Faces"},
    {label: "Prop", group: "Props"},
    {label: "Caption", group: "Captions"},
    {label: "Background", group: "Backgrounds"},
    {label: "Done"},
  ];
  for (const stage of stages) {
    if (stage.group) stage.items = [null, ...definitions.filter(asset => asset.group === stage.group)];
  }

  let step = 0;
  let furthest = 0;
  const backgroundIndex = stages.findIndex(stage => stage.group === "Backgrounds");
  const partCount = stages.length - 1;
  let selections = Array(partCount).fill(null);
  let positions = Array(partCount).fill(0);
  let previewRevision = 0;
  let slideAnimations = [];
  let focusedPart = 0;
  let visiblePieces = [];
  let placedPieces = [];
  let gesture = null;
  const edits = new Map();
  const alphaMasks = new WeakMap();
  const unchanged = {x: 0, y: 0, scale: 1, angle: 0};
  const rotationGap = 31;
  const handleRadius = 10;
  const thumbs = new Map();
  const captions = new WeakMap();
  let armsImage;
  const isDone = () => step === stages.length - 1;
  const currentPart = () => stages[step].items?.[positions[step]];
  const status = message => { element("status").textContent = message; };
  const thumbnailObserver = new IntersectionObserver(entries => {
    for (const {isIntersecting, target} of entries) {
      if (!isIntersecting) continue;
      thumbnailObserver.unobserve(target);
      thumbnail(target.dataset.assetId).then(src => { target.src = src; }).catch(() => {});
    }
  }, {root: options, rootMargin: "100px 0px"});

  function button(label, action) {
    const control = document.createElement("button");
    control.type = "button";
    control.textContent = label;
    control.addEventListener("click", action);
    return control;
  }

  function thumbnail(id) {
    if (!thumbs.has(id)) {
      const result = extractPart(id).then(image => {
        const small = document.createElement("canvas");
        const factor = Math.min(1, 180 / Math.max(image.width, image.height));
        small.width = Math.max(1, Math.round(image.width * factor));
        small.height = Math.max(1, Math.round(image.height * factor));
        small.getContext("2d").drawImage(image, 0, 0, small.width, small.height);
        return small.toDataURL();
      }).catch(error => { thumbs.delete(id); throw error; });
      thumbs.set(id, result);
    }
    return thumbs.get(id);
  }

  function extractPart(id) {
    const newPart = newPartsById.get(id);
    if (newPart) {
      if (!newPartImages.has(id)) {
        newPartImages.set(id, loadNewPart(newPart).catch(error => {
          newPartImages.delete(id);
          throw error;
        }));
      }
      return newPartImages.get(id);
    }
    if (id !== pairedArms.id) return library.extract(id);
    if (!armsImage) {
      armsImage = Promise.all(armIds.map(arm => library.extract(arm))).then(images => {
        const layer = document.createElement("canvas");
        layer.width = 450;
        layer.height = 245;
        const context = layer.getContext("2d");
        images.forEach((image, index) => {
          const scale = Math.min(145 / image.width, 245 / image.height);
          const w = image.width * scale, h = image.height * scale;
          context.drawImage(image, (index ? 377.5 : 72.5) - w / 2, (245 - h) / 2, w, h);
        });
        return layer;
      }).catch(error => {
        armsImage = undefined;
        throw error;
      });
    }
    return armsImage;
  }

  async function loadNewPart(part) {
    const layer = document.createElement("canvas");
    const context = layer.getContext("2d");
    if (part.id === "background-white") {
      layer.width = layer.height = 1;
      context.fillStyle = "#fff";
      context.fillRect(0, 0, 1, 1);
      return layer;
    }
    if (part.id === "jagwaegam-caption") {
      layer.width = 960;
      layer.height = 148;
      context.font = '900 96px "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.lineJoin = "round";
      context.lineWidth = 13;
      context.strokeStyle = "#131313";
      context.fillStyle = "#fff";
      context.strokeText(part.name, 480, 77, 911);
      context.fillText(part.name, 480, 77, 911);
      return layer;
    }
    const photo = new Image();
    photo.src = "parts/" + part.file;
    await photo.decode();
    if (part.propStyle === "cap") {
      layer.width = 654;
      layer.height = 521;
      context.setTransform(.5, 0, 0, .5, -40, -42);
      const silhouette = new Path2D(
        "M86 834 C112 699 146 483 213 373 C247 289 279 218 330 190 " +
        "C414 149 615 96 752 89 L776 86 L791 96 C857 91 1047 150 1145 188 " +
        "C1249 229 1285 290 1292 476 C1292 612 1338 640 1368 766 L1384 875 " +
        "L1306 887 C1321 967 1348 1037 1366 1088 " +
        "C1310 1067 1252 1049 1200 1034 C1060 995 914 990 750 987 " +
        "C587 983 416 1030 300 1078 Q249 1100 230 1102 " +
        "Q199 1101 199 1039 L199 852 Q141 839 86 834 Z"
      );
      // Inset the cutout slightly to remove the pale edge of the source backdrop.
      context.transform(.988, 0, 0, .988, 9, 7.2);
      context.clip(silhouette);
      context.setTransform(.5, 0, 0, .5, -40, -42);
      context.drawImage(photo, 0, 0, 1500, 1196);
    } else {
      layer.width = photo.naturalWidth;
      layer.height = photo.naturalHeight;
      context.drawImage(photo, 0, 0);
    }
    return layer;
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

  async function loadParts(parts) {
    return Promise.all(parts.map(async (asset, index) =>
      asset ? {asset, index, image: await extractPart(asset.id)} : null));
  }

  function layout(pieces) {
    const [head, face, prop, caption] = pieces;
    const placed = [];
    const fullBody = head?.asset.fullBody === true;
    const headY = fullBody ? 318 : prop && prop.asset.propStyle !== "cap" ? 277 : 307;
    const headW = head ? Math.min(402, (fullBody ? 522 : 372) * head.image.width / head.image.height) : 0;
    const headH = head ? headW * head.image.height / head.image.width : 0;
    function put(piece, x, y, width, angle = 0) {
      if (width <= 0) return;
      const key = piece.index + ":" + piece.asset.id;
      const edit = edits.get(key) ?? unchanged;
      placed.push({...piece, key, x: x + edit.x, y: y + edit.y,
        width: width * edit.scale, height: width * edit.scale * piece.image.height / piece.image.width,
        angle: angle + edit.angle});
    }
    if (prop?.asset.id === "chill-body" && head && !fullBody) {
      const shoulder = headY + headH * .39;
      const width = Math.min(headW * .82, (580 - shoulder) * prop.image.width / prop.image.height);
      put(prop, 360, shoulder + width * prop.image.height / prop.image.width / 2, width);
    }
    if (head) put(head, 360, headY, headW);
    if (head && face) {
      const [x, y] = head.asset.faceAnchor ?? [.5, .55];
      const ratio = face.asset.faceRatio ?? (face.asset.id === "wojak-face" ? .54 : .65);
      const span = head.asset.faceSpan ?? 1;
      const [top, bottom] = head.asset.faceLimit ?? [.08, .94];
      const width = Math.min(headW * ratio * span, 2 * headH * Math.min(y - top, bottom - y) * face.image.width / face.image.height);
      const anchor = edits.get("0:" + head.asset.id) ?? unchanged;
      const dx = headW * (x - .5) * anchor.scale;
      const dy = headH * (y - .5) * anchor.scale;
      const cos = Math.cos(anchor.angle), sin = Math.sin(anchor.angle);
      put(face, 360 + anchor.x + dx * cos - dy * sin,
        headY + anchor.y + dx * sin + dy * cos, width * anchor.scale, anchor.angle);
    }
    if (!head && face) {
      put(face, 360, prop ? 270 : 340, Math.min(250, 245 * face.image.width / face.image.height));
    }
    if (prop && (!head || fullBody || prop.asset.id !== "chill-body")) {
      const type = prop.asset.propStyle;
      const hair = type === "wig", makeup = type === "makeup";
      if (type === "paired-arms") {
        const width = head ? Math.min(620, Math.max(392, headW * 1.60)) : 450;
        put(prop, 360, head ? headY + headH * .33 : face ? 395 : 352, width);
      } else if (type === "cap") {
        const span = head?.asset.faceSpan ?? 1;
        const [ax, ay] = head?.asset.faceAnchor ?? [.5, .55];
        const width = head ? Math.min(320, headW * (fullBody ? span * .86 : .80)) : 190;
        const height = width * prop.image.height / prop.image.width;
        const anchor = head ? edits.get("0:" + head.asset.id) ?? unchanged : unchanged;
        const dx = (headW * (ax - .5)) * anchor.scale;
        const crown = (fullBody ? headH * (ay - .5) - height * .32 : -headH * .34);
        const centerY = head ? Math.max(height / 2 + 12, headY + crown - height * .28) : face ? 180 : 214;
        const dy = (centerY - headY) * anchor.scale;
        const cos = Math.cos(anchor.angle), sin = Math.sin(anchor.angle);
        put(prop, 360 + anchor.x + dx * cos - dy * sin, headY + anchor.y + dx * sin + dy * cos,
          width * anchor.scale, anchor.angle);
      } else if (head && (hair || makeup)) {
        const [ax, ay] = head.asset.faceAnchor ?? [.5, .55];
        const headEdit = edits.get("0:" + head.asset.id) ?? unchanged;
        const span = head.asset.faceSpan ?? 1;
        const ratio = hair ? 1.04 : .65;
        const width = Math.min(headW * span * ratio, (hair ? 287 : 94) * prop.image.width / prop.image.height);
        const axOffset = headW * (ax - .5);
        const ayOffset = headH * (ay - .5) - width * (hair ? .29 : .14);
        const cos = Math.cos(headEdit.angle), sin = Math.sin(headEdit.angle);
        put(prop, 360 + headEdit.x + (axOffset * cos - ayOffset * sin) * headEdit.scale,
          headY + headEdit.y + (axOffset * sin + ayOffset * cos) * headEdit.scale,
          width * headEdit.scale, headEdit.angle);
      } else {
        const width = head ? Math.min(165, 200 * prop.image.width / prop.image.height)
          : Math.min(280, 260 * prop.image.width / prop.image.height);
        put(prop, 360 + headW * .42, head ? headY + headH * .44 : face ? 493 : 352, width);
      }
    }
    if (caption) put(caption, 360, 637, Math.min(486, 104 * caption.image.width / caption.image.height));
    return placed;
  }

  function paint(surface, pieces, selected = null) {
    const context = surface.getContext("2d");
    context.clearRect(0, 0, size, size);
    const background = pieces[backgroundIndex];
    if (background) context.drawImage(background.image, 0, 0, size, size);
    const placed = layout(pieces);
    for (const part of placed) {
      const {x, y, angle, width, height} = part;
      context.save();
      context.translate(x, y);
      context.rotate(angle);
      const image = part.index === 3 && !part.asset.originalColor ? captionImage(part.image) : part.image;
      context.drawImage(image, -width / 2, -height / 2, width, height);
      context.restore();
    }
    const active = placed.find(part => part.index === selected);
    if (active) drawHandles(context, active);
    return placed;
  }

  function drawHandles(context, part) {
    const w = part.width / 2, h = part.height / 2;
    context.save();
    context.translate(part.x, part.y);
    context.rotate(part.angle);
    context.strokeStyle = "#332854";
    context.lineWidth = 2;
    context.setLineDash([6, 4]);
    context.strokeRect(-w, -h, 2 * w, 2 * h);
    context.setLineDash([]);
    context.beginPath();
    context.moveTo(0, -h);
    context.lineTo(0, -h - rotationGap);
    context.stroke();
    context.fillStyle = "#dafc60";
    context.fillRect(w - handleRadius, h - handleRadius, handleRadius * 2, handleRadius * 2);
    context.strokeRect(w - handleRadius, h - handleRadius, handleRadius * 2, handleRadius * 2);
    context.beginPath();
    context.arc(0, -h - rotationGap, handleRadius, 0, 2 * Math.PI);
    context.fill();
    context.stroke();
    context.restore();
  }

  function showPreview(pieces) {
    visiblePieces = pieces;
    placedPieces = paint(canvas, pieces, focusedPart);
    reportTransform();
  }

  function controlledPart() {
    if (focusedPart === backgroundIndex) return undefined;
    const expected = isDone() ? selections[focusedPart]
      : focusedPart === step ? currentPart() : selections[focusedPart];
    return placedPieces.find(part => part.index === focusedPart && part.asset === expected);
  }

  function reportTransform() {
    const part = controlledPart();
    const transform = part && (edits.get(part.key) ?? unchanged);
    const degrees = part && part.angle * 180 / Math.PI;
    window.dispatchEvent(new CustomEvent("meme-transform-state", {detail: part ? {
      part: part.key, x: Math.round(part.x), y: Math.round(part.y),
      size: Math.round(100 * transform.scale), angle: Math.round(((degrees % 360) + 540) % 360 - 180),
    } : null}));
  }

  window.addEventListener("meme-transform-query", reportTransform);
  window.addEventListener("meme-transform-edit", event => {
    const {part: key, field, value} = event.detail ?? {};
    const part = controlledPart();
    if (!part || part.key !== key || !Number.isFinite(value)) return;
    const edit = {...(edits.get(key) ?? unchanged)};
    const clamp = (number, min, max) => Math.max(min, Math.min(max, number));
    if (field === "x" || field === "y") {
      edit[field] += clamp(value, 20, size - 20) - part[field];
    } else if (field === "size") {
      edit.scale = clamp(value / 100, .18, 3.5);
    } else if (field === "angle") {
      edit.angle = (edit.angle + clamp(value, -180, 180) * Math.PI / 180 - part.angle) % (2 * Math.PI);
    } else return;
    stopSlide();
    gesture = null;
    edits.set(key, edit);
    showPreview(visiblePieces);
  });

  function localPoint(point, part) {
    const dx = point.x - part.x, dy = point.y - part.y;
    const cos = Math.cos(part.angle), sin = Math.sin(part.angle);
    return {x: dx * cos + dy * sin, y: -dx * sin + dy * cos};
  }

  function partAt(point) {
    return [...placedPieces].reverse().find(part => {
      const local = localPoint(point, part);
      const u = local.x / part.width + .5, v = local.y / part.height + .5;
      if (u < 0 || u >= 1 || v < 0 || v >= 1) return false;
      const {width, height} = part.image;
      if (!alphaMasks.has(part.image)) {
        alphaMasks.set(part.image, part.image.getContext("2d").getImageData(0, 0, width, height).data);
      }
      return alphaMasks.get(part.image)[(Math.floor(v * height) * width + Math.floor(u * width)) * 4 + 3] > 35;
    });
  }

  function canvasPoint(event) {
    const bounds = canvas.getBoundingClientRect();
    return {x: (event.clientX - bounds.x) * size / bounds.width, y: (event.clientY - bounds.y) * size / bounds.height};
  }

  function startEdit(event) {
    if (event.button !== 0 || !event.isPrimary) return;
    stopSlide();
    const point = canvasPoint(event);
    let part = placedPieces.find(piece => piece.index === focusedPart);
    let mode;
    if (part) {
      const local = localPoint(point, part);
      const tolerance = Math.max(handleRadius + 6, 11 * size / canvas.clientWidth);
      if (Math.hypot(local.x, local.y + part.height / 2 + rotationGap) <= tolerance) mode = "rotate";
      else if (Math.hypot(local.x - part.width / 2, local.y - part.height / 2) <= tolerance) mode = "scale";
    }
    if (!mode) {
      part = partAt(point);
      if (!part) return;
      mode = "move";
    }
    gesture = {pointer: event.pointerId, point, mode, part, edit: edits.get(part.key) ?? unchanged};
    focusedPart = part.index;
    showPreview(visiblePieces);
    canvas.setPointerCapture(event.pointerId);
  }

  function moveEdit(event) {
    if (gesture?.pointer !== event.pointerId || !gesture.part) return;
    const {part, edit, point: start, mode} = gesture;
    const point = canvasPoint(event);
    const next = {...edit};
    if (mode === "move") {
      const x = Math.min(size - 20, Math.max(20, part.x + point.x - start.x));
      const y = Math.min(size - 20, Math.max(20, part.y + point.y - start.y));
      next.x += x - part.x;
      next.y += y - part.y;
    } else if (mode === "scale") {
      const from = Math.max(1, Math.hypot(start.x - part.x, start.y - part.y));
      const to = Math.hypot(point.x - part.x, point.y - part.y);
      next.scale = Math.max(.18, Math.min(3.5, edit.scale * to / from));
    } else {
      next.angle += Math.atan2(point.y - part.y, point.x - part.x)
        - Math.atan2(start.y - part.y, start.x - part.x);
    }
    edits.set(part.key, next);
    showPreview(visiblePieces);
  }

  function previewParts() {
    const parts = [...selections];
    if (!isDone()) parts[step] = currentPart();
    return parts;
  }

  function stopSlide() {
    for (const animation of slideAnimations) animation.cancel();
    slideAnimations = [];
    outgoing.hidden = true;
  }

  async function renderPreview(direction = 0) {
    const revision = ++previewRevision;
    stopSlide();
    try {
      const pieces = await loadParts(previewParts());
      if (revision !== previewRevision) return;
      if (!direction || reducedMotion.matches) {
        showPreview(pieces);
        return;
      }
      paint(outgoing, visiblePieces);
      outgoing.hidden = false;
      showPreview(pieces);
      const offset = direction * 100;
      const timing = {duration: 275, easing: "cubic-bezier(.22,.68,.32,1)", fill: "both"};
      slideAnimations = [
        outgoing.animate([{transform: "translateY(0)"}, {transform: `translateY(${-offset}%)`}], timing),
        canvas.animate([{transform: `translateY(${offset}%)`}, {transform: "translateY(0)"}], timing)
      ];
      await Promise.allSettled(slideAnimations.map(animation => animation.finished));
    } catch {
      if (revision === previewRevision) status("This part could not load. Try another one.");
    } finally {
      if (revision === previewRevision) stopSlide();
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
    thumbnailObserver.disconnect();
    options.replaceChildren(...stage.items.map((item, destination) => {
      const tile = button("", () => selectPart(destination));
      tile.className = "option";
      tile.setAttribute("aria-label", item?.name ?? "No " + stage.label.toLowerCase());
      tile.setAttribute("aria-pressed", String(destination === index));
      if (item) {
        const image = document.createElement("img");
        image.alt = "";
        image.dataset.assetId = item.id;
        tile.append(image);
      } else {
        const icon = document.createElement("span");
        icon.className = "none-icon";
        icon.setAttribute("aria-hidden", "true");
        tile.append(icon);
      }
      return tile;
    }));
    const selected = options.children[index];
    options.scrollTop = Math.max(0, selected.offsetTop - (options.clientHeight - selected.offsetHeight) / 2);
    element("part-name").textContent = selected.ariaLabel;
    options.querySelectorAll("img").forEach(image => thumbnailObserver.observe(image));
  }

  function selectPart(destination, direction = 0) {
    const previous = positions[step];
    if (previous === destination) return;
    const tile = options.children[destination];
    options.children[previous].setAttribute("aria-pressed", "false");
    tile.setAttribute("aria-pressed", "true");
    positions[step] = destination;
    element("part-name").textContent = tile.ariaLabel;
    if (direction) {
      if (options.contains(document.activeElement) && options !== document.activeElement) {
        tile.focus({preventScroll:true});
      }
      const {offsetTop, offsetHeight} = tile;
      if (offsetTop < options.scrollTop || offsetTop + offsetHeight > options.scrollTop + options.clientHeight) {
        const top = offsetTop - (options.clientHeight - offsetHeight) / 2;
        const smooth = Math.abs(destination - previous) === 1 && !reducedMotion.matches;
        options.scrollTo({top, behavior: smooth ? "smooth" : "auto"});
      }
    }
    focusedPart = step;
    gesture = null;
    reportTransform();
    status("");
    renderPreview(direction);
  }

  function refresh() {
    status("");
    focusedPart = isDone() ? selections.findLastIndex((part, index) => part && index !== backgroundIndex) : step;
    gesture = null;
    reportTransform();
    element("finish-actions").hidden = !isDone();
    element("forward").hidden = isDone();
    element("share-url").hidden = true;
    element("picker").hidden = isDone();
    element("back").hidden = step === 0;
    element("restart").hidden = !isDone();
    if (isDone()) thumbnailObserver.disconnect();
    else renderChoices();
    renderSteps();
    renderPreview();
  }

  function goTo(index) {
    if (index < 0 || index > furthest || index === step) return;
    step = index;
    refresh();
  }

  function advance(part) {
    selections[step] = part;
    if (step === furthest) furthest++;
    goTo(step + 1);
  }

  function remixUrl() {
    const parts = selections.map((asset, index) => {
      if (!asset) return null;
      const edit = edits.get(index + ":" + asset.id);
      if (!edit) return [asset.id];
      return [asset.id, ...[edit.x, edit.y, edit.scale, edit.angle].map(v => Math.round(v * 10000) / 10000)];
    });
    const result = new URL(location.pathname, location.origin);
    result.hash = "remix=" + encodeURIComponent(JSON.stringify(parts));
    return result.toString();
  }

  function openSharedRemix() {
    if (!location.hash.startsWith("#remix=")) return;
    try {
      const parts = JSON.parse(decodeURIComponent(location.hash.slice(7)));
      if (!Array.isArray(parts)) return;
      if (parts.length === partCount - 1) parts.push(["background-white"]);
      if (parts.length !== partCount) return;
      const found = parts.map((part, index) => {
        if (part === null) return 0;
        if (!Array.isArray(part) || typeof part[0] !== "string") return -1;
        const original = part[0];
        const id = index === 2 && armIds.includes(original) ? pairedArms.id
          : retiredParts.has(original) ? retiredParts.get(original) : original;
        if (id === null) return 0;
        return stages[index].items.findIndex(asset => asset?.id === id);
      });
      if (found.some(index => index < 0)) return;
      edits.clear();
      positions = found;
      selections = positions.map((position, index) => stages[index].items[position]);
      parts.forEach((part, index) => {
        if (!selections[index] || part?.length !== 5) return;
        const [, x, y, scale, angle] = part;
        if (![x, y, scale, angle].every(Number.isFinite) || scale < .18 || scale > 3.5
          || Math.abs(x) > size || Math.abs(y) > size) return;
        edits.set(index + ":" + selections[index].id, {x, y, scale, angle: angle % (2 * Math.PI)});
      });
      step = furthest = stages.length - 1;
      return true;
    } catch {
      // An invalid link leaves a new remix ready to start.
    }
  }

  async function share() {
    const url = remixUrl();
    const field = element("share-url");
    field.value = url;
    field.hidden = false;
    try {
      await navigator.clipboard.writeText(url);
      status("Remix link copied.");
    } catch {
      field.select();
      status("Copy this link to share your remix.");
    }
  }

  async function download() {
    const control = element("download");
    control.disabled = true;
    try {
      const surface = document.createElement("canvas");
      surface.width = surface.height = size;
      paint(surface, await loadParts([...selections]));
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

  element("download").addEventListener("click", download);
  element("share").addEventListener("click", share);
  element("forward").addEventListener("click", () => advance(currentPart()));
  element("back").addEventListener("click", () => goTo(step - 1));
  element("restart").addEventListener("click", () => {
    step = furthest = 0;
    selections = Array(partCount).fill(null);
    positions = Array(partCount).fill(0);
    edits.clear();
    if (location.hash.startsWith("#remix=")) history.replaceState(null, "", location.pathname);
    refresh();
  });
  document.addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented ||
        event.target.closest("input, textarea, select, [contenteditable]")) return;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      if (!event.repeat) goTo(step - 1);
      return;
    }
    if (isDone()) return;
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      const direction = event.key === "ArrowUp" ? -1 : 1;
      const count = stages[step].items.length;
      selectPart((positions[step] + direction + count) % count, direction);
      return;
    }
    if (event.key === "ArrowRight" ||
        (event.key === "Enter" && !event.target.closest("a, #back, #forward, #restart"))) {
      event.preventDefault();
      if (!event.repeat) advance(currentPart());
    }
  });
  canvas.addEventListener("pointerdown", startEdit);
  canvas.addEventListener("pointermove", moveEdit);
  canvas.addEventListener("lostpointercapture", () => { gesture = null; });
  window.addEventListener("hashchange", () => { if (openSharedRemix()) refresh(); });
  openSharedRemix();
  refresh();
})();
