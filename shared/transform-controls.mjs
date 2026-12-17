const fields = [
  ["size", "Size", 18, 350, "%"],
  ["x", "X position", 20, 700, ""],
  ["y", "Y position", 20, 700, ""],
  ["angle", "Rotation", -180, 180, "°"],
];

export function addTransformControls(send) {
  let part = null;
  const pending = new Map();
  const dragging = new Set();
  let scheduled;
  const panel = document.createElement("fieldset");
  panel.className = "transform-controls";
  panel.disabled = true;
  const legend = document.createElement("legend");
  legend.textContent = "Selected asset";
  panel.append(legend);
  const controls = new Map();

  function flush() {
    clearTimeout(scheduled);
    scheduled = undefined;
    for (const message of pending.values()) send(message);
    pending.clear();
  }

  for (const [field, label, min, max, unit] of fields) {
    const row = document.createElement("label");
    const caption = document.createElement("span");
    const output = document.createElement("output");
    const input = document.createElement("input");
    caption.textContent = label;
    output.textContent = "–";
    input.type = "range";
    input.min = min;
    input.max = max;
    input.dataset.transform = field;
    input.addEventListener("pointerdown", () => dragging.add(field));
    const finish = () => {
      dragging.delete(field);
      flush();
    };
    input.addEventListener("pointerup", finish);
    input.addEventListener("pointercancel", finish);
    input.addEventListener("change", finish);
    input.addEventListener("input", () => {
      if (!part) return;
      output.textContent = input.value + unit;
      pending.set(field, {type: "transform", part, field, value: input.valueAsNumber});
      if (!scheduled) scheduled = setTimeout(flush, 50);
    });
    row.append(caption, output, input);
    panel.append(row);
    controls.set(field, {input, output, unit});
  }
  document.querySelector("main").after(panel);

  return state => {
    const nextPart = typeof state?.part === "string" ? state.part : null;
    if (nextPart !== part) {
      dragging.clear();
      pending.clear();
    }
    part = nextPart;
    panel.disabled = !part;
    for (const [field, {input, output, unit}] of controls) {
      if (!part) output.textContent = "–";
      else if (!dragging.has(field) && !pending.has(field) && Number.isFinite(state[field])) {
        input.value = state[field];
        output.textContent = state[field] + unit;
      }
    }
  };
}
