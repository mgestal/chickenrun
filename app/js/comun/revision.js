// Revisión de stock: contar los huevos de casa y ajustar la app si no cuadra (revision_lib.php).
import { api, ErrorApi } from '../nucleo/api.js';
import { abrirDialogo, abrirVentana } from '../nucleo/componentes.js';
import { refrescar } from '../nucleo/router.js';
import { $, aviso, deIso, esc, fmtDias, fmtFecha, fmtFechaCorta, fmtNum, hoy, huevosTxt } from '../nucleo/util.js';

/** Lo que falta o sobra: «faltan 2 propios y sobra 1 recibido» (pasado: «faltaban…»). Vacío si cuadra. */
function diferenciaTxt(contado, app, pasado = false) {
  const verbo = (d, n) => (d < 0 ? 'falta' : 'sobra') + (pasado ? 'ba' : '') + (n === 1 ? '' : 'n');
  return [['propios', 'propio'], ['recibidos', 'recibido']].map(([o, uno]) => {
    const d = contado[o] - app[o], n = Math.abs(d);
    return d ? `${verbo(d, n)} ${fmtNum(n)} ${n === 1 ? uno : o}` : '';
  }).filter(Boolean).join(' y ');
}

/** Cómo salió una revisión guardada: «cuadraba» o «faltaban 2 propios». */
export const resultadoRevision = (r) => diferenciaTxt(r, { propios: r.propios_app, recibidos: r.recibidos_app }, true) || 'cuadraba';

/** Línea de la ventana de stock con la última revisión. r: ultima_revision() o null. */
export function textoRevision(r) {
  if (!r) return 'Todavía no se ha revisado nunca.';
  const dias = Math.round((deIso(hoy()) - deIso(r.fecha)) / 864e5);
  return `Última revisión: ${dias ? `${fmtFechaCorta(r.fecha)} (hace ${fmtDias(dias)})` : 'hoy'}, ${resultadoRevision(r)}.`;
}

/** Todas las revisiones, la más reciente primero (solo para leer). */
export async function abrirRevisiones() {
  const { revisiones } = await api('revision.php');
  const bien = revisiones.filter((r) => resultadoRevision(r) === 'cuadraba').length;
  abrirVentana({
    titulo: '🔎 Revisiones de stock',
    sub: revisiones.length ? `${fmtNum(revisiones.length)} ${revisiones.length === 1 ? 'revisión' : 'revisiones'} · ${bien === 1 ? 'cuadraba 1' : `cuadraban ${fmtNum(bien)}`}` : '',
    html: revisiones.length ? `<ul class="lista revisiones">${revisiones.map((r) => {
      const res = resultadoRevision(r);
      return `<li class="fila"><div class="princ"><strong>${fmtFecha(r.fecha)}</strong>
          <span class="sub">${r.autor ? `${esc(r.autor_emoji)} ${esc(r.autor)} · ` : ''}contados ${fmtNum(r.propios)} propios y ${fmtNum(r.recibidos)} recibidos</span></div>
        <b class="${res === 'cuadraba' ? 'positivo' : 'negativo'}">${res === 'cuadraba' ? '✅ Cuadraba' : res.charAt(0).toUpperCase() + res.slice(1)}</b></li>`;
    }).join('')}</ul>` : '<p class="vacio">Todavía no se ha revisado nunca.</p>',
  });
}

/** Desde Inicio: pide el stock de ahora y abre la ventana para contar. */
export async function contarStock() {
  const r = await api('informes.php?tipo=stock');
  if (r.stock < 0) throw new ErrorApi('Han salido más huevos de los que han entrado: revisa las recogidas y las salidas antes de contar');
  dialogoRevision(r.por_origen);
}

/** app: {propios, recibidos} según la app al abrir la ventana. */
export function dialogoRevision(app) {
  const leer = (form) => {
    const n = (c) => (/^\d+$/.test(c.value.trim()) ? Number(c.value) : null);
    return { propios: n(form.propios), recibidos: n(form.recibidos) };
  };
  abrirDialogo({
    titulo: '🔎 Revisar el stock',
    textoGuardar: 'Guardar revisión',
    html: `
      <p class="pequeno suave">Cuenta los huevos que hay en casa, también los apartados para encargos.</p>
      <div class="rejilla-2">
        <label>🥚 Propios <input type="number" name="propios" min="0" max="100000" step="1" inputmode="numeric" required></label>
        <label>🔵 Recibidos <input type="number" name="recibidos" min="0" max="100000" step="1" inputmode="numeric" required value="${app.recibidos ? '' : 0}"></label>
      </div>
      <p class="aviso-linea" data-dif></p>
      <label data-faltan hidden>¿Qué ha pasado con los que faltan?
        <select name="faltan"><option value="">Elige…</option>
          <option value="autoconsumo">🍳 Los comimos y no se apuntó</option>
          <option value="descarte">🗑️ Se rompieron, se tiraron o no se sabe</option></select></label>
      <p class="pequeno suave" data-ayuda></p>`,
    alAbrir(form) {
      const pintar = () => {
        const c = leer(form);
        const listo = c.propios !== null && c.recibidos !== null;
        const dif = listo ? diferenciaTxt(c, app) : '';
        const faltan = listo && (c.propios < app.propios || c.recibidos < app.recibidos);
        const sobran = listo && (c.propios > app.propios || c.recibidos > app.recibidos);
        $('[data-dif]', form).textContent = !listo ? '' : dif ? `La app dice ${fmtNum(app.propios)} propios y ${fmtNum(app.recibidos)} recibidos: ${dif}.` : '✅ Cuadra con la app.';
        $('[data-faltan]', form).hidden = !faltan;
        form.faltan.required = faltan;
        $('[data-ayuda]', form).textContent = [
          faltan ? 'Si fue una venta o un regalo sin apuntar, cancela, apúntalo y vuelve a contar.' : '',
          sobran ? 'Los que sobran se apuntan hoy: los propios, como recogida sin autor. Si sabes quién los recogió y qué día, cancela y apunta antes esa recogida.' : '',
        ].filter(Boolean).join(' ');
      };
      form.addEventListener('input', pintar);
      form.propios.focus();
    },
    async guardar(form) {
      const c = leer(form);
      if (c.propios === null || c.recibidos === null) throw new ErrorApi('Escribe cuántos huevos hay de cada tipo (0 si no hay)');
      const r = await api('revision.php', { method: 'POST', body: { ...c, visto: { propios: app.propios, recibidos: app.recibidos }, faltan: form.faltan.value || null } });
      aviso(`✅ Stock revisado: ${huevosTxt(r.stock)}`);
      refrescar();
    },
  });
}
