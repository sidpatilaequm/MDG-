import React from 'react';
import BackButton from './BackButton';

/**
 * The one page header every admin, employee and vendor screen uses: a plain "Back" link, then a
 * single title row -- title (with an optional grey subtitle) on the left, the page's own actions
 * (Refresh, Export, Upload...) on the right. Screens pass their existing action buttons in as
 * `actions`; they never draw their own title, eyebrow or back control.
 */
const PageHeader = ({ title, subtitle, onBack, actions, backLabel }) => (
  <header className="page-header text-start">
    {onBack && <BackButton onClick={onBack} label={backLabel || 'Back'} className="page-header__back" />}
    <div className="page-header__row">
      <div className="page-header__text">
        <h1 className="page-title">{title}</h1>
        {subtitle && <div className="page-subtitle">{subtitle}</div>}
      </div>
      {actions && <div className="page-header__actions">{actions}</div>}
    </div>
  </header>
);

export default PageHeader;
