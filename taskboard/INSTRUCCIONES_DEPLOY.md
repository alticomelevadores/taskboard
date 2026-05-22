# Cómo subir TaskBoard sin GitHub

## Credenciales
| Usuario  | Contraseña   |
|----------|-------------|
| barbara  | barbara123  |
| tomas    | tomas123    |

> Cámbialas después en Glitch: panel izquierdo → archivo `.env`

---

## Opción recomendada: Glitch.com
**100% gratis · Sin GitHub · Sin terminal · Funciona en el navegador**

### Paso 1 — Crear cuenta en Glitch
1. Entra a **https://glitch.com**
2. Clic en **Sign in** (esquina superior derecha)
3. Elige **Sign in with Email** → escribe tu correo → te mandan un link → haz clic en él
4. Ya tienes cuenta

### Paso 2 — Crear el proyecto
1. Clic en **New Project** (botón verde)
2. Elige **glitch-hello-node** (plantilla de Node.js)
3. Se abre el editor del proyecto — verás archivos a la izquierda

### Paso 3 — Subir los archivos
En el editor de Glitch, haz clic en cada archivo de abajo a la izquierda y **reemplaza todo el contenido** pegando el tuyo:

**package.json** → borra todo y pega el contenido de tu `package.json`

**server.js** → borra todo y pega el contenido de tu `server.js`

Para crear la carpeta `public/` y sus archivos:
1. Clic en **New File** (ícono de + en el panel izquierdo)
2. Escribe: `public/index.html` → Enter
3. Pega el contenido de tu `public/index.html`
4. Repite para `public/manifest.json`, `public/sw.js`, `public/icon.svg`

### Paso 4 — Configurar las variables de entorno (contraseñas)
1. En el panel izquierdo, abre el archivo `.env`
2. Agrega estas líneas:
```
PASS_BARBARA=barbara123
PASS_TOMAS=tomas123
SESSION_SECRET=pon-aqui-cualquier-texto-secreto-largo
```
> ⚠️ Cambia las contraseñas por lo que quieras

### Paso 5 — Agregar la carpeta `data/`
Glitch necesita que exista la carpeta donde guarda las tareas:
1. Clic en **Terminal** (en el menú inferior de Glitch)
2. Escribe: `mkdir -p data` → Enter
3. Cierra la terminal

### Paso 6 — Obtener tu URL
1. Clic en **Share** (esquina superior izquierda)
2. Copia la URL del tipo `https://tu-proyecto.glitch.me`
3. Esa URL es tu app — compártela con Tomás

---

## Instalar como app en el celular

### iPhone (Safari)
1. Abre la URL en **Safari** (no Chrome)
2. Toca el botón de **compartir** (cuadrado con flecha ↑)
3. Baja y toca **"Añadir a pantalla de inicio"**
4. Toca **Agregar**
5. Aparece el ícono en tu pantalla principal — ábrela desde ahí, es tu app

### Android (Chrome)
1. Abre la URL en **Chrome**
2. Toca los **3 puntos** (menú superior derecho)
3. Toca **"Añadir a pantalla de inicio"** o **"Instalar app"**
4. Toca **Instalar**

---

## ¿La app se "duerme"?
Glitch pone la app en pausa si nadie la usa por 5 minutos.
La primera vez que entres después de un rato tardará ~15 segundos en cargar.
Esto es normal en el plan gratuito — después de ese primer cargado funciona rápido.

**Truco:** Si quieres que nunca se duerma, registra en https://uptimerobot.com (gratis) y ponle a monitorear tu URL cada 5 minutos.

---

## Cambiar contraseñas después
En Glitch → archivo `.env` → cambia `PASS_BARBARA` o `PASS_TOMAS` → guarda → la app se reinicia sola.
