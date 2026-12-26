import { request } from 'shared/api/client';

/** List, add, change and delete one kind of record at `/admin/<path>`. Each save answers with the stored record. */
function resource(path) {
  const recordPath = id => `/admin/${path}/${encodeURIComponent(id)}`;
  return {
    async list(signal) {
      const records = await request('/admin/' + path, { signal });
      if (!Array.isArray(records)) throw new Error('The backend returned an unexpected response.');
      return records;
    },
    /** Creates a record, or changes only the given fields of record `id`. */
    save: (values, id) => request(id ? recordPath(id) : '/admin/' + path, { method: id ? 'PATCH' : 'POST', body: values }),
    remove: id => request(recordPath(id), { method: 'DELETE' }),
  };
}

export const plans = resource('plans');
export const categories = resource('categories');
export const faqs = resource('faqs');
export const tickets = resource('support-tickets');
export const pages = resource('pages');
export const adUnits = resource('ad-units');

/** The category order of the app's home: the ids of all categories, first shown first. */
export const saveCategoryOrder = categoryIds => request('/admin/categories/order', { method: 'PUT', body: { categoryIds } });

export const loadCompany = signal => request('/admin/company', { signal });
export const saveCompany = values => request('/admin/company', { method: 'PUT', body: values });

/** What new viewers start with; viewers who chose something themselves keep their choice. */
export const loadSettings = signal => request('/admin/settings', { signal });
export const saveSettings = values => request('/admin/settings', { method: 'PUT', body: values });
