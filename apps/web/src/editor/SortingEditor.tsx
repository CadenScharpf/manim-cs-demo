import { DndContext, KeyboardSensor, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { arrayMove, rectSortingStrategy, SortableContext, sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { useForm, useStore } from '@tanstack/react-form'
import { ArrowUpRight, Check, Link2, Play, Plus, RotateCcw, Shuffle, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { algorithmSchema, contract, renderInputSchema, type Algorithm } from '@demo/contracts'
import { algorithms, configurationUrl, exampleInput, numberFromTile } from './algorithms'
import { Tile } from './Tile'
import { VideoPanel } from './VideoPanel'
import { exampleVideo, useRender } from './useRender'

const source = 'https://github.com/CadenScharpf/manim-cs/blob/demo-renderer/manimcs/algorithms/steps.py'

export function SortingEditor({ initial, sharedLinkInvalid }: {
  initial: { algorithm: Algorithm; values: string }
  sharedLinkInvalid: boolean
}) {
  const initialValues = initial.values.split(',')
  const sequence = useRef(initialValues.length)
  const form = useForm({
    defaultValues: {
      algorithm: initial.algorithm,
      tiles: initialValues.map((value, index) => ({ id: 'element-' + index, value })),
    },
    onSubmit: ({ value }) => {
      const input = renderInputSchema.safeParse({ algorithm: value.algorithm, values: value.tiles.map(tile => numberFromTile(tile.value)) })
      if (input.success && !render.busy) {
        render.cancel.reset()
        render.generate.mutate(input.data)
      }
    },
  })
  const { algorithm, tiles } = useStore(form.store, state => state.values)
  const render = useRender(exampleVideo(exampleInput(initial.algorithm)))
  const [copyMessage, setCopyMessage] = useState('')
  const [announcement, setAnnouncement] = useState('')
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 7 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const positions = tiles.map(tile => tile.id)
  const numbers = tiles.map(tile => numberFromTile(tile.value))
  const valid = renderInputSchema.safeParse({ algorithm, values: numbers })
  const stale = render.video.input.algorithm !== algorithm || render.video.input.values.join(',') !== numbers.join(',')
  const algorithmInfo = algorithms[algorithm]
  const data = render.status.data
  const error = render.generate.error?.message || render.cancel.error?.message ||
    (!render.generate.isPending && data && 'error' in data && data.state !== 'cancelled' ? data.error.message : '')
  const queueMessage = data?.state === 'queued'
    ? data.jobsAhead === 0 ? 'Queued. Your render is next.' : 'Queued · ' + data.jobsAhead + (data.jobsAhead === 1 ? ' job ahead' : ' jobs ahead')
    : data?.state === 'rendering' ? 'Rendering animation…'
      : data?.state === 'cancelled' ? 'Render cancelled.'
        : data?.state === 'ready' ? 'Video ready.' : ''

  function setTiles(next: typeof tiles) {
    form.setFieldValue('tiles', next)
    setCopyMessage('')
  }

  function newTile(value: string) {
    return { id: 'element-' + sequence.current++, value }
  }

  function focus(id: string) {
    window.requestAnimationFrame(() => document.getElementById(id)?.focus())
  }

  function addElement() {
    if (tiles.length >= contract.maxItems) return
    const tile = newTile('')
    setTiles([...tiles, tile])
    focus(tile.id)
  }

  function removeElement(index: number) {
    const next = tiles.filter((_, position) => position !== index)
    function update() {
      setTiles(next)
      focus(next[Math.min(index, next.length - 1)]?.id ?? 'add-element')
    }
    if (document.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.startViewTransition(() => flushSync(update))
    } else {
      update()
    }
  }

  function moveElement(from: number, to: number) {
    if (from === to || from < 0 || to < 0 || to >= tiles.length) return
    setTiles(arrayMove(tiles, from, to))
    setAnnouncement('Element ' + (from + 1) + ' moved to position ' + (to + 1) + '.')
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (over) moveElement(positions.indexOf(String(active.id)), positions.indexOf(String(over.id)))
  }

  function randomize() {
    const entries = tiles.length >= contract.minItems ? tiles : contract.example.map(() => newTile(''))
    setTiles(entries.map(tile => ({ ...tile, value: String(Math.floor(Math.random() * (contract.maxValue + 1))) })))
  }

  function loadExample() {
    const input = exampleInput(algorithm)
    setTiles(input.values.map(value => newTile(String(value))))
    render.loadExample(exampleVideo(input))
  }

  async function share() {
    if (!valid.success) return
    const url = configurationUrl(valid.data, window.location.origin)
    setCopyMessage(url)
    try {
      await navigator.clipboard.writeText(url)
      setCopyMessage('Link copied.')
    } catch {
      // The URL remains available to copy manually.
    }
  }

  return <>
    <div className="intro">
      <h1>Sorting Visualizer<span>.</span></h1>
      <p>Choose a sorting algorithm, build an array, and watch Manim-CS sort it.</p>
    </div>
    {sharedLinkInvalid && <p className="notice" role="status">This link contains an invalid array. The editor opened with an example.</p>}
    <div className="workspace">
      <section className="panel editor-panel" aria-labelledby="editor-heading">
        <div className="panel-heading"><h2 id="editor-heading">Array editor</h2></div>
        <form noValidate onSubmit={event => { event.preventDefault(); void form.handleSubmit() }}>
          <form.Field name="algorithm">
            {field => <div className="field">
              <label htmlFor="algorithm">Sorting algorithm</label>
              <select id="algorithm" value={field.state.value} onBlur={field.handleBlur}
                onChange={event => { field.handleChange(algorithmSchema.parse(event.currentTarget.value)); setCopyMessage('') }}>
                {contract.algorithms.map(key => <option key={key} value={key}>{algorithms[key as Algorithm].name}</option>)}
              </select>
            </div>}
          </form.Field>

          <div className="array-heading">
            <p id="array-label">Input array</p>
            <p className="count" aria-live="polite">{tiles.length} / {contract.maxItems} elements</p>
          </div>
          <DndContext id="array-editor" sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={positions} strategy={rectSortingStrategy}>
              <ol className="array" aria-labelledby="array-label">
                {tiles.map((tile, index) => <form.Field key={tile.id} name={`tiles[${index}].value` as const}>
                  {field => <Tile id={tile.id} index={index} count={tiles.length} value={field.state.value}
                    onChange={value => { field.handleChange(value); setCopyMessage('') }} onBlur={field.handleBlur}
                    remove={() => removeElement(index)} move={to => moveElement(index, to)} />}
                </form.Field>)}
                {tiles.length < contract.maxItems && <li className="add-tile">
                  <button type="button" id="add-element" onClick={addElement}><Plus size={21} /> Add</button>
                </li>}
              </ol>
            </SortableContext>
          </DndContext>
          <p className="sr-only" role="status">{announcement}</p>
          <p className="field-hint" id="array-hint">
            {tiles.length < contract.minItems ? 'Add at least two elements.'
              : numbers.some(Number.isNaN) ? 'Enter a whole number from 0 to 999 in each tile.'
                : 'Use 2–8 whole numbers from 0 to 999. Drag or use arrows to reorder.'}
          </p>
          <div className="editor-tools">
            <button type="button" className="button secondary" onClick={randomize}><Shuffle size={16} /> Randomize</button>
            <button type="button" className="button secondary" onClick={() => { setTiles([]); focus('add-element') }}
              disabled={!tiles.length}><Trash2 size={16} /> Clear</button>
            <button type="button" className="button secondary" onClick={loadExample}><RotateCcw size={16} /> Use example</button>
          </div>
          <div className="editor-actions">
            <button className="button primary" type="submit" disabled={!valid.success || render.busy}
              aria-describedby="array-hint"><Play size={18} fill="currentColor" /> {render.generate.isPending ? 'Submitting…' : 'Sort'}</button>
            <button className="button secondary" type="button" onClick={() => { void share() }} disabled={!valid.success}>
              {copyMessage === 'Link copied.' ? <Check size={16} /> : <Link2 size={16} />} Copy link
            </button>
          </div>
          {copyMessage === 'Link copied.' && <p className="field-hint" role="status">Link copied.</p>}
          {copyMessage && copyMessage !== 'Link copied.' && <input className="share-url" aria-label="Share link"
            readOnly value={copyMessage} onFocus={event => event.currentTarget.select()} />}
        </form>
      </section>

      <div className="output">
        <VideoPanel key={render.video.url} video={render.video} stale={stale} />
        {(queueMessage || error || render.status.isError) && <div className="render-status">
          {queueMessage && <p role="status">{queueMessage}</p>}
          {render.busy && render.id && <button className="button secondary" type="button"
            disabled={render.cancel.isPending} onClick={() => render.cancel.mutate(render.id!)}>
            {render.cancel.isPending ? 'Cancelling…' : 'Cancel render'}
          </button>}
          {error && <p className="notice" role="alert">{error}</p>}
          {render.status.isError && !error && <>
            <p role="alert">Couldn’t check this render. Your request may still be running.</p>
            <button className="button secondary" type="button" onClick={() => { void render.status.refetch() }}>Check status</button>
          </>}
          {error && !render.busy && valid.success && <button className="button secondary" type="button"
            onClick={() => { void form.handleSubmit() }}>Retry render</button>}
        </div>}
      </div>
    </div>

    <section className="algorithm-notes" aria-labelledby="algorithm-title">
      <h2 id="algorithm-title">{algorithmInfo.name}</h2>
      <p>{algorithmInfo.description}</p>
      <dl className="complexity">
        <div><dt>Best time</dt><dd>{algorithmInfo.best}</dd></div>
        <div><dt>Average time</dt><dd>{algorithmInfo.average}</dd></div>
        <div><dt>Worst time</dt><dd>{algorithmInfo.worst}</dd></div>
        <div><dt>Auxiliary space</dt><dd>{algorithmInfo.space}</dd></div>
        <div><dt>Stability</dt><dd>{algorithmInfo.stable}</dd></div>
      </dl>
      <details>
        <summary>Pseudocode</summary>
        <pre>{algorithmInfo.pseudocode.join('\n')}</pre>
      </details>
      <a className="source-link" href={source}>Python implementation <ArrowUpRight size={16} /></a>
    </section>
  </>
}
