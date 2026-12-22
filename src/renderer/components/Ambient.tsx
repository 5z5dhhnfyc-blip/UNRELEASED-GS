import { useApp, usePlayer } from '../app-context'

/** The colour field behind the glass, taken from the current artwork. */
export function Ambient() {
  const { byId } = useApp()
  const { queue, index } = usePlayer()
  const art = byId.get(queue[index])?.art
  return (
    <div className="ambient" aria-hidden="true">
      {art && <img key={art} src={window.gs.artUrl(art)} alt="" />}
    </div>
  )
}
