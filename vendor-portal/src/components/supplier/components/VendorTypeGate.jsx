import React from 'react';
import { VENDOR_TYPES } from '../data';

// Step zero, ahead of everything else: which of the two document lists (getDocs in data.js) and
// which questionnaire process (fetched by vendorType) this application uses. Changing it after
// documents/answers exist wipes them — SET_VENDOR_TYPE (useSupplierForm.js) resets docs/fields/
// questionnaire on change, since a domestic doc's fields (GSTIN, IFSC, …) don't mean anything
// once foreign is picked, and vice versa — so we warn here rather than silently discard.
const VendorTypeGate = ({ form }) => {
  const { state, setVendorType } = form;
  const hasStartedFilling = Object.keys(state.docs).length > 0 || Object.keys(state.fields).length > 0;

  return (
    <section className="sec" id="sec-vendor-type">
      <div className="sh">
        <h2>Where is this company based?</h2>
        <span className="n">00</span>
      </div>
      <p className="sdesc">
        This decides which documents we ask for and how we verify them — an Indian company has GST, PAN and an
        IFSC-coded bank account we can check live; a company outside India doesn't, so we ask for a tax
        registration number and a SWIFT/BIC code instead and review them by hand.
      </p>
      <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
        {VENDOR_TYPES.map((vt) => (
          <label key={vt.id} className="radio" style={{ fontSize: 13.5 }}>
            <input
              type="radio"
              name="vendorType"
              checked={state.vendorType === vt.id}
              onChange={() => {
                if (state.vendorType === vt.id) return;
                if (hasStartedFilling && !window.confirm(
                  `Switching to "${vt.label}" clears the documents and answers you've already entered — they don't carry over. Continue?`
                )) return;
                setVendorType(vt.id);
              }}
            />
            <span>
              <strong>{vt.label}</strong> — {vt.desc}
            </span>
          </label>
        ))}
      </div>
    </section>
  );
};

export default VendorTypeGate;
