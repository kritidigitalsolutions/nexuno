import { useEffect, useState } from 'react';
import { isDemo } from 'shared/api/client';
import { catalogFromBackend, deleteTitle, getInitialTitles, listTitles, loadCatalog, saveTitle } from 'features/catalog/catalogRepository';
import { useBackendRecords } from 'features/management/components/BackendAccess';
import { applyManagementRecord, getInitialManagement, loadManagement, saveManagementRecord } from 'features/management/managementRepository';
import { getInitialProfile, loadProfile, saveProfile } from 'features/preferences/profileRepository';

const emptyCatalog = { titles: [], categories: [] };
const skipCatalog = async () => emptyCatalog;

export function useWorkspaceData() {
  const [demoTitles, setTitles] = useState(getInitialTitles);
  // Titles and categories from the backend; `catalog.mode` is loading / signin / offline / ready.
  const catalog = useBackendRecords(catalogFromBackend ? loadCatalog : skipCatalog, emptyCatalog);
  const titles = catalogFromBackend ? catalog.data.titles : demoTitles;
  const setCatalogTitles = update => catalog.setData(current => ({ ...current, titles: update(current.titles) }));
  const [management, setManagement] = useState(getInitialManagement);
  const [profile, setProfile] = useState(getInitialProfile);
  const [loading, setLoading] = useState(!isDemo);
  const [error, setError] = useState(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (isDemo) return undefined;
    const controller = new AbortController();
    Promise.all([catalogFromBackend ? [] : listTitles(controller.signal), loadManagement(controller.signal), loadProfile(controller.signal)])
      .then(([nextTitles, nextManagement, nextProfile]) => {
        if (controller.signal.aborted) return;
        if (!Array.isArray(nextTitles) || !nextManagement?.categories || !nextProfile?.name) {
          throw new Error('The backend returned an unexpected workspace response.');
        }
        if (!catalogFromBackend) setTitles(nextTitles);
        setManagement({ ...getInitialManagement(), ...nextManagement });
        setProfile(nextProfile);
        setLoading(false);
      })
      .catch(issue => {
        if (controller.signal.aborted) return;
        setError(issue);
        setLoading(false);
      });
    return () => controller.abort();
  }, [revision]);

  function retry() {
    setError(null);
    setLoading(true);
    setRevision(value => value + 1);
  }

  return {
    titles, management, profile, loading, error, retry,
    /** Backend catalog access (null for the demo catalog) and the categories titles are filed under. */
    catalog: catalogFromBackend ? catalog : null,
    categories: catalogFromBackend ? catalog.data.categories : management.categories,
    async updateTitle(title, original) {
      try {
        const updated = await saveTitle(title, original, titles);
        if (catalogFromBackend) setCatalogTitles(() => updated);
        else setTitles(updated);
      } catch (issue) {
        if (catalogFromBackend && issue.status === 401) catalog.requireSignIn();
        throw issue;
      }
    },
    async removeTitle(title) {
      try {
        const updated = await deleteTitle(title);
        if (catalogFromBackend) setCatalogTitles(current => current.filter(item => item.id !== title.id));
        else setTitles(current => isDemo ? updated : current.filter(item => item.id !== title.id));
      } catch (issue) {
        if (catalogFromBackend && issue.status === 401) catalog.requireSignIn();
        throw issue;
      }
    },
    async updateAdmin(group, record) {
      const result = await saveManagementRecord(group, record);
      setManagement(current => applyManagementRecord(current, group, result));
    },
    async updateProfile(next) {
      if (isDemo) setProfile(next);
      const saved = await saveProfile(next);
      setProfile(saved);
    },
  };
}
