// Shared "is the viewer currently OTP-unlocked" state for <Masked>. sessionStorage is the store
// (not React context) deliberately: every <Masked> instance re-checks it fresh on click, so one
// field's OTP unlocks every other masked field on the page too, without any provider/context
// wiring between components that don't otherwise share a parent.
const KEY = 'unmask_unlock';

export function getUnlock() {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const { token, expiresAt } = JSON.parse(raw);
    if (!token || !expiresAt || new Date(expiresAt) <= new Date()) {
      sessionStorage.removeItem(KEY);
      return null;
    }
    return { token, expiresAt };
  } catch {
    return null;
  }
}

export function setUnlock(token, expiresAt) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ token, expiresAt }));
  } catch {
    // Private-mode/blocked storage: the OTP still worked, the viewer just has to re-verify for
    // the next field instead of staying unlocked for 10 minutes.
  }
}
