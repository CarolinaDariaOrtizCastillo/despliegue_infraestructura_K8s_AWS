const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');

const app = express();
const PORT = process.env.PORT || 3000;
const APP_VERSION = process.env.APP_VERSION || 'v1.0.0';

app.use(cors());
app.use(express.json());

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  database: process.env.DB_NAME || 'andesmarket',
  user: process.env.DB_USER || 'andesuser',
  password: process.env.DB_PASSWORD || 'andespass',
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

let dbInitialized = false;

async function initDb() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS products (
        id SERIAL PRIMARY KEY,
        name VARCHAR(150) NOT NULL,
        price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
        category VARCHAR(80) DEFAULT 'General',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    const { rows } = await pool.query('SELECT COUNT(*) FROM products');
    if (parseInt(rows[0].count, 10) === 0) {
      await pool.query(`
        INSERT INTO products (name, price, category) VALUES
        ('Laptop Andes Pro 14"', 3299.00, 'Tecnología'),
        ('Café Orgánico Chanchamayo 500g', 34.50, 'Alimentos'),
        ('Mochila Impermeable Trekking', 189.90, 'Accesorios');
      `);
    }
    dbInitialized = true;
    console.log(`[${APP_VERSION}] Base de datos PostgreSQL inicializada correctamente.`);
  } catch (err) {
    console.error(`[${APP_VERSION}] Error inicializando DB:`, err.message);
  }
}

// Liveness probe: verifica que el proceso Node.js responde
app.get('/healthz', (req, res) => {
  res.status(200).json({ status: 'ok', version: APP_VERSION });
});

// Readiness probe: verifica conexión real a PostgreSQL
app.get('/readyz', async (req, res) => {
  try {
    if (!dbInitialized) {
      await initDb();
    }
    await pool.query('SELECT 1');
    res.status(200).json({ status: 'ready', version: APP_VERSION });
  } catch (err) {
    res.status(503).json({ status: 'not_ready', error: err.message, version: APP_VERSION });
  }
});

// Endpoint de salud accesible vía Ingress (/api/health)
app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.status(200).json({
      service: 'andes-market-api',
      status: 'healthy',
      version: APP_VERSION,
      pod: process.env.HOSTNAME || 'local',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(503).json({
      service: 'andes-market-api',
      status: 'unhealthy',
      version: APP_VERSION,
      error: err.message,
    });
  }
});

// Listar productos
app.get('/api/products', async (req, res) => {
  try {
    if (!dbInitialized) {
      await initDb();
    }
    const { rows } = await pool.query(
      'SELECT id, name, price, category, created_at FROM products ORDER BY id DESC'
    );
    res.json({
      version: APP_VERSION,
      pod: process.env.HOSTNAME || 'local',
      count: rows.length,
      products: rows,
    });
  } catch (err) {
    console.error('Error en GET /api/products:', err.message);
    res.status(500).json({ error: 'Error consultando productos', details: err.message });
  }
});

// Crear producto
app.post('/api/products', async (req, res) => {
  const { name, price, category } = req.body || {};
  if (!name || price === undefined || isNaN(Number(price)) || Number(price) < 0) {
    return res.status(400).json({
      error: 'Datos inválidos. Se requiere "name" (texto) y "price" (número >= 0).',
    });
  }

  try {
    if (!dbInitialized) {
      await initDb();
    }
    const { rows } = await pool.query(
      'INSERT INTO products (name, price, category) VALUES ($1, $2, $3) RETURNING id, name, price, category, created_at',
      [String(name).trim(), Number(price), category ? String(category).trim() : 'General']
    );
    res.status(201).json({
      version: APP_VERSION,
      pod: process.env.HOSTNAME || 'local',
      product: rows[0],
    });
  } catch (err) {
    console.error('Error en POST /api/products:', err.message);
    res.status(500).json({ error: 'Error creando producto', details: err.message });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Andes Market API (${APP_VERSION}) escuchando en puerto ${PORT}`);
  initDb();
});
