import { useEffect, useState } from 'react';
import { isDemo } from 'shared/api/client';
import { deleteTitle, getInitialTitles, listTitles, saveTitle } from 'features/catalog/catalogRepository';
import { applyManagementRecord, getInitialManagement, loadManagement, saveManagementRecord } from 'features/management/managementRepository';
import { getInitialProfile, loadProfile, saveProfile } from 'features/preferences/profileRepository';

export function useWorkspaceData() {
  const [titles, setTitles] = useState(getInitialTitles);
  const [management, setManagement] = useState(getInitialManagement);
  const [profile, setProfile] = useState(getInitialProfile);
  const [loading, setLoading] = useState(!isDemo);
  const [error, setError] = useState(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (isDemo) return undefined;
    const controller = new AbortController();
    Promise.all([listTitles(controller.signal), loadManagement(controller.signal), loadProfile(controller.signal)])
      .then(([nextTitles, nextManagement, nextProfile]) => {
        if (controller.signal.aborted) return;
        if (!Array.isArray(nextTitles) || !nextManagement?.categories || !nextProfile?.name) {
          throw new Error('The backend returned an unexpected workspace response.');
        }
        setTitles(nextTitles);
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
    async updateTitle(title, original) {
      const updated = await saveTitle(title, original, titles);
      setTitles(updated);
    },
    async removeTitle(title) {
      const updated = await deleteTitle(title);
      setTitles(current => isDemo ? updated : current.filter(item => item.id !== title.id));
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
