/**
 * SISTEMA DE TURNOS ONLINE — Backend
 * Stack: Node.js puro (sin dependencias externas) + archivo JSON como base de datos
 *
 * Cómo correrlo:
 *    node server.js
 *    Cliente -> http://localhost:3000/index.html
 *    Admin   -> http://localhost:3000/admin.html
 *
 * Rutas de la API:
 *   GET    /api/servicios          → lista de servicios disponibles
 *   GET    /api/disponibilidad     → horarios disponibles para una fecha y servicio
 *   POST   /api/turnos             → crear un nuevo turno
 *   GET    /api/admin/turnos       → todos los turnos (panel admin), admite filtros ?fecha= y ?estado=
 *   PUT    /api/admin/turnos/:id   → confirmar o cancelar un turno
 *   DELETE /api/admin/turnos/:id   → eliminar un turno
 */

const http   = require('http');
const fs     = require('fs');
const path   = require('path');
const crypto = require('crypto');
const { URL } = require('url');

const PORT = process.env.PORT || 3000;
const DB   = path.join(__dirname, 'db.json');

// ──────────────────────────────────────────────
// Utilidades de base de datos (archivo JSON)
// ──────────────────────────────────────────────
function readDB() {
  if (!fs.existsSync(DB)) {
    const initial = { turnos: [] };
    fs.writeFileSync(DB, JSON.stringify(initial, null, 2));
    return initial;
  }
  return JSON.parse(fs.readFileSync(DB, 'utf-8'));
}

function writeDB(data) {
  fs.writeFileSync(DB, JSON.stringify(data, null, 2));
}

// ──────────────────────────────────────────────
// Datos de negocio (configuración fija)
// ──────────────────────────────────────────────
const SERVICIOS = [
  { id: 'consulta-general', nombre: 'Consulta general',      duracion: 30, precio: 5000 },
  { id: 'control-mensual',  nombre: 'Control mensual',       duracion: 20, precio: 3500 },
  { id: 'asesoramiento',    nombre: 'Asesoramiento inicial', duracion: 60, precio: 8000 },
  { id: 'seguimiento',      nombre: 'Seguimiento de plan',   duracion: 45, precio: 6500 },
];

// Horarios base del negocio (lunes a sábado, 9:00–18:00)
const HORARIOS_BASE = [
  '09:00','09:30','10:00','10:30','11:00','11:30',
  '14:00','14:30','15:00','15:30','16:00','16:30','17:00','17:30',
];

function getHorariosOcupados(fecha, servicioId) {
  const db = readDB();
  return db.turnos
    .filter(t => t.fecha === fecha && t.servicioId === servicioId && t.estado !== 'cancelado')
    .map(t => t.hora);
}

function getFechaHoy() {
  return new Date().toISOString().split('T')[0];
}

// ──────────────────────────────────────────────
// Helpers HTTP
// ──────────────────────────────────────────────
function sendJSON(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let chunks = '';
    req.on('data', c => {
      chunks += c;
      if (chunks.length > 1e6) req.destroy(); // 1MB límite de seguridad
    });
    req.on('end', () => {
      if (!chunks) return resolve({});
      try { resolve(JSON.parse(chunks)); }
      catch (e) { reject(new Error('JSON inválido')); }
    });
    req.on('error', reject);
  });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg':  'image/svg+xml',
  '.png':  'image/png',
  '.ico':  'image/x-icon',
};

function serveStatic(req, res, pathname) {
  let filePath = pathname === '/' ? '/index.html' : pathname;
  filePath = path.join(__dirname, filePath);

  // Seguridad: no permitir salir de la carpeta del proyecto
  if (!filePath.startsWith(__dirname)) {
    res.writeHead(403); return res.end('Prohibido');
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('404 - No encontrado');
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });
}

