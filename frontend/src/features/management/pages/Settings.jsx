import { isDemo } from 'shared/api/client';
import { useEffect, useState } from 'react';
import { Header, Segments, RecordForm } from '../components/AdminUi';
import { streamingQuality, preferenceLanguages } from '../managementModel';

const settingsSections = {
  'Playback': [
    ['videoQuality', 'Preferred video quality', ['Auto', ...streamingQuality]],
    ['audioLanguage', 'Preferred audio language', preferenceLanguages],
    ['subtitleLanguage', 'Subtitle language', ['Off', ...preferenceLanguages]],
    ['autoplay', 'Autoplay next episode', 'checkbox'], ['skipIntro', 'Skip intros automatically', 'checkbox'],
    ['autoplayPreviews', 'Preview autoplay', 'checkbox'], ['pictureInPicture', 'Picture-in-picture', 'checkbox'],
    ['subtitles', 'Always show subtitles', 'checkbox'], ['dataSaver', 'Data saver', 'checkbox'],
  ],
  'Notifications': [
    ['allNotifications', 'All notifications', 'checkbox'],
    ['releases', 'New movie releases', 'checkbox'], ['episodes', 'New episodes', 'checkbox'],
    ['reminders', 'Continue watching reminders', 'checkbox'], ['billing', 'Subscription & billing alerts', 'checkbox'],
    ['promotions', 'Offers & promotions', 'checkbox'],
  ],
  'Appearance & controls': [
    ['defaultTheme', 'Default app appearance', ['Dark', 'Light', 'System']],
    ['parental', 'Parental controls enabled by default', 'checkbox'],
  ],
};

export default function Settings({ data, commit }) {
  const [section, setSection] = useState('Playback');
  const [settings, setSettings] = useState(data.settings);
  useEffect(() => { setSettings(data.settings); }, [data.settings]);
  return <>
    <Header title="Settings" description={isDemo ? 'Set default playback, notification, and appearance preferences for the demo app.' : 'Set default playback, notification, and appearance preferences for the viewer app.'} />
    <Segments label="Settings sections" options={Object.keys(settingsSections)} value={section} onChange={setSection} />
    <RecordForm title={`${section} defaults`} values={settings} fields={settingsSections[section]}
      onChange={(key, value) => setSettings(old => ({ ...old, [key]: value }))}
      onSubmit={values => commit('settings', values, 'App defaults saved.')} submitText="Save settings" />
  </>;
}
