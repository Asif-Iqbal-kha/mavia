import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Pause, Play } from 'lucide-react'

export function ProductTicker({ announcement, products }) {
  const [paused, setPaused] = useState(false)
  const latest = products.slice(0, 6)
  if (!latest.length) {
    return announcement ? <div className="announce">{announcement}</div> : null
  }

  return (
    <section
      className="product-ticker"
      aria-label="Store news and latest products"
    >
      <Link className="ticker-label" to="/collections/new-arrivals">
        Latest
      </Link>
      <div className="ticker-window">
        <div className="ticker-track" data-paused={paused}>
          {[false, true].map((copy) => (
            <div
              className="ticker-group"
              key={String(copy)}
              aria-hidden={copy || undefined}
            >
              {announcement && (
                <span className="ticker-item">{announcement}</span>
              )}
              {latest.map((product) => (
                <Link
                  key={product._id}
                  className="ticker-item"
                  to={'/products/' + product.slug}
                  tabIndex={copy ? -1 : undefined}
                >
                  {product.name}
                </Link>
              ))}
            </div>
          ))}
        </div>
      </div>
      <button
        type="button"
        className="ticker-toggle"
        aria-label={paused ? 'Resume product ticker' : 'Pause product ticker'}
        onClick={() => setPaused(!paused)}
      >
        {paused ? (
          <Play size={15} aria-hidden="true" />
        ) : (
          <Pause size={15} aria-hidden="true" />
        )}
      </button>
    </section>
  )
}
