import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { algorithms } from './algorithms'
import type { Video } from './useRender'

export function VideoPanel({ video, stale }: { video: Video; stale: boolean }) {
  const [error, setError] = useState(false)
  const [expired, setExpired] = useState(false)
  const name = algorithms[video.input.algorithm].name
  useEffect(() => {
    if (!video.expiresAt) return
    const expiresAt = Date.parse(video.expiresAt)
    let timer: number
    function checkExpiry() {
      const remaining = expiresAt - Date.now()
      if (remaining <= 0) setExpired(true)
      else timer = window.setTimeout(checkExpiry, Math.min(remaining, 2_000_000_000))
    }
    checkExpiry()
    return () => window.clearTimeout(timer)
  }, [video.expiresAt])

  return <section className="panel output-panel" aria-labelledby="video-heading">
    <div className="panel-heading">
      <h2 id="video-heading">Animation</h2>
      <span className="status-label">{video.example ? 'Example' : 'Generated video'}</span>
    </div>
    <div className="player">
      <video aria-label={name + ' animation'} controls playsInline preload="metadata" src={video.url}
        poster={video.poster} onError={() => setError(true)} />
    </div>
    <div className="result-details">
      <div>
        <p className="result-name">{name}</p>
        <p className="result-array" title={video.input.values.join(', ')}>[{video.input.values.join(', ')}]</p>
      </div>
      {!error && !expired && <a className="button secondary download" href={video.url}
        download={video.input.algorithm + '.mp4'}><Download size={16} /> Download MP4</a>}
    </div>
    {stale && <p className="result-note">Inputs changed. Select Sort to render the current array.</p>}
    {(error || expired) && <p className="notice" role="status">
      {expired ? 'This video has expired. Select Sort to generate it again.' : 'This video could not be played. Try generating it again.'}
    </p>}
  </section>
}
