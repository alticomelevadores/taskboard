const express = require('express');
const session = require('express-session');
const { Pool } = require('pg');
const crypto = require('crypto');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// --- Base de datos PostgreSQL ---
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

async function initDB() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS tasks (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      assigned_to TEXT NOT NULL,
      created_by TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      priority TEXT NOT NULL DEFAULT 'media',
      due_date TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS remember_tokens (
      token TEXT PRIMARY KEY,
      username TEXT NOT NULL,
      expires_at BIGINT NOT NULL
    );
  `);
  // Limpiar tokens expirados
  await pool.query('DELETE FROM remember_tokens WHERE expires_at < $1', [Date.now()]);
  console.log('Base de datos lista');
}

initDB().catch(err => {
  console.error('Error al iniciar la base de datos:', err.message);
  process.exit(1);
});

// --- Usuarios ---
const USERS = {
  barbara: { password: process.env.PASS_BARBARA || 'barbara123', displayName: 'Bárbara' },
  tomas:   { password: process.env.PASS_TOMAS   || 'tomas123',   displayName: 'Tomás'   }
};

// --- Middleware ---
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(session({
  secret: process.env.SESSION_SECRET || 'taskboard-secret-2024',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 90 * 24 * 60 * 60 * 1000, httpOnly: true, sameSite: 'lax' }
}));

function requireAuth(req, res, next) {
  if (req.session?.user) return next();
  res.status(401).json({ error: 'No autenticado' });
}

function generateToken() {
  return crypto.randomBytes(40).toString('hex');
}

// ==================== RUTAS ====================

app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;
  const user = USERS[username];
  if (!user || user.password !== password) {
    return res.status(401).json({ error: 'Usuario o contraseña incorrectos' });
  }
  req.session.user = { username, displayName: user.displayName };

  const token = generateToken();
  const expires = Date.now() + 90 * 24 * 60 * 60 * 1000;
  await pool.query(
    'INSERT INTO remember_tokens VALUES ($1, $2, $3) ON CONFLICT (token) DO UPDATE SET expires_at = $3',
    [token, username, expires]
  );
  res.json({ ok: true, user: req.session.user, rememberToken: token });
});

app.post('/api/auth/token', async (req, res) => {
  const { token } = req.body;
  if (!token) return res.status(400).json({ error: 'Token requerido' });

  const { rows } = await pool.query(
    'SELECT * FROM remember_tokens WHERE token = $1 AND expires_at > $2',
    [token, Date.now()]
  );
  const record = rows[0];
  if (!record || !USERS[record.username]) {
    return res.status(401).json({ error: 'Sesión expirada' });
  }

  const newToken = generateToken();
  const expires = Date.now() + 90 * 24 * 60 * 60 * 1000;
  await pool.query('DELETE FROM remember_tokens WHERE token = $1', [token]);
  await pool.query('INSERT INTO remember_tokens VALUES ($1, $2, $3)', [newToken, record.username, expires]);

  req.session.user = { username: record.username, displayName: USERS[record.username].displayName };
  res.json({ ok: true, user: req.session.user, rememberToken: newToken });
});

app.post('/api/logout', async (req, res) => {
  const { token } = req.body;
  if (token) await pool.query('DELETE FROM remember_tokens WHERE token = $1', [token]);
  req.session.destroy();
  res.json({ ok: true });
});

app.get('/api/me', (req, res) => {
  res.json({ user: req.session?.user || null });
});

app.get('/api/users', requireAuth, (req, res) => {
  res.json(Object.entries(USERS).map(([username, u]) => ({
    username, displayName: u.displayName
  })));
});

app.get('/api/tasks', requireAuth, async (req, res) => {
  const { rows } = await pool.query(`
    SELECT * FROM tasks
    ORDER BY
      CASE priority WHEN 'alta' THEN 1 WHEN 'media' THEN 2 ELSE 3 END,
      due_date ASC NULLS LAST,
      created_at DESC
  `);
  res.json(rows);
});

app.post('/api/tasks', requireAuth, async (req, res) => {
  const { title, assigned_to, priority, due_date } = req.body;
  if (!title?.trim()) return res.status(400).json({ error: 'Título requerido' });
  if (!USERS[assigned_to]) return res.status(400).json({ error: 'Usuario inválido' });
  const prio = ['alta', 'media', 'baja'].includes(priority) ? priority : 'media';

  const { rows } = await pool.query(
    `INSERT INTO tasks (title, assigned_to, created_by, status, priority, due_date)
     VALUES ($1, $2, $3, 'pending', $4, $5) RETURNING *`,
    [title.trim(), assigned_to, req.session.user.username, prio, due_date || null]
  );
  res.json(rows[0]);
});

app.patch('/api/tasks/:id/status', requireAuth, async (req, res) => {
  const { status } = req.body;
  if (!['pending', 'done'].includes(status)) return res.status(400).json({ error: 'Estado inválido' });
  const { rows } = await pool.query(
    'UPDATE tasks SET status = $1 WHERE id = $2 RETURNING *',
    [status, req.params.id]
  );
  if (!rows[0]) return res.status(404).json({ error: 'No encontrada' });
  res.json(rows[0]);
});

app.patch('/api/tasks/:id', requireAuth, async (req, res) => {
  const { title, assigned_to, priority, due_date } = req.body;
  if (!title?.trim()) return res.status(400).json({ error: 'Título requerido' });
  if (!USERS[assigned_to]) return res.status(400).json({ error: 'Usuario inválido' });
  const prio = ['alta', 'media', 'baja'].includes(priority) ? priority : 'media';
  const { rows } = await pool.query(
    `UPDATE tasks SET title=$1, assigned_to=$2, priority=$3, due_date=$4 WHERE id=$5 RETURNING *`,
    [title.trim(), assigned_to, prio, due_date || null, req.params.id]
  );
  if (!rows[0]) return res.status(404).json({ error: 'No encontrada' });
  res.json(rows[0]);
});

app.delete('/api/tasks/:id', requireAuth, async (req, res) => {
  const { rowCount } = await pool.query('DELETE FROM tasks WHERE id = $1', [req.params.id]);
  if (!rowCount) return res.status(404).json({ error: 'No encontrada' });
  res.json({ ok: true });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => console.log(`TaskBoard en http://localhost:${PORT}`));
