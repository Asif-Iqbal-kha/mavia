import { useState, useEffect, useRef, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BrowserRouter,
  Link,
  NavLink,
  Routes,
  Route,
  useLocation,
  useNavigate,
} from 'react-router-dom'
import {
  Search,
  Heart,
  ShoppingBag,
  UserRound,
  Package,
  Menu,
  X,
  ChevronDown,
} from 'lucide-react'
import { Provider, useStore, NavReset, Empty } from './store'
import { ProductTicker } from './ProductTicker'
import { Home, Catalog, Details, Info } from './shopping'
import { Bag, Checkout, Confirmation, Tracking, Account } from './customer'
import './style.css'
const Admin = lazy(() => import('./admin'))
function MobileMenu({ products, categories, count, close, search }) {
  const dialog = useRef(null)
  const [selected, select] = useState('')
  const names = [...new Set([...categories.map(c => c.name), ...products.map(p => p.category)].filter(Boolean))]
  const category = names.includes(selected) ? selected : names[0]
  const items = products.filter(p => p.category === category)
  const path = category ? '/collections/' + encodeURIComponent(category) : '/shop'
  useEffect(() => {
    const el = dialog.current
    el.showModal()
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      el.close()
      document.body.style.overflow = previous
    }
  }, [])
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 651px)')
    const resize = () => { if (desktop.matches) close() }
    desktop.addEventListener('change', resize)
    return () => desktop.removeEventListener('change', resize)
  }, [close])
  return (
    <dialog ref={dialog} className="mobile-catalog" aria-label="Shop navigation"
      onCancel={close} onClick={e => { if (e.target.closest('a')) close() }}>
      <div className="mobile-menu-head">
        <button className="icon" aria-label="Close menu" onClick={close}><X /></button>
        <Link to="/"><img src="/media/sitaraz-wordmark.webp" width="108" alt="SITARAZ Clothing" /></Link>
        <button className="icon menu-search" aria-label="Search products" onClick={search}><Search /></button>
        <Link className="icon" aria-label="My account" to="/account"><UserRound /></Link>
        <Link className="icon" aria-label={'Shopping bag, ' + count + ' items'} to="/bag"><ShoppingBag /></Link>
      </div>
      <div className="mobile-departments" role="group" aria-label="Departments">
        {names.map(n => <button key={n} aria-pressed={n === category} onClick={() => select(n)}>{n}</button>)}
      </div>
      <nav className="mobile-menu-list" aria-label={category || 'Shop'}>
        {items.some(p => p.original > p.price) && <Link className="menu-offers" to={path + '?discount=1'}>Sale</Link>}
        <Link to={path}>View all{category && ' · ' + category}</Link>
        {items.map(p => <Link key={p._id} to={'/products/' + p.slug}>{p.name}</Link>)}
        {items.some(p => p.collection) && <section>
          <h2>Shop by collection</h2>
          {[...new Set(items.map(p => p.collection).filter(Boolean))].map(c =>
            <Link key={c} to={path + '?collection=' + encodeURIComponent(c)}>{c}</Link>)}
        </section>}
        <section><h2>Help</h2>
          <Link to="/track-order">Track order</Link>
          <Link to="/wishlist">Wishlist</Link>
          <Link to="/pages/contact">Contact us</Link>
        </section>
      </nav>
    </dialog>
  )
}
function Header() {
  const { settings, products, cart, user } = useStore(),
    [panel, setPanel] = useState(''),
    [query, setQuery] = useState('')
  const navigate = useNavigate(),
    loc = useLocation()
  useEffect(() => setPanel(''), [loc.pathname, loc.search])
  useEffect(() => {
    const f = (e) => {
      if (e.key === 'Escape') setPanel('')
    }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [])
  const cats = settings.categories.filter((c) =>
    products.some((p) => p.category === c.name),
  )
  const toggle = (s) => setPanel(panel === s ? '' : s)
  const count = cart.reduce((a, c) => a + c.qty, 0)
  const nav = (
    <>
      <NavLink to="/collections/new-arrivals">New Arrivals</NavLink>
      {cats
        .filter((c) => c.name !== 'Festive')
        .map((c) => (
          <NavLink
            key={c.name}
            to={'/collections/' + encodeURIComponent(c.name)}
          >
            {c.name}
          </NavLink>
        ))}
      <button
        aria-expanded={panel === 'collections'}
        onClick={() => toggle('collections')}
      >
        Collections <ChevronDown size={13} />
      </button>
      {products.some((p) => p.original > p.price) && (
        <NavLink className="sale" to="/collections/sale">
          Sale
        </NavLink>
      )}
    </>
  )
  return (
    <header>
      <ProductTicker announcement={settings.announcement} products={products} />
      <div className="mast">
        <div className="mast-left">
          <button
            className="icon mobile-only"
            aria-label="Navigation menu"
            aria-expanded={panel === 'menu'}
            onClick={() => toggle('menu')}
          >
            <Menu />
          </button>
          <Link className="track" to="/track-order">
            <Package size={17} />
            Track order
          </Link>
        </div>
        <Link className="brand" to="/">
          <img
            width="128"
            height="43"
            src="/media/sitaraz-wordmark.webp"
            alt="SITARAZ Clothing"
          />
        </Link>
        <div className="tools">
          <button
            aria-label="Search products"
            className="icon"
            onClick={() => toggle('search')}
          >
            <Search />
          </button>
          <Link
            className="icon desktop-only"
            aria-label="My account"
            to="/account"
          >
            <UserRound />
          </Link>
          <Link
            className="icon desktop-only"
            aria-label="Wishlist"
            to="/wishlist"
          >
            <Heart />
          </Link>
          <Link
            className="icon bag-icon"
            aria-label={'Shopping bag, ' + count + ' items'}
            to="/bag"
          >
            <ShoppingBag />
            {count > 0 && <b>{count}</b>}
          </Link>
        </div>
      </div>
      <nav className="main-nav" aria-label="Shop">
        {nav}
      </nav>
      {panel === 'menu' && <MobileMenu products={products} categories={cats} count={count}
        close={() => setPanel('')} search={() => setPanel('search')} />}
      {panel && panel !== 'menu' && (
        <div className="nav-panel">
          <button
            className="panel-close icon"
            aria-label="Close menu"
            onClick={() => setPanel('')}
          >
            <X />
          </button>
          {panel === 'search' ? (
            <>
              <form
                className="searchbar"
                onSubmit={(e) => {
                  e.preventDefault()
                  navigate('/shop?q=' + encodeURIComponent(query))
                  setPanel('')
                }}
              >
                <Search size={20} />
                <input
                  autoFocus
                  aria-label="Search the catalog"
                  placeholder="Search products, fabrics, collections…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <button>Search</button>
              </form>
              {query && (
                <div className="suggestions">
                  {products
                    .filter((p) =>
                      (p.name + ' ' + p.fabric)
                        .toLowerCase()
                        .includes(query.toLowerCase()),
                    )
                    .slice(0, 5)
                    .map((p) => (
                      <Link key={p._id} to={'/products/' + p.slug}>
                        {p.name}
                      </Link>
                    ))}
                </div>
              )}
            </>
          ) : (
            <div className="suggestions">
              <Link to="/shop">Shop all</Link>
              {[
                ...new Set(products.map((p) => p.collection).filter(Boolean)),
              ].map((c) => (
                <Link key={c} to={'/shop?collection=' + encodeURIComponent(c)}>
                  {c}
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </header>
  )
}
function Footer() {
  const { settings: s, user } = useStore()
  return (
    <footer>
      <div className="footer-grid">
        <div>
          <img
            src="/media/sitaraz-wordmark.webp"
            alt="SITARAZ Clothing"
            width="142"
          />
          <p>Pakistani fashion since 2020.</p>
        </div>
        <div>
          <strong>Explore</strong>
          <Link to="/shop">Shop all</Link>
          <Link to="/collections/new-arrivals">New arrivals</Link>
          <Link to="/pages/about">About SITARAZ</Link>
        </div>
        <div>
          <strong>Customer care</strong>
          {[
            ['/track-order', 'Track order'],
            ['/pages/contact', 'Contact us'],
            ['/pages/sizeGuide', 'Size guide'],
            ...(s.delivery ? [['/pages/delivery', 'Delivery']] : []),
            ...(s.exchange ? [['/pages/exchange', 'Returns & exchanges']] : []),
            ...(s.faq ? [['/pages/faq', 'FAQs']] : []),
          ].map(([url, name]) => (
            <Link key={url} to={url}>
              {name}
            </Link>
          ))}
        </div>
        <div>
          <strong>My SITARAZ</strong>
          <Link to="/account">Account & orders</Link>
          <Link to="/wishlist">Wishlist</Link>
          {user?.permissions.length > 0 && (
            <Link to="/admin">Store administration</Link>
          )}
          {s.whatsapp && (
            <a href={'https://wa.me/' + s.whatsapp.replace('+', '')}>
              WhatsApp
            </a>
          )}
          {s.instagram && <a href={s.instagram}>Instagram</a>}
          {s.facebook && <a href={s.facebook}>Facebook</a>}
        </div>
      </div>
      <div className="copyright">
        © {new Date().getFullYear()} SITARAZ Clothing{' '}
        <span>
          {s.privacy && <Link to="/pages/privacy">Privacy</Link>}{' '}
          {s.terms && <Link to="/pages/terms">Terms</Link>} Pakistan · PKR
        </span>
      </div>
    </footer>
  )
}
function WhatsAppChat() {
  const { settings, products } = useStore()
  const { pathname } = useLocation()
  const number = settings.whatsapp?.replace(/\D/g, '')
  if (!number || pathname.startsWith('/admin')) return null
  const item = products.find(p => pathname === '/products/' + p.slug)
  const message = item
    ? `Assalamualaikum! I'd like to ask about the ${item.name}. ${window.location.origin}/products/${item.slug}`
    : "Assalamualaikum! I'd like some help shopping at SITARAZ Clothing."
  return (
    <a className="whatsapp-chat" href={`https://wa.me/${number}?text=${encodeURIComponent(message)}`}
      target="_blank" rel="noopener noreferrer" aria-label="Chat with SITARAZ on WhatsApp"
      title="Chat with SITARAZ on WhatsApp">
      <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
        <path fill="none" stroke="currentColor" strokeWidth="2" d="M27.8 15.6a11.9 11.9 0 0 1-17.6 10.5L4 27.8l1.7-6.1a11.9 11.9 0 1 1 22.1-6.1Z" />
        <path fill="currentColor" d="M11.3 8.9c-.4 0-.8.1-1.1.5-.5.6-1.1 1.4-1 2.8.1 2.2 2 4.8 4.3 6.8 1.8 1.6 4.5 2.9 6.2 3 1.2.1 2.7-.7 3-1.8.2-.6.3-1.3.1-1.5l-3.1-1.5c-.3-.1-.5 0-.7.3l-1 1.1c-.2.2-.4.3-.8.1-2.1-.9-3.7-2.2-4.9-4.2-.2-.3-.1-.5.1-.7l.9-1.2c.2-.3.2-.5.1-.8l-1.2-2.7c-.2-.4-.6-.3-.9-.3Z" />
      </svg>
    </a>
  )
}
function App() {
  return (
    <Provider>
      <NavReset />
      <a href="#main" className="skip">
        Skip to content
      </a>
      <Header />
      <main id="main">
        <Suspense fallback={<p className="wrap">Loading…</p>}>
          <Routes>
            <Route index element={<Home />} />
            <Route path="shop" element={<Catalog />} />
            <Route path="collections/:category" element={<Catalog />} />
            <Route path="wishlist" element={<Catalog saved />} />
            <Route path="products/:slug" element={<Details />} />
            <Route path="bag" element={<Bag />} />
            <Route path="checkout" element={<Checkout />} />
            <Route path="confirmation" element={<Confirmation />} />
            <Route path="track-order" element={<Tracking />} />
            <Route path="account/*" element={<Account />} />
            <Route path="pages/:page" element={<Info />} />
            <Route path="admin/*" element={<Admin />} />
            <Route path="*" element={<Empty title="Page unavailable" />} />
          </Routes>
        </Suspense>
      </main>
      <Footer />
      <WhatsAppChat />
    </Provider>
  )
}
createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
)
