// Keeps ShelterFind's SIMULATED holds and their audit list in this browser's storage on
// ShelterFind's own origin (ADR-024). The page and ShelterFind's hold window (opened by a
// partner's request) share it, so a hold confirmed in the window shows on the page. No
// server, no personal details: only shelter ids, space counts, request ids, the calling
// site's origin and times.
import { declineHold, emptyState, placeHold, resetHolds, sanitizeState } from "./hold-rules.js";

export const STORAGE_KEY = "shelterfind.demoHolds.v1";

export class HoldStore {
  /**
   * :param storage: A Web Storage object (localStorage), or null for memory only.
   * :param clock: () => ISO time, for tests.
   */
  constructor(storage, clock = () => new Date().toISOString()) {
    this.storage = storage;
    this.clock = clock;
    this.memory = emptyState();
  }

  /**
   * The current state, read fresh each time (another window may have changed it).
   *
   * :return: {holds, audit, counter}.
   */
  read() {
    if (!this.storage) return this.memory;
    try {
      const text = this.storage.getItem(STORAGE_KEY);
      return text ? sanitizeState(JSON.parse(text)) : emptyState();
    } catch {
      return emptyState();
    }
  }

  /**
   * Save a state.
   *
   * :param state: The state.
   */
  write(state) {
    this.memory = state;
    if (!this.storage) return;
    this.storage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  /**
   * Place a hold under the rules (hold-rules.js) and save the change.
   *
   * :param request: {shelterId, spaces}.
   * :param context: {requestId, callerOrigin}.
   * :return: The receipt.
   */
  place(request, context) {
    const { state, receipt } = placeHold(this.read(), request, { ...context, at: this.clock() });
    this.write(state);
    return receipt;
  }

  /**
   * Record a cancel in the window.
   *
   * :param request: {shelterId, spaces}.
   * :param context: {requestId, callerOrigin}.
   * :return: The DECLINED receipt.
   */
  decline(request, context) {
    const { state, receipt } = declineHold(this.read(), request, { ...context, at: this.clock() });
    this.write(state);
    return receipt;
  }

  /**
   * Release every simulated hold.
   */
  reset() {
    this.write(resetHolds(this.read(), this.clock()));
  }
}
