import { useState, useEffect } from 'react'
import { Link, useParams, useSearchParams, useNavigate } from 'react-router-dom'
import { ArrowRight, Heart, SlidersHorizontal, ZoomIn } from 'lucide-react'
import {
  useStore,
  Card,
  DiscountBadge,
  api,
  price,
  Crumb,
  Empty,
  ErrorText,
  Field,
} from './store'
function Newsletter() {
  const [done, setDone] = useState(false),
    [error, setError] = useState('')
  return (
    <section className="newsletter">
      <div>
        <h2>Letters from SITARAZ</h2>
        <p>Receive collection launches and store news by email.</p>
      </div>
      {done ? (
        <p role="status">You’re subscribed.</p>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            try {
              await api('/newsletter', 'POST', {
                email: e.target.email.value,
                consent: true,
              })
              setDone(true)
            } catch (x) {
              setError(x.message)
            }
          }}
        >
          <label className="sr" htmlFor="news">
            Email address
          </label>
          <input
            id="news"
            name="email"
            type="email"
            placeholder="Your email address"
            required
          />
          <button>Subscribe</button>
          <ErrorText error={error} />
        </form>
      )}
    </section>
  )
}
export function Home() {
  const { settings: s, products, demo } = useStore(),
    cats = s.categories.filter((c) =>
      products.some((p) => p.category === c.name),
    )
  const arrivals = products.slice(0, 4),
    best = products
      .filter((p) => p.sold > 0)
      .sort((a, b) => b.sold - a.sold)
      .slice(0, 4)
  return (
    <>
      <section className="hero">
        <picture>
          {(s.mobileHero || s.hero === '/media/hero.webp') && (
            <source
              media="(max-width:650px)"
              srcSet={s.mobileHero || '/media/hero-mobile.webp'}
            />
          )}
          <img
            fetchPriority="high"
            src={s.hero}
            alt="Terracotta embroidered ensemble in a sunlit courtyard"
            width="1920"
            height="640"
          />
        </picture>
        <div className="hero-inner">
          <div className="eyebrow hero-label">{s.kicker}</div>
          <h1>
            {s.title === 'Meher in Rust' ? (
              <>Meher <em>in Rust</em></>
            ) : s.title}
          </h1>
          <p>{s.subtitle}</p>
          <Link className="hero-shop" to="/shop">
            Shop all styles <ArrowRight size={17} strokeWidth={1.5} aria-hidden="true" />
          </Link>
        </div>
        {demo && <small className="photo-caption">Campaign preview</small>}
      </section>
      {s.sections.map((key) => {
        if (key === 'categories' && cats.length)
          return (
            <section className="wrap home-section" key={key}>
              <div className="section-head">
                <div>
                  <div className="eyebrow red">The collections</div>
                  <h2>Shop by category</h2>
                </div>
                <Link className="under" to="/shop">
                  Shop all
                </Link>
              </div>
              <div className="category-grid">
                {cats.map((c) => (
                  <Link
                    className="category"
                    key={c.name}
                    to={'/collections/' + encodeURIComponent(c.name)}
                  >
                    <img src={c.image} alt="" loading="lazy" />
                    <span>{c.name}</span>
                  </Link>
                ))}
              </div>
            </section>
          )
        if (
          (key === 'arrivals' && arrivals.length) ||
          (key === 'bestsellers' && best.length)
        )
          return (
            <section className="wrap home-section" key={key}>
              <div className="section-head">
                <h2>{key === 'arrivals' ? 'New arrivals' : 'Best sellers'}</h2>
                <Link
                  className="under"
                  to={
                    key === 'arrivals'
                      ? '/collections/new-arrivals'
                      : '/shop?sort=best'
                  }
                >
                  View all
                </Link>
              </div>
              {demo && (
                <p className="muted">
                  Sample catalog · Orders placed here are for demonstration.
                </p>
              )}
              <div className="grid">
                {(key === 'arrivals' ? arrivals : best).map((p) => (
                  <Card p={p} key={p._id} />
                ))}
              </div>
            </section>
          )
        if (
          key === 'featured' &&
          s.featuredImage &&
          products.some((p) => p.collection === s.featuredCollection)
        )
          return (
            <section className="editorial wrap" key={key}>
              <img src={s.featuredImage} loading="lazy" alt={s.featuredTitle} />
              <div>
                <div className="eyebrow">Featured collection</div>
                <h2>{s.featuredTitle}</h2>
                <Link
                  className="under"
                  to={
                    '/shop?collection=' +
                    encodeURIComponent(s.featuredCollection)
                  }
                >
                  View collection
                </Link>
              </div>
            </section>
          )
        if (key === 'about' && s.about)
          return (
            <section className="intro wrap" key={key}>
              <h2>About SITARAZ</h2>
              <p>{s.about.split('\n\n')[0]}</p>
              <Link to="/pages/about">More about SITARAZ</Link>
            </section>
          )
        if (key === 'newsletter') return <Newsletter key={key} />
        return null
      })}
    </>
  )
}
const unique = (arr) => [...new Set(arr.filter(Boolean))]
export function Catalog({ saved = false }) {
  const { category } = useParams(),
    [params, setParams] = useSearchParams(),
    { products, wishlist } = useStore()
  const [open, setOpen] = useState(false),
    [limit, setLimit] = useState(12)
  useEffect(() => setLimit(12), [params, category, saved])
  function change(k, v) {
    const d = new URLSearchParams(params)
    v ? d.set(k, v) : d.delete(k)
    setParams(d)
  }
  const q = params.get('q') || '',
    sort = params.get('sort') || 'new'
  let list = products.filter(
    (p) =>
      (!saved || wishlist.includes(p._id)) &&
      (!category ||
        category === 'new-arrivals' ||
        (category === 'sale' ? p.original > p.price : p.category === category)),
  )
  list = list.filter(
    (p) =>
      [p.name, p.category, p.collection, p.fabric, p.description]
        .join(' ')
        .toLowerCase()
        .includes(q.toLowerCase()) &&
      ['category', 'fabric', 'collection'].every(
        (k) => !params.get(k) || p[k] === params.get(k),
      ) &&
      p.variants.some(
        (v) =>
          (!params.get('size') || v.size === params.get('size')) &&
          (!params.get('color') || v.color === params.get('color')) &&
          (!params.get('available') || v.stock > 0),
      ) &&
      (!params.get('max') || p.price <= Number(params.get('max')) * 100) &&
      (!params.get('discount') || p.original > p.price),
  )
  const discount = (p) => (p.original ? 1 - p.price / p.original : 0)
  list.sort((a, b) =>
    sort === 'low'
      ? a.price - b.price
      : sort === 'high'
        ? b.price - a.price
        : sort === 'best'
          ? b.sold - a.sold
          : sort === 'featured'
            ? Number(b.featured) - Number(a.featured)
            : sort === 'discount'
              ? discount(b) - discount(a)
              : new Date(b.createdAt) - new Date(a.createdAt),
  )
  const title = saved
    ? 'Wishlist'
    : q
      ? 'Search results'
      : category === 'new-arrivals'
        ? 'New arrivals'
        : category === 'sale'
          ? 'Sale'
          : category || params.get('collection') || 'Shop all'
  return (
    <div className="wrap page">
      <Crumb name={title} />
      <h1>{title}</h1>
      <div className="catalog-bar">
        <button
          className="plain"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <SlidersHorizontal size={17} /> Filters
        </button>
        <small>{list.length} products</small>
        <select
          aria-label="Sort products"
          value={sort}
          onChange={(e) => change('sort', e.target.value)}
        >
          {Object.entries({
            new: 'Newest arrivals',
            low: 'Price: low to high',
            high: 'Price: high to low',
            best: 'Best selling',
            featured: 'Featured',
            discount: 'Highest discount',
          }).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      {open && (
        <div className="filters">
          <Field
            label="Search"
            value={q}
            onChange={(e) => change('q', e.target.value)}
          />
          {Object.entries({
            category: products.map((p) => p.category),
            fabric: products.map((p) => p.fabric),
            collection: products.map((p) => p.collection),
            size: products.flatMap((p) => p.variants.map((v) => v.size)),
            color: products.flatMap((p) => p.variants.map((v) => v.color)),
          }).map(([k, vals]) => (
            <Field key={k} label={k}>
              <select
                value={params.get(k) || ''}
                onChange={(e) => change(k, e.target.value)}
              >
                <option value="">All</option>
                {unique(vals).map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </Field>
          ))}
          <Field
            label="Maximum price (PKR)"
            type="number"
            min="0"
            value={params.get('max') || ''}
            onChange={(e) => change('max', e.target.value)}
          />
          {['available', 'discount'].map((k) => (
            <label key={k}>
              <input
                type="checkbox"
                checked={!!params.get(k)}
                onChange={(e) => change(k, e.target.checked ? '1' : '')}
              />
              {k === 'available' ? ' In stock' : ' On sale'}
            </label>
          ))}
          <button onClick={() => setParams({})}>Clear filters</button>
        </div>
      )}
      {list.length ? (
        <div className="grid">
          {list.slice(0, limit).map((p) => (
            <Card p={p} key={p._id} />
          ))}
        </div>
      ) : (
        <Empty
          title={saved ? 'Your wishlist is empty' : 'No matching products'}
        >
          <p>
            {saved
              ? 'Save a piece using its heart icon.'
              : 'Try another search or clear the filters.'}
          </p>
        </Empty>
      )}
      {limit < list.length && (
        <button className="center" onClick={() => setLimit(limit + 12)}>
          Load more
        </button>
      )}
    </div>
  )
}
export function Details() {
  const { slug } = useParams(),
    { products } = useStore(),
    p = products.find((p) => p.slug === slug)
  return p ? (
    <Product key={p._id} p={p} />
  ) : (
    <Empty title="Product unavailable" />
  )
}
function Product({ p }) {
  const {
      cart,
      updateCart,
      wish,
      wishlist,
      settings: s,
      demo,
      products,
      user,
      notify,
    } = useStore(),
    navigate = useNavigate()
  const colors = unique(p.variants.map((v) => v.color)),
    [color, setColor] = useState(colors.length === 1 ? colors[0] : ''),
    [size, setSize] = useState(''),
    [qty, setQty] = useState(1),
    [idx, setIdx] = useState(0),
    [zoom, setZoom] = useState(false),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [reviews, setReviews] = useState([]),
    [recent] = useState(() => {
      try {
        return JSON.parse(localStorage.getItem('recent') || '[]')
      } catch {
        return []
      }
    })
  const variant = p.variants.find((v) => v.color === color && v.size === size)
  const displayOnly = p.demo && !demo
  useEffect(() => {
    api('/reviews/' + p._id)
      .then(setReviews)
      .catch((e) => setError(e.message))
    localStorage.setItem(
      'recent',
      JSON.stringify([p._id, ...recent.filter((i) => i !== p._id)].slice(0, 8)),
    )
  }, [p._id])
  async function add(buy) {
    setError('')
    if (!variant) {
      setError('Choose a colour and size first.')
      return
    }
    setBusy(true)
    try {
      await updateCart({
        product: p._id,
        sku: variant.sku,
        qty: qty + (cart.find((l) => l.sku === variant.sku)?.qty || 0),
      })
      buy ? navigate('/checkout') : notify('Added to your bag')
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="wrap page">
      <Crumb name={p.category + ' / ' + p.name} />
      <div className="detail">
        <div>
          <div className="detail-photo">
          <button
            className="zoom"
            aria-label="Enlarge product image"
            onClick={() => setZoom(!zoom)}
          >
            <img
              src={p.images[idx]}
              alt={p.name}
              style={{ objectFit: zoom ? 'none' : 'cover' }}
            />
            <ZoomIn />
          </button>
          <DiscountBadge product={p} />
          </div>
          {p.images.length > 1 && (
            <div className="thumbs">
              {p.images.map((i, n) => (
                <button onClick={() => setIdx(n)} key={i}>
                  <img src={i} alt={'View ' + (n + 1)} />
                </button>
              ))}
            </div>
          )}
          {p.video && <video src={p.video} controls />}
        </div>
        <div className="detail-copy">
          <div className="eyebrow">{p.collection}</div>
          <h1>{p.name}</h1>
          <p className="product-price">
            {price(p.price)}{' '}
            <del>{p.original > p.price && price(p.original)}</del>
          </p>
          {p.demo && (
            <p className="demo-note">
              {displayOnly
                ? 'Sample design · For browsing only'
                : 'Demonstration product · Sample orders only'}
            </p>
          )}
          <p>{p.description}</p>
          <fieldset>
            <legend>Colour {color && ' · ' + color}</legend>
            {colors.map((c) => (
              <button
                aria-pressed={color === c}
                key={c}
                disabled={!p.variants.some((v) => v.color === c && v.stock)}
                onClick={() => {
                  setColor(c)
                  setSize('')
                }}
              >
                {c}
              </button>
            ))}
          </fieldset>
          <fieldset>
            <legend>Select size</legend>
            {unique(p.variants.map((v) => v.size)).map((v) => (
              <button
                key={v}
                aria-pressed={size === v}
                disabled={
                  !p.variants.some(
                    (i) =>
                      i.size === v && (!color || i.color === color) && i.stock,
                  )
                }
                onClick={() => setSize(v)}
              >
                {v}
              </button>
            ))}
          </fieldset>
          <div className="qty-row">
            {!displayOnly && (
              <Field
                label="Quantity"
                type="number"
                min="1"
                max={Math.min(99, variant?.stock || 99)}
                value={qty}
                onChange={(e) =>
                  setQty(Math.max(1, Math.min(99, Number(e.target.value))))
                }
              />
            )}
            <small>
              {variant
                ? variant.stock +
                  (displayOnly ? ' sample units · ' : ' available · ') +
                  variant.sku
                : 'Select a variant to see stock'}
            </small>
          </div>
          <ErrorText error={error} />
          <div className="actions">
            {!displayOnly && (
              <button
                className="dark grow"
                disabled={busy}
                onClick={() => add(false)}
              >
                Add to Bag
              </button>
            )}
            <button aria-label="Save to wishlist" onClick={() => wish(p)}>
              <Heart
                size={19}
                fill={wishlist.includes(p._id) ? 'currentColor' : 'none'}
              />
            </button>
          </div>
          {!displayOnly && (
            <button disabled={busy} className="full" onClick={() => add(true)}>
              Buy Now
            </button>
          )}
          {Object.entries({
            'Fabric & care': [p.fabric, p.stitching, p.care]
              .filter(Boolean)
              .join(' · '),
            'Size guide': s.sizeGuide,
            Delivery: s.delivery,
            'Returns & exchanges': s.exchange,
          })
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <details key={k}>
                <summary>{k}</summary>
                <p>{v}</p>
              </details>
            ))}
        </div>
      </div>
      <section className="block">
        <h2>Customer reviews</h2>
        {reviews.length ? (
          reviews.map((r) => (
            <p key={r._id}>
              <strong>
                {r.name} · {r.rating}/5
              </strong>{' '}
              {r.text}
            </p>
          ))
        ) : (
          <p>No reviews yet.</p>
        )}
        {user && (
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault()
              try {
                await api('/reviews/' + p._id, 'POST', {
                  rating: Number(e.target.rating.value),
                  text: e.target.text.value,
                })
                setReviews(await api('/reviews/' + p._id))
                notify('Review saved')
              } catch (x) {
                notify(x.message)
              }
            }}
          >
            <Field label="Rating">
              <select name="rating">
                {[5, 4, 3, 2, 1].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </Field>
            <Field label="Your review" name="text" required />
            <button>Submit review</button>
          </form>
        )}
      </section>
      {[
        [
          'You may also like',
          products.filter((i) => i._id !== p._id).slice(0, 4),
        ],
        [
          'Recently viewed',
          recent
            .filter((id) => id !== p._id)
            .map((id) => products.find((p) => p._id === id))
            .filter(Boolean)
            .slice(0, 4),
        ],
      ].map(
        ([name, items]) =>
          items.length > 0 && (
            <section className="block" key={name}>
              <h2>{name}</h2>
              <div className="grid">
                {items.map((i) => (
                  <Card key={i._id} p={i} />
                ))}
              </div>
            </section>
          ),
      )}
    </div>
  )
}
export function Info() {
  const { page } = useParams(),
    { settings: s, notify } = useStore()
  const names = {
    about: 'About SITARAZ',
    contact: 'Contact us',
    sizeGuide: 'Size guide',
    faq: 'Frequently asked questions',
    delivery: 'Shipping & delivery',
    exchange: 'Returns & exchanges',
    privacy: 'Privacy policy',
    terms: 'Terms & conditions',
  }
  if (!names[page]) return <Empty title="Page unavailable" />
  return (
    <div className="narrow page">
      <Crumb name={names[page]} />
      <h1>{names[page]}</h1>
      {page === 'about' ? (
        <article className="about-story">
          {s.about?.split(/\n\s*\n/).map((paragraph, i) => <p key={i}>{paragraph}</p>)}
          <p><strong>SITARAZ – Your Style, Your Identity.</strong></p>
          <h2>For More Information</h2>
          <strong>SITARAZ Clothing</strong>
          <ul>
            <li>Call: <a href="tel:+923496541743">0349-6541743</a></li>
            {s.email && <li>Email: <a href={'mailto:' + s.email}>{s.email}</a></li>}
            {s.whatsapp && <li>WhatsApp: <a href={'https://wa.me/' + s.whatsapp.replace('+', '')}>{s.whatsapp === '+923496541743' ? '0349-6541743' : s.whatsapp}</a></li>}
            <li>Online Store: Available 24/7</li>
            <li>Physical Store: Mardan, Pakistan</li>
          </ul>
          <h3>Customer Support</h3>
          <p>Our online store is open 24/7 for shopping and orders. For any questions, orders, or assistance, feel free to contact us.</p>
          <p>We're always happy to help!</p>
          <p><strong>SITARAZ – Your Style, Your Identity.</strong></p>
        </article>
      ) : page === 'contact' ? (
        <>
          {s.email && (
            <p>
              <a href={'mailto:' + s.email}>{s.email}</a>
            </p>
          )}
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault()
              const f = e.currentTarget
              try {
                await api(
                  '/contact',
                  'POST',
                  Object.fromEntries(new FormData(f)),
                )
                f.reset()
                notify('Your message has been received')
              } catch (x) {
                notify(x.message)
              }
            }}
          >
            <Field label="Name" name="name" required />
            <Field label="Email" name="email" type="email" required />
            <Field label="Message">
              <textarea name="text" required />
            </Field>
            <button className="dark">Send message</button>
          </form>
        </>
      ) : (
        <p className="prose">
          {s[page] || 'Please contact the store for details.'}
        </p>
      )}
    </div>
  )
}
