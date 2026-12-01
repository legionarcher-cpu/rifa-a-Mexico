// API del talonario compartido · Rifa a México
// Guarda en Cloudflare D1 (una sola base, todos ven lo mismo).
//   GET    /api                 → { precio, numeros: { "07": {...}, ... } }
//   PUT    /api/numero/07       → guarda el número (si "nuevo": true y ya estaba apartado → 409)
//   DELETE /api/numero/07       → libera el número
//   PUT    /api/precio          → { precio }
//   POST   /api/subir           → { numeros } agrega los que no existan (respaldos o datos de un teléfono)

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const NUM = /^\d{2}$/;
const PAGOS = ['pendiente', 'abono', 'pagado'];
const txt = (v, n) => String(v ?? '').trim().slice(0, n);

function limpiar(r) {
  const pago = PAGOS.includes(r.pago) ? r.pago : 'pendiente';
  return {
    nombre: txt(r.nombre, 80), tel: txt(r.tel, 30), nota: txt(r.nota, 300), pago,
    abono: pago === 'abono' ? Math.max(0, Number(r.abono) || 0) : 0,
    apartado: txt(r.apartado, 40) || new Date().toISOString(),
    actualizado: new Date().toISOString(),
  };
}

async function todo(db) {
  const [nums, cfg] = await db.batch([
    db.prepare('SELECT k, datos FROM numeros'),
    db.prepare("SELECT valor FROM ajustes WHERE clave = 'precio'"),
  ]);
  const numeros = {};
  for (const f of nums.results) numeros[f.k] = JSON.parse(f.datos);
  return { precio: Number(cfg.results[0]?.valor) || 0, numeros };
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const url = new URL(req.url), db = env.DB;
    const partes = url.pathname.replace(/\/+$/, '').split('/').filter(Boolean); // ["api", "numero", "07"]
    if (partes[0] !== 'api') return json({ error: 'no existe' }, 404);
    try {
      if (partes.length === 1 && req.method === 'GET') return json(await todo(db));

      if (partes[1] === 'numero' && NUM.test(partes[2] || '')) {
        const k = partes[2];
        if (req.method === 'DELETE') {
          await db.prepare('DELETE FROM numeros WHERE k = ?').bind(k).run();
          return json(await todo(db));
        }
        if (req.method === 'PUT') {
          const r = await req.json();
          if (!txt(r.nombre, 80)) return json({ error: 'Falta el nombre' }, 400);
          const d = JSON.stringify(limpiar(r));
          if (r.nuevo) {
            // Solo si sigue libre: evita que dos personas aparten el mismo número a la vez
            const res = await db.prepare('INSERT OR IGNORE INTO numeros (k, datos) VALUES (?, ?)').bind(k, d).run();
            if (!res.meta.changes) return json({ error: 'ocupado', ...(await todo(db)) }, 409);
          } else {
            await db.prepare('INSERT INTO numeros (k, datos) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET datos = excluded.datos').bind(k, d).run();
          }
          return json(await todo(db));
        }
      }

      if (partes[1] === 'precio' && req.method === 'PUT') {
        const { precio } = await req.json();
        await db.prepare("INSERT INTO ajustes (clave, valor) VALUES ('precio', ?) ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor")
          .bind(String(Math.max(0, Number(precio) || 0))).run();
        return json(await todo(db));
      }

      if (partes[1] === 'subir' && req.method === 'POST') {
        const { numeros } = await req.json();
        const ops = Object.entries(numeros || {})
          .filter(([k, r]) => NUM.test(k) && r && txt(r.nombre, 80))
          .map(([k, r]) => db.prepare('INSERT OR IGNORE INTO numeros (k, datos) VALUES (?, ?)').bind(k, JSON.stringify(limpiar(r))));
        if (ops.length) await db.batch(ops);
        return json(await todo(db));
      }

      return json({ error: 'no existe' }, 404);
    } catch (e) {
      return json({ error: 'Error del servidor: ' + e.message }, 500);
    }
  },
};
