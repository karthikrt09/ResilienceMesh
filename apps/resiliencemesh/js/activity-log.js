// Renders the observer's steps as a plain ordered list: what the coordinator did, what the
// visitor approved, and what FireScan returned. Concise evidence, not model reasoning.

const MARK = { info: "•", ok: "✓", warn: "!", error: "✕" };

/**
 * Replace the list's items with the given steps.
 *
 * :param list: The <ol> element.
 * :param steps: [{state, text}] from RiskObserver.
 */
export function renderActivity(list, steps) {
  const doc = list.ownerDocument;
  list.replaceChildren();
  for (const step of steps) {
    const item = doc.createElement("li");
    item.className = `activity-${step.state}`;
    const mark = doc.createElement("span");
    mark.className = "activity-mark";
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = MARK[step.state] || "•";
    item.append(mark, doc.createTextNode(` ${step.text}`));
    list.append(item);
  }
}
