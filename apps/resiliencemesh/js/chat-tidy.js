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
