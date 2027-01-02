// Estado de la app y datos maestros (ajustes, compradores, categorías y precios).
import { api } from './api.js';
import { euros, hoy, inicioMes } from './util.js';

export const estado = {
  usuario: null,
  emoji: '',
  admin: false,
  real: null,          // administrador real cuando se ha «entrado como» otro usuario
  tokenNuevo: null,    // token de copia externa recién creado (se enseña una sola vez en Ajustes → Copias)
  avatares: [],
  rankingModo: 'semana',
  juegosTab: 'apuestas',   // Juegos: pestaña abierta (apuestas | arcade | ranking)
  gastosTab: 'almacen',    // Gastos: almacen | compras
  informesTab: 'dinero',   // Informes: dinero | huevos | gallinas | resumenes
  anioResumen: null,       // Informes → Resúmenes: año que se ve (null: el que diga el servidor)
  rankingDesp: 0,   // periodos hacia atrás en el ranking (0 = el actual; ‹ › en el podio)
  ajustes: null,
  compradores: [],
  categorias: [],
  cal: { modo: 'mes', ref: hoy() },   // modo: mes | semana | diario (solo administradores) | notas
  filtroVentas: null,
  filtroGastos: null,
  filtroInformes: null,
  filtroPuestas: null,
  ventasMedida: 'docenas',
  climaTramo: 'anual',      // Temperatura y luz: tramo de las barras de relación ('anual' o 'periodo')
  violin: { factor: 'lluvia', retraso: 0 },   // Violines: lluvia | temperatura; 0, el tiempo del mismo día; 1, el del anterior
  repartoVista: 'conjunto', // Reparto de la puesta: conjunto | meses
  resultadosVista: 'meses', // Ingresos y beneficio: meses | semanas
  semanaVista: 'barras',   // Huevos por semana: barras | velas
  crestaColor: 'temp',      // Reparto por meses: color por temp | luz
  acumAnio: 'ultimos',      // Informes → Acumulado del año: 'ultimos' (365 días) o el año
  acumSoloPropios: localStorage.getItem('ponedero-acum-propios') === '1',   // Informes → Acumulado del año: solo huevos propios
  balanceSoloPropios: localStorage.getItem('ponedero-balance-propios') === '1',   // Informes → Balance: solo huevos propios
  acumSinAmort: localStorage.getItem('ponedero-acum-sin-amort') === '1',   // Informes → Acumulado del año: sin la amortización
  costeSinAmort: localStorage.getItem('ponedero-coste-sin-amort') === '1',
  superSinAmort: localStorage.getItem('ponedero-super-sin-amort') === '1',   // Informes → Frente al supermercado: sin la amortización
  gastoConAmort: localStorage.getItem('ponedero-gasto-con-amort') === '1',   // Gastos → Almacén → Gasto diario: con las amortizaciones
  balanceSinAmort: localStorage.getItem('ponedero-balance-sin-amort') === '1',   // Informes → Balance: sin el inmovilizado
  costeExplica: localStorage.getItem('ponedero-coste-explica') === '1',   // Informes → Coste por docena: explicaciones desplegadas   // Informes → Coste por docena: sin la amortización
  anioConInmov: localStorage.getItem('ponedero-anio-con-inmov') === '1',   // Informes → Resúmenes → Dinero: con el inmovilizado
  salidasTipos: { venta: true, regalo: false, autoconsumo: false, descarte: false },   // qué salidas se ven en el listado de Salidas
  tiempo: new Map(),       // fecha → {max, min, media, lluvia, luz, ith, estres, estresDesde, estresHasta, fuente} (estación u Open-Meteo), según se va pidiendo
  irA: null,               // selector de la parte a la que bajar al pintar la próxima pantalla
  ubicacion: null,         // {lat, lon} del gallinero (viene con el calendario)
  mapaUsuario: '',         // mapa de calor: '' = todos, o id de persona
  personas: null,          // [{id, nombre, emoji}] para el selector del mapa  // gráfica de docenas: añadir las regaladas como segunda barra
  cache: { ventas: new Map(), gastos: new Map(), entradas: new Map(), pedidos: new Map(), gallinas: new Map(), diario: [] },
  diarioMes: inicioMes(hoy()),   // página (mes) del diario que se está viendo
  listas: {},          // listas con «Ver más»: {clave: {firma, n, items, fila}}
};

export async function cargarAjustes(forzar = false) {
  if (!estado.ajustes || forzar) estado.ajustes = await api('ajustes.php');
  return estado.ajustes;
}
export async function cargarCompradores() {
  estado.compradores = await api('compradores.php');
  return estado.compradores;
}
export async function cargarCategorias() {
  estado.categorias = await api('categorias.php');
  return estado.categorias;
}

export function preciosPosibles(incluir = null) {
  const a = estado.ajustes;
  const min = +a.precio_min_cent, max = +a.precio_max_cent, paso = Math.max(1, +a.precio_paso_cent);
  const ops = [];
  for (let p = min; p <= max; p += paso) ops.push(p);
  if (incluir != null && !ops.includes(+incluir)) ops.push(+incluir);
  return ops.sort((x, y) => x - y);
}

export const opcionesPrecio = (sel) => preciosPosibles(sel).map((p) => `<option value="${p}" ${p === +sel ? 'selected' : ''}>${euros(p)} / docena</option>`).join('');

/** Precios de una salida: primero «Gratis (regalo)» (valor 'gratis'), luego los precios por docena. */
export const opcionesPrecioSalida = (sel, gratis) => `<option value="gratis" ${gratis ? 'selected' : ''}>🎁 Gratis (regalo)</option>`
  + preciosPosibles(sel).map((p) => `<option value="${p}" ${!gratis && p === +sel ? 'selected' : ''}>${euros(p)} / docena</option>`).join('');
