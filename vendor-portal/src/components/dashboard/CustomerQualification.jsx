import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import FormField from '../common/FormField';
import { errText } from '../../utils/portalApi';

const OUTCOME_COLOR = { Qualified: 'success', 'Qualified with conditions': 'primary', Conditional: 'warning', 'Not qualified': 'danger', 'Do not appoint': 'danger' };

/**
 * Second half of the first step, below the documents: NDA and contract, the qualification questions the form doesn't already
 * cover, the document checklist and the scorecard. Only changed answers are sent, so sales and
 * finance can fill in their parts of the same request at the same time.
 * `part`: only the 'documents' or only the 'assessment' (questions and scorecard); both when left out.
 */
export default function CustomerQualification({ request, def: fullDef, editable, uploadingDoc, onUpload, onDeleteDoc, onView, onSaved, onStatus, part, flushers }) {
  const applied = !!request.application; // the customer answered the questions about their own business themselves
  const def = applied ? {
    ...fullDef,
    sections: fullDef.sections
      .map((s) => ({ ...s, groups: s.groups.map((g) => ({ ...g, questions: g.questions.filter((x) => fullDef.internal.includes(x.id)) })).filter((g) => g.questions.length) }))
      .filter((s) => s.groups.length),
  } : fullDef;
  const [q, setQ] = useState(request.qualification);
  const [open, setOpen] = useState('H');
  const [error, setError] = useState('');
  const pending = useRef({});
  const timer = useRef(null);
  const saving = useRef(null);
  const url = `/api/customer-master/requests/${request.id}/qualification`;

  const flush = () => {
    clearTimeout(timer.current);
    const patch = pending.current;
    if (Object.keys(patch).length === 0) return;
    pending.current = {};
    saving.current = axios.put(url, patch)
      .then((res) => {
        setError('');
        // Keep what was typed while the save was on its way.
        setQ((cur) => {
          const merged = { ...res.data };
          for (const part of Object.keys(pending.current)) {
            merged[part] = { ...merged[part] };
            for (const k of Object.keys(pending.current[part])) merged[part][k] = cur[part][k];
          }
          return merged;
        });
        onSaved(res.data);
        if (Object.keys(pending.current).length === 0) onStatus('All changes saved');
      })
      .catch((err) => {
        // Put the unsaved part back, so the next change sends it again.
        for (const [part, vals] of Object.entries(patch)) pending.current[part] = { ...vals, ...pending.current[part] };
        setError(errText(err, 'Not saved. Check your connection; your next change will try again.'));
        onStatus('Autosave failed');
      });
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => () => flushRef.current(), []); // leaving the tab saves what is still waiting
  useEffect(() => {
    if (!flushers) return undefined;
    const all = flushers.current;
    const key = part || 'all';
    // For the approve button: saves now, and says whether everything is in.
    all[key] = async () => { await saving.current; flushRef.current(); await saving.current; return Object.keys(pending.current).length === 0; };
    return () => { delete all[key]; };
  }, [flushers, part]);

  const change = (part, key, value) => {
    setQ((cur) => ({ ...cur, [part]: { ...cur[part], [key]: value } }));
    pending.current = { ...pending.current, [part]: { ...pending.current[part], [key]: value } };
    onStatus('Saving...');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => flushRef.current(), 700);
  };
  const answer = (id, patch) => change('answers', id, { ...(q.answers[id] || {}), ...patch });

  const docs = (code) => (request.documents || []).filter((d) => d.doc_type === code);
  const docRow = (d) => {
    const files = docs(d.code);
    const check = q.doc_checks[d.code] || '';
    const busy = uploadingDoc === d.code;
    return (
      <div key={d.code} className={`border rounded-3 p-3 mb-2 ${d.mandatory && files.length === 0 ? 'border-warning' : ''}`}>
        <div className="d-flex justify-content-between align-items-start gap-3 flex-wrap">
          <div>
            <div className="fw-semibold text-dark small">{d.name} {d.mandatory && <span className="text-danger">*</span>}</div>
            {files.map((f) => (
              <div key={f.id} className="small mt-1">
                <span className="me-2"><i className="fas fa-file-alt me-1 text-muted"></i>{f.file_name}</span>
                <button type="button" className="btn btn-sm btn-outline-secondary py-0" aria-label={`View ${f.file_name}`} onClick={() => onView({ id: f.id, title: `${d.name}: ${f.file_name}` })}><i className="fas fa-eye me-1"></i>View</button>
                {editable && (
                  <button type="button" className="btn btn-link btn-sm p-0 ms-2 text-danger" aria-label={`Remove ${f.file_name}`} onClick={() => onDeleteDoc(f.id)}>
                    <i className="fas fa-times"></i>
                  </button>
                )}
              </div>
            ))}
            {files.length === 0 && <div className="text-muted" style={{ fontSize: 11 }}>Not uploaded. PDF, PNG or JPG.</div>}
          </div>
          <div className="d-flex align-items-center gap-2">
            {!d.mandatory || files.length > 0 ? (
              <select className="form-select form-select-sm" style={{ width: 140 }} aria-label={`Check of ${d.name}`} value={check} disabled={!editable} onChange={(e) => change('doc_checks', d.code, e.target.value)}>
                <option value="">Not checked</option>
                {files.length > 0 && <option value="verified">Verified</option>}
                {!files.length && check === 'verified' && <option value="verified">Verified</option>}
                {!d.mandatory && <option value="na">Not applicable</option>}
              </select>
            ) : null}
            {editable && (
              <label className={`btn btn-sm btn-outline-primary mb-0 text-nowrap ${busy ? 'disabled' : ''}`}>
                {busy ? <span className="spinner-border spinner-border-sm"></span> : <><i className="fas fa-upload me-1"></i>{files.length ? 'Add file' : 'Upload'}</>}
                <input type="file" hidden accept=".pdf,.png,.jpg,.jpeg" disabled={busy} onChange={(e) => { onUpload(d.code, e.target.files?.[0]); e.target.value = ''; }} />
              </label>
            )}
          </div>
        </div>
      </div>
    );
  };

  const r = q.result;
  const color = OUTCOME_COLOR[r.outcome] || 'secondary';
  const panel = (id, title, right, body) => (
    <div className="border rounded-3 mb-2" key={id}>
      <button type="button" className="btn w-100 d-flex justify-content-between align-items-center px-3 py-2 text-start" aria-expanded={open === id} onClick={() => setOpen(open === id ? '' : id)}>
        <span className="fw-semibold text-dark">{title}</span>
        <span className="small text-muted">{right}<i className={`fas fa-chevron-${open === id ? 'up' : 'down'} ms-3`}></i></span>
      </button>
      {open === id && <div className="px-3 pb-3 border-top pt-3">{body}</div>}
    </div>
  );

  return (
    <div>
      {part !== 'assessment' && (<>
      <h5 className="fw-bold mb-1 text-dark">NDA and contract</h5>
      <p className="text-muted small mb-3">{applied ? 'Uploaded by the customer.' : 'Both must be uploaded before the request can be submitted.'}</p>
      {def.documents.filter((d) => d.mandatory).map(docRow)}
      </>)}
      {part === 'documents' && error && <div className="alert alert-danger py-2 small">{error}</div>}

      {part !== 'documents' && (<>
      <h5 className="fw-bold mb-1 text-dark mt-4">{applied ? 'Our assessment' : 'Qualification questionnaire'}</h5>
      <p className="text-muted small mb-3">
        {applied ? 'For us only; the customer does not see this. Optional.' : "Only what the other steps don't already ask. Optional, and it can still be filled in while the request is under review."} {q.answered} of {q.questions} answered.
      </p>
      {error && <div className="alert alert-danger py-2 small">{error}</div>}

      {def.sections.map((s) => {
        const ids = s.groups.flatMap((g) => g.questions.map((x) => x.id));
        return panel(s.id, s.title, `${s.owner} · ${ids.filter((id) => q.answers[id]?.v).length}/${ids.length}`, s.groups.map((g) => (
          <div key={g.title || s.id} className="mb-3">
            {g.title && <div className="text-uppercase text-muted fw-bold mb-2" style={{ fontSize: 11, letterSpacing: 1 }}>{g.title}</div>}
            <div className="row g-3">
              {g.questions.map((x) => (
                <React.Fragment key={x.id}>
                  <FormField col="col-md-6" label={x.label} hint={x.hint} disabled={!editable} value={q.answers[x.id]?.v} maxLength={4000}
                    area={x.kind === 'area'} type={x.kind === 'date' ? 'date' : 'text'} inputMode={x.kind === 'number' ? 'decimal' : undefined}
                    options={x.kind === 'choice' ? x.options.map((o) => [o, o]) : undefined} onChange={(v) => answer(x.id, { v })} />
                  {x.details && q.answers[x.id]?.v && (
                    <FormField col="col-md-6" label={x.details} disabled={!editable} value={q.answers[x.id]?.d} maxLength={4000} onChange={(d) => answer(x.id, { d })} />
                  )}
                </React.Fragment>
              ))}
            </div>
          </div>
        )));
      })}

      </>)}

      {part === 'documents' ? (<>
        <h5 className="fw-bold mb-3 text-dark mt-4">Supporting documents</h5>
        {def.documents.filter((d) => !d.mandatory && (docs(d.code).length || !fullDef.internal_docs.includes(d.code))).map(docRow)}
      </>) : !part && panel('docs', 'E. Supporting documents', `${def.documents.filter((d) => !d.mandatory && docs(d.code).length).length}/${def.documents.filter((d) => !d.mandatory).length} uploaded`, (
        <>
          <p className="text-muted small">GST, PAN, incorporation, Udyam and cheque are at the top of this step. You can add several files to one item, for example three years of accounts.</p>
          {def.documents.filter((d) => !d.mandatory).map(docRow)}
        </>
      ))}

      {part !== 'documents' && (<>
      {panel('score', 'F. Scorecard', r.outcome || `${r.scored}/${r.criteria} scored`, (
        <>
          <p className="text-muted small">Score each line from 1 (poor) to 5 (excellent).</p>
          <div className="table-responsive">
            <table className="table table-sm align-middle small">
              <thead className="table-light"><tr><th>Function</th><th>Criterion</th><th className="text-end">Weight</th><th style={{ width: 190 }}>Score</th><th className="text-end">Weighted</th></tr></thead>
              <tbody>
                {def.scorecard.map((c) => {
                  const v = q.scores[c.id] || '';
                  return (
                    <tr key={c.id}>
                      <td className="text-muted">{c.function}</td>
                      <td>{c.criterion}</td>
                      <td className="text-end">{c.weight}</td>
                      <td>
                        <div className="btn-group btn-group-sm" role="group" aria-label={c.criterion}>
                          {[1, 2, 3, 4, 5].map((n) => (
                            <button key={n} type="button" disabled={!editable} aria-pressed={v === n} className={`btn ${v === n ? 'btn-primary' : 'btn-outline-secondary'}`} onClick={() => change('scores', c.id, v === n ? '' : n)}>{n}</button>
                          ))}
                        </div>
                      </td>
                      <td className="text-end fw-semibold">{v ? ((c.weight * v) / 5).toFixed(1) : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="text-uppercase text-muted fw-bold mb-2" style={{ fontSize: 11, letterSpacing: 1 }}>Knock-out conditions</div>
          {def.knockouts.map((k) => (
            <div key={k.id} className="form-check small">
              <input className="form-check-input" type="checkbox" id={`ko-${k.id}`} disabled={!editable} checked={!!q.knockouts[k.id]} onChange={(e) => change('knockouts', k.id, e.target.checked)} />
              <label className="form-check-label" htmlFor={`ko-${k.id}`}>{k.label}</label>
            </div>
          ))}
        </>
      ))}

      <div className={`alert alert-${color} mt-3 mb-0 d-flex justify-content-between align-items-center flex-wrap gap-2`}>
        <div>
          <div className="fw-bold">{r.outcome ? `Suggested outcome: ${r.outcome}` : 'No suggested outcome yet'}</div>
          <div className="small">{r.advice || `Score all ${r.criteria} lines to see it. ${r.scored} scored so far.`}</div>
          {r.knockouts.length > 0 && <div className="small">{r.knockouts.join('; ')}.</div>}
        </div>
        <div className="fs-4 fw-bold">{r.total}<span className="fs-6 fw-normal"> / 100</span></div>
      </div>
      </>)}
    </div>
  );
}
