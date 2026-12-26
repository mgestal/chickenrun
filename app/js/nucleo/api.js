// Peticiones a la API (api/*.php): turno, reintentos, CSRF y errores.

export class ErrorApi extends Error {
  constructor(msg, status) { super(msg); this.status = status; }
}

// Como mucho MAX_PETICIONES a la vez: el hosting gratuito limita los procesos PHP simultáneos por cuenta y,
// si se pasan, el proxy responde 502/503. Las demás esperan turno.
const MAX_PETICIONES = 2;
let peticionesActivas = 0;
const colaPeticiones = [];

async function turnoPeticion() {
  if (peticionesActivas >= MAX_PETICIONES) await new Promise((ok) => colaPeticiones.push(ok));
  peticionesActivas++;
}
function finPeticion() {
  peticionesActivas--;
  colaPeticiones.shift()?.();
}

let alCaducar = () => {};

/** Qué hacer si el servidor dice que la sesión ha caducado (app.js: volver al login). */
export const alCaducarSesion = (f) => { alCaducar = f; };

export async function api(ruta, { method = 'GET', body } = {}, intento = 1) {
  const opts = { method, credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } };
  if (method !== 'GET') opts.headers['X-Ponedero'] = '1';
  if (body instanceof FormData) opts.body = body;          // subida de ficheros (multipart)
  else if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  let r, texto;
  await turnoPeticion();
  try {
    r = await fetch('api/' + ruta, opts);
    texto = await r.text();
  } catch {
    throw new ErrorApi('No hay conexión con el servidor', 0);
  } finally {
    finPeticion();
  }
  // El proxy de InfinityFree (openresty) da 502/503/504 cuando el PHP tarda o hay demasiadas peticiones a la vez.
  // Las lecturas se reintentan hasta 2 veces con una pequeña espera; las escrituras no (podrían duplicarse).
  if ([502, 503, 504].includes(r.status) && method === 'GET' && intento < 3) {
    await new Promise((ok) => setTimeout(ok, 700 * intento));
    return api(ruta, { method, body }, intento + 1);
  }
  let datos = null;
  try { datos = JSON.parse(texto); } catch {
    // Respuesta que no es JSON. En InfinityFree suele ser su página anti-bots (aes.js / __test):
    // se recarga la página una vez para que el navegador la pase. Si no, se enseña el principio para diagnosticar.
    if (/aes\.js|__test|slowAES/i.test(texto) && !sessionStorage.getItem('ponedero-recarga-antibots')) {
      sessionStorage.setItem('ponedero-recarga-antibots', '1');
      location.reload();
      await new Promise(() => {});                       // no seguir: la página se está recargando
    }
    const trozo = texto.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
    throw new ErrorApi(`Respuesta inesperada del servidor (${r.status}) en ${ruta.split('?')[0]}: ${trozo || 'vacía'}`, r.status);
  }
  sessionStorage.removeItem('ponedero-recarga-antibots');
  if (r.status === 401 && !ruta.startsWith('auth.php')) {
    alCaducar('La sesión ha caducado. Vuelve a entrar.');
    throw new ErrorApi('Sesión caducada', 401);
  }
  if (!r.ok) throw new ErrorApi(datos?.error || `Error ${r.status}`, r.status);
  return datos;
}
