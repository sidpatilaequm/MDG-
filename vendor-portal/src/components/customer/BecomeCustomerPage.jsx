import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import '../supplier/supplier-form.css';
import DynamicQuestionsSection from '../supplier/components/DynamicQuestionsSection';
import { computeDynamicReadiness } from '../supplier/lib/validation';
import { errText } from '../../utils/portalApi';

const API = '/api/customer-apply';
const STORE = 'customer_application'; // this browser tab only: the secret token, and what was typed so far
const CONTACT = [
  ['contact_person', 'Contact person', { maxLength: 40, autoComplete: 'name' }, true],
  ['email', 'Email', { type: 'email', maxLength: 100, autoComplete: 'email' }, true],
  ['mobile', 'Mobile', { inputMode: 'tel', maxLength: 20, autoComplete: 'tel' }, true],
  ['phone', 'Landline', { inputMode: 'tel', maxLength: 20 }, false],
];

const readStore = () => {
  try { return JSON.parse(sessionStorage.getItem(STORE)) || {}; } catch { return {}; }
};

/** Public page behind "Become a Customer" on the login screen: documents first, then the Form Studio questionnaire. */
export default function BecomeCustomerPage() {
  const saved = useRef(readStore()).current;
  const [form, setForm] = useState(null); // documents and questions
  const [app, setApp] = useState(null); // uploaded documents and what is still missing
  const [loadError, setLoadError] = useState('');
  const [step, setStep] = useState(1);
  const [busyDocs, setBusyDocs] = useState([]);
  const [docErrors, setDocErrors] = useState({});
  const [contact, setContact] = useState(saved.contact || {});
  const [answers, setAnswers] = useState(saved.answers || {});
  const [declaration, setDeclaration] = useState(false);
  const [errors, setErrors] = useState({ fields: {}, questions: {}, message: '' });
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(null);
  const token = useRef(saved.token || '');
  const starting = useRef(null);
  const queue = useRef(Promise.resolve());

  const headers = () => ({ 'X-Application-Token': token.current });

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const { data } = await axios.get(`${API}/form`);
        if (!live) return;
        if (data.open && token.current) {
          try {
            const res = await axios.get(`${API}/application`, { headers: headers() });
            if (live) setApp(res.data);
          } catch (err) {
            if (![401, 409].includes(err.response?.status)) throw err;
            token.current = ''; // submitted or cleaned up: start fresh
            sessionStorage.removeItem(STORE);
            if (live) { setContact({}); setAnswers({}); }
          }
        }
        if (live) setForm(data);
      } catch (err) {
        if (live) setLoadError(errText(err, 'The form could not be loaded. Please try again in a few minutes.'));
      }
    })();
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (done || !form?.open) return;
    try { sessionStorage.setItem(STORE, JSON.stringify({ token: token.current, contact, answers })); } catch { /* private browsing */ }
  }, [contact, answers, app, done, form]);

  // The application is created with the first upload, so a visitor who only looks around leaves nothing behind.
  const ensureStarted = () => {
    if (token.current) return Promise.resolve();
    if (!starting.current) {
      starting.current = axios.post(`${API}/start`)
        .then((res) => { token.current = res.data.token; setApp(res.data); })
        .finally(() => { starting.current = null; });
    }
    return starting.current;
  };

  // One call at a time, so a slower earlier answer can't overwrite a newer one.
  const inTurn = (fn) => {
    const run = queue.current.then(fn, fn);
    queue.current = run.catch(() => {});
    return run;
  };

  const docAction = async (code, fn) => {
    setBusyDocs((b) => [...b, code]);
    setDocErrors((e) => ({ ...e, [code]: '' }));
    try {
      await inTurn(async () => { await ensureStarted(); setApp((await fn()).data); });
    } catch (err) {
      setDocErrors((e) => ({ ...e, [code]: errText(err, 'That did not work. Please try again.') }));
    } finally {
      setBusyDocs((b) => b.filter((x) => x !== code));
    }
  };
  const tooLarge = (file) => file.size > 10 * 1024 * 1024;
  const upload = (code, file) => {
    if (!file) return;
    if (tooLarge(file)) { setDocErrors((e) => ({ ...e, [code]: 'The file is larger than 10 MB.' })); return; }
    const body = new FormData();
    body.append('file', file);
    docAction(code, () => axios.post(`${API}/documents/${code}`, body, { headers: headers() }));
  };

  const setAnswer = (id, patch) => {
    setAnswers((a) => ({ ...a, [id]: { ...a[id], ...patch } }));
    setErrors((e) => ({ ...e, questions: { ...e.questions, [id]: undefined } }));
  };
  const uploadAnswerFile = async (id, file) => {
    if (tooLarge(file)) { setAnswer(id, { uploadStatus: 'error', textValue: '' }); return; }
    setAnswer(id, { uploadStatus: 'reading', fileName: file.name });
    const body = new FormData();
    body.append('file', file);
    try {
      await inTurn(async () => {
        await ensureStarted();
        const { data } = await axios.post(`${API}/question-file/${id}`, body, { headers: headers() });
        setAnswer(id, { uploadStatus: 'done', fileName: data.fileName, textValue: data.fileName });
      });
    } catch {
      setAnswer(id, { uploadStatus: 'error', fileName: '', textValue: '' });
    }
  };

  const goTo = (n) => { setStep(n); window.scrollTo({ top: 0 }); };
  const show = (id) => setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);

  const submit = async () => {
    const fields = {};
    CONTACT.forEach(([k, label, , must]) => { if (must && !String(contact[k] || '').trim()) fields[k] = `${label} is needed.`; });
    const gaps = computeDynamicReadiness(form.questionnaire, answers).gaps;
    const questions = Object.fromEntries(gaps.map((g) => [g.id.slice(2), 'This question needs an answer.']));
    if (!declaration) fields.declaration = 'Please confirm before submitting.';
    if (Object.keys(fields).length || gaps.length) {
      setErrors({ fields, questions, message: 'Please complete the marked fields.' });
      show(Object.keys(fields).some((k) => k !== 'declaration') ? 'contact' : gaps[0]?.id || 'declaration');
      return;
    }
    setSubmitting(true);
    setErrors({ fields: {}, questions: {}, message: '' });
    try {
      const { data } = await axios.post(`${API}/submit`, {
        processId: form.questionnaire.processId, ...contact, declaration,
        answers: Object.entries(answers).map(([id, a]) => ({ questionId: Number(id), textValue: a.textValue || null, optionIds: a.optionIds || [], rows: a.rows || [] })),
      }, { headers: headers() });
      sessionStorage.removeItem(STORE);
      setDone(data);
      window.scrollTo({ top: 0 });
    } catch (err) {
      const d = err.response?.data?.detail || {};
      setErrors({ fields: d.fields || {}, questions: d.questions || {}, message: errText(err, 'Your application could not be sent. Please try again.') });
      const first = Object.keys(d.questions || {})[0];
      if (d.documents) goTo(1);
      else if (d.fields) show(Object.keys(d.fields)[0] === 'declaration' ? 'declaration' : 'contact');
      else if (first) show(`q_${first}`);
    } finally {
      setSubmitting(false);
    }
  };

  const shell = (children, right) => (
    <div className="supplier-page">
      <div className="bar">
        <div className="bar-in">
          <div className="brand">
            <img src="/aequm-logo.png" alt="Aequm India Private Limited" style={{ height: 34, width: 'auto' }} />
            <div>
              <div className="b1">Become a customer</div>
              <div className="b2">Aequm India Private Limited</div>
            </div>
          </div>
          {right || <Link className="btn ghost sm" to="/login" style={{ textDecoration: 'none' }}>Back to sign in</Link>}
        </div>
      </div>
      <div style={{ maxWidth: 900, margin: '0 auto', padding: '24px 16px 80px' }}>{children}</div>
    </div>
  );
  const notice = (title, body) => shell(<section className="sec" style={{ textAlign: 'center', padding: '48px 24px' }}><h2 style={{ fontSize: 22 }}>{title}</h2><p className="sdesc" style={{ margin: 0 }}>{body}</p></section>);

  if (loadError) return notice('Something went wrong', loadError);
  if (!form) return shell(<p className="muted" style={{ textAlign: 'center', padding: 48 }}>Loading…</p>);
  if (!form.open) return notice('Applications are closed', 'We are not taking new customer applications at the moment. Please check back later.');
  if (done) {
    return notice('Thank you, your application was sent', (
      <>Your reference is <strong>{done.request_no}</strong>.<br />We will check your application and send the decision to <strong>{done.email}</strong>.</>
    ));
  }

  const gstRegistered = app?.gst_registered !== false;
  const main = form.documents.filter((d) => d.main && (gstRegistered || d.code !== 'gst_cert'));
  const more = form.documents.filter((d) => !d.main);
  const missing = app?.missing || main.filter((d) => !['inc_cert', 'msme_cert'].includes(d.code)).map((d) => d.code);
  const busy = busyDocs.length > 0;

  const docCard = (d) => {
    const files = (app?.documents || []).filter((f) => f.type === d.code);
    const needed = missing.includes(d.code);
    const working = busyDocs.includes(d.code);
    const verified = files.some((f) => f.check === 'verified');
    const unclear = files.some((f) => f.check === 'unclear');
    return (
      <div key={d.code} id={`doc_${d.code}`} className={`doc ${working ? 'reading' : files.length ? 'read' : ''}`}>
        <div className="dh">
          <div>
            <div className="dn">{d.name}</div>
            {d.hint && <div className="dm">{d.hint}</div>}
          </div>
          <span className={`pill ${files.length ? (verified ? 'p-pine' : 'p-grey') : needed ? 'p-red' : 'p-grey'}`}>
            {files.length ? (verified ? 'Verified' : 'Uploaded') : needed ? 'Needed' : 'If you have it'}
          </span>
        </div>
        {d.template && <a className="btn ghost sm" href={d.template} download style={{ display: 'inline-block', marginBottom: 10, textDecoration: 'none' }}>Download to sign</a>}
        {files.map((f) => (
          <div className="filerow" key={f.id}>
            <div className="fn">{f.name}</div>
            <div className="acts">
              <button type="button" className="btn ghost sm" disabled={working} aria-label={`Remove ${f.name}`} onClick={() => docAction(d.code, () => axios.delete(`${API}/documents/${f.id}`, { headers: headers() }))}>Remove</button>
            </div>
          </div>
        ))}
        {working ? (
          <div className="sm"><span className="spin" />{d.multiple ? 'Uploading…' : 'Reading and checking. This can take up to a minute.'}</div>
        ) : (!files.length || d.multiple) && (
          <label className="drop">
            <span>{files.length ? 'Add another file' : 'Choose a file'}</span>
            <input type="file" accept=".pdf,.jpg,.jpeg,.png" aria-label={`Upload ${d.name}`} onChange={(e) => { upload(d.code, e.target.files?.[0]); e.target.value = ''; }} />
          </label>
        )}
        {unclear && !working && <div className="fieldnote">We could not check this automatically. Please make sure it is the right document and easy to read. Our team will check it.</div>}
        {docErrors[d.code] && <div className="emsg on" role="alert">{docErrors[d.code]}</div>}
      </div>
    );
  };

  const stepTab = (n, label, enabled) => (
    <button type="button" className={`btn sm ${step === n ? '' : 'ghost'}`} aria-current={step === n ? 'step' : undefined} disabled={!enabled} onClick={() => goTo(n)}>{n}. {label}</button>
  );
  const ready = missing.length === 0 && !busy && !!app;
  const qErrors = Object.entries(errors.questions).filter(([, m]) => m);

  return shell(
    <>
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        {stepTab(1, 'Documents', true)}
        {stepTab(2, 'Questionnaire', ready)}
      </div>
      {errors.message && <div className="note red" role="alert" style={{ margin: '0 0 16px' }}>{errors.message}</div>}

      {step === 1 && (
        <>
          <section className="sec">
            <div className="sh"><h2>Your documents</h2></div>
            <p className="sdesc">PDF, JPG or PNG, up to 10 MB each. We read the details from them, so you don&apos;t have to type them.</p>
            <div style={{ marginBottom: 16 }}>
              <label style={{ marginBottom: 6 }}>Is your business registered for GST?</label>
              <div style={{ display: 'flex', gap: 8 }}>
                {[[true, 'Yes'], [false, 'No']].map(([v, label]) => (
                  <label className="chk" key={label} style={{ marginBottom: 0 }}>
                    <input type="radio" name="gst" checked={gstRegistered === v} disabled={busy || (app?.documents || []).some((f) => f.type === 'gst_cert')}
                      onChange={() => docAction('gst', () => axios.put(`${API}/gst`, { registered: v }, { headers: headers() }))} />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
              {docErrors.gst && <div className="emsg on" role="alert">{docErrors.gst}</div>}
            </div>
            <div className="docs-grid">{main.map(docCard)}</div>
          </section>
          <section className="sec">
            <div className="sh"><h2>More documents</h2></div>
            <p className="sdesc">Not required, but they help us decide faster. You can add several files to one item.</p>
            <div className="docs-grid">{more.map(docCard)}</div>
          </section>
          <button type="button" className="btn" disabled={!ready} onClick={() => goTo(2)}>Next: questionnaire</button>
          {!ready && (
            <p className="sm muted" style={{ marginTop: 8, textAlign: 'center' }}>
              {busy ? 'Please wait until the upload is finished.' : `Still needed: ${missing.map((c) => form.documents.find((d) => d.code === c)?.name || c).join(', ')}.`}
            </p>
          )}
        </>
      )}

      {step === 2 && (
        <>
          <section className="sec" id="contact">
            <div className="sh"><h2>Your contact details</h2></div>
            <p className="sdesc">We send the decision to this email address.</p>
            <div className="grid g2">
              {CONTACT.map(([k, label, props, must]) => (
                <div key={k}>
                  <label htmlFor={`c_${k}`}>{label} {must && <span className="req">*</span>}</label>
                  <input id={`c_${k}`} {...props} className={errors.fields[k] ? 'err' : ''} value={contact[k] || ''}
                    onChange={(e) => { setContact({ ...contact, [k]: e.target.value }); setErrors((x) => ({ ...x, fields: { ...x.fields, [k]: '' } })); }} />
                  {errors.fields[k] && <div className="emsg on" role="alert">{errors.fields[k]}</div>}
                </div>
              ))}
            </div>
          </section>
          <p className="sm muted" style={{ margin: '0 0 12px' }}>Questions marked <span className="req">*</span> must be answered. The others help us understand your business.</p>
          <DynamicQuestionsSection state={{ questionnaire: form.questionnaire, dynamicAnswers: answers }} setDynamicAnswer={setAnswer} uploadDynamicQuestionFile={uploadAnswerFile} errors={errors.questions} />
          <section className="sec" id="declaration">
            <label className="chk">
              <input type="checkbox" checked={declaration} onChange={(e) => { setDeclaration(e.target.checked); setErrors((x) => ({ ...x, fields: { ...x.fields, declaration: '' } })); }} />
              <span>The information and documents are correct and complete, and you may check them against official records for this application.</span>
            </label>
            {errors.fields.declaration && <div className="emsg on" role="alert">{errors.fields.declaration}</div>}
            {qErrors.length > 0 && (
              <p className="sm" style={{ color: 'var(--red)', marginTop: 12 }}>
                {qErrors.length} {qErrors.length === 1 ? 'question needs' : 'questions need'} your attention. <a href={`#q_${qErrors[0][0]}`} onClick={(e) => { e.preventDefault(); show(`q_${qErrors[0][0]}`); }}>Show the first one</a>
              </p>
            )}
            <button type="button" className="btn" style={{ marginTop: 16 }} disabled={submitting || busy || Object.values(answers).some((a) => a.uploadStatus === 'reading')} onClick={submit}>{submitting ? 'Sending…' : 'Submit application'}</button>
          </section>
        </>
      )}
    </>
  );
}
