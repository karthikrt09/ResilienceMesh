// The "Agent sites" menu in the top bar: a disclosure button that shows the partner
// sites' links. It opens and closes on click, Enter or Space (the button's own behaviour),
// closes on Escape (focus returns to the button), on a click elsewhere and when focus leaves it.
export function setupNavMenu(toggle, list) {
  if (!toggle || !list) return;
  const setOpen = (open) => {
    toggle.setAttribute("aria-expanded", String(open));
    list.hidden = !open;
  };
  toggle.addEventListener("click", () => setOpen(list.hidden));
  const menu = toggle.parentElement;
  menu.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && !list.hidden) {
      setOpen(false);
      toggle.focus();
    }
  });
  menu.addEventListener("focusout", (ev) => {
    if (!menu.contains(ev.relatedTarget)) setOpen(false);
  });
  document.addEventListener("click", (ev) => {
    if (!menu.contains(ev.target)) setOpen(false);
  });
  // A link in the list opens a partner site; close the menu so it is not left open on return.
  list.addEventListener("click", (ev) => { if (ev.target.closest("a")) setOpen(false); });
}
