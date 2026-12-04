import React from 'react';
import { getDocs } from '../data';
import DocCard from './DocCard';

// Ported from become-a-supplier/app/become-a-supplier/components/DocumentsSection.tsx
const DocumentsSection = ({ form }) => {
  const { state, readiness, ingestFile, removeDoc, setField } = form;
  const DOCS = getDocs(state.vendorType);

  return (
    <section className="sec" id="sec-docs">
      <div className="sh">
        <h2>Your documents</h2>
        <span className="n">02</span>
      </div>
      <p className="sdesc">
        Upload a document and its details appear underneath it, read automatically. Check each one against the
        paper in front of you — where we can, we also verify it against the official record.
      </p>
      <div className="docs-grid">
        {DOCS.map((doc) => (
          <DocCard
            key={doc.id}
            doc={doc}
            file={state.docs[doc.id]}
            fields={state.fields}
            src={state.src}
            errors={readiness.errors}
            crossChecks={doc.id === 'pan' || doc.id === 'gst' ? readiness.crossChecks : null}
            onFile={(file) => ingestFile(doc.id, file)}
            onRemove={() => removeDoc(doc.id)}
            onFieldChange={setField}
          />
        ))}
      </div>
    </section>
  );
};

export default DocumentsSection;
