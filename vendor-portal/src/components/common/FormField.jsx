import React, { useId } from 'react';

/** One labelled input, select or text area, in the style of the customer and material forms. `options`: [[value, label]]. */
const FormField = ({ label, sap, required, hint, error, value, onChange, options, area, col = 'col-md-4', type = 'text', disabled, upper, placeholder = 'Select…', ...rest }) => {
  const id = useId();
  const shared = { id, value: value ?? '', disabled, 'aria-invalid': error ? true : undefined, onChange: (e) => onChange(upper ? e.target.value.toUpperCase() : e.target.value) };
  return (
    <div className={col}>
      <label htmlFor={id} className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
        <span>{label}{required && <span className="text-danger"> *</span>}</span>
        {sap && <code className="text-secondary" style={{ fontSize: 10 }}>{sap}</code>}
      </label>
      {options ? (
        <select className={`form-select form-select-sm ${error ? 'is-invalid' : ''}`} {...shared}>
          <option value="">{placeholder}</option>
          {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      ) : area ? (
        <textarea rows={2} className={`form-control form-control-sm ${error ? 'is-invalid' : ''}`} placeholder={rest.ph} maxLength={rest.maxLength} {...shared} />
      ) : (
        <input type={type} className={`form-control form-control-sm ${error ? 'is-invalid' : ''}`} placeholder={rest.ph} maxLength={rest.maxLength}
          inputMode={rest.inputMode} min={rest.min} autoComplete="off" {...shared} />
      )}
      {error ? <div className="text-danger mt-1" style={{ fontSize: 11 }}>{error}</div>
        : hint && <div className="text-muted mt-1" style={{ fontSize: 11 }}>{hint}</div>}
    </div>
  );
};

export default FormField;
