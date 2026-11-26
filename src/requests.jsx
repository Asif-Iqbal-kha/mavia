import { useState } from 'react'
import { api, Field, ErrorText, useStore } from './store'
export function RequestAction({ order, request, reload }) {
  const { products } = useStore(),
    [sku, setSku] = useState(order.items[0]?.sku),
    [decision, setDecision] = useState('Declined'),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const exchange = request.kind === 'Exchange',
    line = order.items.find((i) => i.sku === sku),
    product = products.find((p) => p._id === line?.product)
  if (request.resolution)
    return (
      <p>
        {request.kind} · {request.resolution} · {request.note}{' '}
        {request.replacement}
      </p>
    )
  return (
    <details>
      <summary>{request.kind} request</summary>
      <p>{request.reason}</p>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setError('')
          const d = Object.fromEntries(new FormData(e.currentTarget))
          try {
            if (decision === 'Cancel order')
              await api('/admin/orders/' + order.ref, 'PATCH', {
                status: 'Cancelled',
                notes: d.note,
              })
            else
              await api(
                '/admin/orders/' + order.ref + '/requests/' + request._id,
                'POST',
                {
                  decision,
                  note: d.note,
                  ...(decision === 'Exchange received'
                    ? {
                        oldSku: sku,
                        newSku: d.newSku,
                        quantity: Number(d.quantity),
                      }
                    : {}),
                },
              )
            await reload()
          } catch (x) {
            setError(x.message)
          } finally {
            setBusy(false)
          }
        }}
      >
        <Field label="Resolution">
          <select
            value={decision}
            onChange={(e) => setDecision(e.target.value)}
          >
            <option>Declined</option>
            <option>{exchange ? 'Exchange received' : 'Cancel order'}</option>
          </select>
        </Field>
        {decision === 'Exchange received' && (
          <>
            <Field label="Returned item">
              <select value={sku} onChange={(e) => setSku(e.target.value)}>
                {order.items.map((i) => (
                  <option key={i.sku}>{i.sku}</option>
                ))}
              </select>
            </Field>
            <Field label="Replacement variant">
              <select name="newSku" required>
                {product?.variants
                  .filter((v) => v.stock > 0 && v.sku !== sku)
                  .map((v) => (
                    <option key={v.sku}>{v.sku}</option>
                  ))}
              </select>
            </Field>
            <Field
              label="Returned quantity"
              name="quantity"
              type="number"
              min={1}
              max={line.qty}
              defaultValue={1}
            />
          </>
        )}
        <Field label="Resolution note" name="note" required />
        <ErrorText error={error} />
        <button disabled={busy}>Resolve request</button>
      </form>
    </details>
  )
}
