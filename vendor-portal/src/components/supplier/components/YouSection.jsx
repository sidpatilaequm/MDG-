import React, { useState } from 'react';
import ContactCard from './ContactCard';

// Ported from become-a-supplier/app/become-a-supplier/components/YouSection.tsx. The
// AA-PUR-F-03-derived business-profile fields (business type, company type, directors,
// production facilities, machinery) that lived here were pulled per explicit request — that
// content now belongs to whatever the admin builds in the Questionnaire tab (see
// DynamicQuestionsSection), so this section is back to just the one thing no document can answer:
// who to actually contact. This used to collect up to two named contacts (name/designation/
// email/phone each, one marked primary); simplified down to a single required email since that's
// the only piece every downstream consumer (draft-code delivery, reviewer questions, orders,
// payment advice, the portal login) actually reads — c1_email stays that one required identity
// field, unchanged. A second contact is offered back here as a genuinely optional extra (not
// required to submit) for applicants who want a backup contact on file.
const YouSection = ({ form }) => {
  const { state, readiness, setField, setDpdpConsent } = form;
  const hasContact2 = !!(state.fields.c2_name || state.fields.c2_role || state.fields.c2_email || state.fields.c2_phone);
  const [showContact2, setShowContact2] = useState(hasContact2);

  const clearContact2 = () => {
    ['c2_name', 'c2_role', 'c2_email', 'c2_phone'].forEach((k) => setField(k, ''));
    setShowContact2(false);
  };

  return (
    <section className="sec" id="sec-you">
      <div className="sh">
        <h2>Who we deal with</h2>
        <span className="n">01</span>
      </div>
      <p className="sdesc">
        This is the primary email for your account — every notification (the draft code, questions from a
        reviewer, orders, payment advice) goes here, and it's what your portal login is created against.
      </p>

      <div>
        <label htmlFor="c1_email">Email <span className="req">*</span></label>
        <input
          id="c1_email"
          type="email"
          className={readiness.errors.c1_email ? 'err' : ''}
          value={state.fields.c1_email || ''}
          onChange={(e) => setField('c1_email', e.target.value)}
        />
        <div className={'emsg' + (readiness.errors.c1_email ? ' on' : '')}>{readiness.errors.c1_email}</div>
      </div>

      {showContact2 ? (
        <div style={{ marginTop: 16 }}>
          <ContactCard
            n={2}
            isPrimary={false}
            values={{ name: state.fields.c2_name || '', role: state.fields.c2_role || '', email: state.fields.c2_email || '', phone: state.fields.c2_phone || '' }}
            errors={readiness.errors}
            onFieldChange={setField}
            onRemove={clearContact2}
          />
        </div>
      ) : (
        <button type="button" className="btn ghost sm" style={{ marginTop: 16 }} onClick={() => setShowContact2(true)}>
          + Add a second contact
        </button>
      )}

      {!!state.fields.udyam && (
        <div className="note amber">
          You are registered as MSME, so payment falls due in 45 days under the MSMED Act.
        </div>
      )}

      <div style={{ marginTop: 16 }}>
        <div className="note">
          <p style={{ margin: 0 }}>
            I/We, the undersigned vendor/supplier, having read and understood the Privacy Notice provided by
            Ankit Group, hereby voluntarily give my/our consent to Ankit Group, including its holding, subsidiary
            and associate companies (collectively, "Ankit Group"), to collect, store, use, process and share
            within Ankit Group the personal data provided by me/us, including name, contact details, PAN, GST,
            bank account details, KYC documents, solely for the following purposes: vendor registration, contract
            management, payment processing, statutory and tax compliance, audit, and business communication.
          </p>
          <p style={{ margin: '10px 0 4px' }}>I/We understand that:</p>
          <ol style={{ margin: 0, paddingLeft: 18 }}>
            <li>
              the personal data will be processed only for the purposes stated above and retained only for as
              long as necessary for those purposes or as required by applicable law;
            </li>
            <li>
              Ankit Group shall implement reasonable security safeguards to protect the personal data in
              accordance with the Digital Personal Data Protection Act, 2023 and the rules made thereunder;
            </li>
            <li>
              I/We have the right to access, correct, update and request erasure of my/our personal data, and to
              nominate another person to exercise these rights;
            </li>
            <li>
              I/We may withdraw this consent at any time by contacting{' '}
              {/* TODO: real Data Protection Officer / Grievance Officer name + email, pending from Alok */}
              [Data Protection Officer / Grievance Officer name, email ID], and such withdrawal shall not affect
              the lawfulness of processing carried out before withdrawal;
            </li>
            <li>
              I/We may raise any grievance with the Grievance Officer named above, and, if unresolved, may
              approach the Data Protection Board of India.
            </li>
          </ol>
        </div>
        <label className="chk" style={{ marginTop: 10 }}>
          <input
            type="checkbox"
            id="dpdpConsent"
            checked={state.dpdpConsent}
            onChange={(e) => setDpdpConsent(e.target.checked)}
          />
          <span>I/We give consent to the collection, storage and processing of our personal data as described above.</span>
        </label>
        <div className="emsg" />
      </div>
    </section>
  );
};

export default YouSection;
