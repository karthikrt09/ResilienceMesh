// The chat-first page layout (ADR-026), shared by every site. Page code only: the runtime's
// chat, consent cards and settings stay the runtime's own and unchanged.
//
// - Until the visitor's first message, the page shows a large ask box (the runtime's chat
//   input) under the heading; the conversation appears once a question is sent.
// - The page's verified result cards are placed into the conversation, after the consent
//   card that led to them. The runtime only ever appends to its message list, so cards stay
//   where they were put; "New chat" clears them with the rest.
// - A new question freezes the previous cards as plain copies, so the conversation keeps
//   its history while the live cards move on.
// - "Behind the scenes" is open beside the chat on wide screens and folded under it on
//   narrow ones; the ⚙ AI model button opens it at the AI model settings.
// - Once an answer is complete, the conversation keeps the start of its verified card in
//   view, even as the assistant's reply arrives under it, until the visitor scrolls or
//   asks again.

const WIDE = "(min-width: 901px)";

export class ChatLayout {
  /**
   * :param options: {root, behind, aiButton, aiSettings, suggestList, onSend}.
   *   root: the element the runtime booted in (#agent-app).
   *   behind: the <details> "Behind the scenes" panel.
   *   aiButton / aiSettings: the top bar's ⚙ AI model button and the settings <details>.
   *   suggestList: the place suggestion list, moved into the chat's input bar.
   *   runtimeDetails: where the runtime's "website actions connected" note moves to.
   *   placeholder: the ask box's hint.
   *   onSend(text): called just before the runtime sends a new question.
   */
  constructor({ root, behind, aiButton = null, aiSettings = null, suggestList = null, runtimeDetails = null, placeholder = "Ask about a California place", onSend = () => {} }) {
    this.root = root;
    this.behind = behind;
    this.aiSettings = aiSettings;
    this.onSend = onSend;
    this.doc = root.ownerDocument;
    this.view = this.doc.defaultView;
    this.msgs = root.querySelector("#ns-msgs");
    this.input = root.querySelector("#ns-input");
    this.sendButton = root.querySelector("#ns-send");
    this.inputBar = root.querySelector(".ns-inputbar");
    if (this.input) {
      this.input.setAttribute("aria-label", "Ask the assistant about a California place");
      // The runtime puts back its own idle placeholder after each turn; keep the page's.
      const idle = "Type a request…";
      const ask = placeholder;
      const keep = () => { if (this.input.placeholder === idle || !this.input.placeholder) this.input.placeholder = ask; };
      keep();
      new this.view.MutationObserver(keep).observe(this.input, { attributes: true, attributeFilter: ["placeholder"] });
    }
    if (suggestList && this.inputBar) this.inputBar.append(suggestList);
    // The runtime puts its list of this page's website actions above the chat; it is a
    // detail for the curious, so it goes with the other runtime details.
    const actionStatus = root.querySelector(".ns-chat > .ns-action-status");
    if (actionStatus && runtimeDetails) runtimeDetails.prepend(actionStatus);
    this.pinned = null;
    this.watchStarted();
    this.watchSends();
    this.watchPin();
    this.fitBehind();
    aiButton?.addEventListener("click", () => this.openSettings());
  }

  /**
   * Mark the page as started once the conversation has a visitor message, and as not
   * started again after "New chat".
   */
  watchStarted() {
    if (!this.msgs) return;
    const update = () => {
      this.root.dataset.started = this.msgs.querySelector(".ns-msg.user") ? "true" : "false";
    };
    new this.view.MutationObserver(update).observe(this.msgs, { childList: true });
    update();
  }

  /**
   * Tell the page about each new question before the runtime sends it. Steering messages
   * during a running turn are not new questions.
   */
  watchSends() {
    if (!this.inputBar || !this.input || !this.sendButton) return;
    const before = () => {
      const text = this.input.value.trim();
      if (!text || this.sendButton.disabled || this.sendButton.classList.contains("ns-send-steering")) return;
      this.pinned = null;
      this.onSend(text);
    };
    this.inputBar.addEventListener("click", (event) => {
      if (event.target.closest("#ns-send")) before();
    }, true);
    this.inputBar.addEventListener("keydown", (event) => {
      if (event.target === this.input && event.key === "Enter" && !event.isComposing && !event.shiftKey) before();
    }, true);
  }

  /**
   * Keep a revealed card's start in view while the runtime appends under it (the runtime
   * scrolls to the end after each append). The visitor's own scrolling ends this.
   */
  watchPin() {
    if (!this.msgs) return;
    new this.view.MutationObserver(() => {
      if (this.pinned) this.view.requestAnimationFrame(() => this.scrollToPinned());
    }).observe(this.msgs, { childList: true, subtree: true });
    const release = () => { this.pinned = null; };
    for (const type of ["wheel", "touchstart", "keydown", "mousedown"]) this.msgs.addEventListener(type, release, { passive: true });
  }

