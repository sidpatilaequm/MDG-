import React from 'react';
import { REVIEW_FLOW } from '../data';

// Ported from become-a-supplier/app/become-a-supplier/components/SubmitSection.tsx
const SubmitSection = ({ readiness, onSubmit, busy, submitError }) => {
  const jump = (id) => () => {
    const el = document.getElementById(id);
    if (!el) return;
    (el.closest('.doc') || el.closest('.sec') || el).scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  // submitError is the raw backend statusMsg. Two shapes reach here, and they need different
  // treatment:
  //  - A genuine comma-joined list of short field names, e.g. "Missing required: a real contact
  //    email, entity type, data protection consent" (SupplierRegistrationService's own `missing`
  //    list) — safe to split on commas into separate list items.
  //  - A single prose sentence about one questionnaire question, e.g. 'Missing required: "Bank
  //    Details" row 2 is missing IFSC Code.' (QuestionnaireService.ValidationException, covers
  //    short_text/counter/table/choice questions alike) — these always wrap the question's prompt
  //    in literal quotes, and that prompt or a column label can itself contain a comma, so
  //    splitting on commas would wrongly fragment one sentence into garbled fake list items.
  //    Detected by the body starting with a quote and left intact as a single item.
  const hasColon = submitError && submitError.includes(':');
  const errorLabel = hasColon ? submitError.split(':')[0] : null;
  const errorBody = hasColon ? submitError.split(/:\s*/).slice(1).join(': ').trim() : '';
  const errorItems = !errorBody ? []
    : errorBody.startsWith('"') ? [errorBody]
    : errorBody.split(',').map((s) => s.trim()).filter(Boolean);

  return (
    <section className="sec" id="sec-submit">
      <div className="sh">
        <h2>Submit</h2>
        <span className="n">06</span>
      </div>
      <p className="sdesc">Four reviews, about ten working days. You are told at each step.</p>
      <ul className="flow">
        {REVIEW_FLOW.map((step) => (
          <li key={step.title}>
            <div className="ft">{step.title}</div>
            <div className="fs">{step.sub}</div>
          </li>
        ))}
      </ul>

      {submitError && (
        <div className="note red">
          {hasColon ? (
            <>
              <strong>{errorLabel}:</strong>
              <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                {errorItems.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </>
          ) : (
            submitError
          )}
        </div>
      )}

      <div style={{ marginTop: 16 }}>
        {readiness.canSubmit ? (
          <>
            <div className="note pine">
              <strong>Ready.</strong> Submitting releases your documents and details for review and locks the form.
              If a reviewer queries something, only that field reopens.
            </div>
            <div style={{ marginTop: 12 }}>
              <button className="btn sm" style={{ padding: '10px 18px' }} type="button" onClick={onSubmit} disabled={busy}>
                {busy ? 'Submitting…' : 'Submit for approval'}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="note amber">
              <strong>{readiness.gaps.length} left{readiness.bad ? `, ${readiness.bad} to fix` : ''}.</strong> Jump to any of them.
            </div>
            <div className="gaps">
              {readiness.gaps.map((g) => (
                <a key={g.id} onClick={jump(g.id)}>{g.name}</a>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
};

export default SubmitSection;
