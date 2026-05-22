const express = require('express');
const session = require('express-session');
const Database = require('better-sqlite3');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

// --- Base de datos ---
const dbPath = process.env.DB_PATH || path.join(__dirname, 'data', 'tasks.db');
const dataDir = path.dirname(dbPath);
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const db = new Database(dbPath);

db.exec(`
  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    assigned_to TEXT NOT NULL,
    created_by TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    priority TEXT NOT NULL DEFAULT 'media',
    due_date TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS remember_tokens (
    token TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );
`);

// Migraciones seguras (por si ya existía la BD)
try { db.exec(`ALTER TABLE tasks ADD COLUMN priority TEXT NOT NULL DEFAULT 'media'`); } catch {}
try { db.exec(`ALTER TABLE tasks ADD COLUMN due_date TEXT`); } catch {}

// Limpiar tokens expirados al arrancar
db.prepare('DELETE FROM remember_tokens WHERE expires_at < ?').run(Date.now());

// --- Usuarios ---
const USERS = {
  barbara: { password: process.env.PASS_BARBARA || 'barbara123', displayName: 'Bárbara' },
  tomas:   { password: process.env.PASS_TOMAS   || 'tomas123',   displayName: 'Tomás'   }
};

// --- Middleware ---
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

const SqliteStore = require('connect-sqlite3')(session);
app.use(session({
  store: new SqliteStore({ db: 'sessions.db', dir: dataDir }),
  secret: process.env.SESSION_SECRET || 'taskboard-secret-2024',
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge: 90 * 24 * 60 * 60 * 1000, // 90 días
    httpOnly: true,
    sameSite: 'lax'
  }
}));

function requireAuth(req, res, next) {
  if (req.session && req.session.user) return next();
  res.status(401).json({ error: 'No autenticado' });
}

function generateToken() {
  return crypto.randomBytes(40).toString('hex');
}

// ==================== RUTAS ====================

// Login: devuelve también un rememberToken para guardar en el celular
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  const user = USERS[username];
  if (!user || user.password !== password) {
    return res.status(401).json({ error: 'Usuario o contraseña incorrectos' });
  }
  req.session.user = { username, displayName: user.displayName };

  // Crear token de larga duración (90 días)
  const token = generateToken();
  const expires = Date.now() + 90 * 24 * 60 * 60 * 1000;
  db.prepare('INSERT OR REPLACE INTO remember_tokens VALUES (?, ?, ?)').run(token, username, expires);

  res.json({ ok: true, user: req.session.user, rememberToken: token });
});

// Auto-login con token guardado en el celular (sin contraseña)
app.post('/api/auth/token', (req, res) => {
  const { token } = req.body;
  if (!token) return res.status(400).json({ error: 'Token requerido' });

  const record = db.prepare(
    'SELECT * FROM remember_tokens WHERE token = ? AND expires_at > ?'
  ).get(token, Date.now());

  if (!record || !USERS[record.username]) {
    return res.status(401).json({ error: 'Sesión expirada' });
  }

  // Rotar el token (seguridad: cada uso genera uno nuevo)
  const newToken = generateToken();
  const expires = Date.now() + 90 * 24 * 60 * 60 * 1000;
  db.prepare('DELETE FROM remember_tokens WHERE token = ?').run(token);
  db.prepare('INSERT INTO remember_tokens VALUES (?, ?, ?)').run(newToken, record.username, expires);

  req.session.user = {
    username: record.username,
    displayName: USERS[record.username].displayName
  };

  res.json({ ok: true, user: req.session.user, rememberToken: newToken });
});

app.post('/api/logout', (req, res) => {
  // Borrar token del dispositivo si se manda
  const { token } = req.body;
  if (token) db.prepare('DELETE FROM remember_tokens WHERE token = ?').run(token);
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

app.get('/api/tasks', requireAuth, (req, res) => {
  const tasks = db.prepare(`
    SELECT * FROM tasks ORDER BY
      CASE priority WHEN 'alta' THEN 1 WHEN 'media' THEN 2 ELSE 3 END,
      due_date ASC NULLS LAST,
      created_at DESC
  `).all();
  res.json(tasks);
});

app.post('/api/tasks', requireAuth, (req, res) => {
  const { title, assigned_to, priority, due_date } = req.body;
  if (!title?.trim()) return res.status(400).json({ error: 'Título requerido' });
  if (!USERS[assigned_to]) return res.status(400).json({ error: 'Usuario inválido' });
  const prio = ['alta', 'media', 'baja'].includes(priority) ? priority : 'media';

  const result = db.prepare(`
    INSERT INTO tasks (title, assigned_to, created_by, status, priority, due_date)
    VALUES (?, ?, ?, 'pending', ?, ?)
  `).run(title.trim(), assigned_to, req.session.user.username, prio, due_date || null);

  res.json(db.prepare('SELECT * FROM tasks WHERE id = ?').get(result.lastInsertRowid));
});

app.patch('/api/tasks/:id/status', requireAuth, (req, res) => {
  const { status } = req.body;
  if (!['pending', 'done'].includes(status)) return res.status(400).json({ error: 'Estado inválido' });
  db.prepare('UPDATE tasks SET status = ? WHERE id = ?').run(status, req.params.id);
  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(req.params.id);
  if (!task) return res.status(404).json({ error: 'No encontrada' });
  res.json(task);
});

app.delete('/api/tasks/:id', requireAuth, (req, res) => {
  if (!db.prepare('SELECT id FROM tasks WHERE id = ?').get(req.params.id)) {
    return res.status(404).json({ error: 'No encontrada' });
  }
  db.prepare('DELETE FROM tasks WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`TaskBoard en http://localhost:${PORT}`);
});
