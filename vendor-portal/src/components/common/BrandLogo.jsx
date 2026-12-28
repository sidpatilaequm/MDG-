import React from 'react';

/**
 * MDGmanager logo: the house-and-puzzle mark beside the "MDGmanager" wordmark
 * (files in public/brand, from the Aequm sub-brands manual). `white` uses the white
 * wordmark for dark backgrounds; `markOnly` drops the wordmark.
 */
const BrandLogo = ({ height = 36, white = false, markOnly = false, style }) => (
  <span style={{ display: 'inline-flex', alignItems: 'center', gap: Math.round(height * 0.3), ...style }}>
    <img src="/brand/mdgmanager-mark.svg" alt={markOnly ? 'MDGmanager' : ''} style={{ height, width: 'auto', display: 'block' }} />
    {!markOnly && (
      <img
        src={white ? '/brand/mdgmanager-logo-white.svg' : '/brand/mdgmanager-logo.svg'}
        alt="MDGmanager"
        style={{ height: Math.round(height * 0.5), width: 'auto', display: 'block' }}
      />
    )}
  </span>
);

export default BrandLogo;
