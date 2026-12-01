CREATE TABLE IF NOT EXISTS numeros (
  k     TEXT PRIMARY KEY,   -- "00" a "99"
  datos TEXT NOT NULL       -- JSON: nombre, tel, pago, abono, nota, fechas
);
CREATE TABLE IF NOT EXISTS ajustes (
  clave TEXT PRIMARY KEY,
  valor TEXT
);