// ──────────────────────────────────────────────
// Lógica de la API
// ──────────────────────────────────────────────
async function handleApi(req, res, pathname, query) {

  // GET /api/servicios
  if (pathname === '/api/servicios' && req.method === 'GET') {
    return sendJSON(res, 200, SERVICIOS);
  }

  // GET /api/disponibilidad?fecha=...&servicioId=...
  if (pathname === '/api/disponibilidad' && req.method === 'GET') {
    const { fecha, servicioId } = query;
    if (!fecha || !servicioId) {
      return sendJSON(res, 400, { error: 'Se requieren los parámetros fecha y servicioId.' });
    }
    if (fecha < getFechaHoy()) {
      return sendJSON(res, 200, { disponibles: [] });
    }
    const dia = new Date(fecha + 'T12:00:00').getDay();
    if (dia === 0) {
      return sendJSON(res, 200, { disponibles: [], mensaje: 'No atendemos los domingos.' });
    }
    const ocupados    = getHorariosOcupados(fecha, servicioId);
    const disponibles = HORARIOS_BASE.filter(h => !ocupados.includes(h));
    return sendJSON(res, 200, { disponibles });
  }

  // POST /api/turnos
  if (pathname === '/api/turnos' && req.method === 'POST') {
    let body;
    try { body = await readBody(req); }
    catch (e) { return sendJSON(res, 400, { error: 'Cuerpo de la petición inválido.' }); }

    const { nombre, email, telefono, fecha, hora, servicioId } = body;
    if (!nombre || !email || !fecha || !hora || !servicioId) {
      return sendJSON(res, 400, { error: 'Todos los campos son obligatorios.' });
    }

    const servicio = SERVICIOS.find(s => s.id === servicioId);
    if (!servicio) return sendJSON(res, 400, { error: 'Servicio no válido.' });

    const ocupados = getHorariosOcupados(fecha, servicioId);
    if (ocupados.includes(hora)) {
      return sendJSON(res, 409, { error: 'Ese horario ya fue reservado. Por favor elegí otro.' });
    }

    const db = readDB();
    const turno = {
      id:       crypto.randomUUID(),
      nombre, email,
      telefono: telefono || '',
      fecha, hora, servicioId,
      servicio: servicio.nombre,
      precio:   servicio.precio,
      duracion: servicio.duracion,
      estado:   'pendiente',
      creadoEn: new Date().toISOString(),
    };
    db.turnos.push(turno);
    writeDB(db);

    return sendJSON(res, 201, {
      mensaje: '¡Turno reservado con éxito! Te contactaremos para confirmarlo.',
      turno,
    });
  }

  // GET /api/admin/turnos
  if (pathname === '/api/admin/turnos' && req.method === 'GET') {
    const { fecha, estado } = query;
    let { turnos } = readDB();
    if (fecha)  turnos = turnos.filter(t => t.fecha === fecha);
    if (estado) turnos = turnos.filter(t => t.estado === estado);
    turnos.sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora));
    return sendJSON(res, 200, turnos);
  }

  // PUT /api/admin/turnos/:id
  const idMatch = pathname.match(/^\/api\/admin\/turnos\/([^/]+)$/);
  if (idMatch && req.method === 'PUT') {
    const id = idMatch[1];
    let body;
    try { body = await readBody(req); }
    catch (e) { return sendJSON(res, 400, { error: 'Cuerpo de la petición inválido.' }); }

    const { estado } = body;
    const estadosValidos = ['pendiente', 'confirmado', 'cancelado'];
    if (!estadosValidos.includes(estado)) {
      return sendJSON(res, 400, { error: 'Estado no válido.' });
    }
    const db = readDB();
    const idx = db.turnos.findIndex(t => t.id === id);
    if (idx === -1) return sendJSON(res, 404, { error: 'Turno no encontrado.' });

    db.turnos[idx].estado = estado;
    db.turnos[idx].actualizadoEn = new Date().toISOString();
    writeDB(db);
    return sendJSON(res, 200, { mensaje: `Turno ${estado} correctamente.`, turno: db.turnos[idx] });
  }

  // DELETE /api/admin/turnos/:id
  if (idMatch && req.method === 'DELETE') {
    const id = idMatch[1];
    const db = readDB();
    const idx = db.turnos.findIndex(t => t.id === id);
    if (idx === -1) return sendJSON(res, 404, { error: 'Turno no encontrado.' });
    db.turnos.splice(idx, 1);
    writeDB(db);
    return sendJSON(res, 200, { mensaje: 'Turno eliminado.' });
  }

  // Sin coincidencias
  return sendJSON(res, 404, { error: 'Ruta no encontrada.' });
}

// ──────────────────────────────────────────────
// Servidor HTTP
// ──────────────────────────────────────────────
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const pathname = decodeURIComponent(url.pathname);
  const query = Object.fromEntries(url.searchParams.entries());

  // Preflight CORS
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    return res.end();
  }

  if (pathname.startsWith('/api/')) {
    try {
      await handleApi(req, res, pathname, query);
    } catch (err) {
      console.error(err);
      sendJSON(res, 500, { error: 'Error interno del servidor.' });
    }
    return;
  }

  serveStatic(req, res, pathname);
});

server.listen(PORT, () => {
  console.log(`\n✅ Servidor corriendo en http://localhost:${PORT}`);
  console.log(`   Cliente: http://localhost:${PORT}/index.html`);
  console.log(`   Admin:   http://localhost:${PORT}/admin.html\n`);
});
