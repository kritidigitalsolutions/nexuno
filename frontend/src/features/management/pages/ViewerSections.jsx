import { useState } from 'react';
import { AssetImage } from 'features/catalog/components/AssetPreview';
import { dateLabel, dateTimeLabel, money } from 'shared/lib/formatters';
import { Badge } from 'shared/ui/Badge';
import Select from 'shared/ui/Select';
import Icon from 'shared/ui/Icon';
import { SearchField, StateBadge } from '../components/AdminUi';
import ViewerSubscription from './ViewerSubscription';

const onOff = value => value ? 'On' : 'Off';
const capitalize = value => value ? value[0].toUpperCase() + value.slice(1) : value;
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const recorded = (value, format = dateTimeLabel) => value && Number.isFinite(Date.parse(value)) ? format(value) : 'Not recorded';

function Details({ title, fields }) {
  return <section aria-label={title}>
    <h3>{title}</h3>
    <dl className="viewer-drawer-fields">{fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
  </section>;
}

function RecordList({ title, icon, records, empty }) {
  return <section aria-label={title}>
    <div className="viewer-section-heading"><h3>{title}</h3>{records.length > 0 && <Badge>{records.length}</Badge>}</div>
    {records.length ? <ul className="viewer-activity-list">{records.map(({ id, name, lines, badge }) => <li key={id}>
      <span className="viewer-record-icon" aria-hidden="true"><Icon name={icon} size={16} /></span>
      <div className="viewer-title-details"><strong>{name}</strong>{lines.filter(Boolean).map(line => <small key={line}>{line}</small>)}</div>
      {badge}
    </li>)}</ul> : <p className="viewer-empty">{empty}</p>}
  </section>;
}

export function Overview({ viewer, data }) {
  const count = (list, id) => list.filter(item => item.profileId === id).length;
  return <>
    <Details title="Profile information" fields={[
      ['Account ID', viewer.accountId || viewer.id],
      ['Mobile', viewer.mobile || 'Not set'],
      ['Email', viewer.email || 'Not set'],
      ['Signs in with', ['OTP', viewer.googleLinked && 'Google'].filter(Boolean).join(' and ')],
      ['Country', viewer.country || 'Not set'],
      ['Date of birth', recorded(viewer.dateOfBirth, dateLabel)],
      ['Preferred language', viewer.language || 'Not set'],
      ['Profile set up', viewer.profileCompleted ? 'Yes' : 'Not yet'],
      ['Joined', recorded(viewer.createdAt)],
      ['Last login', recorded(viewer.lastLoginAt)],
      ['Last active', recorded(viewer.lastActiveAt)],
      ['Signed in on', plural(viewer.signedInDevices, 'device')],
    ]} />
    <RecordList title="Profiles" icon="profile" empty="No profiles." records={viewer.profiles.map(profile => ({
      id: profile.id,
      name: profile.name || 'Unnamed profile',
      lines: [
        [profile.isMain && 'Main profile', profile.type === 'Adult' ? 'All content' : 'Content up to ' + profile.maxRating].filter(Boolean).join(' · '),
        `${count(viewer.watchlist, profile.id)} in watchlist · ${count(viewer.watchHistory, profile.id)} watched`,
      ],
      badge: <Badge>{profile.type}</Badge>,
    }))} />
    <ViewerSubscription accountId={viewer.id} data={data} details />
  </>;
}

function progressOf(item) {
  if (item.completed) return 100;
  // Under 100: the backend decides when a title counts as completed.
  return item.durationSeconds > 0 ? Math.min(99, Math.round(item.positionSeconds / item.durationSeconds * 100)) : null;
}

function episodeLabel(episode) {
  return episode && `S${episode.seasonNumber} E${episode.episodeNumber} ${episode.title}`;
}

/** Watchlist or watch history of every profile, with search, sorting and filters. */
export function ActivityList({ label, icon, dateKey, dateWord, empty, entries, profiles, playback = false }) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('newest');
  const [status, setStatus] = useState('all');
  const [profile, setProfile] = useState('all');
  const profileNames = new Map(profiles.map(item => [item.id, item.name]));
  const titleOf = item => item.title || 'Deleted title';
  const shown = entries.filter(item => titleOf(item).toLowerCase().includes(query.trim().toLowerCase()) &&
    (status === 'all' || (status === 'completed') === item.completed) && (profile === 'all' || item.profileId === profile))
    .sort((a, b) => {
      if (sort === 'title') return titleOf(a).localeCompare(titleOf(b));
      const difference = Date.parse(b[dateKey]) - Date.parse(a[dateKey]);
      return sort === 'oldest' ? -difference : difference;
    });
  const name = label.toLowerCase();
  return <section aria-label={label} className="viewer-activity-section">
    <div className="viewer-section-heading"><h3>{label}</h3><Badge>{plural(entries.length, 'title')}</Badge></div>
    {entries.length > 0 && <div className="viewer-activity-controls">
      <SearchField label={'Search ' + name} placeholder="Search titles" value={query} onChange={setQuery} />
      <div className="viewer-activity-selects">
        <Select aria-label={'Sort ' + name} value={sort} onChange={event => setSort(event.target.value)}>
          <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="title">Title A-Z</option>
        </Select>
        {profiles.length > 1 && <Select aria-label="Filter profile" value={profile} onChange={event => setProfile(event.target.value)}>
          <option value="all">All profiles</option>{profiles.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </Select>}
        {playback && <Select aria-label="Filter playback status" value={status} onChange={event => setStatus(event.target.value)}>
          <option value="all">All playback</option><option value="started">In progress</option><option value="completed">Completed</option>
        </Select>}
      </div>
    </div>}
    {!entries.length ? <p className="viewer-empty">{empty}</p>
      : !shown.length ? <div className="viewer-empty">No titles match your filters. <button className="text-button" type="button" onClick={() => { setQuery(''); setStatus('all'); setProfile('all'); }}>Clear filters</button></div>
      : <ul className="viewer-activity-list">{shown.map(item => {
        const progress = playback ? progressOf(item) : null;
        return <li key={item.id}>
          <span className="viewer-title-poster" aria-hidden="true"><Icon name={icon} size={16} />
            {item.posterUrl && <AssetImage asset={{ kind: 'url', url: item.posterUrl }} alt="" />}
          </span>
          <div className="viewer-title-details">
            <strong>{titleOf(item)}</strong>
            <small>{[capitalize(item.type), item.ageRating, episodeLabel(item.episode)].filter(Boolean).join(' · ')}</small>
            <small>{[profiles.length > 1 && profileNames.get(item.profileId), dateWord + ' ' + recorded(item[dateKey])].filter(Boolean).join(' · ')}</small>
            {progress !== null && <div className="viewer-progress">
              <progress value={progress} max={100} aria-label="Playback progress" />
              <span>{progress === 100 ? 'Completed' : progress + '%'}</span>
            </div>}
          </div>
        </li>;
      })}</ul>}
  </section>;
}

export function Payments({ viewer }) {
  return <RecordList title="Plans and payments" icon="card" empty="No plans or payments yet." records={viewer.payments.map(item => ({
    id: item.id,
    name: item.planName,
    lines: [
      item.paymentGateway === 'manual' ? 'Given from the Studio, no payment' : `${money.format(item.totalAmount)} including tax · ${item.paymentMethod.toUpperCase()}`,
      item.expiresAt ? `${dateLabel(item.subscribedAt)} to ${dateLabel(item.expiresAt)}` : 'Started ' + dateLabel(item.subscribedAt),
      item.invoiceNumber && 'Invoice ' + item.invoiceNumber,
    ],
    badge: <StateBadge state={item.state} />,
  }))} />;
}

const loginEvents = { signup: 'Signed up', login: 'Signed in', password_reset: 'Password reset' };
const platforms = { android: 'Android', ios: 'iOS', web: 'Web' };

export function SignIns({ viewer }) {
  return <>
    <RecordList title="Devices for push notifications" icon="push" empty="No device registered." records={viewer.devices.map(item => ({
      id: item.id,
      name: platforms[item.platform] || 'Unknown device',
      lines: [item.appVersion && 'App version ' + item.appVersion, 'Last seen ' + recorded(item.lastSeenAt)],
    }))} />
    <RecordList title="Sign-in history" icon="logout" empty="No sign-ins recorded." records={viewer.logins.map(item => ({
      id: item.id,
      name: `${loginEvents[item.event] || item.event} with ${item.provider === 'google' ? 'Google' : 'OTP'}`,
      lines: [recorded(item.loginAt), item.ipAddress && 'IP address ' + item.ipAddress, item.userAgent],
    }))} />
  </>;
}

export function AppSettings({ viewer }) {
  const { playback, notifications, language, parental, theme } = viewer.preferences;
  return <>
    <Details title="Parental controls" fields={[
      ['Parental controls', onOff(parental.enabled)],
      ['Allowed rating', parental.allowedRating],
    ]} />
    <Details title="Language and theme" fields={[
      ['App language', language.appLanguage],
      ['Content languages', language.contentLanguages.join(', ') || 'Not set'],
      ['Theme', capitalize(theme)],
    ]} />
    <Details title="Playback" fields={[
      ['Video quality', playback.videoQuality],
      ['Audio language', playback.audioLanguage],
      ['Subtitles', playback.subtitleLanguage],
      ['Autoplay next episode', onOff(playback.autoplayNextEpisode)],
      ['Skip intro', onOff(playback.skipIntro)],
      ['Data saver', onOff(playback.dataSaver)],
    ]} />
    <Details title="Notifications" fields={[
      ['All notifications', onOff(notifications.all)],
      ['New releases', onOff(notifications.newReleases)],
      ['New episodes', onOff(notifications.newEpisodes)],
      ['Continue watching', onOff(notifications.continueWatching)],
      ['Billing', onOff(notifications.billing)],
      ['Offers', onOff(notifications.offers)],
    ]} />
  </>;
}
