// Juegos → Arcade: cinco minijuegos más (traídos de los artefactos de Claude y adaptados a la app). Se carga
// junto a js/arcade.js (cargarArcade() en app.js) y los añade a window.Arcade con la misma interfaz:
//   window.Arcade.<juego>(canvas, {record, velocidad}) → {fin: Promise<{puntos, huevos, segundos} | null>, parar()}
//   gallinero: Guarda el gallinero (tocar zorros) · picotea: Picotea (laberinto) · pollitos: Pollitos en fila
//   (serpiente) · bomba: Huevo bomba (huevos que explotan) · vuela: Vuela, pollito (aletear entre vallas).
// Los que se mueven con el dedo añaden debajo del canvas un mando (joystick y, en Huevo bomba, botones):
// `.arcade-mando` dentro del diálogo, que se quita al parar o al empezar otra partida.
'use strict';

(() => {
  const TAU = Math.PI * 2;
  const TINTA = '#3B2A1A';
  const HUD = 52;   // alto del marcador de arriba (el botón ✕ del diálogo queda justo debajo, a la derecha)

  function ajustar(canvas) {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, W: r.width, H: r.height };
  }
  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
  }
  function texto(ctx, s, x, y, tam, color = TINTA, alinear = 'center', peso = 700) {
    ctx.font = `${peso} ${tam}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    ctx.textAlign = alinear;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
  }
  function textoBorde(ctx, s, x, y, tam, color = '#FFFFFF') {
    ctx.font = `900 ${tam}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = Math.max(3, tam * 0.16);
    ctx.strokeStyle = TINTA;
    ctx.lineJoin = 'round';
    ctx.strokeText(s, x, y);
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
  }
  const vibrar = (ms) => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch { /* sin vibración */ } };
  /** Dirección (eje) de un arrastre; en diagonal, favorece el giro (el eje por el que no se va ahora). */
  function eje(dx, dy, actual) {
    const ax = Math.abs(dx), ay = Math.abs(dy);
    if (actual && actual[0] && ay > ax * 0.5) return [0, Math.sign(dy)];
    if (actual && actual[1] && ax > ay * 0.5) return [Math.sign(dx), 0];
    return ax > ay ? [Math.sign(dx), 0] : [0, Math.sign(dy)];
  }

  // ---------------------------------------------------------------- Mando táctil (joystick y botones)
  function crearMando(tipo, alDir, alBoton) {
    const el = document.createElement('div');
    el.className = 'arcade-mando';
    el.innerHTML = `
      <div class="arcade-joy" aria-label="Joystick: arrastra para moverte (también las flechas del teclado)">
        <svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 6l7 8H43zM50 94l7-8H43zM6 50l8-7v14zM94 50l-8-7v14z"/></svg>
        <div class="arcade-joy-bola"></div>
      </div>
      ${tipo === 'bomba' ? `<div class="arcade-botones">
        <button type="button" class="arcade-boom" data-b="boom" hidden>💥<span>Boom</span></button>
        <button type="button" class="arcade-poner" data-b="principal">🥚<span>Huevo</span></button>
      </div>` : ''}`;
    const joy = el.querySelector('.arcade-joy'), bola = el.querySelector('.arcade-joy-bola');
    let id = null, actual = null, activo = true;
    const fijar = (d) => {
      if (d && actual && d[0] === actual[0] && d[1] === actual[1]) return;
      if (!d && !actual) return;
      actual = d;
      if (activo) alDir(d);
    };
    const mover = (ev) => {
      const r = joy.getBoundingClientRect();
      let dx = ev.clientX - (r.left + r.width / 2), dy = ev.clientY - (r.top + r.height / 2);
      const R = r.width / 2 - 26, m = Math.hypot(dx, dy);
      if (m > R) { dx *= R / m; dy *= R / m; }
      bola.style.transform = `translate(${dx}px, ${dy}px)`;
      fijar(m < 12 ? null : Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)]);
    };
    const acabar = (ev) => {
      if (ev.pointerId !== id) return;
      id = null;
      joy.classList.remove('on');
      bola.style.transform = '';
      fijar(null);
    };
    joy.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      id = ev.pointerId;
      try { joy.setPointerCapture(ev.pointerId); } catch { /* nada */ }
      joy.classList.add('on');
      mover(ev);
    });
    joy.addEventListener('pointermove', (ev) => { if (ev.pointerId === id) mover(ev); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => joy.addEventListener(t, acabar));
    el.querySelectorAll('[data-b]').forEach((b) => {
      b.addEventListener('pointerdown', (ev) => { ev.preventDefault(); b.classList.add('on'); if (activo) alBoton(b.dataset.b); });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => b.addEventListener(t, () => b.classList.remove('on')));
    });
    el.addEventListener('contextmenu', (ev) => ev.preventDefault());
    return {
      el,
      mostrar(b, si) { const x = el.querySelector(`[data-b="${b}"]`); if (x) x.hidden = !si; },
      desactivar() { activo = false; },
    };
  }

  // ---------------------------------------------------------------- Partida (común a los cinco juegos)
  /**
   * def: {icono, titulo, lineas, vidas, mando ('joy' | 'bomba' | null), deslizar, iniciar(g), medir(g),
   *       empezar(g), paso(g, dt), dibujar(g), tocar(g, x, y), dir(g, [dx, dy] | null), actual(g),
   *       accion(g, 'principal' | 'boom'), huevos(g)}
   * g: {ctx, W, H, t, real, puntos, vidas, record, fase, mando, sumar(n), decir(s, seg), acabar(retraso)}.
   * paso recibe el tiempo del juego (× velocidad); real cuenta los segundos de verdad.
   */
  function partida(canvas, { record = 0, velocidad = 1 } = {}, def) {
    const dlg = canvas.parentNode;
    dlg.querySelector('.arcade-mando')?.remove();
    const g = { record, puntos: 0, vidas: def.vidas || 0, t: 0, real: 0, fase: 'inicio', aviso: '', avisoT: 0, mando: null };
    let resolver, raf = 0, ultimo = 0, finT = -1, teclas = [], sx = 0, sy = 0, abajo = false;
    const fin = new Promise((ok) => { resolver = ok; });

    const empezar = () => {
      if (g.fase !== 'inicio' && g.fase !== 'pausa') return false;
      const era = g.fase;
      g.fase = 'jugando';
      ultimo = 0;
      if (era === 'inicio') def.empezar?.(g);
      return true;
    };
    if (def.mando) {
      g.mando = crearMando(def.mando,
        (d) => { if (d) empezar(); if (g.fase === 'jugando') def.dir?.(g, d); },
        (b) => { if (!empezar() && g.fase === 'jugando') def.accion?.(g, b); });
      dlg.appendChild(g.mando.el);
      dlg.classList.add('con-mando');
    } else dlg.classList.remove('con-mando');

    const medir = () => { Object.assign(g, ajustar(canvas)); def.medir?.(g); };
    medir();
    g.sumar = (n) => { g.puntos = Math.max(0, g.puntos + n); };
    g.decir = (s, seg = 1) => { g.aviso = s; g.avisoT = seg; };
    g.acabar = (retraso = 0) => { if (finT < 0) finT = retraso; };
    def.iniciar(g);

    const DIRS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0] };
    const enCanvas = (ev) => { const r = canvas.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
    const pd = (ev) => {
      ev.preventDefault();
      if (empezar() || g.fase !== 'jugando') return;
      abajo = true; sx = ev.clientX; sy = ev.clientY;
      def.tocar?.(g, ...enCanvas(ev));
    };
    const pm = (ev) => {
      if (!abajo || !def.deslizar || g.fase !== 'jugando') return;
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (Math.hypot(dx, dy) > 18) { def.dir?.(g, eje(dx, dy, def.actual?.(g))); sx = ev.clientX; sy = ev.clientY; }
    };
    const pu = () => { abajo = false; };
    const kd = (ev) => {
      const d = DIRS[ev.code];
      if (d) {
        ev.preventDefault();
        if (ev.repeat) return;
        teclas = teclas.filter((k) => k !== ev.code);
        teclas.push(ev.code);
        if (g.fase === 'jugando') def.dir?.(g, d);
      } else if (ev.code === 'Space' || ev.code === 'Enter') {
        ev.preventDefault();
        if (!ev.repeat && !empezar() && g.fase === 'jugando') def.accion?.(g, 'principal');
      } else if ((ev.code === 'KeyX' || ev.code === 'KeyB') && g.fase === 'jugando') {
        ev.preventDefault();
        def.accion?.(g, 'boom');
      }
    };
    const ku = (ev) => {
      if (!DIRS[ev.code]) return;
      teclas = teclas.filter((k) => k !== ev.code);
      if (g.fase === 'jugando') def.dir?.(g, teclas.length ? DIRS[teclas[teclas.length - 1]] : null);
    };
    const oculto = () => {
      if (document.hidden && g.fase === 'jugando' && finT < 0) { g.fase = 'pausa'; teclas = []; def.dir?.(g, null); }
    };
    canvas.addEventListener('pointerdown', pd);
    canvas.addEventListener('pointermove', pm);
    window.addEventListener('pointerup', pu);
    window.addEventListener('pointercancel', pu);
    window.addEventListener('resize', medir);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    document.addEventListener('visibilitychange', oculto);

    function limpiar() {
      cancelAnimationFrame(raf);
      canvas.removeEventListener('pointerdown', pd);
      canvas.removeEventListener('pointermove', pm);
      window.removeEventListener('pointerup', pu);
      window.removeEventListener('pointercancel', pu);
      window.removeEventListener('resize', medir);
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      document.removeEventListener('visibilitychange', oculto);
      g.mando?.desactivar();
    }

    function marcador() {
      const { ctx, W } = g;
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      rr(ctx, 8, 8, W - 16, 40, 12);
      ctx.fill();
      texto(ctx, `${def.icono} ${g.puntos}`, 20, 28, 20, TINTA, 'left', 800);
      if (def.vidas) texto(ctx, '❤️'.repeat(Math.max(0, g.vidas)) + '🤍'.repeat(Math.max(0, def.vidas - g.vidas)), W / 2, 28, 16);
      texto(ctx, `🏆 ${Math.max(g.record, g.puntos)}`, W - 20, 28, 16, '#6B5640', 'right', 700);
    }
    function portada() {
      const { ctx, W, H } = g;
      ctx.fillStyle = 'rgba(59,42,26,.6)';
      ctx.fillRect(0, 0, W, H);
      const cx = W / 2, cy = H * 0.4;
      texto(ctx, g.fase === 'pausa' ? '⏸️ Pausa' : def.titulo, cx, cy - 60, Math.min(32, W * 0.075), '#FFFFFF', 'center', 800);
      if (g.fase === 'inicio') def.lineas.forEach((l, i) => texto(ctx, l, cx, cy - 14 + i * 22, Math.min(15, W * 0.038), '#FFFFFF', 'center', 500));
      texto(ctx, g.fase === 'pausa' ? 'Toca para seguir' : 'Toca para empezar', cx, cy + (g.fase === 'inicio' ? def.lineas.length * 22 + 26 : 0), 20, '#FFE27A', 'center', 800);
    }
    function dibujar() {
      def.dibujar(g);
      if (g.aviso && g.fase !== 'inicio' && g.fase !== 'pausa') textoBorde(g.ctx, g.aviso, g.W / 2, HUD + (g.H - HUD) * 0.42, Math.min(30, g.W * 0.075));
      marcador();
      if (g.fase === 'inicio' || g.fase === 'pausa') portada();
    }
    function terminar() {
      g.fase = 'fin';
      limpiar();
      dibujar();
      resolver({ puntos: g.puntos, huevos: def.huevos(g), segundos: Math.max(1, Math.round(g.real)) });
    }
    function bucle() {
      if (g.fase === 'fin') return;
      const ahora = performance.now();
      const dt = ultimo ? Math.max(0, Math.min(0.05, (ahora - ultimo) / 1000)) : 0;
      ultimo = ahora;
      if (g.fase === 'jugando') {
        const dj = dt * velocidad;
        g.real += dt;
        g.t += dj;
        if (g.avisoT > 0 && (g.avisoT -= dj) <= 0) g.aviso = '';
        def.paso(g, dj);
        if (finT >= 0 && (finT -= dt) <= 0) { terminar(); return; }
      }
      dibujar();
      raf = requestAnimationFrame(bucle);
    }
    raf = requestAnimationFrame(bucle);

    return {
      fin,
      parar() {
        if (g.fase !== 'fin') { g.fase = 'fin'; limpiar(); resolver(null); }
        g.mando?.el.remove();
        dlg.classList.remove('con-mando');
      },
    };
  }

  // ---------------------------------------------------------------- Dibujos compartidos
  /** Figuras en SVG (caja de 100 × 100) dibujadas con Path2D: [{d | c: [x, y, r] | e: [x, y, rx, ry], f: relleno, s: grosor del trazo}]. */
  function figura(partes) {
    return partes.map((p) => {
      const path = new Path2D(p.d);
      if (p.c) path.arc(p.c[0], p.c[1], p.c[2], 0, TAU);
      if (p.e) path.ellipse(p.e[0], p.e[1], p.e[2], p.e[3], 0, 0, TAU);
      return { path, f: p.f, s: p.s };
    });
  }
  function pintarFigura(ctx, fig, x, y, tam) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(tam / 100, tam / 100);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = TINTA;
    for (const p of fig) {
      if (p.f) { ctx.fillStyle = p.f; ctx.fill(p.path); }
      if (p.s) { ctx.lineWidth = p.s; ctx.stroke(p.path); }
    }
    ctx.restore();
  }
  let ZORRO = null, GALLINA = null;
  function figuras() {
    ZORRO ??= figura([
      { d: 'M18 30 L26 2 L44 24Z M82 30 L74 2 L56 24Z', f: '#D96A2B', s: 3 },
      { d: 'M24 22 L27 10 L35 20Z M76 22 L73 10 L65 20Z', f: TINTA },
      { d: 'M50 18 C78 18 90 38 88 56 C86 70 70 82 50 96 C30 82 14 70 12 56 C10 38 22 18 50 18Z', f: '#E8792F', s: 3 },
      { d: 'M50 96 C40 88 26 76 24 62 C34 66 42 64 50 70 C58 64 66 66 76 62 C74 76 60 88 50 96Z', f: '#FFF3E0' },
      { d: 'M30 46 Q36 40 42 46 M58 46 Q64 40 70 46', s: 4 },
      { c: [36, 51, 4.5], f: TINTA }, { c: [64, 51, 4.5], f: TINTA },
      { e: [50, 76, 6, 4.5], f: TINTA },
      { d: 'M42 84 Q50 90 58 84', s: 3 },
    ]);
    GALLINA ??= figura([
      { d: 'M38 14 C38 4 48 2 50 10 C52 2 62 4 60 12 C66 8 70 16 62 20Z', f: '#D8402A', s: 3 },
      { d: 'M50 18 C78 18 88 40 86 60 C84 82 68 96 50 96 C32 96 16 82 14 60 C12 40 22 18 50 18Z', f: '#FFFFFF', s: 3 },
      { c: [38, 48, 5], f: TINTA }, { c: [62, 48, 5], f: TINTA },
      { c: [40, 46, 1.6], f: '#FFFFFF' }, { c: [64, 46, 1.6], f: '#FFFFFF' },
      { d: 'M42 58 L58 58 L50 72Z', f: '#F2A23A', s: 3 },
      { d: 'M48 72 C46 80 54 80 52 72', f: '#D8402A' },
      { c: [28, 62, 5], f: '#F7B8B0' }, { c: [72, 62, 5], f: '#F7B8B0' },
    ]);
  }

  /** Gallina vista desde arriba (laberintos): blanca, cresta roja, pico hacia `d`. */
  function gallinaArriba(ctx, cx, cy, s, d) {
    const flip = d[0] < 0 ? -1 : 1;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(flip, 1);
    ctx.lineWidth = Math.max(1.2, s * 0.07);
    ctx.strokeStyle = TINTA;
    ctx.fillStyle = '#D8402A';
    ctx.beginPath(); ctx.arc(-s * 0.06, -s * 0.44, s * 0.13, 0, TAU); ctx.arc(s * 0.12, -s * 0.42, s * 0.12, 0, TAU); ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath(); ctx.arc(0, 0, s * 0.42, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#F2A23A';
    ctx.beginPath(); ctx.moveTo(s * 0.36, -s * 0.08); ctx.lineTo(s * 0.58, s * 0.02); ctx.lineTo(s * 0.36, s * 0.12); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = TINTA;
    ctx.beginPath(); ctx.arc(s * 0.16, -s * 0.12, s * 0.07, 0, TAU); ctx.fill();
    ctx.restore();
  }
  /** Cara de zorro (laberintos). color = relleno; susto = azul y sin hocico; ojos mirando a `d`. */
  function zorroCara(ctx, cx, cy, s, color, d, { susto = false, sinCara = false, nariz = true } = {}) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.lineWidth = Math.max(1.2, s * 0.06);
    ctx.strokeStyle = TINTA;
    if (!sinCara) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(-s * 0.42, -s * 0.15); ctx.lineTo(-s * 0.32, -s * 0.5); ctx.lineTo(-s * 0.1, -s * 0.28); ctx.lineTo(s * 0.1, -s * 0.28);
      ctx.lineTo(s * 0.32, -s * 0.5); ctx.lineTo(s * 0.42, -s * 0.15); ctx.quadraticCurveTo(s * 0.42, s * 0.25, 0, s * 0.45);
      ctx.quadraticCurveTo(-s * 0.42, s * 0.25, -s * 0.42, -s * 0.15); ctx.closePath(); ctx.fill(); ctx.stroke();
      if (!susto) {
        ctx.fillStyle = '#FFF3E0';
        ctx.beginPath(); ctx.moveTo(-s * 0.22, s * 0.12); ctx.quadraticCurveTo(0, s * 0.02, s * 0.22, s * 0.12);
        ctx.quadraticCurveTo(s * 0.1, s * 0.38, 0, s * 0.43); ctx.quadraticCurveTo(-s * 0.1, s * 0.38, -s * 0.22, s * 0.12); ctx.fill();
      }
    }
    const lx = (d?.[0] || 0) * s * 0.05, ly = (d?.[1] || 0) * s * 0.05;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath(); ctx.arc(-s * 0.15, -s * 0.06, s * 0.1, 0, TAU); ctx.arc(s * 0.15, -s * 0.06, s * 0.1, 0, TAU); ctx.fill();
    ctx.fillStyle = TINTA;
    ctx.beginPath(); ctx.arc(-s * 0.15 + lx, -s * 0.06 + ly, s * 0.05, 0, TAU); ctx.arc(s * 0.15 + lx, -s * 0.06 + ly, s * 0.05, 0, TAU); ctx.fill();
    if (!sinCara && nariz) { ctx.beginPath(); ctx.arc(0, s * 0.3, s * 0.05, 0, TAU); ctx.fill(); }
    ctx.restore();
  }
  function huevoOro(ctx, cx, cy, s) {
    ctx.fillStyle = '#F7C431';
    ctx.strokeStyle = '#8A5A00';
    ctx.lineWidth = Math.max(1, s * 0.06);
    ctx.beginPath(); ctx.ellipse(cx, cy, s * 0.3, s * 0.38, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.7)';
    ctx.beginPath(); ctx.ellipse(cx - s * 0.1, cy - s * 0.12, s * 0.06, s * 0.1, -0.4, 0, TAU); ctx.fill();
  }

  // ---------------------------------------------------------------- 🦊 Guarda el gallinero
  function gallinero(canvas, op) {
    figuras();
    let hoyos = [], siguiente = 0, letreros = [], s = 0;
    const nivel = (g) => 1 + Math.floor(g.puntos / 8);
    function perder(g, h, txt) {
      g.vidas--;
      letreros.push({ h, s: txt, malo: true, vida: 0.7 });
      vibrar(80);
      if (g.vidas <= 0) g.acabar(0.5);
    }
    /** Rejilla de 3 × 3 madrigueras entre el marcador y la valla de abajo. */
    function colocar(g) {
      const arriba = HUD + 8, abajo = g.H - 40, alto = abajo - arriba;
      s = Math.max(40, Math.min((g.W - 36 - 28) / 3, (alto - 20) / 3 / 1.05));
      const gw = 3 * s + 28, gh = 3 * s * 1.05 + 20, x0 = (g.W - gw) / 2, y0 = arriba + (alto - gh) / 2;
      hoyos.forEach((h, i) => { h.x = x0 + (i % 3) * (s + 14); h.y = y0 + (i / 3 | 0) * (s * 1.05 + 10); });
    }
    function aparecer(g, otro) {
      const libres = hoyos.filter((h) => !h.tipo && h.up < 0.05);
      if (!libres.length) return;
      const h = libres[Math.random() * libres.length | 0], n = nivel(g);
      h.tipo = h.ver = Math.random() < Math.min(0.32, 0.12 + n * 0.03) ? 'gallina' : 'zorro';
      h.quedan = Math.max(0.52, 1.15 - n * 0.09);
      h.golpe = 0;
      if (!otro && n >= 3 && Math.random() < 0.3) aparecer(g, true);
    }
    return partida(canvas, op, {
      icono: '🦊', vidas: 3, titulo: '🦊 Guarda el gallinero',
      lineas: ['Toca los zorros antes de que se escapen (+1).', 'No toques las gallinas.', 'Si se escapa un zorro o tocas una gallina,', 'pierdes una vida.'],
      iniciar(g) { hoyos = Array.from({ length: 9 }, () => ({ tipo: null, ver: null, up: 0, quedan: 0, golpe: 0 })); siguiente = 0.5; letreros = []; colocar(g); },
      medir(g) { colocar(g); },
      paso(g, dt) {
        for (const h of hoyos) {
          if (h.tipo && g.vidas > 0) {
            h.quedan -= dt;
            if (h.quedan <= 0) { if (h.tipo === 'zorro') perder(g, h, '¡Se escapó!'); h.tipo = null; }
          }
          if (h.golpe > 0) h.golpe -= dt;
          const obj = h.tipo ? 1 : 0;
          // Sube hasta 1 y se queda (si no, al llegar arriba bajaba y subía cada fotograma: temblaba)
          if (obj) h.up = Math.min(1, h.up + dt / 0.12);
          else h.up = Math.max(0, h.up - dt / (h.golpe > 0 ? 0.2 : 0.12));
        }
        if (g.vidas > 0 && (siguiente -= dt) <= 0) {
          aparecer(g);
          siguiente = Math.max(0.33, 0.9 - nivel(g) * 0.075) + Math.random() * 0.25;
        }
        letreros.forEach((l) => { l.vida -= dt; });
        letreros = letreros.filter((l) => l.vida > 0);
      },
      tocar(g, x, y) {
        const h = hoyos.find((o) => o.tipo && o.up > 0.3 && x >= o.x && x <= o.x + s && y >= o.y - s * 0.1 && y <= o.y + s * 1.05);
        if (!h) return;
        if (h.tipo === 'zorro') {
          g.sumar(1);
          letreros.push({ h, s: '+1', vida: 0.6 });
          h.golpe = 0.2;
          h.tipo = null;
        } else { perder(g, h, '¡La gallina no!'); h.tipo = null; }
      },
      dibujar(g) {
        const { ctx, W, H } = g;
        const fondo = ctx.createRadialGradient(W / 2, H * 0.3, 10, W / 2, H * 0.5, Math.max(W, H));
        fondo.addColorStop(0, '#93C47A'); fondo.addColorStop(1, '#6EA553');
        ctx.fillStyle = fondo; ctx.fillRect(0, 0, W, H);
        // Valla de abajo
        ctx.fillStyle = '#7DB561'; ctx.fillRect(0, H - 34, W, 34);
        ctx.fillStyle = '#A8743D'; for (let x = 0; x < W; x += 30) ctx.fillRect(x, H - 34, 14, 34);
        ctx.fillStyle = '#8A5A2B'; ctx.fillRect(0, H - 26, W, 7);
        for (const h of hoyos) {
          const cx = h.x + s / 2, by = h.y + s * 0.9, rx = s * 0.46, ry = s * 0.15;
          ctx.fillStyle = '#4A3320';
          ctx.beginPath(); ctx.ellipse(cx, by, rx, ry, 0, 0, TAU); ctx.fill();
          ctx.fillStyle = '#2E1F12';
          ctx.beginPath(); ctx.ellipse(cx, by - ry * 0.25, rx * 0.9, ry * 0.6, 0, Math.PI, TAU); ctx.fill();
          if (h.up > 0.01 && h.ver) {
            const c = s * 0.78;
            ctx.save();
            ctx.beginPath(); ctx.rect(h.x - s * 0.2, h.y - s * 0.4, s * 1.4, by - (h.y - s * 0.4)); ctx.clip();
            const top = by - c * 0.92 + (1 - h.up) * c * 1.05;
            ctx.translate(cx, top + c / 2);
            if (h.golpe > 0) ctx.rotate(-0.25);
            pintarFigura(ctx, h.ver === 'zorro' ? ZORRO : GALLINA, -c / 2, -c / 2, c);
            ctx.restore();
          }
          ctx.strokeStyle = '#6B4A2A';
          ctx.lineWidth = Math.max(2, s * 0.06);
          ctx.beginPath(); ctx.ellipse(cx, by, rx, ry, 0, 0, Math.PI); ctx.stroke();
        }
        for (const l of letreros) {
          ctx.globalAlpha = Math.min(1, l.vida * 2);
          textoBorde(ctx, l.s, l.h.x + s / 2, l.h.y + s * 0.1 - (0.7 - l.vida) * 40, Math.min(22, s * 0.25), l.malo ? '#FFD0C4' : '#FFFFFF');
          ctx.globalAlpha = 1;
        }
      },
      huevos: (g) => g.puntos,
    });
  }

  // ---------------------------------------------------------------- 🌽 Picotea (laberinto)
  const MAPA = [
    '###################',
    '#........#........#',
    '#o##.###.#.###.##o#',
    '#.................#',
    '#.##.#.#####.#.##.#',
    '#....#...#...#....#',
    '####.###.#.###.####',
    'XXX#.#.......#.#XXX',
    '####.#.##-##.#.####',
    '    ...#FFF#...    ',
    '####.#.#####.#.####',
    'XXX#.#.......#.#XXX',
    '####.#.#####.#.####',
    '#........#........#',
    '#.##.###.#.###.##.#',
    '#o.#.....P.....#.o#',
    '##.#.#.#####.#.#.##',
    '#....#...#...#....#',
    '#.######.#.######.#',
    '#.................#',
    '###################'];
  function picotea(canvas, op) {
    const MW = 19, MH = MAPA.length, DIRS = [[0, -1], [-1, 0], [0, 1], [1, 0]];
    let rejilla, quedan, comidos = 0, granos = 0, nivel = 1, est = 'get', pausa = 0, susto = 0, cadena = 0, premio = null, t = 0, modoT = 0, dispersa = true;
    let gallina, zorros, tile = 20, ox = 0, oy = 0;
    const muro = (x, y) => { if (y < 0 || y >= MH) return true; x = (x + MW) % MW; const c = MAPA[y][x]; return c === '#' || c === 'X'; };
    const pasaGallina = (x, y) => !muro(x, y) && MAPA[y][(x + MW) % MW] !== '-';
    function cargarGranos() { rejilla = MAPA.map((r) => [...r].map((c) => (c === '.' ? 1 : c === 'o' ? 2 : 0))); quedan = rejilla.flat().filter(Boolean).length; comidos = 0; premio = null; }
    function buscar(ch) { for (let y = 0; y < MH; y++) { const x = MAPA[y].indexOf(ch); if (x >= 0) return [x, y]; } return [9, 15]; }
    function colocar() {
      const [px, py] = buscar('P');
      gallina = { x: px, y: py, d: [0, 0], q: [-1, 0], p: 0, sp: 6.2 };
      zorros = [[9, 7], [8, 9], [9, 9], [10, 9]].map(([x, y], i) => ({ i, x, y, d: [0, 0], p: 0, fuera: i === 0, sale: i * 4, muerto: 0, col: ['#D9581F', '#E8792F', '#C9471B', '#F08A3A'][i] }));
      susto = 0; dispersa = true; modoT = 0; t = 0;
    }
    const pos = (e) => [e.x + e.d[0] * e.p, e.y + e.d[1] * e.p];
    const llegar = (e) => { e.x = (e.x + e.d[0] + MW) % MW; e.y += e.d[1]; e.p -= 1; };
    function comer(g, x, y) {
      const v = rejilla[y][x];
      if (!v) return;
      rejilla[y][x] = 0; quedan--; comidos++; granos++;
      if (v === 1) g.sumar(10);
      else {
        g.sumar(50);
        susto = Math.max(2.5, 7 - nivel * 0.6);
        cadena = 0;
        zorros.forEach((f) => { if (f.fuera && !f.muerto && f.p > 0) { f.x = (f.x + f.d[0] + MW) % MW; f.y += f.d[1]; f.d = [-f.d[0], -f.d[1]]; f.p = 1 - f.p; } });
      }
      if (comidos === 70 || comidos === 140) premio = { x: 9, y: 11, t: 9 };
      if (!quedan) { est = 'limpio'; pausa = 2; g.decir(`¡Nivel ${nivel + 1}!`, 2); }
    }
    function moverGallina(g, dt) {
      const h = gallina, q = h.q;
      if (h.d[0] === -q[0] && h.d[1] === -q[1] && (q[0] || q[1]) && h.p > 0) { h.x = (h.x + h.d[0] + MW) % MW; h.y += h.d[1]; h.d = [q[0], q[1]]; h.p = 1 - h.p; }
      if (!h.d[0] && !h.d[1]) { if (pasaGallina(h.x + q[0], h.y + q[1])) h.d = [q[0], q[1]]; else return; }
      // Giro tardío: si el giro llega justo después de pasar el hueco, vuelve a él y gira
      if ((q[0] || q[1]) && q[0] * h.d[0] + q[1] * h.d[1] === 0 && h.p < 0.45 && pasaGallina(h.x + q[0], h.y + q[1])) { h.d = [q[0], q[1]]; h.p = 0; }
      h.p += h.sp * dt;
      while (h.p >= 1) {
        llegar(h);
        comer(g, h.x, h.y);
        if (pasaGallina(h.x + q[0], h.y + q[1])) h.d = [q[0], q[1]];
        else if (!pasaGallina(h.x + h.d[0], h.y + h.d[1])) { h.d = [0, 0]; h.p = 0; break; }
      }
    }
    function objetivo(f) {
      if (f.muerto || !f.fuera) return [9, 7];
      if (dispersa) return [[MW - 2, 0], [1, 0], [MW - 2, MH - 1], [1, MH - 1]][f.i];
      const h = gallina;
      if (f.i === 0) return [h.x, h.y];
      if (f.i === 1) return [h.x + h.q[0] * 4, h.y + h.q[1] * 4];
      if (f.i === 2) { const r = zorros[0]; return [h.x * 2 - r.x, h.y * 2 - r.y]; }
      return Math.hypot(f.x - h.x, f.y - h.y) > 7 ? [h.x, h.y] : [1, MH - 1];
    }
    function elegir(f) {
      const ops = DIRS.filter(([dx, dy]) => !muro(f.x + dx, f.y + dy) && !(dx === -f.d[0] && dy === -f.d[1] && (f.d[0] || f.d[1])));
      if (!ops.length) return [-f.d[0], -f.d[1]];
      // Solo cruzan la puerta de la madriguera al salir o al volver
      const ok = ops.filter(([dx, dy]) => MAPA[f.y + dy]?.[(f.x + dx + MW) % MW] !== '-' || !f.fuera || f.muerto);
      const o = ok.length ? ok : ops;
      if (susto > 0 && f.fuera && !f.muerto) return o[Math.random() * o.length | 0];
      const [tx, ty] = objetivo(f);
      let mejor = 1e9, b = o[0];
      for (const d of o) { const dd = Math.hypot(f.x + d[0] - tx, f.y + d[1] - ty); if (dd < mejor) { mejor = dd; b = d; } }
      return b;
    }
    function moverZorro(f, dt) {
      if (!f.fuera) { if (t >= f.sale) { f.fuera = true; f.x = 9; f.y = 7; f.d = [0, 0]; f.p = 0; } else return; }
      let sp = f.muerto ? 11 : susto > 0 ? 3.4 : Math.min(6.4, 4.9 + nivel * 0.3);
      if (f.y === 9 && (f.x < 4 || f.x > 14)) sp *= 0.55;
      if (!f.d[0] && !f.d[1]) f.d = elegir(f);
      f.p += sp * dt;
      while (f.p >= 1) { llegar(f); if (f.muerto && f.x === 9 && f.y === 7) f.muerto = 0; f.d = elegir(f); }
    }
    function choques(g) {
      const [hx, hy] = pos(gallina);
      for (const f of zorros) {
        if (!f.fuera || f.muerto) continue;
        const [fx, fy] = pos(f);
        if (Math.abs(fx - hx) + Math.abs(fy - hy) < 0.7) {
          if (susto > 0) { cadena++; const p = 200 * 2 ** (cadena - 1); g.sumar(p); f.muerto = 1; g.decir(`+${p}`, 0.8); }
          else { g.vidas--; est = 'pillada'; pausa = 1.6; g.decir(g.vidas > 0 ? '¡Te pilló!' : '', 1.6); vibrar(150); return; }
        }
      }
      if (premio && Math.abs(premio.x - hx) + Math.abs(premio.y - hy) < 0.7) { g.sumar(100 * nivel); g.decir(`+${100 * nivel}`, 0.8); premio = null; }
    }
    return partida(canvas, op, {
      icono: '🌽', vidas: 3, titulo: '🌽 Picotea', mando: 'joy', deslizar: true,
      lineas: ['Mueve la gallina con el joystick, deslizando', 'el dedo o con las flechas. Cómete el maíz', 'sin que te pillen los zorros. Con un saco', 'de pienso se asustan y puedes perseguirlos.'],
      iniciar(g) { cargarGranos(); colocar(); est = 'get'; pausa = 1.2; g.decir('¡Listos!', 1.2); },
      medir(g) {
        tile = Math.max(8, Math.floor(Math.min(g.W / MW, (g.H - HUD - 6) / MH)));
        ox = (g.W - tile * MW) / 2; oy = HUD + (g.H - HUD - tile * MH) / 2;
      },
      dir(g, d) { if (d) gallina.q = d; },
      actual: () => (gallina.d[0] || gallina.d[1] ? gallina.d : null),
      paso(g, dt) {
        t += dt;
        if (est === 'play') {
          modoT += dt;
          if (susto > 0) susto -= dt;
          else if (modoT > (dispersa ? 6 : 18)) { dispersa = !dispersa; modoT = 0; }
          if (premio && (premio.t -= dt) < 0) premio = null;
          moverGallina(g, dt);
          if (est !== 'play') return;
          choques(g);
          if (est !== 'play') return;
          zorros.forEach((f) => moverZorro(f, dt));
          choques(g);
        } else if (est === 'get') {
          if ((pausa -= dt) <= 0) est = 'play';
        } else if (est === 'pillada' || est === 'limpio') {
          if ((pausa -= dt) <= 0) {
            if (est === 'pillada' && g.vidas <= 0) { est = 'fin'; g.acabar(0); return; }
            if (est === 'limpio') { nivel++; cargarGranos(); }
            colocar(); est = 'get'; pausa = 1.2; g.decir('¡Listos!', 1.2);
          }
        }
      },
      dibujar(g) {
        const { ctx, W, H } = g, s = tile;
        ctx.fillStyle = '#5E8F45'; ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#6EA553'; ctx.fillRect(ox, oy, s * MW, s * MH);
        for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
          const c = MAPA[y][x], px = ox + x * s, py = oy + y * s;
          if (c === '#') {
            ctx.fillStyle = '#A8743D'; rr(ctx, px + 1, py + 1, s - 2, s - 2, s * 0.22); ctx.fill();
            ctx.fillStyle = '#8A5A2B';
            if (muro(x + 1, y) || muro(x - 1, y)) ctx.fillRect(px, py + s * 0.42, s, s * 0.16);
            if (muro(x, y + 1) || muro(x, y - 1)) ctx.fillRect(px + s * 0.42, py, s * 0.16, s);
          } else if (c === 'X') { ctx.fillStyle = '#5E8F45'; ctx.fillRect(px, py, s, s); }
          else if (c === '-') { ctx.fillStyle = '#F2C661'; ctx.fillRect(px, py + s * 0.4, s, s * 0.2); }
          const v = rejilla[y][x];
          if (v === 1) { ctx.fillStyle = '#FFD43B'; ctx.beginPath(); ctx.ellipse(px + s / 2, py + s / 2, s * 0.13, s * 0.17, 0, 0, TAU); ctx.fill(); }
          if (v === 2) {
            const k = s * (0.6 + Math.sin(t * 6) * 0.05);
            ctx.fillStyle = '#E3C089'; rr(ctx, px + s / 2 - k / 2, py + s / 2 - k / 2, k, k * 1.1, k * 0.25); ctx.fill();
            ctx.strokeStyle = '#7A4B20'; ctx.lineWidth = Math.max(1, s * 0.06); ctx.stroke();
            ctx.fillStyle = '#7A4B20'; ctx.fillRect(px + s / 2 - k * 0.3, py + s / 2 - k * 0.55, k * 0.6, k * 0.14);
          }
        }
        if (premio) huevoOro(ctx, ox + (premio.x + 0.5) * s, oy + (premio.y + 0.5) * s, s);
        for (const f of zorros) {
          const [x, y] = pos(f), asust = susto > 0 && f.fuera, parpadeo = asust && susto < 1.6 && Math.sin(t * 16) > 0;
          zorroCara(ctx, ox + (x + 0.5) * s, oy + (y + 0.5) * s, s, asust ? (parpadeo ? '#FFFFFF' : '#8FB8DE') : f.col, f.d, { susto: asust, sinCara: !!f.muerto });
        }
        const [hx, hy] = pos(gallina), d = gallina.d[0] || gallina.d[1] ? gallina.d : gallina.q;
        const bote = est === 'play' && (gallina.d[0] || gallina.d[1]) ? Math.sin(t * 20) * s * 0.03 : 0;
        gallinaArriba(ctx, ox + (hx + 0.5) * s, oy + (hy + 0.5) * s + bote, s, d);
      },
      huevos: () => granos,
    });
  }

  // ---------------------------------------------------------------- 🐤 Pollitos en fila (serpiente)
  function pollitos(canvas, op) {
    const COLS = 15;
    let ROWS = 21, tile = 24, ox = 0, oy = 0;
    let cuerpo, dir, cola, maiz, oro, acc = 0, paso = 0.16, t = 0, est = 'play', gracia = false;
    const dentro = (x, y) => x > 0 && y > 0 && x < COLS - 1 && y < ROWS - 1;
    const enCuerpo = (x, y) => cuerpo.some((b) => b.x === x && b.y === y);
    function libre() {
      let x, y, n = 0;
      do { x = 1 + Math.random() * (COLS - 2) | 0; y = 1 + Math.random() * (ROWS - 2) | 0; }
      while ((enCuerpo(x, y) || (maiz && maiz.x === x && maiz.y === y) || (oro && oro.x === x && oro.y === y)) && ++n < 500);
      return { x, y };
    }
    function girar(d) {
      const ult = cola.length ? cola[cola.length - 1] : dir;
      if ((d[0] === -ult[0] && d[1] === -ult[1]) || (d[0] === ult[0] && d[1] === ult[1])) return;
      if (cola.length < 2) cola.push(d);
    }
    function tick(g) {
      if (cola.length) dir = cola.shift();
      const h = cuerpo[0], nx = h.x + dir[0], ny = h.y + dir[1];
      const crece = maiz && nx === maiz.x && ny === maiz.y;
      const ultimo = cuerpo[cuerpo.length - 1];
      if (!dentro(nx, ny) || (enCuerpo(nx, ny) && !(nx === ultimo.x && ny === ultimo.y && !crece))) {
        // Un paso de gracia: se para y da tiempo a girar
        if (!gracia) { gracia = true; cuerpo.forEach((b) => { b.px = b.x; b.py = b.y; }); return; }
        est = 'choque'; vibrar(150); g.decir('¡Pum, valla!', 1); g.acabar(0.9); return;
      }
      gracia = false;
      cuerpo.forEach((b) => { b.px = b.x; b.py = b.y; });
      for (let i = cuerpo.length - 1; i > 0; i--) { cuerpo[i].x = cuerpo[i - 1].x; cuerpo[i].y = cuerpo[i - 1].y; }
      h.x = nx; h.y = ny;
      if (crece) {
        cuerpo.push({ x: ultimo.px, y: ultimo.py, px: ultimo.px, py: ultimo.py });
        g.sumar(1);
        maiz = libre();
        paso = Math.max(0.075, paso * 0.975);
        if (!oro && Math.random() < 0.18) oro = { ...libre(), t: 6 };
      }
      if (oro && nx === oro.x && ny === oro.y) { g.sumar(5); g.decir('+5', 0.7); oro = null; }
    }
    const lerp = (b) => { const k = est === 'play' ? Math.min(1, acc / paso) : 1; return [b.px + (b.x - b.px) * k, b.py + (b.y - b.py) * k]; };
    return partida(canvas, op, {
      icono: '🐤', titulo: '🐤 Pollitos en fila', mando: 'joy', deslizar: true,
      lineas: ['Guía a la gallina con el joystick, deslizando', 'el dedo o con las flechas. Cada grano de maíz', 'suma un pollito a la fila (+1). No choques con', 'la valla ni con tus pollitos. Huevo de oro: +5.'],
      iniciar() {
        const cx = COLS / 2 | 0, cy = ROWS / 2 | 0;
        cuerpo = [{ x: cx, y: cy }, { x: cx, y: cy + 1 }, { x: cx, y: cy + 2 }];
        cuerpo.forEach((b) => { b.px = b.x; b.py = b.y; });
        dir = [0, -1]; cola = []; maiz = null; oro = null; maiz = libre(); acc = 0; paso = 0.16; est = 'play'; gracia = false;
      },
      medir(g) {
        const alto = g.H - HUD - 4;
        tile = Math.max(10, Math.floor(Math.min(g.W / COLS, alto / 12)));
        if (!cuerpo) ROWS = Math.max(12, Math.floor(alto / tile));
        ox = (g.W - tile * COLS) / 2; oy = HUD + (alto - tile * ROWS) / 2;
      },
      dir(g, d) { if (d && est === 'play') girar(d); },
      actual: () => (cola.length ? cola[cola.length - 1] : dir),
      paso(g, dt) {
        t += dt;
        if (oro && (oro.t -= dt) < 0) oro = null;
        if (est !== 'play') return;
        acc += dt;
        while (acc >= paso && est === 'play') { acc -= paso; tick(g); }
      },
      dibujar(g) {
        const { ctx, W, H } = g, s = tile;
        ctx.fillStyle = '#5E8F45'; ctx.fillRect(0, 0, W, H);
        for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
          const px = ox + x * s, py = oy + y * s;
          if (!dentro(x, y)) {
            ctx.fillStyle = '#5E8F45'; ctx.fillRect(px, py, s, s);
            ctx.fillStyle = '#A8743D'; rr(ctx, px + s * 0.32, py + s * 0.08, s * 0.36, s * 0.84, s * 0.1); ctx.fill();
            ctx.fillStyle = '#8A5A2B';
            if (y === 0 || y === ROWS - 1) { ctx.fillRect(px, py + s * 0.3, s, s * 0.14); ctx.fillRect(px, py + s * 0.6, s, s * 0.14); }
            else { ctx.fillRect(px + s * 0.3, py, s * 0.14, s); ctx.fillRect(px + s * 0.56, py, s * 0.14, s); }
          } else { ctx.fillStyle = (x + y) % 2 ? '#7DB561' : '#76AE5B'; ctx.fillRect(px, py, s, s); }
        }
        if (maiz) {
          const cx = ox + (maiz.x + 0.5) * s, cy = oy + (maiz.y + 0.5) * s, k = 1 + Math.sin(t * 6) * 0.08;
          ctx.fillStyle = '#6EA553'; ctx.beginPath(); ctx.ellipse(cx - s * 0.14, cy + s * 0.06, s * 0.1, s * 0.3, -0.5, 0, TAU); ctx.fill();
          ctx.fillStyle = '#FFD43B'; ctx.strokeStyle = '#B8902E'; ctx.lineWidth = Math.max(1, s * 0.05);
          ctx.beginPath(); ctx.ellipse(cx + s * 0.03, cy, s * 0.17 * k, s * 0.32 * k, 0.25, 0, TAU); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#E8B820';
          for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.arc(cx + s * 0.03 + i * s * 0.025, cy + i * s * 0.12, s * 0.04, 0, TAU); ctx.fill(); }
        }
        if (oro && (oro.t > 1.5 || Math.sin(t * 20) > 0)) huevoOro(ctx, ox + (oro.x + 0.5) * s, oy + (oro.y + 0.5) * s, s * 0.95);
        for (let i = cuerpo.length - 1; i > 0; i--) {
          const [x, y] = lerp(cuerpo[i]), cx = ox + (x + 0.5) * s, cy = oy + (y + 0.5) * s + Math.sin(t * 14 + i) * s * 0.03;
          ctx.lineWidth = Math.max(1, s * 0.06); ctx.strokeStyle = TINTA;
          ctx.fillStyle = '#FFD43B'; ctx.beginPath(); ctx.arc(cx, cy, s * 0.34, 0, TAU); ctx.fill(); ctx.stroke();
          ctx.fillStyle = TINTA; ctx.beginPath(); ctx.arc(cx + s * 0.1, cy - s * 0.06, s * 0.05, 0, TAU); ctx.arc(cx - s * 0.1, cy - s * 0.06, s * 0.05, 0, TAU); ctx.fill();
          ctx.fillStyle = '#F2902A'; ctx.beginPath(); ctx.moveTo(cx - s * 0.07, cy + s * 0.04); ctx.lineTo(cx + s * 0.07, cy + s * 0.04); ctx.lineTo(cx, cy + s * 0.15); ctx.closePath(); ctx.fill();
        }
        const [hx, hy] = lerp(cuerpo[0]);
        ctx.save();
        ctx.translate(ox + (hx + 0.5) * s, oy + (hy + 0.5) * s);
        ctx.rotate(Math.atan2(dir[1], dir[0]) + (est === 'choque' ? Math.sin(t * 30) * 0.3 : 0));
        ctx.lineWidth = Math.max(1.2, s * 0.07); ctx.strokeStyle = TINTA;
        ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(0, 0, s * 0.46, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#D8402A'; ctx.beginPath(); ctx.arc(s * 0.02, 0, s * 0.1, 0, TAU); ctx.arc(-s * 0.14, 0, s * 0.1, 0, TAU); ctx.fill();
        ctx.fillStyle = '#F2A23A'; ctx.beginPath(); ctx.moveTo(s * 0.4, -s * 0.12); ctx.lineTo(s * 0.64, 0); ctx.lineTo(s * 0.4, s * 0.12); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = TINTA; ctx.beginPath(); ctx.arc(s * 0.2, -s * 0.2, s * 0.07, 0, TAU); ctx.arc(s * 0.2, s * 0.2, s * 0.07, 0, TAU); ctx.fill();
        ctx.restore();
        const n = cuerpo.length - 1;
        texto(ctx, `${n} ${n === 1 ? 'pollito' : 'pollitos'}`, W / 2, H - 12, 13, '#FFF8EA', 'center', 800);
      },
      huevos: () => cuerpo.length - 1,
    });
  }

  // ---------------------------------------------------------------- 💥 Huevo bomba
  function bomba(canvas, op) {
    const MW = 13, MH = 15, BARRA = 24;
    // celdas: 0 hierba, 1 poste (no se rompe), 2 paca de paja, 3 paca ardiendo
    let mapa, premios, huevos, llamas, zorros, gal, puerta, nivel = 1, est = 'play', pausa = 0, t = 0, quiere = null, congela = 0, espantados = 0;
    let tile = 24, ox = 0, oy = 0;
    const solido = (x, y) => x < 0 || y < 0 || x >= MW || y >= MH || mapa[y][x] !== 0;
    const huevoEn = (x, y) => huevos.find((b) => b.x === x && b.y === y);
    function libre(x, y, quien) {
      const fantasma = quien === gal && x > 0 && y > 0 && x < MW - 1 && y < MH - 1 && mapa[y][x] === 2 && (gal.fantasma > 0 || mapa[gal.y][gal.x] === 2);
      if (!fantasma && solido(x, y)) return false;
      const b = huevoEn(x, y);
      return !(b && !(quien && b.pasa === quien));
    }
    function construir() {
      mapa = []; premios = {}; huevos = []; llamas = [];
      for (let y = 0; y < MH; y++) {
        const r = [];
        for (let x = 0; x < MW; x++) {
          if (x === 0 || y === 0 || x === MW - 1 || y === MH - 1 || (x % 2 === 0 && y % 2 === 0)) r.push(1);
          else if (x + y <= 3) r.push(0);
          else r.push(Math.random() < 0.6 ? 2 : 0);
        }
        mapa.push(r);
      }
      const pacas = [];
      for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) if (mapa[y][x] === 2) pacas.push([x, y]);
      pacas.sort(() => Math.random() - 0.5);
      const p = pacas.find(([x, y]) => x + y > 10) || pacas[0];
      puerta = { x: p[0], y: p[1], abierta: false };
      const BOLSA = ['alcance', 'huevos', 'congelar', 'mando', 'rapida', 'fantasma', 'alcance', 'huevos'].sort(() => Math.random() - 0.5);
      let k = 0;
      for (const [x, y] of pacas) {
        if (x === puerta.x && y === puerta.y) continue;
        if (k >= 4 + Math.min(3, nivel)) break;
        premios[x + ',' + y] = { tipo: BOLSA[k % BOLSA.length], visto: false };
        k++;
      }
      const sitios = [];
      for (let y = 1; y < MH - 1; y++) for (let x = 1; x < MW - 1; x++) if (mapa[y][x] === 0 && x + y > 8) sitios.push([x, y]);
      sitios.sort(() => Math.random() - 0.5);
      zorros = sitios.slice(0, Math.min(8, 2 + nivel)).map(([x, y], i) => ({ x, y, d: [0, 0], p: 0, sp: 1.9 + Math.min(1.6, nivel * 0.18) + (i % 3) * 0.2, muerto: 0, listo: i % 2 === 1 }));
    }
    function nuevaGallina(g, guardar) {
      gal = { x: 1, y: 1, d: [0, 0], p: 0, sp: guardar ? gal.sp : 4, alcance: guardar ? gal.alcance : 2, max: guardar ? gal.max : 1, mando: guardar ? gal.mando : false, fantasma: 0, inv: 2, muerta: 0, cara: 1 };
      congela = 0;
      g.mando?.mostrar('boom', gal.mando);
    }
    const pos = (e) => [e.x + e.d[0] * e.p, e.y + e.d[1] * e.p];
    const celda = (e) => { const [x, y] = pos(e); return [Math.round(x), Math.round(y)]; };
    function moverGallina(g, dt) {
      const h = gal, w = quiere;
      if (w && h.p > 0 && w[0] === -h.d[0] && w[1] === -h.d[1]) { h.x += h.d[0]; h.y += h.d[1]; h.d = [w[0], w[1]]; h.p = 1 - h.p; }
      if (!h.d[0] && !h.d[1]) { if (w && libre(h.x + w[0], h.y + w[1], h)) h.d = [w[0], w[1]]; else return; }
      if (h.d[0]) h.cara = h.d[0];
      h.p += h.sp * dt;
      if (h.p >= 1) {
        h.x += h.d[0]; h.y += h.d[1]; h.p = 0;
        huevos.forEach((b) => { if (b.pasa === h && (b.x !== h.x || b.y !== h.y)) b.pasa = null; });
        recoger(g);
        const w2 = quiere;
        h.d = w2 && libre(h.x + w2[0], h.y + w2[1], h) ? [w2[0], w2[1]] : [0, 0];
      }
    }
    function recoger(g) {
      const k = gal.x + ',' + gal.y, it = premios[k];
      if (it && it.visto) {
        if (it.tipo === 'alcance') gal.alcance = Math.min(8, gal.alcance + 1);
        if (it.tipo === 'huevos') gal.max = Math.min(6, gal.max + 1);
        if (it.tipo === 'rapida') gal.sp = Math.min(6.5, gal.sp + 0.6);
        if (it.tipo === 'mando') { gal.mando = true; g.mando?.mostrar('boom', true); }
        if (it.tipo === 'congelar') congela = 5;
        if (it.tipo === 'fantasma') gal.fantasma = 5;
        delete premios[k];
        g.sumar(50);
        g.decir({ alcance: '¡Más alcance!', huevos: '¡Un huevo más!', rapida: '¡Más rápida!', mando: '¡Mando a distancia!', congelar: '¡Zorros congelados!', fantasma: '¡Modo fantasma!' }[it.tipo], 1.1);
      }
      if (puerta.abierta && gal.x === puerta.x && gal.y === puerta.y && zorros.every((f) => f.muerto)) {
        g.sumar(500); est = 'nivel'; pausa = 2; g.decir('¡Nivel superado!', 2);
      }
    }
    function poner() {
      if (est !== 'play' || gal.muerta) return;
      const [x, y] = celda(gal);
      if (huevoEn(x, y) || huevos.length >= gal.max || mapa[y][x] !== 0) return;
      huevos.push({ x, y, t: gal.mando ? Infinity : 2.2, alcance: gal.alcance, pasa: gal, mando: gal.mando, en: t });
    }
    function detonar() {
      if (est !== 'play' || !gal.mando) return;
      let d = 0;
      huevos.filter((b) => b.mando).sort((a, b) => a.en - b.en).forEach((b) => { b.t = Math.min(b.t, 0.01 + d); d += 0.06; });
    }
    function explotar(g, b) {
      huevos.splice(huevos.indexOf(b), 1);
      const cs = [[b.x, b.y]];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        for (let i = 1; i <= b.alcance; i++) {
          const x = b.x + dx * i, y = b.y + dy * i;
          if (x < 0 || y < 0 || x >= MW || y >= MH || mapa[y][x] === 1 || mapa[y][x] === 3) break;
          if (mapa[y][x] === 2) { mapa[y][x] = 3; g.sumar(10); llamas.push({ x, y, t: 0.5, paca: 1 }); break; }
          cs.push([x, y]);
          const o = huevoEn(x, y);
          if (o) o.t = Math.min(o.t, 0.08);
        }
      }
      for (const c of cs) llamas.push({ x: c[0], y: c[1], t: 0.5 });
      vibrar(40);
    }
    function elegir(f) {
      const ops = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => libre(f.x + dx, f.y + dy));
      if (!ops.length) return [0, 0];
      const recto = ops.find((d) => d[0] === f.d[0] && d[1] === f.d[1]);
      if (f.listo && !gal.muerta && Math.abs(gal.x - f.x) + Math.abs(gal.y - f.y) < 6 && Math.random() < 0.6) {
        ops.sort((a, b) => Math.hypot(f.x + a[0] - gal.x, f.y + a[1] - gal.y) - Math.hypot(f.x + b[0] - gal.x, f.y + b[1] - gal.y));
        return ops[0];
      }
      if (recto && Math.random() < 0.75) return recto;
      return ops[Math.random() * ops.length | 0];
    }
    function moverZorro(f, dt) {
      if (f.muerto || congela > 0) return;
      if (!f.d[0] && !f.d[1]) f.d = elegir(f);
      if (!f.d[0] && !f.d[1]) return;
      f.p += f.sp * dt;
      if (f.p >= 1) { f.x += f.d[0]; f.y += f.d[1]; f.p = 0; f.d = elegir(f); }
    }
    const enLlama = (x, y, paca) => llamas.some((l) => l.x === x && l.y === y && (paca || !l.paca));
    function golpes(g) {
      for (const f of zorros) {
        if (f.muerto) continue;
        const [x, y] = celda(f);
        if (enLlama(x, y)) {
          f.muerto = 1; espantados++; g.sumar(100 * nivel);
          if (zorros.every((z) => z.muerto)) g.decir(puerta.abierta ? '¡Corre a la puerta!' : 'Busca la puerta bajo la paja', 1.6);
        }
      }
      if (gal.muerta) return;
      const [hx, hy] = celda(gal), [px, py] = pos(gal);
      let toca = enLlama(hx, hy, true);
      if (!toca && gal.inv <= 0) toca = zorros.some((f) => { if (f.muerto) return false; const [fx, fy] = pos(f); return Math.abs(fx - px) + Math.abs(fy - py) < 0.7; });
      if (toca) { gal.muerta = 1; g.vidas--; est = 'muerta'; pausa = 1.8; g.decir(g.vidas > 0 ? '¡Ay!' : '', 1.8); vibrar(160); }
    }
    function dibujarPremio(ctx, px, py, k) {
      const s = tile, cx = px + s / 2, cy = py + s / 2;
      ctx.fillStyle = '#FFF8EA'; rr(ctx, px + s * 0.14, py + s * 0.14, s * 0.72, s * 0.72, s * 0.16); ctx.fill();
      ctx.strokeStyle = TINTA; ctx.lineWidth = Math.max(1, s * 0.05); ctx.stroke();
      if (k === 'alcance') { ctx.fillStyle = '#E8792F'; ctx.beginPath(); ctx.moveTo(cx, cy - s * 0.26); ctx.quadraticCurveTo(cx + s * 0.26, cy, cx + s * 0.12, cy + s * 0.22); ctx.lineTo(cx - s * 0.12, cy + s * 0.22); ctx.quadraticCurveTo(cx - s * 0.26, cy, cx, cy - s * 0.26); ctx.fill(); ctx.fillStyle = '#FFD43B'; ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.08, s * 0.07, s * 0.11, 0, 0, TAU); ctx.fill(); }
      if (k === 'huevos') { ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.ellipse(cx - s * 0.08, cy + s * 0.02, s * 0.12, s * 0.16, 0, 0, TAU); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.ellipse(cx + s * 0.1, cy + s * 0.04, s * 0.12, s * 0.16, 0, 0, TAU); ctx.fill(); ctx.stroke(); }
      if (k === 'mando') { ctx.fillStyle = TINTA; rr(ctx, cx - s * 0.16, cy - s * 0.06, s * 0.32, s * 0.28, s * 0.06); ctx.fill(); ctx.lineWidth = s * 0.06; ctx.beginPath(); ctx.moveTo(cx, cy - s * 0.06); ctx.lineTo(cx, cy - s * 0.24); ctx.stroke(); ctx.fillStyle = '#E8402A'; ctx.beginPath(); ctx.arc(cx, cy - s * 0.26, s * 0.06, 0, TAU); ctx.arc(cx, cy + s * 0.08, s * 0.07, 0, TAU); ctx.fill(); }
      if (k === 'congelar') { ctx.strokeStyle = '#3A86C8'; ctx.lineWidth = s * 0.07; ctx.lineCap = 'round'; ctx.beginPath(); for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3; ctx.moveTo(cx - Math.cos(a) * s * 0.24, cy - Math.sin(a) * s * 0.24); ctx.lineTo(cx + Math.cos(a) * s * 0.24, cy + Math.sin(a) * s * 0.24); } ctx.stroke(); ctx.lineCap = 'butt'; }
      if (k === 'fantasma') { ctx.fillStyle = '#B9A6E0'; ctx.beginPath(); ctx.moveTo(cx - s * 0.2, cy + s * 0.22); ctx.lineTo(cx - s * 0.2, cy - s * 0.04); ctx.arc(cx, cy - s * 0.04, s * 0.2, Math.PI, 0); ctx.lineTo(cx + s * 0.2, cy + s * 0.22); ctx.lineTo(cx + s * 0.1, cy + s * 0.14); ctx.lineTo(cx, cy + s * 0.22); ctx.lineTo(cx - s * 0.1, cy + s * 0.14); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = TINTA; ctx.beginPath(); ctx.arc(cx - s * 0.07, cy - s * 0.04, s * 0.035, 0, TAU); ctx.arc(cx + s * 0.07, cy - s * 0.04, s * 0.035, 0, TAU); ctx.fill(); }
      if (k === 'rapida') { ctx.strokeStyle = '#C8502A'; ctx.lineWidth = s * 0.08; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(cx - s * 0.18, cy - s * 0.16); ctx.lineTo(cx + s * 0.02, cy); ctx.lineTo(cx - s * 0.18, cy + s * 0.16); ctx.moveTo(cx + s * 0.02, cy - s * 0.16); ctx.lineTo(cx + s * 0.22, cy); ctx.lineTo(cx + s * 0.02, cy + s * 0.16); ctx.stroke(); ctx.lineCap = 'butt'; }
    }
    return partida(canvas, op, {
      icono: '💥', vidas: 3, titulo: '💥 Huevo bomba', mando: 'bomba',
      lineas: ['Pon huevos (🥚 o espacio) que explotan en cruz:', 'rompen la paja y espantan a los zorros.', 'Bajo la paja hay premios y la puerta del', 'gallinero: espanta a todos y entra por ella.', '¡Que no te pille tu propia explosión!'],
      iniciar(g) { nivel = 1; espantados = 0; gal = null; nuevaGallina(g, false); construir(); est = 'play'; },
      empezar(g) { g.decir('¡A por los zorros!', 1.2); },
      medir(g) {
        const arriba = HUD + BARRA, alto = g.H - arriba - 4;
        tile = Math.max(10, Math.floor(Math.min(g.W / MW, alto / MH)));
        ox = (g.W - tile * MW) / 2; oy = arriba + (alto - tile * MH) / 2;
      },
      dir(g, d) { quiere = d; },
      accion(g, a) { if (a === 'principal') poner(); else detonar(); },
      paso(g, dt) {
        t += dt;
        if (est === 'fin') return;
        for (const b of [...huevos]) { b.t -= dt; if (b.t <= 0) explotar(g, b); }
        for (const l of llamas) {
          l.t -= dt;
          if (l.t <= 0 && l.paca) { mapa[l.y][l.x] = 0; const it = premios[l.x + ',' + l.y]; if (it) it.visto = true; if (puerta.x === l.x && puerta.y === l.y) puerta.abierta = true; }
        }
        llamas = llamas.filter((l) => l.t > 0);
        zorros.forEach((f) => moverZorro(f, dt));
        if (est === 'play') {
          if (gal.inv > 0) gal.inv -= dt;
          if (gal.fantasma > 0) gal.fantasma -= dt;
          if (congela > 0) congela -= dt;
          moverGallina(g, dt);
          golpes(g);
        } else {
          if (est === 'muerta') golpes(g);
          if ((pausa -= dt) <= 0) {
            if (est === 'muerta') {
              if (g.vidas <= 0) { est = 'fin'; g.acabar(0); return; }
              huevos = [];
              nuevaGallina(g, true);
              gal.alcance = Math.max(2, gal.alcance - 1);
              gal.mando = false; g.mando?.mostrar('boom', false);
              zorros.forEach((f) => { if (!f.muerto && f.x + f.y < 6) { f.x = MW - 2; f.y = MH - 2; f.p = 0; f.d = [0, 0]; } });
              est = 'play';
            } else { nivel++; nuevaGallina(g, true); construir(); est = 'play'; g.decir(`Nivel ${nivel}`, 1.2); }
          }
        }
      },
      dibujar(g) {
        const { ctx, W, H } = g, s = tile;
        ctx.fillStyle = '#5E8F45'; ctx.fillRect(0, 0, W, H);
        // Barra: nivel, alcance, huevos, zorros y efectos activos
        const efectos = [gal.mando && 'Mando', gal.fantasma > 0 && `Fantasma ${Math.ceil(gal.fantasma)}`, congela > 0 && `Congelados ${Math.ceil(congela)}`].filter(Boolean);
        texto(ctx, [`Nivel ${nivel}`, `Alcance ${gal.alcance}`, `Huevos ${gal.max}`, `Zorros ${zorros.filter((f) => !f.muerto).length}`, ...efectos].join(' · '),
          (W - 56) / 2 + 4, HUD + BARRA / 2 - 2, Math.min(13, W * 0.03), '#FFF8EA', 'center', 800);   // a la izquierda del botón ✕
        for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
          const px = ox + x * s, py = oy + y * s, v = mapa[y][x];
          ctx.fillStyle = (x + y) % 2 ? '#7DB561' : '#76AE5B'; ctx.fillRect(px, py, s, s);
          if (puerta.abierta && puerta.x === x && puerta.y === y) {
            ctx.fillStyle = '#7A4B20'; rr(ctx, px + s * 0.12, py + s * 0.1, s * 0.76, s * 0.84, s * 0.12); ctx.fill();
            ctx.fillStyle = zorros.every((f) => f.muerto) ? '#F2C661' : '#4A3320'; rr(ctx, px + s * 0.22, py + s * 0.22, s * 0.56, s * 0.72, s * 0.08); ctx.fill();
            ctx.strokeStyle = '#7A4B20'; ctx.lineWidth = s * 0.06; ctx.beginPath(); ctx.moveTo(px + s * 0.5, py + s * 0.22); ctx.lineTo(px + s * 0.5, py + s * 0.94); ctx.stroke();
          }
          const it = premios[x + ',' + y];
          if (it && it.visto && v === 0) dibujarPremio(ctx, px, py, it.tipo);
          if (v === 1) {
            ctx.fillStyle = '#8A5A2B'; rr(ctx, px + 1, py + 1, s - 2, s - 2, s * 0.18); ctx.fill();
            ctx.fillStyle = '#A8743D'; rr(ctx, px + s * 0.12, py + s * 0.1, s * 0.76, s * 0.6, s * 0.12); ctx.fill();
            ctx.fillStyle = '#7A4B20'; ctx.fillRect(px + s * 0.3, py + s * 0.18, s * 0.06, s * 0.44); ctx.fillRect(px + s * 0.62, py + s * 0.18, s * 0.06, s * 0.44);
          } else if (v === 3) {
            ctx.fillStyle = '#E6C15A'; ctx.globalAlpha = 0.6; rr(ctx, px + s * 0.1, py + s * 0.14, s * 0.8, s * 0.74, s * 0.14); ctx.fill(); ctx.globalAlpha = 1;
          } else if (v === 2) {
            ctx.fillStyle = '#E6C15A'; rr(ctx, px + s * 0.06, py + s * 0.1, s * 0.88, s * 0.82, s * 0.14); ctx.fill();
            ctx.strokeStyle = '#B8902E'; ctx.lineWidth = Math.max(1, s * 0.05);
            for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(px + s * 0.12, py + s * (0.12 + i * 0.2)); ctx.lineTo(px + s * 0.88, py + s * (0.12 + i * 0.2)); ctx.stroke(); }
            ctx.strokeStyle = '#A33A1A'; ctx.lineWidth = Math.max(1.2, s * 0.07);
            ctx.beginPath(); ctx.moveTo(px + s * 0.32, py + s * 0.1); ctx.lineTo(px + s * 0.32, py + s * 0.92); ctx.moveTo(px + s * 0.68, py + s * 0.1); ctx.lineTo(px + s * 0.68, py + s * 0.92); ctx.stroke();
          }
        }
        for (const b of huevos) {
          const cx = ox + (b.x + 0.5) * s, cy = oy + (b.y + 0.5) * s, k = 1 + Math.sin(t * (b.t < 0.8 ? 24 : 9)) * (b.mando ? 0.03 : 0.07);
          ctx.save(); ctx.translate(cx, cy); ctx.scale(k, k);
          ctx.fillStyle = '#FFF7E6'; ctx.strokeStyle = TINTA; ctx.lineWidth = Math.max(1.2, s * 0.06);
          ctx.beginPath(); ctx.ellipse(0, s * 0.04, s * 0.3, s * 0.37, 0, 0, TAU); ctx.fill(); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(-s * 0.18, -s * 0.02); ctx.lineTo(-s * 0.06, s * 0.08); ctx.lineTo(s * 0.04, -s * 0.04); ctx.lineTo(s * 0.16, s * 0.06); ctx.stroke();
          if (b.mando) { ctx.lineWidth = Math.max(1, s * 0.05); ctx.beginPath(); ctx.moveTo(0, -s * 0.32); ctx.lineTo(0, -s * 0.5); ctx.stroke(); ctx.fillStyle = Math.sin(t * 8) > 0 ? '#E8402A' : '#7A1E10'; ctx.beginPath(); ctx.arc(0, -s * 0.5, s * 0.07, 0, TAU); ctx.fill(); }
          else { ctx.fillStyle = b.t < 0.8 ? '#E8402A' : '#F2A23A'; ctx.beginPath(); ctx.arc(0, -s * 0.38, s * 0.07, 0, TAU); ctx.fill(); }
          ctx.restore();
        }
        for (const l of llamas) {
          const px = ox + l.x * s, py = oy + l.y * s;
          ctx.globalAlpha = Math.min(1, l.t * 3);
          ctx.fillStyle = '#F2902A'; rr(ctx, px + s * 0.04, py + s * 0.04, s * 0.92, s * 0.92, s * 0.3); ctx.fill();
          ctx.fillStyle = '#FFD43B'; rr(ctx, px + s * 0.22, py + s * 0.22, s * 0.56, s * 0.56, s * 0.2); ctx.fill();
          ctx.globalAlpha = 1;
        }
        for (const f of zorros) {
          if (f.muerto) continue;
          const [x, y] = pos(f), helado = congela > 0 && !(congela < 1.5 && Math.sin(t * 16) > 0);
          zorroCara(ctx, ox + (x + 0.5) * s, oy + (y + 0.5) * s, s * 0.95, helado ? '#A9D3F0' : f.listo ? '#C9471B' : '#E8792F', null);
        }
        if (!(gal.muerta && Math.sin(t * 20) > 0) && !(gal.inv > 0 && Math.sin(t * 25) > 0.3)) {
          const [x, y] = pos(gal);
          ctx.save();
          if (gal.fantasma > 0 || mapa[gal.y][gal.x] === 2) ctx.globalAlpha = gal.fantasma < 1.5 && Math.sin(t * 18) > 0 ? 0.85 : 0.5;
          gallinaArriba(ctx, ox + (x + 0.5) * s, oy + (y + 0.5) * s + (gal.d[0] || gal.d[1] ? Math.sin(t * 20) * s * 0.03 : 0), s * 0.95, [gal.cara, 0]);
          ctx.restore();
        }
      },
      huevos: () => espantados,
    });
  }

  // ---------------------------------------------------------------- 🪶 Vuela, pollito (aletear entre vallas)
  function vuela(canvas, op) {
    const VH = 640, G = 1500, ALETEO = -450, VEL = 165, HUECO = 168, SEP = 225, PW = 58, SUELO = 92;
    let VW = 360, esc = 1, pollo, vallas, t = 0, sueloX = 0, nubes = [], est = 'listo';
    const nuevaValla = (x) => { const min = 90, max = VH - SUELO - HUECO - 90; vallas.push({ x, arriba: min + Math.random() * (max - min), pasada: false }); };
    for (let i = 0; i < 5; i++) nubes.push({ x: Math.random() * 480, y: 70 + Math.random() * 200, s: 0.6 + Math.random() * 0.6 });
    const aletear = () => { if (est === 'vuela') pollo.v = ALETEO; };
    function choque(g) { est = 'cae'; vibrar(120); g.decir('¡Pollito frito!', 1); g.acabar(0.8); }
    function poste(ctx, x, y, h, arriba) {
      ctx.fillStyle = '#A8743D'; rr(ctx, x, y, PW, h, 6); ctx.fill();
      ctx.fillStyle = '#8A5A2B';
      for (let k = 0; k < 3; k++) ctx.fillRect(x + 12 + k * 14, y + (arriba ? 0 : 10), 3, Math.max(0, h - 10));
      const cy = arriba ? y + h - 22 : y;
      ctx.fillStyle = '#7A4B20'; rr(ctx, x - 6, cy, PW + 12, 22, 6); ctx.fill();
      ctx.fillStyle = '#C08A4E'; ctx.fillRect(x - 2, cy + 4, PW + 4, 5);
    }
    return partida(canvas, op, {
      icono: '🪶', titulo: '🪶 Vuela, pollito',
      lineas: ['Toca la pantalla (o espacio) para aletear', 'y pasa entre los postes de la valla.', 'Cada valla que pasas, un punto.'],
      iniciar() {
        pollo = { x: VW * 0.3, y: VH * 0.42, v: 0, r: 17, giro: 0 };
        vallas = [];
        for (let i = 0; i < 3; i++) nuevaValla(VW + 120 + i * SEP);
        est = 'listo';
      },
      medir(g) { esc = g.H / VH; VW = g.W / esc; if (pollo && est === 'listo') pollo.x = VW * 0.3; },
      empezar() { est = 'vuela'; pollo.v = ALETEO; },
      tocar() { aletear(); },
      accion() { aletear(); },
      paso(g, dt) {
        t += dt;
        for (const c of nubes) { c.x -= 12 * c.s * dt; if (c.x < -80) c.x = VW + 40; }
        if (est === 'cae') {
          if (pollo.y < VH - SUELO - pollo.r) { pollo.v += G * dt; pollo.y += pollo.v * dt; pollo.giro = Math.min(1.5, pollo.giro + 4 * dt); }
          return;
        }
        if (est !== 'vuela') return;
        sueloX = (sueloX - VEL * dt) % 40;
        pollo.v += G * dt; pollo.y += pollo.v * dt;
        pollo.giro = Math.max(-0.45, Math.min(1.3, pollo.v / 600));
        for (const p of vallas) {
          p.x -= VEL * dt;
          if (!p.pasada && p.x + PW < pollo.x) { p.pasada = true; g.sumar(1); }
          const r = pollo.r - 3;
          if (pollo.x + r > p.x && pollo.x - r < p.x + PW && (pollo.y - r < p.arriba || pollo.y + r > p.arriba + HUECO)) { choque(g); return; }
        }
        if (vallas[0].x < -PW - 10) { vallas.shift(); nuevaValla(vallas[vallas.length - 1].x + SEP); }
        if (pollo.y + pollo.r > VH - SUELO) { pollo.y = VH - SUELO - pollo.r; choque(g); return; }
        if (pollo.y < pollo.r) { pollo.y = pollo.r; pollo.v = 0; }
      },
      dibujar(g) {
        const { ctx } = g;
        ctx.save();
        ctx.scale(esc, esc);
        const cielo = ctx.createLinearGradient(0, 0, 0, VH);
        cielo.addColorStop(0, '#BFE3F2'); cielo.addColorStop(1, '#E9F5E9');
        ctx.fillStyle = cielo; ctx.fillRect(0, 0, VW, VH);
        ctx.fillStyle = '#F7D774'; ctx.beginPath(); ctx.arc(VW - 60, 110, 34, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.92)';
        for (const c of nubes) { rr(ctx, c.x, c.y, 90 * c.s, 28 * c.s, 14 * c.s); ctx.fill(); rr(ctx, c.x + 20 * c.s, c.y - 12 * c.s, 46 * c.s, 28 * c.s, 14 * c.s); ctx.fill(); }
        ctx.fillStyle = '#A9D18E'; ctx.beginPath(); ctx.ellipse(VW * 0.2, VH - SUELO + 10, VW * 0.6, 90, 0, Math.PI, 0); ctx.fill();
        ctx.fillStyle = '#93C47A'; ctx.beginPath(); ctx.ellipse(VW * 0.85, VH - SUELO + 10, VW * 0.5, 70, 0, Math.PI, 0); ctx.fill();
        for (const p of vallas) { poste(ctx, p.x, -10, p.arriba + 10, true); poste(ctx, p.x, p.arriba + HUECO, VH - SUELO - p.arriba - HUECO, false); }
        ctx.fillStyle = '#C79A5B'; ctx.fillRect(0, VH - SUELO, VW, 18);
        ctx.fillStyle = '#B48548'; for (let x = sueloX; x < VW; x += 40) ctx.fillRect(x, VH - SUELO + 4, 20, 5);
        ctx.fillStyle = '#7DB561'; ctx.fillRect(0, VH - SUELO + 18, VW, SUELO);
        ctx.fillStyle = '#6EA553';
        for (let x = sueloX * 1.2; x < VW; x += 26) { ctx.beginPath(); ctx.moveTo(x, VH - SUELO + 30); ctx.lineTo(x + 5, VH - SUELO + 20); ctx.lineTo(x + 10, VH - SUELO + 30); ctx.fill(); }
        // Pollito
        const b = pollo, y = est === 'listo' ? VH * 0.42 + Math.sin(g.t * 3 + performance.now() / 300) * 8 : b.y;
        ctx.save(); ctx.translate(b.x, y); ctx.rotate(b.giro);
        ctx.lineWidth = 2.5; ctx.strokeStyle = TINTA;
        ctx.fillStyle = '#FFD43B'; ctx.beginPath(); ctx.ellipse(0, 0, 20, 17, 0, 0, TAU); ctx.fill(); ctx.stroke();
        const ala = est === 'vuela' ? Math.sin(t * 28) * 6 : Math.sin(performance.now() / 100) * 4;
        ctx.fillStyle = '#FFE88A'; ctx.beginPath(); ctx.ellipse(-6, 3 + ala * 0.4, 10, 7, -0.3 + ala * 0.05, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(8, -5, 6.5, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.fillStyle = TINTA; ctx.beginPath(); ctx.arc(10, -5, est === 'cae' ? 1.2 : 3, 0, TAU); ctx.fill();
        ctx.fillStyle = '#F2902A'; ctx.beginPath(); ctx.moveTo(17, 0); ctx.lineTo(29, 4); ctx.lineTo(17, 9); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#F4A6A0'; ctx.beginPath(); ctx.arc(4, 5, 3, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#E8A83A'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-2, -16); ctx.quadraticCurveTo(-1, -25, 4, -22); ctx.stroke();
        ctx.restore();
        ctx.restore();
      },
      huevos: (g) => g.puntos,
    });
  }

  window.Arcade = Object.assign(window.Arcade || {}, { gallinero, picotea, pollitos, bomba, vuela });
})();
