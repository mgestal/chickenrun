// Juegos → Arcade: tarjetas y partida. Los juegos están en js/arcade.js y js/arcade-granja.js y se cargan al jugar.
import { api, ErrorApi } from '../nucleo/api.js';
import { estado } from '../nucleo/estado.js';
import { refrescar } from '../nucleo/router.js';
import { $, aviso, esc, fmtNum } from '../nucleo/util.js';

// Juegos de Arcade (js/arcade.js y js/arcade-granja.js), en el orden de las tarjetas: texto de la tarjeta y de la partida.
const ARCADE = {
  atrapa: {
    titulo: '🧺 Atrapa huevos',
    texto: 'Caen huevos: atrápalos con la cesta. Los de oro valen 5; los podridos restan 3. Si se te caen 3 huevos buenos, se acaba.',
    resumen: (r) => `${r.huevos} ${r.huevos === 1 ? 'huevo atrapado' : 'huevos atrapados'} en ${fmtDuracionSeg(r.segundos)}`,
    bien: 10,
  },
  carrera: {
    titulo: '🐔 Carrera de la gallina',
    texto: `La gallina corre por el campo: toca para saltar las vallas y las pacas (si sueltas pronto, salta menos). Cada metro es un punto; cada huevo, 10, y los de oro, 50.`,
    resumen: (r) => `${r.huevos} ${r.huevos === 1 ? 'huevo' : 'huevos'} en ${fmtDuracionSeg(r.segundos)}`,
    bien: 100,
  },
  gallinero: {
    titulo: '🦊 Guarda el gallinero',
    texto: 'Salen zorros y gallinas de las madrigueras: toca los zorros antes de que se escapen (+1) y no toques las gallinas. Si se escapa un zorro o tocas una gallina, pierdes una vida; con 3, se acaba. Cada 8 zorros sube el nivel.',
    resumen: (r) => `${r.huevos} ${r.huevos === 1 ? 'zorro espantado' : 'zorros espantados'} en ${fmtDuracionSeg(r.segundos)}`,
    bien: 20,
  },
  picotea: {
    titulo: '🌽 Picotea',
    texto: 'Lleva a la gallina por el laberinto (joystick, deslizando el dedo o con las flechas) y cómete todo el maíz (10) sin que te pillen los zorros. Con un saco de pienso (50) se asustan y puedes perseguirlos (200, 400, 800…). A veces sale un huevo de oro. Tienes 3 vidas.',
    resumen: (r) => `${r.huevos} ${r.huevos === 1 ? 'grano' : 'granos'} en ${fmtDuracionSeg(r.segundos)}`,
    bien: 1500,
  },
  pollitos: {
    titulo: '🐤 Pollitos en fila',
    texto: 'Guía a la gallina por el corral (joystick, deslizando el dedo o con las flechas): cada grano de maíz suma un pollito a la fila (+1) y los huevos de oro valen 5. Cada vez va más rápido. Si chocas con la valla o con tus pollitos, se acaba.',
    resumen: (r) => `${r.huevos} ${r.huevos === 1 ? 'pollito' : 'pollitos'} en fila en ${fmtDuracionSeg(r.segundos)}`,
    bien: 20,
  },
  bomba: {
    titulo: '💥 Huevo bomba',
    texto: 'Pon huevos (botón 🥚 o espacio) que explotan en cruz: rompen la paja (10) y espantan a los zorros (100 × nivel). Bajo la paja hay premios (alcance, más huevos, velocidad, mando a distancia, congelar, fantasma) y la puerta del gallinero: espanta a todos los zorros y entra por ella (500). ¡Que no te pille tu propia explosión! 3 vidas.',
    resumen: (r) => `${r.huevos} ${r.huevos === 1 ? 'zorro espantado' : 'zorros espantados'} en ${fmtDuracionSeg(r.segundos)}`,
    bien: 1000,
  },
  vuela: {
    titulo: '🪶 Vuela, pollito',
    texto: 'Toca la pantalla (o espacio) para que el pollito aletee y pase entre los postes de la valla. Cada valla que pasas, un punto. Un choque y se acaba.',
    resumen: (r) => `${r.huevos} ${r.huevos === 1 ? 'valla' : 'vallas'} en ${fmtDuracionSeg(r.segundos)}`,
    bien: 10,
  },
  invasores: {
    titulo: '🛡️ Invasores del corral',
    texto: 'Los zorros bajan en formación hacia el corral. Mueve la gallina con el joystick (o las flechas) y dispara huevos con el botón (o espacio; mantén pulsado para disparar seguido). Cada zorro vale de 10 a 40 puntos y el halcón que cruza, hasta 300. Escóndete tras las pacas de paja. 3 vidas; si los zorros llegan al corral, se acaba.',
    resumen: (r) => `${r.huevos} ${r.huevos === 1 ? 'zorro espantado' : 'zorros espantados'} en ${fmtDuracionSeg(r.segundos)}`,
    bien: 1000,
  },
  duelo: {
    titulo: '🤠 Duelo al amanecer',
    texto: 'Duelo de reflejos contra el zorro: cuando salga ¡YA! (y suene la campana), dispara antes que él tocando la pantalla, el botón o el espacio. Si disparas antes de tiempo o el zorro es más rápido, pierdes una vida (3). Cada duelo ganado vale 50 puntos más los milisegundos que le sacas. El zorro es más rápido cada ronda y a veces hace trampas. Tiene sonido (botón 🔊).',
    resumen: (r) => `${r.huevos} ${r.huevos === 1 ? 'duelo ganado' : 'duelos ganados'} en ${fmtDuracionSeg(r.segundos)}`,
    bien: 1500,
  },
  tirachinas: {
    titulo: '🪵 Tirachinas del corral',
    texto: 'Arrastra el dedo hacia atrás para tensar la goma y suelta para lanzar la gallina contra las construcciones de madera, paja y piedra donde se esconden los zorros. Las gallinas marrones aceleran y las negras explotan si tocas la pantalla en pleno vuelo. Zorro 50, bloques de 3 a 8 y cada gallina que sobra al acabar el nivel, 100. Lo que cae encima de un zorro lo aplasta. Tras los cinco primeros niveles vienen niveles infinitos, cada vez más difíciles. Un zorro que se sale de la pantalla también cuenta. Si te quedas sin gallinas, pierdes una vida (3) y repites el nivel. Tiene sonido (botón 🔊). Mejor con el móvil en horizontal: en Android, con el botón 🔄.',
    resumen: (r) => `${r.huevos} ${r.huevos === 1 ? 'zorro derribado' : 'zorros derribados'} en ${fmtDuracionSeg(r.segundos)}`,
    bien: 1000,
    apaisado: true,   // ventana ancha (dialog.arcade.apaisado)
  },
  tractor: {
    titulo: '🚜 Tractor a la feria',
    texto: 'La gallina lleva su tractor por la carretera hacia la feria. Con el joystick, a los lados giras, arriba aceleras y abajo frenas (también con las flechas o arrastrando el dedo por la carretera). Esquiva los coches (algunos cambian de carril) y las ovejas que cruzan; en el barro se resbala. Cada metro es un punto y cada saco de pienso suma 25 m; coge bidones para no quedarte sin gasolina. 3 vidas; sin gasolina se acaba.',
    resumen: (r) => `${r.huevos} ${r.huevos === 1 ? 'saco' : 'sacos'} en ${fmtDuracionSeg(r.segundos)}`,
    bien: 1500,
  },
};

