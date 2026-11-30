import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  useId,
  cloneElement,
} from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Heart, Check, X } from 'lucide-react'
const Store = createContext(null)
export const useStore = () => useContext(Store)
export const price = (n) =>
  'PKR ' +
  ((n || 0) / 100).toLocaleString('en-PK', { maximumFractionDigits: 2 })
export async function api(path, method = 'GET', body, signal) {
  const r = await fetch('/api' + path, {
    method,
    signal,
    credentials: 'same-origin',
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!r.headers.get('content-type')?.includes('application/json'))
    throw new Error('The store could not complete this request. Please try again.')
  const data = await r.json()
  if (!r.ok) throw new Error(data.error || 'Request failed. Please try again.')
  return data
}
export function Provider({ children }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(''),
    [message, setMessage] = useState('')
  const seq = useRef(0),
    timer = useRef()
  const refresh = useCallback(async () => {
    const id = ++seq.current
    const next = await api('/bootstrap')
    if (id === seq.current) {
      setData(next)
      setError('')
    }
  }, [])
  useEffect(() => {
    refresh().catch((e) => setError(e.message))
  }, [refresh])
  function notify(s) {
    setMessage(s)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setMessage(''), 3500)
  }
  async function updateCart(line) {
    const { cart } = await api('/cart', 'PUT', line)
    if (!cart) return refresh()
    setData(current => current.user?.id === data.user?.id ? { ...current, cart } : current)
  }
  const pendingWishes = useRef(new Set())
  async function wish(p) {
    if (pendingWishes.current.has(p._id)) return
    pendingWishes.current.add(p._id)
    const saved = !data.wishlist.includes(p._id)
    try {
      await api('/wishlist', 'PUT', { product: p._id, saved })
      setData(current => {
        if (current.user?.id !== data.user?.id) return current
        const wishlist = current.wishlist.filter(id => id !== p._id)
        if (saved) wishlist.push(p._id)
        return { ...current, wishlist }
      })
      notify(saved ? 'Saved to your wishlist' : 'Removed from wishlist')
    } catch (e) {
      notify(e.message)
    } finally {
      pendingWishes.current.delete(p._id)
    }
  }
  if (!data)
    return (
      <main className="loading">
        <div className="loading-signature">
          <div className="loading-art" role="img" aria-label="SITARAZ Clothing">
            <img className="loading-emblem" src="/media/sitaraz-wordmark.webp" alt="" />
            <img className="loading-name" src="/media/sitaraz-wordmark.webp" alt="" />
          </div>
          <div className="loading-caption">
            <p role="status">{error || 'Opening the collection…'}</p>
            {error && (
              <button onClick={() => refresh().catch((e) => setError(e.message))}>
                Try again
              </button>
            )}
          </div>
        </div>
      </main>
    )
  return (
    <Store.Provider value={{ ...data, refresh, updateCart, wish, notify }}>
      {children}
      <div role="status" className={message ? 'toast' : 'sr'}>
        {message && (
          <>
            <Check size={18} />
            {message}
            <button aria-label="Dismiss message" onClick={() => setMessage('')}>
              <X size={16} />
            </button>
          </>
        )}
      </div>
    </Store.Provider>
  )
}
export function DiscountBadge({ product }) {
  const { original, price } = product
  if (!(original > price && price >= 0)) return null
  const percent = Math.floor(((original - price) * 100) / original)
  return <span className="discount-badge">{percent || '<1'}% OFF</span>
}
export function Card({ p }) {
  const { wish, wishlist } = useStore(),
    saved = wishlist.includes(p._id)
  return (
    <article className="product-card">
      <div className="product-photo">
        <Link to={'/products/' + p.slug}>
          <img
            loading="lazy"
            width="556"
            height="695"
            src={p.images[0]}
            alt={p.name}
          />
          {p.images[1] && (
            <img className="second" src={p.images[1]} alt="" loading="lazy" />
          )}
        </Link>
        <DiscountBadge product={p} />
        <button
          className="save"
          aria-label={
            (saved ? 'Remove from' : 'Add to') + ' wishlist: ' + p.name
          }
          aria-pressed={saved}
          onClick={() => wish(p)}
        >
          <Heart size={18} fill={saved ? 'currentColor' : 'none'} />
        </button>
      </div>
      <div className="meta">
        {p.category} · {p.fabric}
      </div>
      <h3>
        <Link to={'/products/' + p.slug}>{p.name}</Link>
      </h3>
      <p>
        {price(p.price)}{' '}
        {p.original > p.price && <del>{price(p.original)}</del>}
      </p>
      <small>
        {[...new Set(p.variants.map((v) => v.color))].join(' / ')}
        {p.demo && ' · Sample'}
        {p.variants.every((v) => !v.stock) && ' · Sold out'}
      </small>
    </article>
  )
}
export function Field({ label, children, ...rest }) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children ? cloneElement(children, { id }) : <input {...rest} id={id} />}
    </div>
  )
}
export function Empty({ title, children }) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      {children}
      <Link className="btn dark" to="/shop">
        Explore the collection
      </Link>
    </div>
  )
}
export function ErrorText({ error }) {
  return error ? (
    <p role="alert" className="error">
      {error}
    </p>
  ) : null
}
export function Crumb({ name }) {
  return (
    <div className="crumb">
      <Link to="/">Home</Link>
      <span>/</span>
      {name}
    </div>
  )
}
export function NavReset() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
    const label = decodeURIComponent(
      pathname.split('/').pop() || 'Pakistani Fashion',
    ).replaceAll('-', ' ')
    document.title =
      label.charAt(0).toUpperCase() + label.slice(1) + ' | SITARAZ Clothing'
  }, [pathname])
  return null
}
