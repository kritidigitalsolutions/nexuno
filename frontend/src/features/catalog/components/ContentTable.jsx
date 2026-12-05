import Icon from 'shared/ui/Icon';
import { dateLabel } from 'shared/lib/formatters';
import { AssetImage } from './AssetPreview';

export default function ContentTable({ titles, onEdit, onPreview }) {
  if (!titles.length) return <div className="empty">No titles match your filters.</div>;
  return <div className="table-scroll"><table><thead><tr><th scope="col">Title</th><th scope="col">Type</th><th scope="col">Language</th><th scope="col">Status</th><th scope="col">Updated</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
    <tbody>{titles.map(title => <tr key={title.id}>
      <td><div className="title-cell">{title.assets?.thumbnail ? <AssetImage asset={title.assets.thumbnail} alt="" className="title-art catalog-art" /> : <span className={`title-art art-${title.id}`}><Icon name="play" size={15} /></span>}<div><strong>{title.name}</strong><small>{title.genre}</small></div></div></td>
      <td>{title.type}</td><td>{title.language}</td>
      <td><span className={`status ${title.status.toLowerCase()}`}><i />{title.status}</span></td>
      <td>{dateLabel(title.date)}</td>
      <td><div className="title-actions">{(title.assets?.main || title.assets?.trailer || title.assets?.preview || title.episodes?.some(episode => episode.video)) && <button className="icon-button edit" aria-label={`Preview ${title.name}`} onClick={() => onPreview(title)}><Icon name="play" size={16} /></button>}<button className="icon-button edit" aria-label={`Edit ${title.name}`} onClick={() => onEdit(title)}><Icon name="edit" size={16} /></button></div></td>
    </tr>)}</tbody>
  </table></div>;
}
