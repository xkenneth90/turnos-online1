# Sistema de Turnos Online

Aplicación web completa (frontend + backend) para reservar turnos online.
Desarrollado por **Telar** como proyecto de muestra.

## ¿Qué incluye?

- **`index.html`** — Vista del cliente: elegir servicio, fecha, horario disponible
  y confirmar la reserva en 4 pasos.
- **`admin.html`** — Panel de administración: ver todos los turnos, filtrar por
  fecha/estado, confirmar, cancelar o eliminar turnos. Se actualiza solo cada 15s.
- **`server.js`** — Backend en Node.js puro (sin dependencias externas) que expone
  una API REST y guarda los turnos en `db.json`.

## Cómo correrlo

Requisito: tener [Node.js](https://nodejs.org/) instalado (versión 18 o superior).

```bash
node server.js
```

Luego abrir en el navegador:

- Cliente: http://localhost:3000/index.html
- Admin:   http://localhost:3000/admin.html

El archivo `db.json` se crea automáticamente la primera vez que se inicia el
servidor o se reserva un turno, y funciona como base de datos.

## Personalización para un cliente real

- **Servicios y precios**: editar el array `SERVICIOS` en `server.js`.
- **Horarios de atención**: editar el array `HORARIOS_BASE` y la lógica de días
  (actualmente cierra los domingos) en `server.js`.
- **Diseño**: los colores principales están definidos como variables CSS al
  inicio de cada archivo `.html` (`--primary`, etc.), fáciles de adaptar a la
  identidad de marca del cliente.
- **Notificaciones**: actualmente no se envían emails ni WhatsApp al confirmar
  un turno. Se puede integrar un servicio de email (ej. Resend, Nodemailer) o
  WhatsApp Business API en el endpoint `POST /api/turnos`.

## Próximos pasos para producción

- Agregar autenticación al panel de administración (actualmente es de acceso libre).
- Migrar de `db.json` a una base de datos real (ej. SQLite o PostgreSQL) si se
  espera mucho volumen de turnos simultáneos.
- Desplegar en un servicio de hosting con soporte para Node.js (ej. Render,
  Railway, VPS propio).
