import React, { useState, useEffect } from 'react';
import axios from 'axios';

const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem('auth_token')}` });

/* One editable box per external service (FolderIt, Microvista, Entra ID, Google Workspace) —
   shows the credentials the backend is actually using right now (PlatformCredentialService,
   replacing what used to be a hardcoded constant / env var read once at boot) and saves changes
   straight back to it. Shared between AdminLauncher's Microsoft/Google Directory screen and
   AdminExcelMappings' "FolderIt" tab (credentials + sync settings, merged into one screen since
   they're both "how we talk to FolderIt" from an admin's point of view). */
function CredentialGroupCard({ title, desc, fields, onSave }) {
  const [values, setValues] = useState(() => Object.fromEntries(fields.map((f) => [f.key, f.value])));
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    setValues(Object.fromEntries(fields.map((f) => [f.key, f.value])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fields.map((f) => f.value).join('|')]);

  const save = async () => {
    setSaving(true);
    setStatus('');
    try {
      await onSave(values);
      setStatus('Saved.');
    } catch (err) {
      setStatus(err.response?.data?.detail || 'Could not save.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="card">
      <h2 className="card-head">{title}</h2>
      <div className="card-body">
        <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '0 0 14px' }}>{desc}</p>
        <div style={{ display: 'grid', gap: 14 }}>
          {fields.map((f) => (
            <label key={f.key} style={{ display: 'block' }}>
              <span style={{ display: 'block', fontFamily: 'var(--mono)', fontSize: 10.5, letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--muted)', marginBottom: 5 }}>
                {f.label}
              </span>
              <input
                className="field"
                style={{ width: '100%' }}
                value={values[f.key] ?? ''}
                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                spellCheck={false}
                autoComplete="off"
              />
            </label>
          ))}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 16 }}>
          <button className="btn" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
          {status && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{status}</span>}
        </div>
      </div>
    </section>
  );
}

const GROUP_META = {
  folderit: { title: 'FolderIt', desc: 'Used to file vendor certificates and other documents during onboarding.' },
  microvista: { title: 'Microvista', desc: 'Used to verify PAN, GSTIN, CIN, Udyam/MSME and bank details during KYC.' },
  azure: { title: 'Microsoft Entra ID', desc: "Tenant, client ID and secret for staff Microsoft sign-in. Redirect URI to register in Azure: this app's address + /api/auth/microsoft/callback." },
  google: { title: 'Google Workspace', desc: "Client ID, secret and (optional) Workspace domain for staff Google sign-in. Redirect URI to register in Google Cloud Console: this app's address + /api/auth/google/callback." },
};

// `group` is either a single key ("azure") or an array of keys (["azure", "google"]) — the
// Directory (SSO) page renders both providers' cards side by side on one page rather than each
// opening its own; every other caller still passes a single group and gets the original
// one-card behaviour.
export default function PlatformCredentialsPanel({ group }) {
  const groups = Array.isArray(group) ? group : [group];
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = () => {
    setError('');
    axios.get('/api/admin/platform-credentials', { headers: authHeaders() })
      .then((res) => setData(res.data))
      .catch((err) => setError(err.response?.data?.detail || 'Could not load credentials.'));
  };

  useEffect(load, []);

  const saveGroup = (g) => async (values) => {
    const payload = Object.fromEntries(Object.entries(values).map(([field, value]) => [`${g}.${field}`, value]));
    await axios.patch('/api/admin/platform-credentials', payload, { headers: authHeaders() });
    load();
  };

  if (error) return <div className="cfg"><div className="card"><div className="card-body"><p style={{ color: 'var(--iron)', fontSize: 13.5, margin: 0 }}>{error}</p></div></div></div>;
  if (!data) return <div className="cfg"><p style={{ color: 'var(--muted)', fontSize: 13 }}>Loading…</p></div>;

  return (
    <div className="cfg">
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(360px,1fr))' }}>
        {groups.map((g) => {
          const fields = Object.entries(data[g] || {}).map(([field, f]) => ({ key: field, label: f.label, value: f.value }));
          const meta = GROUP_META[g];
          return <CredentialGroupCard key={g} title={meta.title} desc={meta.desc} fields={fields} onSave={saveGroup(g)} />;
        })}
      </div>
    </div>
  );
}
