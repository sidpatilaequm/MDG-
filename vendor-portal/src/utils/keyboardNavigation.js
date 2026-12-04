/**
 * Global Keyboard Navigation Utility for Vendor Portal
 *
 * Capabilities:
 * 1. Standard Tab / Shift+Tab keyboard accessibility across all buttons, inputs, selects, and links.
 * 2. Enterprise / ERP-style Enter key navigation: Pressing Enter inside any input or select
 *    automatically advances focus to the next input or button within the active form, modal, table, or card.
 * 3. Shift + Enter moves to the previous focusable element.
 * 4. Custom interactive elements (e.g. elements with role="button" or tabindex="0") can be
 *    activated with Enter / Space.
 * 5. Prevents accidental form submissions on Enter while typing in data fields.
 */

const FOCUSABLE_SELECTOR = [
  'input:not([type="hidden"]):not([disabled]):not([readonly])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'button:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
  'a[href]'
].join(', ');

function isElementVisible(el) {
  if (!el) return false;
  if (el.offsetParent === null && window.getComputedStyle(el).position !== 'fixed') {
    return false;
  }
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    return false;
  }
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) {
    return false;
  }
  return true;
}

function getFocusableElements(container) {
  const elements = Array.from((container || document).querySelectorAll(FOCUSABLE_SELECTOR));
  return elements.filter(isElementVisible);
}

function getNavigationScope(activeEl) {
  if (!activeEl) return document;

  // 1. If inside an active modal / dialog / wizard
  const modal = activeEl.closest('.modal-content, .custom-modal-content, [role="dialog"], .wizard-step, .wizard-container');
  if (modal) return modal;

  // 2. If inside an explicit form
  const form = activeEl.closest('form');
  if (form) return form;

  // 3. If inside a table (e.g. line items entry)
  const table = activeEl.closest('table, .table-responsive');
  if (table) return table;

  // 4. If inside a card / section
  const card = activeEl.closest('.card-body, .card, .screen');
  if (card) return card;

  return document;
}

function focusAndSelect(element) {
  if (!element) return;
  try {
    element.focus();
    if (element.select && ['text', 'number', 'password', 'search', 'email', 'tel', 'url'].includes((element.type || '').toLowerCase())) {
      element.select();
    }
    if (typeof element.scrollIntoView === 'function') {
      element.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  } catch (err) {
    console.debug('Failed to focus element', err);
  }
}

export function initGlobalKeyboardNavigation() {
  if (typeof document === 'undefined') return () => {};

  const handleKeyDown = (e) => {
    const target = e.target;
    if (!target) return;

    // A) ENTER KEY NAVIGATION (ERP Style)
    if (e.key === 'Enter') {
      const tagName = (target.tagName || '').toLowerCase();
      const type = (target.type || '').toLowerCase();

      // Don't intercept Enter on standard clickable buttons or submit buttons
      if (tagName === 'button' || type === 'submit' || type === 'button' || type === 'reset') {
        return;
      }

      // Don't intercept multiline textareas unless Shift/Ctrl is pressed or data attribute set
      if (tagName === 'textarea' && !e.ctrlKey && !e.metaKey && !target.hasAttribute('data-enter-next')) {
        return;
      }

      // If target is a custom interactive element with tabindex="0" and not an input
      if (target.getAttribute('tabindex') === '0' && tagName !== 'input' && tagName !== 'select') {
        e.preventDefault();
        target.click();
        return;
      }

      // Only handle inputs, selects, and textareas
      const isInput = tagName === 'input' || tagName === 'select' || (tagName === 'textarea' && (e.ctrlKey || target.hasAttribute('data-enter-next')));
      if (!isInput) return;

      // Prevent accidental early form submission
      e.preventDefault();

      const scope = getNavigationScope(target);
      const focusables = getFocusableElements(scope);

      const currentIndex = focusables.indexOf(target);
      if (currentIndex === -1) {
        // If not found in local scope, try document wide
        const docFocusables = getFocusableElements(document);
        const docIdx = docFocusables.indexOf(target);
        if (docIdx !== -1) {
          const nextTarget = e.shiftKey ? docFocusables[docIdx - 1] : docFocusables[docIdx + 1];
          if (nextTarget) {
            focusAndSelect(nextTarget);
          }
        }
        return;
      }

      if (e.shiftKey) {
        // Move backward
        if (currentIndex > 0) {
          focusAndSelect(focusables[currentIndex - 1]);
        }
      } else {
        // Move forward
        if (currentIndex < focusables.length - 1) {
          focusAndSelect(focusables[currentIndex + 1]);
        } else {
          // If we reached the end of the container, look for a submit button in the form
          const form = target.closest('form');
          if (form) {
            const submitBtn = form.querySelector('button[type="submit"], input[type="submit"]');
            if (submitBtn && isElementVisible(submitBtn)) {
              submitBtn.focus();
            }
          }
        }
      }
    }

    // B) SPACE KEY ON CUSTOM FOCUSABLE BUTTONS / DIVS
    if (e.key === ' ' || e.key === 'Spacebar') {
      const tagName = (target.tagName || '').toLowerCase();
      if (target.getAttribute('tabindex') === '0' && tagName !== 'input' && tagName !== 'textarea' && tagName !== 'button') {
        e.preventDefault();
        target.click();
      }
    }
  };

  document.addEventListener('keydown', handleKeyDown, true);

  return () => {
    document.removeEventListener('keydown', handleKeyDown, true);
  };
}