/** Arcade: minijuegos, dos por fila. Cada uno con tu récord, el botón de jugar, la descripción plegada y la clasificación (de siempre y de la semana). */
export async function htmlArcade() {
  const datos = (await api('arcade.php')).filter((a) => ARCADE[a.juego]);
  return `<div class="arcade-rejilla">${datos.map(htmlJuegoArcade).join('')}</div>`;
}

function htmlJuegoArcade(a) {
  const cfg = ARCADE[a.juego];
  const med = a.medalla;
  const lista = (fs, vacio) => (fs.length ? `<ol class="arcade-top">${fs.map((f, i) => `
      <li class="${f.id === estado.id ? 'yo' : ''}"><span class="arcade-pos">${['🥇', '🥈', '🥉'][i] ?? `${i + 1}.º`}</span>
        <span class="arcade-quien">${esc(f.emoji)} ${esc(f.nombre)}${(a.titular ?? []).includes(f.id) ? ` <span title="${esc(med.nombre)}">${med.emoji}</span>` : ''}</span>
        <b>${fmtNum(f.puntos)}</b></li>`).join('')}</ol>` : `<p class="vacio pequeno">${vacio}</p>`);
  return `
    <section class="tarjeta arcade-juego">
      <h2>${cfg.titulo}</h2>
      <button class="btn btn-puesta arcade-jugar" data-accion="jugar-arcade" data-juego="${esc(a.juego)}">▶️ Jugar</button>
      <p class="arcade-mio pequeno">${a.mio.record === null ? 'Todavía no has jugado.' : `Tu récord: <b>${fmtNum(a.mio.record)}</b> · ${a.mio.partidas} ${a.mio.partidas === 1 ? 'partida' : 'partidas'}`}</p>
      <details class="arcade-desc">
        <summary>Descripción</summary>
        <p class="pequeno">${esc(cfg.texto)}</p>
        <p class="pequeno suave">Quien tiene el mejor récord lleva la medalla ${med.emoji} ${esc(med.nombre)}. Las partidas no cuentan en el ranking de huevos.${a.velocidad !== 100 ? ` Velocidad: ${a.velocidad} %.` : ''}</p>
      </details>
      <div class="arcade-tops">
        <div><h3>🏆 Récords</h3>${lista(a.top, 'Nadie ha jugado todavía. ¡Estrénalo!')}</div>
        <div><h3>📅 Esta semana</h3>${lista(a.semana, 'Nadie ha jugado esta semana.')}</div>
      </div>
    </section>`;
}