  /**
   * Scroll the conversation so the pinned card starts at its top.
   */
  scrollToPinned() {
    const card = this.pinned;
    if (!card || card.parentElement !== this.msgs || card.hidden) return;
    this.msgs.scrollTop += card.getBoundingClientRect().top - this.msgs.getBoundingClientRect().top - 8;
  }

  /**
   * Show the start of a complete answer: scroll the conversation to the card, and the page
   * to the conversation if it is out of view.
   *
   * :param card: A card placed in the conversation.
   */
  reveal(card) {
    if (!this.msgs || card?.parentElement !== this.msgs) return;
    this.pinned = card;
    this.scrollToPinned();
    const box = this.msgs.getBoundingClientRect();
    // Below the sticky top bar (about 64px), or not past the bottom of the screen.
    if (box.top < 64 || box.top > this.view.innerHeight - 120) this.view.scrollBy({ top: box.top - 72 });
  }

  /**
   * Run a callback once the question being sent shows in the conversation (the runtime may
   * add it a moment later, for example after checking the AI model settings), so a card
   * placed then sits under it. Called from onSend.
   *
   * :param callback: The function to run.
   * :param waitMs: The longest wait, after which the callback runs anyway.
   */
  whenAsked(callback, waitMs = 3000) {
    if (!this.msgs) { this.view.setTimeout(callback, 0); return; }
    const count = () => this.msgs.querySelectorAll(".ns-msg.user").length;
    const before = count();
    let done = false;
    let timer = 0;
    const watch = new this.view.MutationObserver(() => { if (count() > before) finish(); });
    const finish = () => {
      if (done) return;
      done = true;
      watch.disconnect();
      this.view.clearTimeout(timer);
      callback();
    };
    watch.observe(this.msgs, { childList: true });
    timer = this.view.setTimeout(finish, waitMs);
  }

  /**
   * Send what the box holds, as the Send button does.
   */
  send() {
    this.sendButton?.click();
  }

  /**
   * Open "Behind the scenes" beside the chat on wide screens, fold it on narrow ones.
   */
  fitBehind() {
    if (!this.behind || !this.view.matchMedia) return;
    const query = this.view.matchMedia(WIDE);
    // A link to a part of the panel (such as #holds) opens it on narrow screens too.
    const linked = () => {
      const id = decodeURIComponent(this.view.location.hash.slice(1));
      return Boolean(id) && Boolean(this.behind.querySelector(`[id="${id.replace(/"/g, "")}"]`));
    };
    const apply = () => { this.behind.open = query.matches || linked(); };
    apply();
    query.addEventListener?.("change", apply);
    this.view.addEventListener("hashchange", () => { if (linked()) this.behind.open = true; });
  }

  /**
   * Open the AI model settings, from the top bar's button.
   */
  openSettings() {
    if (this.behind) this.behind.open = true;
    if (!this.aiSettings) return;
    this.aiSettings.open = true;
    const summary = this.aiSettings.querySelector("summary");
    this.aiSettings.scrollIntoView({ behavior: "smooth", block: "start" });
    summary?.focus({ preventScroll: true });
  }

  /**
   * Put a verified card into the conversation, at its end, unless it is already there.
   *
   * :param card: The card element.
   */
  place(card) {
    if (!this.msgs || !card) return;
    const fresh = card.parentElement !== this.msgs;
    if (fresh) this.msgs.append(card);
    card.hidden = false;
    if (fresh) this.msgs.scrollTop = this.msgs.scrollHeight;
  }

  /**
   * Leave plain copies of the cards where they are in the conversation and take the live
   * cards out, for the next question. Copies keep the text but no ids, buttons or map.
   *
   * :param cards: The live card elements.
   */
  freeze(cards) {
    for (const card of cards) {
      if (!card || card.parentElement !== this.msgs) continue;
      const copy = card.cloneNode(true);
      copy.removeAttribute("id");
      copy.classList.add("verified-earlier");
      copy.removeAttribute("aria-labelledby");
      copy.setAttribute("aria-label", "Earlier verified result");
      for (const node of copy.querySelectorAll("[id]")) node.removeAttribute("id");
      for (const node of copy.querySelectorAll("[aria-labelledby], [aria-describedby], [aria-controls], [aria-live]")) {
        node.removeAttribute("aria-labelledby");
        node.removeAttribute("aria-describedby");
        node.removeAttribute("aria-controls");
        node.removeAttribute("aria-live");
      }
      for (const node of copy.querySelectorAll("button, select, .risk-map, .hold-section, [hidden]")) node.remove();
      for (const node of copy.querySelectorAll("[tabindex='-1']")) node.removeAttribute("tabindex");
      // Copies keep no landmarks, so the page never has two regions with one name.
      for (const node of copy.querySelectorAll("[role='region'], section")) {
        node.removeAttribute("role");
        node.removeAttribute("aria-label");
      }
      card.replaceWith(copy);
      card.hidden = true;
    }
  }
}
