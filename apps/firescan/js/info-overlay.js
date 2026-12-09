// The information overlay (ADR-027), shared by every site. Everything that is not the ask
// box or its answer lives here, so the page stays calm: about this demo and its AI, how it
// works, the AI model settings, the activity log, and each site's data and agent notes.
//
// A native <dialog> opened with showModal(): the page behind is dimmed (::backdrop), inert
// and unreachable by keyboard; Escape closes it and focus returns to the button that opened
// it. Tabs follow the WAI-ARIA tabs pattern (arrow keys, Home, End). Links to a tab's hash
// (for example #how) open the overlay at that tab.

export class InfoOverlay {
  /**
   * :param options: {dialog, openers, onOpen}.
   *   dialog: the <dialog> element. It holds [role=tablist] with [role=tab][data-tab] and
   *     [role=tabpanel][data-tab] panels with matching names.
   *   openers: elements with data-open-tab="<tab>" (any element; links work too).
   *   onOpen(tab): called after a tab is shown.
   */
  constructor({ dialog, openers = [], onOpen = () => {} }) {
    this.dialog = dialog;
    this.onOpen = onOpen;
    this.doc = dialog.ownerDocument;
    this.view = this.doc.defaultView;
    this.tabs = [...dialog.querySelectorAll("[role=tab][data-tab]")];
    this.panels = [...dialog.querySelectorAll("[role=tabpanel][data-tab]")];
    this.title = dialog.querySelector("[data-overlay-title]");
    this.returnFocus = null;
    for (const tab of this.tabs) {
      tab.addEventListener("click", () => this.show(tab.dataset.tab, { focusTab: true }));
      tab.addEventListener("keydown", (event) => this.onTabKey(event));
    }
    for (const opener of openers) {
      opener.addEventListener("click", (event) => {
        event.preventDefault();
        this.open(opener.dataset.openTab, opener);
      });
    }
    dialog.querySelector("[data-overlay-close]")?.addEventListener("click", () => this.close());
    // A click on the dimmed backdrop (outside the sheet) closes it.
    dialog.addEventListener("click", (event) => { if (event.target === dialog) this.close(); });
    dialog.addEventListener("close", () => {
      if (this.view.location.hash && this.panelFor(this.view.location.hash.slice(1))) {
        this.view.history.replaceState(null, "", this.view.location.pathname + this.view.location.search);
      }
      this.returnFocus?.focus?.({ preventScroll: true });
      this.returnFocus = null;
    });
    this.view.addEventListener("hashchange", () => this.fromHash());
    this.fromHash();
  }

  /**
   * The tab name a hash names: a tab's own name, or the id of an element in a panel.
   *
   * :param id: The hash without "#".
   * :return: The tab name, or "".
   */
  panelFor(id) {
    if (!id) return "";
    if (this.tabs.some((tab) => tab.dataset.tab === id)) return id;
    const target = this.doc.getElementById(id);
    const panel = target?.closest?.("[role=tabpanel][data-tab]");
    return panel && this.dialog.contains(panel) ? panel.dataset.tab : "";
  }

  /**
   * Open the overlay when the address names one of its tabs.
   */
  fromHash() {
    const tab = this.panelFor(this.view.location.hash.slice(1));
    if (tab) this.open(tab);
  }

  /**
   * Open the overlay at a tab.
   *
   * :param name: The tab name.
   * :param from: The element to give focus back to on close.
   */
  open(name, from = null) {
    this.returnFocus = from || this.doc.activeElement;
    if (!this.dialog.open) this.dialog.showModal();
    this.show(name || this.tabs[0]?.dataset.tab, { focusTab: true });
  }

  /**
   * Close the overlay.
   */
  close() {
    if (this.dialog.open) this.dialog.close();
  }

  /**
   * Show one tab's panel.
   *
   * :param name: The tab name.
   * :param options: {focusTab}: move focus to the tab.
   */
  show(name, { focusTab = false } = {}) {
    const tab = this.tabs.find((candidate) => candidate.dataset.tab === name) || this.tabs[0];
    if (!tab) return;
    for (const candidate of this.tabs) {
      const selected = candidate === tab;
      candidate.setAttribute("aria-selected", String(selected));
      candidate.tabIndex = selected ? 0 : -1;
    }
    for (const panel of this.panels) panel.hidden = panel.dataset.tab !== tab.dataset.tab;
    if (this.title) this.title.textContent = tab.dataset.title || tab.textContent.trim();
    if (focusTab) tab.focus({ preventScroll: true });
    this.onOpen(tab.dataset.tab);
  }

  /**
   * Arrow keys, Home and End move between tabs.
   *
   * :param event: The keydown event.
   */
  onTabKey(event) {
    const index = this.tabs.indexOf(event.currentTarget);
    const last = this.tabs.length - 1;
    const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const tab = this.tabs[(next + this.tabs.length) % this.tabs.length];
    this.show(tab.dataset.tab, { focusTab: true });
  }
}
