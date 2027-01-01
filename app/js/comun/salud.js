// Informes → Dinero: semáforo de salud financiera (salud_financiera() de sacos_lib.php).
import { diaMes, esc, euros, hoy } from '../nucleo/util.js';

const COLORES = { verde: ['🟢', 'Gana dinero'], ambar: ['🟡', 'Queda a la par'], rojo: ['🔴', 'Pierde dinero'] };
const DIAS_POCOS = 7;   // con menos días de mes, el color aún dice poco

const firmado = (c) => `${c > 0 ? '+\u00a0' : c < 0 ? '−\u00a0' : ''}${euros(Math.abs(c))}`;

function htmlLuz(titulo, x) {
  const [emoji, texto] = COLORES[x.color];
  const d = x.antes ? x.resultado_cent - x.antes.resultado_cent : null;
  const a = x.antes, tramo = !a ? '' : a.desde === a.hasta ? `el ${diaMes(a.desde)}` : `del ${diaMes(a.desde)} al ${diaMes(a.hasta)}`;
  return `
    <div class="tarjeta cifra salud-luz ${x.color}">
      <div class="etq">${titulo}</div>
      <div class="val"><span aria-hidden="true">${emoji}</span> ${firmado(x.resultado_cent)}</div>
      <div class="det"><b>${texto}</b><br>${euros(x.ingresos_cent)} cobrados − ${euros(x.coste_cent)} de gastos</div>
      <div class="det">${d === null ? 'Aún no hay datos anteriores para comparar'
        : d ? `<span class="${d > 0 ? 'positivo' : 'negativo'}">${d > 0 ? '▲' : '▼'} ${euros(Math.abs(d))} ${d > 0 ? 'mejor' : 'peor'}</span> que ${esc(tramo)} (${firmado(x.antes.resultado_cent)})`
          : `= Igual que ${esc(tramo)}`}</div>
    </div>`;
}

/** Tarjeta entera; '' si no han llegado los datos. */
export function htmlSalud(s) {
  if (!s) return '';
  const dia = Number(hoy().slice(8));
  return `
    <section class="tarjeta bloque salud">
      <h2>🚦 Salud financiera</h2>
      <p class="g-sub">Siempre hasta hoy: no cambia con las fechas elegidas.</p>
      <div class="cifras dos">${htmlLuz('Este mes', s.mes)}${htmlLuz('Últimos 30 días', s.dias30)}</div>
      ${dia < DIAS_POCOS ? '<p class="pequeno">⏳ El mes acaba de empezar: fíjate más en los últimos 30 días.</p>' : ''}
      <p class="pequeno suave">🟢 más de 4 € de beneficio · 🟡 entre − 4 € y + 4 € · 🔴 más de 4 € de pérdida. Cuentan todas las ventas, también las de huevos recibidos. Los sacos cuentan según se gastan, y el inmovilizado no cuenta.</p>
    </section>`;
}
