import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ChevronLeft, ChevronRight, GripHorizontal, X } from 'lucide-react'
import { isTileValue } from './algorithms'

interface Props {
  id: string
  index: number
  count: number
  value: string
  onChange: (value: string) => void
  onBlur: () => void
  remove: () => void
  move: (index: number) => void
}

export function Tile({ id, index, count, value, onChange, onBlur, remove, move }: Props) {
  const sortable = useSortable({ id })
  const invalid = value !== '' && !isTileValue(value)
  const position = index + 1
  return <li
    ref={sortable.setNodeRef}
    className={'tile' + (sortable.isDragging ? ' dragging' : '') + (invalid ? ' invalid' : '')}
    style={{ transform: CSS.Transform.toString(sortable.transform), transition: sortable.transition, viewTransitionName: id }}
  >
    <div className="tile-top">
      <button className="tile-icon grip" type="button" ref={sortable.setActivatorNodeRef}
        {...sortable.attributes} {...sortable.listeners} aria-label={'Reorder element ' + position}>
        <GripHorizontal size={16} />
      </button>
      <button className="tile-icon" type="button" onClick={remove} aria-label={'Remove element ' + position}>
        <X size={16} />
      </button>
    </div>
    <input id={id} aria-label={'Element ' + position} aria-invalid={invalid}
      inputMode="numeric" type="text" value={value} autoComplete="off" onBlur={onBlur}
      onChange={event => onChange(event.currentTarget.value.slice(0, 12))} />
    <div className="tile-bottom">
      <button type="button" className="tile-icon" onClick={() => move(index - 1)} disabled={index === 0}
        aria-label={'Move element ' + position + ' left'}><ChevronLeft size={14} /></button>
      <span aria-hidden="true">{index}</span>
      <button type="button" className="tile-icon" onClick={() => move(index + 1)} disabled={index === count - 1}
        aria-label={'Move element ' + position + ' right'}><ChevronRight size={14} /></button>
    </div>
  </li>
}
