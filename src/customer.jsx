import { useEffect, useState } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { Trash2, PackageCheck } from 'lucide-react'
import { useStore, api, price, Crumb, Empty, ErrorText, Field } from './store'
const regions = [
  'Punjab',
  'Sindh',
  'Khyber Pakhtunkhwa',
  'Balochistan',
  'Islamabad Capital Territory',
  'Gilgit-Baltistan',
  'Azad Jammu and Kashmir',
]
const cities = {
  Punjab: ['Lahore', 'Faisalabad', 'Rawalpindi', 'Multan'],
  Sindh: ['Karachi', 'Hyderabad', 'Sukkur'],
  'Khyber Pakhtunkhwa': ['Peshawar', 'Abbottabad'],
  Balochistan: ['Quetta', 'Gwadar'],
  'Islamabad Capital Territory': ['Islamabad'],
  'Gilgit-Baltistan': ['Gilgit', 'Skardu'],
  'Azad Jammu and Kashmir': ['Muzaffarabad', 'Mirpur'],
}
function Summary({ q, children }) {
  return (
    <aside className="summary">
      <h2>Order summary</h2>
      {q ? (
        <>
          {[
            ['Subtotal', q.subtotal],
            ['Discount', -q.discount],
            ['Delivery', q.shipping],
            ['Tax', q.tax],
            ['Total', q.total],
          ].map(([label, val]) => (
            <div
              className={'summary-line ' + (label === 'Total' ? 'total' : '')}
              key={label}
            >
              <span>{label}</span>
              <strong>{price(val)}</strong>
            </div>
          ))}
        </>
      ) : (
        <p>Calculating totals…</p>
      )}
      {children}
    </aside>
  )
}
export function Bag() {
  const { cart, products, updateCart } = useStore(),
    [q, setQ] = useState(null),
    [error, setError] = useState(''),
    [code, setCode] = useState(sessionStorage.getItem('coupon') || ''),
    [coupon, setCoupon] = useState(code),
    [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!cart.length) return
    let current = true
    setQ(null)
    api('/quote', 'POST', { coupon })
      .then((v) => {
        if (current) {
          setQ(v)
          setError('')
        }
      })
      .catch((e) => {
        if (current) setError(e.message)
      })
    return () => {
      current = false
    }
  }, [cart, coupon])
  async function update(line, n) {
    setBusy(true)
    try {
      await updateCart({
        product: line.product,
        sku: line.sku,
        qty: n,
      })
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  if (!cart.length)
    return (
      <Empty title="Your bag is empty">
        <p>Find something you love in the collection.</p>
      </Empty>
    )
  return (
    <div className="wrap page">
      <Crumb name="Shopping bag" />
      <h1>Shopping bag</h1>
      <div className="columns">
        <div>
          {cart.map((l) => {
            const p = products.find((p) => p._id === l.product),
              v = p?.variants.find((v) => v.sku === l.sku)
            return (
              <div className="bag-line" key={l.sku}>
                {p && <img src={p.images[0]} alt="" />}
                <div className="grow">
                  <h3>
                    {p ? (
                      <Link to={'/products/' + p.slug}>{p.name}</Link>
                    ) : (
                      'Unavailable product'
                    )}
                  </h3>
                  <p>{v ? v.color + ' / ' + v.size : l.sku}</p>
                  <strong>{p && price(p.price)}</strong>
                  <div className="stepper">
                    <button
                      disabled={busy || l.qty < 2}
                      aria-label="Decrease quantity"
                      onClick={() => update(l, l.qty - 1)}
                    >
                      −
                    </button>
                    <span>{l.qty}</span>
                    <button
                      disabled={busy || l.qty >= (v?.stock || 0)}
                      aria-label="Increase quantity"
                      onClick={() => update(l, l.qty + 1)}
                    >
                      +
                    </button>
                  </div>
                </div>
                <button
                  className="icon"
                  aria-label="Remove item"
                  disabled={busy}
                  onClick={() => update(l, 0)}
                >
                  <Trash2 size={18} />
                </button>
              </div>
            )
          })}
          <Link className="under" to="/shop">
            Continue shopping
          </Link>
        </div>
        <Summary q={q}>
          <form
            className="inline"
            onSubmit={(e) => {
              e.preventDefault()
              setCoupon(code.trim())
              sessionStorage.setItem('coupon', code.trim())
            }}
          >
            <input
              aria-label="Coupon code"
              placeholder="Coupon code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            <button>Apply</button>
          </form>
          {coupon && (
            <button
              className="link"
              onClick={() => {
                setCode('')
                setCoupon('')
                sessionStorage.removeItem('coupon')
              }}
            >
              Remove coupon
            </button>
          )}
          <ErrorText error={error} />
          {q && (
            <Link className="btn dark full" to="/checkout">
              Proceed to checkout
            </Link>
          )}
        </Summary>
      </div>
    </div>
  )
}
export function Checkout() {
  const { cart, settings: s, demo, user, refresh } = useStore(),
    navigate = useNavigate(),
    [q, setQ] = useState(null),
    [err, setErr] = useState(''),
    [busy, setBusy] = useState(false),
    [province, setProvince] = useState(''),
    [city, setCity] = useState(''),
    [method, setMethod] = useState(
      s.cod
        ? 'Cash on Delivery'
        : s.bank
          ? 'Bank Transfer'
          : s.online
            ? 'Safepay Checkout'
            : '',
    )
  const coupon = sessionStorage.getItem('coupon') || ''
  const [key] = useState(() => {
    const signature = JSON.stringify(cart),
      old = JSON.parse(sessionStorage.getItem('checkout-key') || 'null')
    if (old?.signature === signature) return old.key
    const key = crypto.randomUUID()
    sessionStorage.setItem('checkout-key', JSON.stringify({ key, signature }))
    return key
  })
  useEffect(() => {
    if (!cart.length) return
    const controller = new AbortController()
    setQ(null)
    const timer = setTimeout(() => {
      api('/quote', 'POST', { coupon, province, city }, controller.signal)
      .then((v) => {
        if (!controller.signal.aborted) {
          setQ(v)
          setErr('')
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setErr(e.message)
      })
    }, city ? 220 : 0)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [coupon, province, city, cart])
  async function submit(e) {
    e.preventDefault()
    if (busy) return
    const form = Object.fromEntries(new FormData(e.currentTarget))
    setBusy(true)
    setErr('')
    try {
      const order = await api('/orders', 'POST', {
        key,
        coupon,
        method,
        contact: { ...form, province, city },
      })
      sessionStorage.setItem(
        'last-order',
        JSON.stringify({
          ref: order.ref,
          total: order.total,
          demo: order.demo,
          method: order.method,
        }),
      )
      sessionStorage.removeItem('coupon')
      sessionStorage.removeItem('checkout-key')
      navigate('/confirmation', { replace: true })
      await refresh()
    } catch (x) {
      setErr(x.message)
      setBusy(false)
    }
  }
  if (!cart.length && !busy) return <Empty title="Your bag is empty" />
  return (
    <div className="wrap page">
      <Crumb name="Checkout" />
      <h1>Checkout</h1>
      {demo && (
        <p className="demo-note">
          Demo checkout · Use sample delivery details. No payment or shipment
          will be arranged.
        </p>
      )}
      <div className="columns">
        <form className="stack" onSubmit={submit}>
          <h2>Delivery details</h2>
          <div className="form-grid">
            <Field
              label="Full name"
              name="name"
              autoComplete="name"
              defaultValue={user?.name}
              required
            />
            <Field
              label="Mobile number"
              name="phone"
              type="tel"
              pattern="(03[0-9]{9}|\+923[0-9]{9})"
              placeholder="03XXXXXXXXX"
              required
            />
            <Field
              label="Email (optional)"
              name="email"
              type="email"
              defaultValue={user?.email}
            />
            <Field label="Province">
              <select
                value={province}
                onChange={(e) => {
                  setProvince(e.target.value)
                  setCity('')
                }}
                required
              >
                <option value="">Select province</option>
                {regions.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </Field>
            <Field
              label="City"
              value={city}
              list="cities"
              required
              onChange={(e) => setCity(e.target.value)}
            />
            <datalist id="cities">
              {(cities[province] || []).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </datalist>
            <Field
              label="Postal code (optional)"
              name="postal"
              autoComplete="postal-code"
            />
          </div>
          <Field
            label="Delivery address"
            name="address"
            list="addresses"
            autoComplete="street-address"
            required
          />
          <datalist id="addresses">
            {user?.addresses?.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </datalist>
          <Field label="Delivery instructions (optional)">
            <textarea name="instructions" />
          </Field>
          <h2>Payment method</h2>
          {[
            s.cod && 'Cash on Delivery',
            s.bank && s.bankDetails && 'Bank Transfer',
            s.online && 'Safepay Checkout',
          ]
            .filter(Boolean)
            .map((n) => (
              <label className="radio" key={n}>
                <input
                  type="radio"
                  name="payment"
                  checked={method === n}
                  onChange={() => setMethod(n)}
                />
                {n}
              </label>
            ))}
          {method === 'Bank Transfer' && <p>{s.bankDetails}</p>}
          {!method && (
            <p>Checkout opens when the store enables a payment method.</p>
          )}
          <ErrorText error={err} />
          <button className="dark" disabled={busy || !q || !method}>
            {busy
              ? 'Placing order…'
              : demo
                ? 'Place demo order'
                : 'Place order'}
          </button>
        </form>
        <Summary q={q}>
          {q?.items.map((i) => (
            <p key={i.sku}>
              {i.qty} × {i.name} · {i.size} / {i.color}
            </p>
          ))}
        </Summary>
      </div>
    </div>
  )
}
export function Confirmation() {
  const [o] = useState(() =>
      JSON.parse(sessionStorage.getItem('last-order') || 'null'),
    ),
    [error, setError] = useState(''),
    [pending, setPending] = useState(false)
  if (!o) return <Empty title="No recent order" />
  return (
    <section className="empty">
      <PackageCheck size={42} />
      <h1>{o.demo ? 'Demo order placed' : 'Order received'}</h1>
      <p>
        Your order number is <strong>{o.ref}</strong>.
      </p>
      <p>
        {o.method} · {price(o.total)}
      </p>
      {o.method === 'Safepay Checkout' && (
        <>
          <p>Track your order to check its payment status.</p>
          <button
            disabled={pending}
            onClick={async () => {
              setPending(true)
              try {
                const d = await api('/payments/' + o.ref + '/start', 'POST', {})
                window.location.assign(d.url)
              } catch (e) {
                setError(e.message)
                setPending(false)
              }
            }}
          >
            Continue to Safepay
          </button>
          <ErrorText error={error} />
        </>
      )}
      <Link className="btn dark" to={'/track-order?ref=' + o.ref}>
        Track order
      </Link>
    </section>
  )
}
function Timeline({ order: o }) {
  return (
    <div className="timeline">
      <h3>{o.ref}</h3>
      <p>
        {o.method} · {price(o.total)} · {o.payment}
      </p>
      <ol>
        {o.history?.map((s, i) => (
          <li key={i}>
            <strong>{s.status}</strong>
            <small>
              {new Date(s.at).toLocaleString('en-PK', {
                timeZone: 'Asia/Karachi',
              })}{' '}
              PKT
            </small>
          </li>
        ))}
      </ol>
      {o.courier && (
        <p>
          {o.courier} · {o.tracking}
        </p>
      )}
    </div>
  )
}
export function Tracking() {
  const [order, setOrder] = useState(null),
    [error, setError] = useState('')
  return (
    <div className="narrow page">
      <Crumb name="Order tracking" />
      <h1>Track your order</h1>
      <p>Enter the order number and mobile number used at checkout.</p>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault()
          setError('')
          setOrder(null)
          try {
            setOrder(
              await api(
                '/track',
                'POST',
                Object.fromEntries(new FormData(e.currentTarget)),
              ),
            )
          } catch (x) {
            setError(x.message)
          }
        }}
      >
        <Field
          label="Order number"
          name="ref"
          placeholder="SZ-…"
          defaultValue={new URLSearchParams(location.search).get('ref') || ''}
          required
        />
        <Field label="Mobile number" type="tel" name="phone" required />
        <button className="dark">Track order</button>
      </form>
      <ErrorText error={error} />
      {order && <Timeline order={order} />}
    </div>
  )
}
export function Account() {
  const { user, refresh, notify } = useStore(),
    loc = useLocation(),
    nav = useNavigate(),
    [mode, setMode] = useState('login'),
    [err, setErr] = useState(''),
    [busy, setBusy] = useState(false),
    [orders, setOrders] = useState([])
  const reset = loc.pathname === '/account/reset',
    view = reset ? 'reset' : mode
  useEffect(() => {
    if (user)
      api('/orders')
        .then(setOrders)
        .catch((e) => setErr(e.message))
  }, [user?.id])
  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setErr('')
    const d = Object.fromEntries(new FormData(e.currentTarget))
    try {
      if (view === 'reset')
        d.token = new URLSearchParams(loc.search).get('token')
      await api('/auth/' + view, 'POST', d)
      if (view === 'forgot')
        notify('If the account exists, a reset link will be emailed.')
      else if (view === 'reset') {
        notify('Your password has been reset')
        nav('/account')
        setMode('login')
      } else await refresh()
    } catch (x) {
      setErr(x.message)
    } finally {
      setBusy(false)
    }
  }
  if (!user || reset) {
    const title = {
      login: 'Sign in',
      register: 'Create an account',
      forgot: 'Reset password',
      reset: 'Choose a new password',
    }[view]
    return (
      <div className="narrow page">
        <Crumb name="My account" />
        <h1>{title}</h1>
        <form className="stack" onSubmit={submit} key={view}>
          {view === 'register' && (
            <Field label="Full name" name="name" required />
          )}
          {view !== 'reset' && (
            <Field label="Email" name="email" type="email" required />
          )}
          {view !== 'forgot' && (
            <Field
              label="Password"
              type="password"
              name="password"
              required
              minLength="8"
              maxLength="72"
              autoComplete={
                view === 'login' ? 'current-password' : 'new-password'
              }
            />
          )}
          <ErrorText error={err} />
          <button className="dark" disabled={busy}>
            {busy
              ? 'Please wait…'
              : view === 'forgot'
                ? 'Send reset link'
                : title}
          </button>
        </form>
        <div className="actions">
          <button
            className="link"
            onClick={() => {
              setErr('')
              nav('/account')
              setMode(view === 'login' ? 'register' : 'login')
            }}
          >
            {view === 'login' ? 'Create an account' : 'Back to sign in'}
          </button>
          {view === 'login' && (
            <button
              className="link"
              onClick={() => {
                setErr('')
                setMode('forgot')
              }}
            >
              Forgot password?
            </button>
          )}
        </div>
      </div>
    )
  }
  return (
    <div className="wrap page">
      <Crumb name="My account" />
      <div className="section-head">
        <h1>Hello, {user.name}</h1>
        <button
          onClick={async () => {
            await api('/auth/logout', 'POST', {})
            await refresh()
          }}
        >
          Sign out
        </button>
      </div>
      {user.permissions.length > 0 && (
        <Link className="btn dark" to="/admin">
          Open store administration
        </Link>
      )}
      <div className="columns">
        <div>
          <h2>Order history</h2>
          {!orders.length && (
            <p>You haven’t placed an order with this account.</p>
          )}
          {orders.map((o) => (
            <details key={o.ref}>
              <summary>
                {o.ref} · {o.status} · {price(o.total)}
              </summary>
              <Timeline order={o} />
              {o.items.map((i) => (
                <p key={i.sku}>
                  {i.qty} × {i.name} · {i.size}
                </p>
              ))}
              {o.requests?.map((r) => (
                <p key={r._id}>
                  {r.kind} · {r.resolution || 'Requested'} · {r.reason}{' '}
                  {r.replacement}
                </p>
              ))}
              {[
                'Pending',
                'Confirmed',
                'Processing',
                'Packed',
                'Delivered',
              ].includes(o.status) &&
                !o.requests?.length && (
                  <form
                    className="stack"
                    onSubmit={async (e) => {
                      e.preventDefault()
                      try {
                        await api('/orders/' + o.ref + '/requests', 'POST', {
                          kind:
                            o.status === 'Delivered'
                              ? 'Exchange'
                              : 'Cancellation',
                          reason: e.target.reason.value,
                        })
                        setOrders(await api('/orders'))
                        notify('Request submitted')
                      } catch (x) {
                        notify(x.message)
                      }
                    }}
                  >
                    <Field label="Reason" name="reason" required />
                    <button>
                      Request{' '}
                      {o.status === 'Delivered' ? 'exchange' : 'cancellation'}
                    </button>
                  </form>
                )}
            </details>
          ))}
        </div>
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault()
            try {
              await api('/auth/profile', 'PATCH', {
                name: e.target.name.value,
                addresses: e.target.addresses.value
                  .split('\n')
                  .map((s) => s.trim())
                  .filter(Boolean),
              })
              await refresh()
              notify('Profile saved')
            } catch (x) {
              setErr(x.message)
            }
          }}
        >
          <h2>My details</h2>
          <Field label="Name" name="name" defaultValue={user.name} required />
          <Field label="Saved addresses (one per line)">
            <textarea
              name="addresses"
              defaultValue={user.addresses.join('\n')}
            />
          </Field>
          <button>Save profile</button>
          <ErrorText error={err} />
        </form>
      </div>
    </div>
  )
}
