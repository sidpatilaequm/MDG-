import React from 'react';

/**
 * Embeds the PLMS label service (a separate deployed app -- FastAPI + SQLite, reverse-proxied
 * under /plms/) inside the admin panel, next to Report Designer. Unlike Report Designer this
 * needs no SSO token hand-off: the label service has no login of its own by design (protected
 * at the network level, not per-user), so this is just a bare iframe.
 */
export default function AdminLabelDesigner() {
  return (
    <iframe
      title="Label Designer"
      src="https://nexdsupportal.in/plms/"
      style={{ width: '100%', height: 'calc(100vh - 120px)', border: 'none', borderRadius: 8 }}
    />
  );
}
