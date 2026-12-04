// The backend answers an expired token with a plain 403 (it treats the request as anonymous
// instead of 401), so the browser can't rely on a status code to notice the session ended -- it
// reads the token's own expiry instead.

/** Expiry of a JWT in epoch millis, or null when it can't be read. */
export const tokenExpiresAt = (token) => {
  try {
    const part = String(token).split('.')[1];
    if (!part) return null;
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
    const exp = JSON.parse(json).exp;
    return typeof exp === 'number' ? exp * 1000 : null;
  } catch {
    return null;
  }
};

/** True only when the token carries an expiry that has passed. An unreadable token is left alone. */
export const isTokenExpired = (token, now = Date.now()) => {
  const at = tokenExpiresAt(token);
  return at !== null && at <= now;
};
