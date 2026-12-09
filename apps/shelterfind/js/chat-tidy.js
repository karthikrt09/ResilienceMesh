// Shared by every site; tools/sync.mjs copies it to apps/<site>/js/chat-tidy.js.
// Edit this file, never a copy, then run `node tools/sync.mjs`.
//
// The runtime's keyless mock router (browser://mock) answers with its raw tool output,
// a long JSON string that means nothing to a visitor. This replaces such a reply in the
// chat with one plain sentence from the page, and keeps the raw output, unchanged, under
// a collapsed "Technical details". Only mock replies are touched: a real model's answer is
// left as it is. The runtime itself is not changed; this only edits the page's DOM.

export const MOCK_PREFIX = "(mock summary)";

/**
 * Whether a chat bubble holds a raw mock reply that has not been tidied yet.
 *
 * :param bubble: A chat message element.
 * :return: True to tidy it.
 */
export function isRawMockReply(bubble) {
  return Boolean(bubble?.classList?.contains("bot"))
    && !bubble.classList.contains("ns-turn-status")
    && bubble.dataset.tidied !== "1"
    && String(bubble.textContent || "").trimStart().startsWith(MOCK_PREFIX);
}

/**
 * Replace a raw mock reply with a plain summary and a collapsed copy of the raw output.
 *
 * :param bubble: The chat message element.
 * :param summary: The plain sentence to show.
 */
export function tidyMockReply(bubble, summary) {
  const doc = bubble.ownerDocument;
  const raw = bubble.textContent;
  bubble.dataset.tidied = "1";
  bubble.classList.add("mock-tidied");
  bubble.replaceChildren();
  const badge = doc.createElement("span");
  badge.className = "mock-label";
  badge.textContent = "Demo assistant (mock, no AI model)";
  const text = doc.createElement("p");
  text.className = "mock-summary";
  text.textContent = summary;
  const details = doc.createElement("details");
  details.className = "mock-raw";
  const label = doc.createElement("summary");
  label.textContent = "Technical details (raw tool output)";
  const pre = doc.createElement("pre");
  pre.textContent = raw;
  details.append(label, pre);
  bubble.append(badge, text, details);
}

/**
 * Watch the chat and tidy each raw mock reply as the runtime adds it.
 *
 * :param messages: The #ns-msgs element.
 * :param summarize: Returns the plain sentence for the latest reply.
 * :return: The MutationObserver.
 */
export function watchMockReplies(messages, summarize) {
  const view = messages.ownerDocument.defaultView;
  const sweep = () => {
    for (const bubble of messages.querySelectorAll(".ns-msg.bot")) {
      if (isRawMockReply(bubble)) tidyMockReply(bubble, summarize());
    }
  };
  const observer = new view.MutationObserver(sweep);
  observer.observe(messages, { childList: true, subtree: true, characterData: true });
  sweep();
  return observer;
}

// A real model sometimes answers with UI markup instead of words: a "<cruse-ui …>" tag or
// a ```cruse-ui block. CRUSE is off on these sites (ADR-028), so the runtime shows such
// markup as raw text. Once the turn has ended, the page keeps any words before the markup,
// replaces the markup with one plain sentence and keeps it, unchanged, under "Technical
// details". The runtime is not changed.
const MARKUP = /<cruse-ui\b|```\s*cruse-ui/i;
export const MARKUP_NOTE = "The assistant also sent a layout this page does not draw. The verified results are in the cards above.";

/**
 * Whether a finished chat bubble holds model UI markup that has not been tidied yet.
 *
 * :param bubble: A chat message element.
 * :return: True to tidy it.
 */
export function isMarkupReply(bubble) {
  return Boolean(bubble?.classList?.contains("bot"))
    && !bubble.classList.contains("ns-turn-status")
    && bubble.dataset.tidied !== "1"
    && MARKUP.test(String(bubble.textContent || ""));
}

/**
 * Replace the markup in a reply with a plain note, keeping the words before it.
 *
 * :param bubble: The chat message element.
 */
export function tidyMarkupReply(bubble) {
  const doc = bubble.ownerDocument;
  const raw = String(bubble.textContent || "");
  const words = raw.slice(0, raw.search(MARKUP)).trim();
  bubble.dataset.tidied = "1";
  bubble.classList.add("markup-tidied");
  bubble.replaceChildren();
  if (words) {
    const lead = doc.createElement("p");
    lead.textContent = words;
    bubble.append(lead);
  }
  const note = doc.createElement("p");
  note.className = "mock-summary";
  note.textContent = MARKUP_NOTE;
  const details = doc.createElement("details");
  details.className = "mock-raw";
  const label = doc.createElement("summary");
  label.textContent = "Technical details (the assistant's raw reply)";
  const pre = doc.createElement("pre");
  pre.textContent = raw;
  details.append(label, pre);
  bubble.append(note, details);
}

/**
 * Tidy markup replies whenever a turn ends (the runtime streams into the bubble until then).
 *
 * :param messages: The #ns-msgs element.
 * :param inputBar: The runtime's .ns-inputbar, whose data-turn-active is "true" during a turn.
 * :return: The MutationObserver.
 */
export function watchMarkupReplies(messages, inputBar) {
  const view = messages.ownerDocument.defaultView;
  const sweep = () => {
    if (inputBar?.dataset.turnActive === "true") return;
    for (const bubble of messages.querySelectorAll(".ns-msg.bot")) {
      if (isMarkupReply(bubble)) tidyMarkupReply(bubble);
    }
  };
  const observer = new view.MutationObserver(sweep);
  if (inputBar) observer.observe(inputBar, { attributes: true, attributeFilter: ["data-turn-active"] });
  observer.observe(messages, { childList: true });
  sweep();
  return observer;
}
