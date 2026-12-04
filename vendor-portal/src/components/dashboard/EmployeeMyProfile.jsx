import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { ACCESS_CATALOG, permKey, splitPermissions } from '../../access/catalog';
import PageHeader from '../common/PageHeader';

const authHeaders = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('auth_token')}` } });

// A row is hidden when it has no value: fields like manager or department depend on what an admin
// entered, and a page full of dashes reads as broken rather than as read-only.
const Field = ({ label, children }) => {
  if (children === null || children === undefined || children === '') return null;
  return (
    <>
      <dt className="col-sm-4 text-muted fw-normal">{label}</dt>
      <dd className="col-sm-8 fw-semibold">{children}</dd>
    </>
  );
};

const codeName = (v) => (v?.code ? (v.name ? `${v.name} (${v.code})` : v.code) : null);

const Card = ({ title, children }) => (
  <div className="card border-0 shadow-sm mb-3">
    <div className="card-body">
      <div className="fw-bold small text-uppercase text-muted mb-3">{title}</div>
      {children}
    </div>
  </div>
);

// Read-only view of the signed-in employee: who they are, the SAP context that shapes what they
// see, and the access role an admin gave them. Employees can't change any of it here.
export default function EmployeeMyProfile({ onBack }) {
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    axios.get('/api/employee/profile', authHeaders())
      .then((res) => setProfile(res.data))
      .catch((err) => setError(err.response?.data?.message || 'Could not load your profile.'));
  }, []);

  if (error) {
    return (
      <div className="screen fade-in-slide" style={{ maxWidth: 820, marginLeft: 0 }}>
        <PageHeader onBack={onBack} title="My profile" />
        <div className="alert alert-danger py-2 small">{error}</div>
      </div>
    );
  }
  if (!profile) {
    return <div className="fade-in-slide container-fluid py-4 text-muted small">Loading your profile…</div>;
  }

  const catalog = ACCESS_CATALOG.EMPLOYEE || [];
  const unrestricted = !Array.isArray(profile.permissions);
  const { companies } = splitPermissions(unrestricted ? [] : profile.permissions);
  const allowed = new Set(unrestricted ? [] : profile.permissions);
  const screens = catalog.filter((s) => unrestricted || allowed.has(permKey(s.key, 'view')));
  const initials = (profile.name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');

  return (
    <div className="fade-in-slide container-fluid py-4 text-start" style={{ maxWidth: 820, marginLeft: 0 }}>
      <PageHeader onBack={onBack} title="My profile" />

      <div className="d-flex align-items-center gap-3 mb-3">
        <div className="rounded-circle d-flex align-items-center justify-content-center fw-bold text-white"
          style={{ width: 56, height: 56, background: '#293383', fontSize: 20 }}>{initials}</div>
        <div>
          <h4 className="fw-bold mb-0" style={{ color: '#293383' }}>{profile.name}</h4>
          <div className="text-muted small">{[profile.designation, profile.department?.name].filter(Boolean).join(' · ') || profile.email}</div>
        </div>
      </div>

      <Card title="About you">
        <dl className="row small mb-0">
          <Field label="Email">{profile.email}</Field>
          <Field label="Phone">{profile.phone}</Field>
          <Field label="Employee code">{profile.employeeCode}</Field>
          <Field label="Designation">{profile.designation}</Field>
          <Field label="Department">{codeName(profile.department)}</Field>
          <Field label="Reports to">{profile.manager ? [profile.manager.name, profile.manager.email].filter(Boolean).join(' · ') || profile.manager.code : null}</Field>
        </dl>
      </Card>

      {(profile.company || profile.plant || profile.purchasingOrg) && (
        <Card title="Where you work in SAP">
          <dl className="row small mb-0">
            <Field label="Company">{codeName(profile.company)}</Field>
            <Field label="Plant">{codeName(profile.plant)}</Field>
            <Field label="Purchasing organisation">{codeName(profile.purchasingOrg)}</Field>
          </dl>
        </Card>
      )}

      <Card title="Your access">
        <div className="small mb-2">
          Role: <strong>{profile.roleName || 'No role assigned'}</strong>
        </div>
        {unrestricted ? (
          <div className="small text-muted">No role restricts your account, so you can see every screen and companies are not limited.</div>
        ) : (
          <>
            <div className="small text-muted mb-2">
              {companies.length ? `Limited to companies: ${companies.join(', ')}.` : 'Not limited to particular companies.'}
            </div>
            {screens.length === 0 && <div className="small text-muted">Your role does not include any screens yet.</div>}
            {screens.map((s) => (
              <div key={s.key} className="border rounded p-2 mb-2 bg-light">
                <div className="small fw-bold text-dark">{s.label}</div>
                <div className="d-flex flex-wrap gap-1 mt-1">
                  {s.actions.filter((a) => a.key === 'view' || allowed.has(permKey(s.key, a.key))).map((a) => (
                    <span key={a.key} className="badge bg-success-subtle text-success border border-success-subtle fw-normal">{a.label}</span>
                  ))}
                </div>
              </div>
            ))}
          </>
        )}
      </Card>

      <div className="small text-muted">
        These details come from HR and SAP and are managed by an admin. To correct something, contact your administrator.
      </div>
    </div>
  );
}