/** Carga js/arcade.js y js/arcade-granja.js (solo la primera vez que se juega), con la misma versión que app.js. */
async function cargarArcade(juego) {
  const v = new URL($('script[src*="js/app.js"]').src).searchParams.get('v') ?? '';
  const cargar = (f) => new Promise((ok, mal) => {
    const s = document.createElement('script');
    s.src = `js/${f}?v=${v}`;
    s.onload = ok;
    s.onerror = () => { s.remove(); mal(new ErrorApi('No se pudo cargar el juego. Comprueba la conexión.')); };
    document.head.appendChild(s);
  });
  if (!window.Arcade?.atrapa) await cargar('arcade.js');
  if (!window.Arcade?.tractor) await cargar('arcade-granja.js');
  if (juego === 'tirachinas' && !window.Matter) await cargar('matter.min.js');   // motor de física, solo para este
}

/**
 * Botón «🔄 Horizontal» de los juegos apaisados. La app instalada está fijada en vertical (manifest), así que hay que pedir
 * el giro, y Android solo lo concede a pantalla completa. Se pone a pantalla completa el marco, no el <dialog> (no se permite).
 * Sin esa función (iPhone, ordenador) no hay botón: en el iPhone basta con girar el móvil.
 */
function botonGirar(marco) {
  if (!document.fullscreenEnabled || !screen.orientation?.lock || !matchMedia('(pointer: coarse)').matches) return;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'arcade-girar';
  const pintar = () => { if (!b.disabled) b.textContent = document.fullscreenElement === marco ? '🔄 Vertical' : '🔄 Horizontal'; };
  pintar();
  marco.addEventListener('fullscreenchange', pintar);
  b.addEventListener('click', async () => {
    b.blur();   // que el espacio no lo vuelva a pulsar
    try {
      if (document.fullscreenElement === marco) { await document.exitFullscreen(); return; }   // al salir se deshace el giro
      await marco.requestFullscreen({ navigationUI: 'hide' });
      await screen.orientation.lock('landscape');
    } catch {
      b.disabled = true;   // se dice en el botón: aviso() quedaría detrás de la ventana del juego
      b.textContent = 'No se puede girar';
      if (document.fullscreenElement === marco) await document.exitFullscreen().catch(() => {});
    }
  });
  marco.append(b);
}

