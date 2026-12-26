import { ActionButton } from 'shared/ui/RowActions';

/** The buttons that move an item one step up or down in its list. */
export default function MoveControls({ name, index, length, onMove, disabled = false }) {
  return <>
    <ActionButton label={'Move ' + name + ' up'} title="Move up" icon="arrowUp" disabled={disabled || index === 0} onClick={() => onMove(-1)} />
    <ActionButton label={'Move ' + name + ' down'} title="Move down" icon="arrowDown" disabled={disabled || index === length - 1} onClick={() => onMove(1)} />
  </>;
}
