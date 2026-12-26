import Icon from 'shared/ui/Icon';
import { GenreBadge, StatusBadge } from 'shared/ui/Badge';
import { dateLabel } from 'shared/lib/formatters';
import RowActions, { ActionButton, StateSwitch } from 'shared/ui/RowActions';
import { AssetImage } from './AssetPreview';
import { titleVideos } from './TitlePlayer';

const artVariant = title => {
  const seed = String(title.id || title.name || '1');
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) % 4;
  return `art-${hash + 1}`;
};

const artworkStyles = new Map([
  ['Film', ['film', 'film']], ['Series', ['series', 'layers']],
  ['Documentary', ['documentary', 'image']], ['Short', ['short', 'clock']],
]);

function CatalogArtwork({ asset, type }) {
  const [tone, icon] = artworkStyles.get(type) || ['generic', 'image'];
  return <span className={'catalog-poster catalog-poster-' + tone} aria-hidden="true">
    <Icon name={icon} size={15} />
    {asset && <AssetImage asset={asset} alt="" className="catalog-poster-image" />}
  </span>;
}

export default function ContentTable({ titles, categories = [], onEdit, onPreview, onView, onDelete, onPublish, onPriority, emptyAction, compact = false, emptyMessage = 'No titles match your filters.' }) {
  if (!titles.length) {
    return <div className="empty">
      <p>{emptyMessage}</p>
      {emptyAction && <div className="empty-actions">{emptyAction}</div>}
    </div>;
  }

  const categoryById = Object.fromEntries(categories.map(category => [category.id, category.name]));

  return <div className="table-scroll"><table><thead><tr><th scope="col">Title</th><th className="catalog-col-type" scope="col">Type</th>{compact && <th className="catalog-col-genre" scope="col">Genres</th>}<th className="catalog-col-language" scope="col">Language</th><th scope="col">Status</th>{onPriority && <th className="catalog-col-priority" scope="col">Priority</th>}<th className="catalog-col-updated" scope="col">Updated</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
    <tbody>{titles.map(title => {
      const thumb = title.assets?.thumbnail || title.assets?.poster;
      const categoryName = categoryById[title.categoryId];
      const playable = titleVideos(title).length > 0;
      const live = title.status === 'Published';
      const meta = [compact ? null : title.genre, categoryName, title.access].filter(Boolean).join(' · ');

      return <tr key={title.id}>
        <td>
          <div className="title-cell">
            {compact ? <CatalogArtwork asset={title.assets?.poster} type={title.type} /> : thumb ? <AssetImage asset={thumb} alt="" className="title-art catalog-art" /> : <span className={`title-art ${artVariant(title)}`}><Icon name="play" size={15} /></span>}
            <div>
              <div className="title-name-row">
                <strong>{title.name}</strong>
                {title.featured && <span className="featured-pill" title="Featured in catalog"><Icon name="star" size={11} /> Featured</span>}
              </div>
              {meta && <small>{meta}</small>}
              {compact && <small className="catalog-mobile-meta">{[title.type, title.genre, title.language, title.date && dateLabel(title.date)].filter(Boolean).join(' · ')}</small>}
            </div>
          </div>
        </td>
        <td className="catalog-col-type">{title.type}</td>
        {compact && <td className="catalog-col-genre">{title.genre?.trim() ? <GenreBadge label={title.genre.trim()} /> : 'Not set'}</td>}
        <td className="catalog-col-language">{title.language}</td>
        <td>{onPublish ? <StateSwitch on={live} label={`Show ${title.name} in the app`} title={live ? 'Hide from the app' : 'Publish'}
          onChange={on => onPublish(title, on ? 'Published' : 'Draft')}><StatusBadge status={title.status} /></StateSwitch> : <StatusBadge status={title.status} />}</td>
        {onPriority && <td className="catalog-col-priority">
          <button type="button" className="text-button catalog-priority" onClick={() => onPriority(title)}
            aria-label={(title.priority ? `App priority ${title.priority}` : 'No app priority') + ' for ' + title.name + '. Change'}
            title="Set app priority">{title.priority ? '#' + title.priority : 'Set'}</button>
        </td>}
        <td className="catalog-col-updated">{dateLabel(title.date)}</td>
        <td>
          <RowActions name={title.name} onView={onView && (() => onView(title))} onEdit={() => onEdit(title)} onDelete={onDelete && (() => onDelete(title))}>
            <ActionButton label={'Preview ' + title.name} title={playable ? 'Preview' : 'No video available'} icon="play" disabled={!playable} onClick={() => onPreview(title)} />
          </RowActions>
        </td>
      </tr>;
    })}</tbody>
  </table></div>;
}
