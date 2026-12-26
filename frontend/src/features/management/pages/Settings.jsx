import { useEffect, useState } from 'react';
import { ageRatings } from 'features/catalog/catalogModel';
import { Header, RecordForm, Segments } from '../components/AdminUi';
import { BackendAccess, useBackendRecords } from '../components/BackendAccess';
import { playbackQuality, preferenceLanguages } from '../managementModel';
import { loadSettings, saveSettings } from '../managementRepository';

/** Tabs of the page: [heading, fields]. A field's key is the path of the value in the settings. */
const sections = {
  'Playback': [
    ['playback.videoQuality', 'Video quality', playbackQuality, true],
    ['playback.audioLanguage', 'Audio language', preferenceLanguages, true],
    ['playback.subtitleLanguage', 'Subtitle language', ['Off', ...preferenceLanguages], true],
    ['playback.autoplayNextEpisode', 'Autoplay next episode', 'checkbox'], ['playback.skipIntro', 'Skip intros automatically', 'checkbox'],
    ['playback.previewAutoplay', 'Autoplay previews', 'checkbox'], ['playback.pictureInPicture', 'Picture-in-picture', 'checkbox'],
    ['playback.alwaysShowSubtitles', 'Always show subtitles', 'checkbox'], ['playback.dataSaver', 'Data saver', 'checkbox'],
  ],
  'Notifications': [
    ['notifications.all', 'All notifications', 'checkbox', false, { help: 'Turns every kind below on or off.' }],
    ['notifications.newReleases', 'New releases', 'checkbox'], ['notifications.newEpisodes', 'New episodes', 'checkbox'],
    ['notifications.continueWatching', 'Continue watching reminders', 'checkbox'], ['notifications.billing', 'Subscription and billing', 'checkbox'],
    ['notifications.offers', 'Offers and promotions', 'checkbox'],
  ],
  'Appearance & controls': [
    ['theme', 'App appearance', [['dark', 'Dark'], ['light', 'Light']], true],
    ['language.appLanguage', 'App language', preferenceLanguages, true],
    ['parental.allowedRating', 'Highest age rating', ageRatings, true, { help: 'Used by profiles with parental controls on.' }],
    ['parental.enabled', 'Parental controls on for new viewers', 'checkbox'],
  ],
};

const read = (settings, path) => path.split('.').reduce((value, key) => value?.[key], settings);
/** `settings` with one value changed; `path` has one or two keys. */
function write(settings, path, value) {
  const [section, key] = path.split('.');
  return { ...settings, [section]: key ? { ...settings[section], [key]: value } : value };
}

export default function Settings({ run }) {
  const backend = useBackendRecords(loadSettings, null);
  const [section, setSection] = useState('Playback');
  const [settings, setSettings] = useState(null);
  useEffect(() => { setSettings(backend.data); }, [backend.data]);
  const fields = sections[section];
  const ready = backend.ready && settings;

  /** The language choices of the "Content languages" list. */
  const languages = settings?.language?.contentLanguages || [];
  const toggleLanguage = (language, on) => setSettings(old => write(old, 'language.contentLanguages', on ? [...languages, language] : languages.filter(item => item !== language)));

  return <>
    <Header title="Settings" description="What new viewers start with in the app. A viewer's own choices always win." />
    <BackendAccess backend={backend} label="settings" />
    {ready && <>
      <Segments label="Settings sections" options={Object.keys(sections)} value={section} onChange={setSection} />
      <RecordForm title={section + ' defaults'} fields={fields} values={Object.fromEntries(fields.map(([path]) => [path, read(settings, path)]))}
        onChange={(path, value) => setSettings(old => write(old, path, value))}
        onSubmit={() => run(async () => backend.setData(await saveSettings(settings)), 'Settings saved.')} submitText="Save settings">
        {section === 'Appearance & controls' && <fieldset className="op-choices op-wide">
          <legend>Content languages</legend>
          {preferenceLanguages.map(language => <label key={language}><input type="checkbox" checked={languages.includes(language)} onChange={event => toggleLanguage(language, event.target.checked)} />{language}</label>)}
        </fieldset>}
      </RecordForm>
    </>}
  </>;
}
