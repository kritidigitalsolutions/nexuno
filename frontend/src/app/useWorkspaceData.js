import { deleteTitle, loadCatalog, saveTitle, setTitleStatus } from 'features/catalog/catalogRepository';
import { useBackendRecords } from 'features/management/components/BackendAccess';
import { loadLatestActivity } from 'features/management/activityRepository';
import { withoutRecord, withRecord } from 'shared/lib/records';

const emptyCatalog = { titles: [], categories: [] };
const noActivity = { items: [], total: 0, unreadCount: 0 };

/** What several pages share: the catalog (titles and categories) and the latest admin activity. */
export function useWorkspaceData() {
  const catalog = useBackendRecords(loadCatalog, emptyCatalog);
  const activity = useBackendRecords(loadLatestActivity, noActivity);
  const { setData } = catalog;
  const keepTitle = title => {
    setData(current => ({ ...current, titles: withRecord(current.titles, title) }));
    return title;
  };

  return {
    catalog,
    titles: catalog.data.titles,
    categories: catalog.data.categories,
    updateTitle: async (title, original) => keepTitle(await saveTitle(title, original)),
    publishTitle: async (title, status) => keepTitle(await setTitleStatus(title, status)),
    async removeTitle(title) {
      await deleteTitle(title);
      setData(current => ({ ...current, titles: withoutRecord(current.titles, title.id) }));
    },
    activity: activity.data,
    refreshActivity: activity.refresh,
  };
}
