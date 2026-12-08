import axios from 'axios';

// Screens served by WorkFlow that need the portal login. Their calls were written without an
// Authorization header, so it's added here, for these paths only.
const GUARDED = ['/api/customer-master', '/api/skus', '/api/material-hierarchies', '/api/transport', '/api/workflows', '/api/requests', '/api/stages',
  '/api/messages', '/api/auth/me', '/api/email-templates', '/api/report-schedules', '/api/budget/', '/api/bom', '/api/materials', '/api/locations',
  '/api/vendor/', '/api/employee/quote-comparison', '/api/employee/award-quote'];

export const installPortalAuth = () => {
  axios.interceptors.request.use((config) => {
    const token = localStorage.getItem('auth_token');
    if (token && !config.headers?.Authorization && GUARDED.some((p) => String(config.url || '').startsWith(p))) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  });
};

/** The server's own message for a failed call, ready to show. */
export const errText = (err, fallback = 'Something went wrong. Please try again.') => {
  const d = err?.response?.data?.detail;
  if (typeof d === 'string') return d;
  if (Array.isArray(d?.errors)) return d.errors.join('\n');
  return d?.message || fallback;
};

// A plain link can't send the login, so files are fetched first and then shown or saved.
const fetchFile = async (url) => {
  const res = await axios.get(url, { responseType: 'blob' });
  const name = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(res.headers['content-disposition'] || '')?.[1];
  return { href: URL.createObjectURL(res.data), name: name ? decodeURIComponent(name) : '' };
};

export const openFile = async (url) => {
  const tab = window.open('', '_blank'); // opened before the wait, or the browser blocks it as a pop-up
  try {
    const { href } = await fetchFile(url);
    if (tab) tab.location = href; else window.location.assign(href);
    setTimeout(() => URL.revokeObjectURL(href), 60000);
  } catch {
    tab?.close();
    window.alert('The file could not be opened. Please try again.');
  }
};

export const downloadFile = async (url, fallbackName) => {
  try {
    const { href, name } = await fetchFile(url);
    const a = document.createElement('a');
    a.href = href;
    a.download = name || fallbackName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 10000);
  } catch {
    window.alert('The file could not be downloaded. Please try again.');
  }
};