/** Partida de un juego de Arcade a pantalla completa; al acabar, guarda la puntuación y ofrece otra. */
export async function jugarArcade(juego) {
  const cfg = ARCADE[juego];
  if (!cfg) return;
  await cargarArcade(juego);
  const ini = await api(`arcade.php?juego=${juego}`);
  let record = ini.mio.record ?? 0;
  const velocidad = (ini.velocidad ?? 100) / 100;
  const dlg = document.createElement('dialog');
  dlg.className = cfg.apaisado ? 'arcade apaisado' : 'arcade';
  dlg.innerHTML = `<div class="arcade-marco"><canvas aria-label="${esc(ini.nombre)}"></canvas>
    <button type="button" class="arcade-salir" aria-label="Salir">✕</button>
    <div class="arcade-fin" hidden></div></div>`;
  document.body.appendChild(dlg);
  const canvas = $('canvas', dlg), fin = $('.arcade-fin', dlg);
  let partida = null, cambios = false;
  const cerrar = () => dlg.close();
  dlg.addEventListener('close', () => {
    partida?.parar();
    dlg.remove();
    if (cambios && location.hash === '#juegos') refrescar();
  });
  dlg.addEventListener('cancel', (ev) => { ev.preventDefault(); cerrar(); });
  $('.arcade-salir', dlg).addEventListener('click', cerrar);
  if (cfg.apaisado) botonGirar($('.arcade-marco', dlg));
  dlg.showModal();

  const jugar = async () => {
    fin.hidden = true;
    partida = window.Arcade[juego](canvas, { record, velocidad });
    const r = await partida.fin;
    if (!r || !dlg.open) return;
    fin.innerHTML = '<p>Guardando…</p>';
    fin.hidden = false;
    let p = null;
    try {
      const res = await api('arcade.php', { method: 'POST', body: { juego, ...r } });
      p = res.partida;
      record = res.mio.record ?? record;
      cambios = true;
    } catch (e) {
      if (e.status === 401) return;
      aviso(`No se guardó la partida: ${e.message}`, true);
    }
    const titulo = p?.record_absoluto ? '🏆 ¡Nuevo récord del gallinero!' : p?.record_personal ? '🌟 ¡Nuevo récord personal!' : r.puntos >= cfg.bien ? '¡Bien jugado!' : '¡Se acabó!';
    fin.innerHTML = `
      <div class="arcade-fin-caja">
        <h2>${titulo}</h2>
        <p class="arcade-puntos">${fmtNum(r.puntos)} <span>puntos</span></p>
        <p>${cfg.resumen(r)}${p ? ` · tu récord: <b>${fmtNum(record)}</b>` : ''}</p>
        ${p?.medalla ? `<p class="arcade-medalla">${ini.medalla.emoji} ¡Ganas la medalla <b>${esc(ini.medalla.nombre)}</b>!</p>` : ''}
        <div class="botonera"><button type="button" class="btn" data-fin="salir">Salir</button><button type="button" class="btn btn-puesta" data-fin="otra">▶️ Otra</button></div>
      </div>`;
    $('[data-fin="salir"]', fin).addEventListener('click', cerrar);
    $('[data-fin="otra"]', fin).addEventListener('click', jugar);
    $('[data-fin="otra"]', fin).focus();
  };
  jugar();
}

const fmtDuracionSeg = (s) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`);
