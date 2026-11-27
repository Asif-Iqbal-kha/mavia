import { useState, useEffect } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { api, useStore, Field, ErrorText, price } from './store'
import { RequestAction } from './requests'
import './admin.css'
const labels = {
  reports: 'Dashboard & reports',
  products: 'Products',
  inventory: 'Inventory',
  orders: 'Orders',
  customers: 'Customers',
  marketing: 'Marketing',
  content: 'Store content',
  staff: 'Staff & audit',
}
function saveFile(name, data, type) {
  const url = URL.createObjectURL(new Blob([data], { type })),
    a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function csv(name, rows) {
  const keys = Object.keys(rows[0] || {}),
    cell = (v) => {
      const s = String(v ?? '')
      return (
        '"' +
        (/^[=+\-@\t\r]/.test(s) ? "'" : '') +
        s.replaceAll('"', '""') +
        '"'
      )
    }
  saveFile(
    name,
    [keys, ...rows.map((r) => keys.map((k) => r[k]))]
      .map((row) => row.map(cell).join(','))
      .join('\r\n'),
    'text/csv',
  )
}
function Table({ rows, cols, select }) {
  if (!rows?.length) return <p className="muted">No records yet.</p>
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            {Object.keys(cols).map((k) => (
              <th key={k}>{k}</th>
            ))}
            {select && <th>Details</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r._id || r.ref || i}>
              {Object.entries(cols).map(([k, fn]) => (
                <td key={k}>
                  {typeof fn === 'function' ? fn(r) : String(r[fn] ?? '—')}
                </td>
              ))}
              {select && (
                <td>
                  <button onClick={() => select(r)}>Open</button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
function Form({ children, submit, label = 'Save changes' }) {
  const [err, setErr] = useState(''),
    [busy, setBusy] = useState(false)
  return (
    <form
      className="stack admin-form"
      onSubmit={async (e) => {
        e.preventDefault()
        setErr('')
        setBusy(true)
        const f = e.currentTarget
        try {
          await submit(Object.fromEntries(new FormData(f)), f)
        } catch (x) {
          setErr(x.message)
        } finally {
          setBusy(false)
        }
      }}
    >
      {children}
      <ErrorText error={err} />
      <button disabled={busy} className="dark">
        {busy ? 'Saving…' : label}
      </button>
    </form>
  )
}
const amount = (v) => Math.round(Number(v || 0) * 100)
const lineFields = (keys, p = {}, must = []) =>
  keys.map((k) => (
    <Field
      key={k}
      label={k}
      name={k}
      defaultValue={p[k] || ''}
      required={must.includes(k)}
    />
  ))
function Products({ rows, reload }) {
  const [edit, setEdit] = useState(null),
    [search, setSearch] = useState(''),
    [selected, setSelected] = useState([]),
    [error, setError] = useState('')
  const { notify } = useStore()
  const fresh = {
    name: '',
    slug: '',
    category: '',
    images: [],
    variants: [{ sku: '', color: '', size: '', physical: 0 }],
    price: 0,
  }
  async function bulk(published) {
    if (!selected.length) return
    try {
      await api('/admin/products/bulk', 'POST', { ids: selected, published })
      setSelected([])
      await reload()
      notify('Publication status updated')
    } catch (e) {
      setError(e.message)
    }
  }
  if (edit)
    return (
      <ProductForm
        key={edit._id || edit.slug || 'new'}
        p={edit}
        done={async () => {
          await reload()
          setEdit(null)
        }}
        cancel={() => setEdit(null)}
      />
    )
  return (
    <>
      <div className="admin-tools">
        <input
          aria-label="Find products"
          placeholder="Find product or SKU"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button className="dark" onClick={() => setEdit(fresh)}>
          New product
        </button>
        <button
          onClick={() =>
            saveFile(
              'products.json',
              JSON.stringify(rows, null, 2),
              'application/json',
            )
          }
        >
          Export JSON
        </button>
        <label className="btn upload">
          Import JSON
          <input
            type="file"
            accept=".json"
            onChange={async (e) => {
              try {
                const data = JSON.parse(await e.target.files[0].text())
                await api('/admin/products/import', 'POST', data)
                await reload()
                notify('Products imported')
              } catch (x) {
                setError(x.message)
              }
            }}
          />
        </label>
      </div>
      {selected.length > 0 && (
        <div className="actions">
          <span>{selected.length} selected</span>
          <button onClick={() => bulk(true)}>Publish</button>
          <button onClick={() => bulk(false)}>Archive</button>
        </div>
      )}
      <ErrorText error={error} />
      <Table
        rows={rows.filter((p) =>
          (p.name + ' ' + p.variants.map((v) => v.sku).join(' '))
            .toLowerCase()
            .includes(search.toLowerCase()),
        )}
        cols={{
          Select: (p) => (
            <input
              aria-label={'Select ' + p.name}
              type="checkbox"
              checked={selected.includes(p._id)}
              onChange={(e) =>
                setSelected(
                  e.target.checked
                    ? [...selected, p._id]
                    : selected.filter((i) => i !== p._id),
                )
              }
            />
          ),
          Product: 'name',
          Category: 'category',
          Price: (p) => price(p.price),
          Status: (p) =>
            p.published ? (p.demo ? 'Published sample' : 'Published') : 'Draft',
          Copy: (p) => (
            <button
              onClick={() =>
                setEdit({
                  ...p,
                  _id: undefined,
                  name: p.name + ' copy',
                  slug: p.slug + '-copy',
                  published: false,
                  variants: p.variants.map((v) => ({
                    ...v,
                    sku: v.sku + '-COPY',
                    physical: 0,
                  })),
                })
              }
            >
              Duplicate
            </button>
          ),
        }}
        select={setEdit}
      />
    </>
  )
}
function ProductForm({ p, done, cancel }) {
  const [images, setImages] = useState(p.images.join('\n')),
    [variants, setVariants] = useState(p.variants),
    [error, setError] = useState(''),
    [upload, setUpload] = useState(false)
  const { notify } = useStore()
  return (
    <>
      <button onClick={cancel}>Back to products</button>
      <h2>{p._id ? 'Edit product' : 'New product'}</h2>
      <Form
        submit={async (d) => {
          const value = {
            ...d,
            images: images
              .split('\n')
              .map((s) => s.trim())
              .filter(Boolean),
            variants: variants.map((v) => ({
              ...v,
              physical: Number(v.physical),
            })),
            price: amount(d.price),
            cost: amount(d.cost),
            original: amount(d.original),
            weight: Number(d.weight),
            lowStock: Number(d.lowStock),
            published: d.published === 'on',
            featured: d.featured === 'on',
          }
          await api(
            '/admin/products' + (p._id ? '/' + p._id : ''),
            p._id ? 'PUT' : 'POST',
            value,
          )
          notify('Product saved')
          await done()
        }}
      >
        <div className="form-grid">
          {lineFields(
            [
              'name',
              'slug',
              'category',
              'collection',
              'fabric',
              'brand',
              'stitching',
            ],
            p,
            ['name', 'slug', 'category'],
          )}
          {['price', 'original', 'cost'].map((k) => (
            <Field
              key={k}
              label={k + ' (PKR)'}
              name={k}
              type="number"
              min="0"
              step=".01"
              defaultValue={(p[k] || 0) / 100}
            />
          ))}
          <Field
            label="Low stock threshold"
            type="number"
            min="0"
            name="lowStock"
            defaultValue={p.lowStock ?? 3}
          />
          <Field
            label="Weight (grams)"
            name="weight"
            type="number"
            min="0"
            defaultValue={p.weight || 0}
          />
        </div>
        {['description', 'care', 'seo', 'video'].map((k) => (
          <Field key={k} label={k}>
            <textarea name={k} defaultValue={p[k] || ''} />
          </Field>
        ))}
        <Field label="Image URLs (one per line)">
          <textarea
            value={images}
            required
            onChange={(e) => setImages(e.target.value)}
          />
        </Field>
        <Field label="Upload photos">
          <input
            type="file"
            multiple
            accept="image/png,image/jpeg,image/webp"
            disabled={upload}
            onChange={async (e) => {
              const files = [...e.target.files]
              setUpload(true)
              setError('')
              try {
                for (const file of files) {
                  const res = await fetch('/api/admin/media', {
                    method: 'POST',
                    headers: { 'content-type': file.type },
                    body: file,
                  })
                  if (res.status === 413)
                    throw Error(
                      'Photo exceeds the upload limit. Choose a smaller image.',
                    )
                  const d = await res.json()
                  if (!res.ok) throw Error(d.error)
                  setImages((s) => [s, d.url].filter(Boolean).join('\n'))
                }
              } catch (x) {
                setError(x.message)
              } finally {
                setUpload(false)
              }
            }}
          />
        </Field>
        <ErrorText error={error} />
        <h3>Variants</h3>
        {variants.map((v, i) => (
          <div className="variant-fields" key={i}>
            {['sku', 'size', 'color', 'physical'].map((k) => (
              <Field
                key={k}
                label={k === 'physical' ? 'Opening stock' : k}
                type={k === 'physical' ? 'number' : 'text'}
                min={k === 'physical' ? 0 : undefined}
                value={v[k]}
                disabled={
                  !!p._id &&
                  p.variants.some((old) => old.sku === v.sku) &&
                  ['sku', 'physical'].includes(k)
                }
                required
                onChange={(e) =>
                  setVariants(
                    variants.map((row, j) =>
                      j === i ? { ...row, [k]: e.target.value } : row,
                    ),
                  )
                }
              />
            ))}
          </div>
        ))}
        <button
          type="button"
          onClick={() =>
            setVariants([
              ...variants,
              { sku: '', size: '', color: '', physical: 0 },
            ])
          }
        >
          Add variant
        </button>
        <label>
          <input
            name="published"
            type="checkbox"
            defaultChecked={p.published}
          />{' '}
          Published
        </label>
        <label>
          <input name="featured" type="checkbox" defaultChecked={p.featured} />{' '}
          Featured
        </label>
      </Form>
    </>
  )
}
function Inventory({ data, reload }) {
  const rows = data.products.flatMap((p) =>
    p.variants.map((v) => ({ ...v, name: p.name })),
  )
  return (
    <>
      <Table
        rows={rows}
        cols={{
          Product: 'name',
          SKU: 'sku',
          Physical: 'physical',
          Reserved: 'reserved',
          Damaged: 'damaged',
          Available: (v) => v.physical - v.reserved - v.damaged,
        }}
      />
      <h2>Adjust stock</h2>
      <Form
        label="Record adjustment"
        submit={async (d) => {
          await api('/admin/inventory', 'POST', {
            ...d,
            delta: Number(d.delta),
          })
          await reload()
        }}
      >
        <div className="form-grid">
          <Field label="SKU">
            <select name="sku">
              {rows.map((v) => (
                <option key={v.sku}>{v.sku}</option>
              ))}
            </select>
          </Field>
          <Field label="Reason">
            <select name="kind">
              {[
                'Receipt',
                'Adjustment',
                'Damage',
                'Reconciliation',
                'Return',
              ].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </Field>
          <Field label="Quantity change" type="number" name="delta" required />
          <Field label="Adjustment note" name="note" required />
        </div>
      </Form>
      <h2>Stock movements</h2>
      <Table
        rows={data.movements}
        cols={{
          SKU: 'sku',
          Reason: 'kind',
          Change: 'delta',
          Reserved: 'reserved',
          Reference: 'ref',
        }}
      />
    </>
  )
}
const flow = {
  Pending: ['Confirmed', 'Cancelled'],
  Confirmed: ['Processing', 'Cancelled'],
  Processing: ['Packed', 'Cancelled'],
  Packed: ['Shipped', 'Cancelled'],
  Shipped: ['Out for Delivery', 'Returned'],
  'Out for Delivery': ['Delivered', 'Returned'],
  Delivered: ['Returned'],
  Returned: [],
  Cancelled: [],
}
function Orders({ rows, reload }) {
  const { settings, notify } = useStore()
  const [ref, setRef] = useState(''),
    [q, setQ] = useState(''),
    [status, setStatus] = useState(''),
    [print, setPrint] = useState('')
  const o = rows.find((r) => r.ref === ref),
    list = rows.filter(
      (r) =>
        (!status || status === r.status) &&
        (r.ref + ' ' + r.contact.name + ' ' + r.contact.phone)
          .toLowerCase()
          .includes(q.toLowerCase()),
    )
  if (o)
    return (
      <>
        <button onClick={() => setRef('')}>Back to orders</button>
        <div className="printable">
          <img className="print-logo" src="/media/sitaraz-wordmark.webp" alt="SITARAZ Clothing" width="150" />
          <h2>
            {print || 'Order'} {o.ref}
          </h2>
          <p>
            {o.contact.name} · {o.contact.phone}
          </p>
          <p>
            {o.contact.address}, {o.contact.city}, {o.contact.province}
          </p>
          <Table
            rows={o.items}
            cols={{
              SKU: 'sku',
              Product: 'name',
              Size: 'size',
              Colour: 'color',
              Quantity: 'qty',
              ...(print === 'Packing slip'
                ? {}
                : { Price: (i) => price(i.price) }),
            }}
          />
          {print !== 'Packing slip' && (
            <p>
              Subtotal {price(o.subtotal)} · Discount {price(o.discount)} ·
              Shipping {price(o.shipping)} · Tax {price(o.tax)} · Total{' '}
              {price(o.total)}
            </p>
          )}
        </div>
        <div className="actions">
          {settings.courierEnabled &&
            o.status === 'Packed' &&
            !o.demo &&
            !o.tracking && (
              <button
                onClick={async () => {
                  try {
                    await api('/admin/orders/' + ref + '/shipment', 'POST', {})
                    await reload()
                  } catch (e) {
                    notify(e.message)
                  }
                }}
              >
                Book courier
              </button>
            )}
          {['Invoice', 'Packing slip'].map((n) => (
            <button
              key={n}
              onClick={() => {
                setPrint(n)
                setTimeout(() => {
                  window.print()
                  setPrint('')
                }, 50)
              }}
            >
              Print {n.toLowerCase()}
            </button>
          ))}
        </div>
        <Form
          key={o.ref + o.updatedAt}
          submit={async (d) => {
            await api('/admin/orders/' + ref, 'PATCH', {
              ...d,
              refunded: amount(d.refunded),
            })
            await reload()
          }}
        >
          <div className="form-grid">
            <Field label="Fulfillment">
              <select name="status" defaultValue={o.status}>
                {[o.status, ...flow[o.status]].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </Field>
            <Field label="Payment">
              <select name="payment" defaultValue={o.payment}>
                {['Unpaid', 'Paid', 'Partially refunded', 'Refunded'].map(
                  (n) => (
                    <option key={n}>{n}</option>
                  ),
                )}
              </select>
            </Field>
            {lineFields(['courier', 'tracking', 'notes'], o)}
            <Field
              label="Recorded refund (PKR)"
              name="refunded"
              type="number"
              min="0"
              step=".01"
              defaultValue={o.refunded / 100}
            />
          </div>
        </Form>
        <h3>Requests</h3>
        {o.requests.length ? (
          o.requests.map((r) => (
            <RequestAction key={r._id} request={r} order={o} reload={reload} />
          ))
        ) : (
          <p>No requests.</p>
        )}
        <h3>Status history</h3>
        <Table
          rows={o.history}
          cols={{
            Status: 'status',
            Time: (s) =>
              new Date(s.at).toLocaleString('en-PK', {
                timeZone: 'Asia/Karachi',
              }),
          }}
        />
      </>
    )
  return (
    <>
      <div className="admin-tools">
        <input
          aria-label="Search orders"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Order, customer or phone"
        />
        <select
          aria-label="Filter status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">All statuses</option>
          {Object.keys(flow).map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
        <button
          onClick={() =>
            csv(
              'orders.csv',
              list.map((o) => ({
                order: o.ref,
                status: o.status,
                customer: o.contact.name,
                totalPKR: o.total / 100,
                payment: o.payment,
              })),
            )
          }
        >
          Export CSV
        </button>
      </div>
      <Table
        rows={list}
        cols={{
          Order: 'ref',
          Customer: (o) => o.contact.name,
          Status: 'status',
          Total: (o) => price(o.total),
        }}
        select={(r) => setRef(r.ref)}
      />
    </>
  )
}
function Customers({ data, reload }) {
  const [u, setU] = useState(null),
    [hist, setHist] = useState([])
  return (
    <>
      <Table
        rows={data.customers}
        cols={{ Name: 'name', Email: 'email', Segment: 'segment' }}
        select={async (r) => {
          setU(r)
          setHist(await api('/admin/customers/' + r._id))
        }}
      />
      {u && (
        <Form
          key={u._id}
          submit={async (d) => {
            await api('/admin/customers/' + u._id, 'PATCH', d)
            await reload()
          }}
        >
          <h2>{u.name}</h2>
          <p>{u.addresses.join(' · ')}</p>
          <p>Order value {price(hist.reduce((n, o) => n + o.total, 0))}</p>
          <Table
            rows={hist}
            cols={{
              Order: 'ref',
              Status: 'status',
              Total: (r) => price(r.total),
            }}
          />
          {lineFields(['segment', 'notes'], u)}
        </Form>
      )}
      <h2>Support messages</h2>
      <Table
        rows={data.messages}
        cols={{ Name: 'name', Email: 'email', Message: 'text' }}
      />
    </>
  )
}
function Marketing({ data, reload }) {
  const [c, setC] = useState({})
  return (
    <>
      <Table
        rows={data.coupons}
        cols={{
          Code: 'code',
          Type: 'type',
          Used: 'used',
          Enabled: (r) => (r.active ? 'Yes' : 'No'),
        }}
        select={setC}
      />
      <button onClick={() => setC({})}>New coupon</button>
      <Form
        key={c.code || 'new'}
        submit={async (d) => {
          await api('/admin/coupons', 'PUT', {
            ...d,
            value: d.type === 'fixed' ? amount(d.value) : Number(d.value),
            minimum: amount(d.minimum),
            limit: Number(d.limit),
            active: d.active === 'on',
            expires: d.expires || null,
          })
          await reload()
        }}
      >
        <h2>{c.code || 'Create coupon'}</h2>
        <div className="form-grid">
          {lineFields(['code', 'category', 'product'], c, ['code'])}
          <Field label="Type">
            <select name="type" defaultValue={c.type}>
              {['percent', 'fixed', 'shipping'].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </Field>
          <Field
            label="Value (% or PKR)"
            type="number"
            min="0"
            name="value"
            defaultValue={c.type === 'fixed' ? c.value / 100 : c.value || 0}
          />
          <Field
            label="Minimum spend (PKR)"
            name="minimum"
            type="number"
            defaultValue={(c.minimum || 0) / 100}
          />
          <Field
            label="Usage limit (0 unlimited)"
            name="limit"
            type="number"
            defaultValue={c.limit || 0}
          />
          <Field
            label="Expires"
            name="expires"
            type="date"
            defaultValue={c.expires?.slice(0, 10)}
          />
        </div>
        <label>
          <input
            type="checkbox"
            name="active"
            defaultChecked={c.active ?? true}
          />{' '}
          Active
        </label>
      </Form>
      <h2>Newsletter subscribers</h2>
      <button
        onClick={() =>
          csv(
            'subscribers.csv',
            data.subscribers.map(({ email, consentAt }) => ({
              email,
              consentAt,
            })),
          )
        }
      >
        Export subscriber list
      </button>
      <Table
        rows={data.subscribers}
        cols={{ Email: 'email', Subscribed: 'consentAt' }}
      />
    </>
  )
}
function Content({ data, reload }) {
  const fields = {
    Campaign: [
      'title',
      'kicker',
      'subtitle',
      'hero',
      'mobileHero',
      'announcement',
      'featuredTitle',
      'featuredImage',
      'featuredCollection',
    ],
    Pages: [
      'about',
      'delivery',
      'exchange',
      'privacy',
      'terms',
      'faq',
      'sizeGuide',
    ],
    Contact: ['email', 'whatsapp', 'instagram', 'facebook'],
    Checkout: [
      'online',
      'cod',
      'bank',
      'bankDetails',
      'shipping',
      'freeOver',
      'taxPercent',
      'reserveHours',
    ],
    Navigation: ['categories', 'sections', 'shippingRules'],
  }
  const hints = {
    shipping: 'Base delivery fee (PKR)',
    freeOver: 'Free delivery threshold (PKR)',
    reserveHours: 'Unpaid reservation expiry (hours, 0 disables)',
    taxPercent: 'Tax (%)',
    categories: 'Menu and category tiles · JSON array of {name, image}',
    sections: 'Homepage order · JSON list of enabled sections',
    shippingRules:
      'Ordered shipping rules · JSON array of {province, city, maxGrams, fee in paisa}',
  }
  return (
    <Form
      submit={async (d) => {
        const next = { ...data }
        for (const key of Object.values(fields).flat()) {
          if (['online', 'cod', 'bank'].includes(key))
            next[key] = d[key] === 'on'
          else if (['shipping', 'freeOver'].includes(key))
            next[key] = amount(d[key])
          else if (typeof data[key] === 'number') next[key] = Number(d[key])
          else if (Array.isArray(data[key])) next[key] = JSON.parse(d[key])
          else next[key] = d[key]
        }
        await api('/admin/settings', 'PUT', next)
        await reload()
      }}
    >
      {Object.entries(fields).map(([title, keys], i) => (
        <details key={title} open={i === 0}>
          <summary>{title}</summary>
          <div className="stack">
            {keys.map((k) =>
              typeof data[k] === 'boolean' ? (
                <label key={k}>
                  <input name={k} type="checkbox" defaultChecked={data[k]} />{' '}
                  Enable{' '}
                  {k === 'cod'
                    ? 'Cash on Delivery'
                    : k === 'bank'
                      ? 'Bank Transfer'
                      : 'Safepay Checkout'}
                </label>
              ) : (
                <Field key={k} label={hints[k] || k}>
                  {Array.isArray(data[k]) || title === 'Pages' ? (
                    <textarea
                      name={k}
                      defaultValue={
                        Array.isArray(data[k])
                          ? JSON.stringify(data[k], null, 2)
                          : data[k]
                      }
                    />
                  ) : (
                    <input
                      name={k}
                      type={typeof data[k] === 'number' ? 'number' : 'text'}
                      step="any"
                      defaultValue={
                        ['shipping', 'freeOver'].includes(k)
                          ? data[k] / 100
                          : data[k]
                      }
                    />
                  )}
                </Field>
              ),
            )}
          </div>
        </details>
      ))}
    </Form>
  )
}
function Staff({ data, reload }) {
  const [role, setRole] = useState('Store Manager')
  return (
    <>
      <Table
        rows={data.staff.staff}
        cols={{ Name: 'name', Email: 'email', Role: 'role' }}
      />
      <Form
        label="Assign role"
        submit={async (d) => {
          await api('/admin/staff', 'PUT', d)
          await reload()
        }}
      >
        <Field label="Registered email" name="email" type="email" required />
        <Field label="Staff role">
          <select name="role">
            {data.staff.roles.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </Field>
      </Form>
      <h2>Role permissions</h2>
      <select
        aria-label="Role to configure"
        value={role}
        onChange={(e) => setRole(e.target.value)}
      >
        {data.staff.roles
          .filter((v) => !['Customer', 'Super Administrator'].includes(v))
          .map((v) => (
            <option key={v}>{v}</option>
          ))}
      </select>
      <Form
        key={role}
        submit={async (d, f) => {
          await api('/admin/permissions', 'PUT', {
            role,
            permissions: new FormData(f).getAll('permissions'),
          })
          await reload()
        }}
      >
        {Object.keys(labels).map((v) => (
          <label key={v}>
            <input
              name="permissions"
              value={v}
              type="checkbox"
              defaultChecked={data.staff.permissions[role]?.includes(v)}
            />{' '}
            {labels[v]}
          </label>
        ))}
      </Form>
      <h2>Audit history</h2>
      <Table
        rows={data.audit}
        cols={{
          Actor: 'actor',
          Action: 'action',
          Record: 'subject',
          Date: 'createdAt',
        }}
      />
    </>
  )
}
function Reports({ data, range, setRange }) {
  const [group, setGroup] = useState('Daily')
  const trend = {}
  for (const [date, sum] of Object.entries(data.days)) {
    let key = date
    if (group === 'Monthly') key = date.slice(0, 7)
    if (group === 'Yearly') key = date.slice(0, 4)
    if (group === 'Weekly') {
      const d = new Date(date + 'T12:00:00Z')
      d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
      key = d.toISOString().slice(0, 10)
    }
    trend[key] = (trend[key] || 0) + sum
  }
  return (
    <div className="report printable">
      <img className="print-logo" src="/media/sitaraz-wordmark.webp" alt="SITARAZ Clothing" width="150" />
      <form
        className="admin-tools"
        onSubmit={(e) => {
          e.preventDefault()
          setRange(Object.fromEntries(new FormData(e.currentTarget)))
        }}
      >
        <Field label="From" name="from" type="date" defaultValue={range.from} />
        <Field label="To" name="to" type="date" defaultValue={range.to} />
        <button>Apply dates</button>
        <button type="button" onClick={() => window.print()}>
          Print report
        </button>
      </form>
      <div className="metrics">
        {[
          'orders',
          'today',
          'pending',
          'delivered',
          'cancelled',
          'returned',
          'customers',
          'gross',
          'discounts',
          'refunds',
          'shipping',
          'tax',
          'net',
          'profit',
          'valuation',
        ].map((k, i) => (
          <div key={k}>
            <small>
              {{
                today: 'Orders today',
                gross: 'Gross paid sales',
                net: 'Net merchandise sales',
                profit: 'Gross profit (recorded costs)',
                valuation: 'Inventory value',
              }[k] || k}
            </small>
            <strong>{i < 7 ? data[k] : price(data[k])}</strong>
          </div>
        ))}
      </div>
      <h2>Sales by period</h2>
      <select
        value={group}
        onChange={(e) => setGroup(e.target.value)}
        aria-label="Report period"
      >
        {['Daily', 'Weekly', 'Monthly', 'Yearly'].map((n) => (
          <option key={n}>{n}</option>
        ))}
      </select>
      <button
        onClick={() =>
          csv(
            'sales.csv',
            Object.entries(trend).map(([period, v]) => ({
              period,
              netPKR: v / 100,
            })),
          )
        }
      >
        Export CSV
      </button>
      {[
        ['Sales trend', trend],
        ['Product units sold', data.products],
        ['Category sales', data.categories],
        ['Payment methods', data.payments],
      ].map(([name, rows]) => (
        <div key={name}>
          <h3>{name}</h3>
          <Table
            rows={Object.entries(rows).map(([name, v]) => ({ name, v }))}
            cols={{
              Name: 'name',
              Value: (r) => (name === 'Product units sold' ? r.v : price(r.v)),
            }}
          />
        </div>
      ))}
      <h3>Low stock</h3>
      <p>{data.low.join(', ') || 'No low-stock variants.'}</p>
    </div>
  )
}
export default function Admin() {
  const { user } = useStore(),
    loc = useLocation(),
    tab =
      loc.pathname.split('/')[2] ||
      Object.keys(labels).find((k) => user?.permissions.includes(k))
  return <AdminSection key={tab} tab={tab} />
}
function AdminSection({ tab }) {
  const { user, refresh, notify } = useStore(),
    [data, setData] = useState(null),
    [err, setErr] = useState(''),
    [version, setVersion] = useState(0),
    [range, setRange] = useState({})
  const authorized = user?.permissions.includes(tab)
  useEffect(() => {
    if (!authorized) return
    let current = true
    setData(null)
    setErr('')
    const map = {
      marketing: ['coupons', 'subscribers'],
      customers: ['customers', 'messages'],
      staff: ['staff', 'audit'],
    }
    const keys = map[tab] || [tab === 'content' ? 'settings' : tab]
    const query =
      tab === 'reports'
        ? '?' + new URLSearchParams(Object.entries(range).filter(([, v]) => v))
        : ''
    Promise.all(keys.map((k) => api('/admin/' + k + query)))
      .then((rows) => {
        if (current)
          setData(
            map[tab]
              ? Object.fromEntries(keys.map((k, i) => [k, rows[i]]))
              : rows[0],
          )
      })
      .catch((x) => {
        if (current) setErr(x.message)
      })
    return () => {
      current = false
    }
  }, [authorized, tab, version, range])
  if (!authorized)
    return (
      <section className="empty">
        <h1>Staff access</h1>
        <p>Sign in with an authorized staff account.</p>
        <Link className="btn dark" to="/account">
          My account
        </Link>
      </section>
    )
  async function reload() {
    setVersion((v) => v + 1)
    await refresh()
    notify('Changes saved')
  }
  return (
    <div className="admin">
      <aside>
        <h2>Store management</h2>
        {Object.entries(labels)
          .filter(([k]) => user.permissions.includes(k))
          .map(([k, n]) => (
            <NavLink key={k} to={'/admin/' + k}>
              {n}
            </NavLink>
          ))}
      </aside>
      <section>
        <h1>{labels[tab]}</h1>
        <ErrorText error={err} />
        {!data && !err && <p>Loading records…</p>}
        {data &&
          {
            products: <Products rows={data} reload={reload} />,
            inventory: <Inventory data={data} reload={reload} />,
            orders: <Orders rows={data} reload={reload} />,
            customers: <Customers data={data} reload={reload} />,
            marketing: <Marketing data={data} reload={reload} />,
            content: <Content data={data} reload={reload} />,
            staff: <Staff data={data} reload={reload} />,
            reports: <Reports data={data} range={range} setRange={setRange} />,
          }[tab]}
      </section>
    </div>
  )
}
