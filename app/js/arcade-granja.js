// Juegos → Arcade: nueve minijuegos más (traídos de los artefactos de Claude y adaptados a la app). Se carga
// junto a js/arcade.js (cargarArcade() en comun/arcade.js) y los añade a window.Arcade con la misma interfaz:
//   window.Arcade.<juego>(canvas, {record, velocidad}) → {fin: Promise<{puntos, huevos, segundos} | null>, parar()}
//   gallinero: Guarda el gallinero (tocar zorros) · picotea: Picotea (laberinto) · pollitos: Pollitos en fila
//   (serpiente) · bomba: Huevo bomba (huevos que explotan) · vuela: Vuela, pollito (aletear entre vallas) ·
//   invasores: Invasores del corral (disparar huevos a los zorros) · duelo: Duelo al amanecer (reflejos, con sonido) ·
//   tirachinas: Tirachinas del corral (física con js/matter.min.js, que cargarArcade() carga solo para este juego) ·
//   tractor: Tractor a la feria (conducción con joystick analógico).
// Arrastrar: def.tocar al pulsar, def.mover mientras se arrastra y def.levantar al soltar.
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
  /**
   * tipo: 'joy' (joystick de 4 direcciones), 'analogico' (joystick que da [x, y, true] de −1 a 1), 'bomba' (joystick, 🥚 Huevo y 💥 Boom), 'disparo' (joystick y 🥚 Disparar, que se puede
   * mantener) o 'duelo' (un botón ancho ¡Disparar! y 🔊). alBoton(b) al pulsar un botón y alSoltar(b) al soltarlo.
   */
  function crearMando(tipo, alDir, alBoton, alSoltar = () => {}) {
    const el = document.createElement('div');
    el.className = 'arcade-mando';
    const joystick = `
      <div class="arcade-joy" aria-label="Joystick: arrastra para moverte (también las flechas del teclado)">
        <svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 6l7 8H43zM50 94l7-8H43zM6 50l8-7v14zM94 50l-8-7v14z"/></svg>
        <div class="arcade-joy-bola"></div>
      </div>`;
    el.innerHTML = tipo === 'duelo' ? `<div class="arcade-botones arcade-duelo">
        <button type="button" class="arcade-sonido" data-b="sonido" aria-label="Sonido">🔊</button>
        <button type="button" class="arcade-poner arcade-ancho" data-b="principal">¡Disparar!</button>
      </div>` : `${joystick}
      ${tipo === 'bomba' ? `<div class="arcade-botones">
        <button type="button" class="arcade-boom" data-b="boom" hidden>💥<span>Boom</span></button>
        <button type="button" class="arcade-poner" data-b="principal">🥚<span>Huevo</span></button>
      </div>` : ''}${tipo === 'disparo' ? `<div class="arcade-botones">
        <button type="button" class="arcade-poner" data-b="principal">🥚<span>Disparar</span></button>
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
      if (tipo === 'analogico') {   // [x, y, true] de −1 a 1, con zona muerta
        const x = Math.abs(dx) < 6 ? 0 : dx / R, y = Math.abs(dy) < 10 ? 0 : dy / R;
        fijar(x || y ? [x, y, true] : null);
      } else fijar(m < 12 ? null : Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)]);
    };
    const acabar = (ev) => {
      if (ev.pointerId !== id) return;
      id = null;
      joy.classList.remove('on');
      bola.style.transform = '';
      fijar(null);
    };
    joy?.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      id = ev.pointerId;
      try { joy.setPointerCapture(ev.pointerId); } catch { /* nada */ }
      joy.classList.add('on');
      mover(ev);
    });
    joy?.addEventListener('pointermove', (ev) => { if (ev.pointerId === id) mover(ev); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => joy?.addEventListener(t, acabar));
    el.querySelectorAll('[data-b]').forEach((b) => {
      b.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        try { b.setPointerCapture(ev.pointerId); } catch { /* nada */ }
        b.classList.add('on');
        if (activo) alBoton(b.dataset.b);
      });
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => b.addEventListener(t, () => {
        if (!b.classList.contains('on')) return;
        b.classList.remove('on');
        if (activo) alSoltar(b.dataset.b);
      }));
    });
    el.addEventListener('contextmenu', (ev) => ev.preventDefault());
    return {
      el,
      mostrar(b, si) { const x = el.querySelector(`[data-b="${b}"]`); if (x) x.hidden = !si; },
      etiqueta(b, html, aria) { const x = el.querySelector(`[data-b="${b}"]`); if (x) { x.innerHTML = html; if (aria) x.setAttribute('aria-label', aria); } },
      desactivar() { activo = false; },
    };
  }

  // ---------------------------------------------------------------- Partida (común a los juegos de este fichero)
  /**
   * def: {icono, titulo, lineas, vidas, mando ('joy' | 'bomba' | 'disparo' | 'duelo' | null), deslizar, iniciar(g), medir(g),
   *       empezar(g), paso(g, dt), dibujar(g), tocar(g, x, y), dir(g, [dx, dy] | null), actual(g),
   *       accion(g, 'principal' | 'boom' | 'sonido'), soltar(g, 'principal'), parar(g), huevos(g)}
   * 'sonido' llega en cualquier fase (no empieza la partida); soltar, al soltar el botón o el espacio; parar, al acabar o salir.
   * g: {ctx, W, H, t, real, puntos, vidas, record, fase, mando, sumar(n), decir(s, seg), acabar(retraso)}.
   * paso recibe el tiempo del juego (× velocidad); real cuenta los segundos de verdad.
   */
  function partida(canvas, { record = 0, velocidad = 1 } = {}, def) {
    const dlg = canvas.closest('dialog') ?? canvas.parentNode;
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
        (b) => { if (b === 'sonido') def.accion?.(g, b); else if (!empezar() && g.fase === 'jugando') def.accion?.(g, b); },
        (b) => def.soltar?.(g, b));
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
      if (def.mover) try { canvas.setPointerCapture(ev.pointerId); } catch { /* sin captura */ }
    };
    const pm = (ev) => {
      if (abajo && def.mover && g.fase === 'jugando') { def.mover(g, ...enCanvas(ev)); return; }
      if (!abajo || !def.deslizar || g.fase !== 'jugando') return;
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (Math.hypot(dx, dy) > 18) { def.dir?.(g, eje(dx, dy, def.actual?.(g))); sx = ev.clientX; sy = ev.clientY; }
    };
    const pu = () => { if (abajo) def.levantar?.(g); abajo = false; };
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
      if (ev.code === 'Space' || ev.code === 'Enter') { def.soltar?.(g, 'principal'); return; }
      if (!DIRS[ev.code]) return;
      teclas = teclas.filter((k) => k !== ev.code);
      if (g.fase === 'jugando') def.dir?.(g, teclas.length ? DIRS[teclas[teclas.length - 1]] : null);
    };
    const oculto = () => {
      if (document.hidden && g.fase === 'jugando' && finT < 0) { g.fase = 'pausa'; teclas = []; def.dir?.(g, null); def.soltar?.(g, 'principal'); }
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
      def.parar?.(g);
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

  // ---------------------------------------------------------------- Invasores del corral
  // Filas de zorros que bajan en formación; la gallina dispara huevos hacia arriba desde detrás de las pacas de paja.
  // Un halcón cruza a veces (puntos extra). 3 vidas; si los zorros llegan al corral, se acaba.
  function invasores(canvas, op) {
    const VW = 360, COLS = 7, ROWS = 5, GX = 40, GY = 34;
    let VH = 560, esc = 1, gallina, huevos, zorros, tiros, pacas, halcon, chispas, oleada, est, pausaT, dirX, pasoT, enfria, disparando, mover, espantados;
    const vivos = () => zorros.filter((f) => f.vivo);
    function nuevaOleada() {
      zorros = [];
      const arriba = 30 + Math.min(5, oleada - 1) * 14;
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) zorros.push({ x: 40 + c * GX, y: arriba + r * GY, r, vivo: true, pts: [40, 30, 20, 20, 10][r] });
      dirX = 1; pasoT = 0; tiros = []; huevos = []; halcon = null; pacas = [];
      const py = VH - 110;
      for (let i = 0; i < 3; i++) {
        const px = 60 + i * 120;
        for (let yy = 0; yy < 3; yy++) for (let xx = 0; xx < 5; xx++) pacas.push({ x: px - 25 + xx * 10, y: py + yy * 10, hp: 2 });
      }
    }
    function disparar() {
      if (est !== 'juego' || gallina.muerta || enfria > 0 || huevos.length >= 2) return;
      huevos.push({ x: gallina.x, y: gallina.y - 18 });
      enfria = 0.32;
    }
    function estallido(x, y, col, n = 10) {
      for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = 40 + Math.random() * 120; chispas.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0.5, col }); }
    }
    function tocado(g) {
      gallina.muerta = true; g.vidas--; estallido(gallina.x, gallina.y, '#FFFFFF', 16); vibrar(150);
      if (g.vidas <= 0) { est = 'fin'; g.acabar(1.4); return; }
      est = 'muerta'; pausaT = 1.4; g.decir('¡Ay!', 1.2);
    }
    const enPaca = (o, b) => b.hp > 0 && Math.abs(o.x - (b.x + 5)) < 6 && Math.abs(o.y - (b.y + 5)) < 7;
    function zorro(ctx, f, t) {
      const s = 26;
      ctx.save(); ctx.translate(f.x, f.y); ctx.rotate((Math.round(t * 4) % 2 ? 1 : -1) * 0.06);
      ctx.lineWidth = 2; ctx.strokeStyle = TINTA;
      ctx.fillStyle = ['#C9471B', '#D9581F', '#E8792F', '#E8792F', '#F08A3A'][f.r];
      ctx.beginPath(); ctx.moveTo(-s * 0.4, -s * 0.15); ctx.lineTo(-s * 0.3, -s * 0.48); ctx.lineTo(-s * 0.1, -s * 0.26); ctx.lineTo(s * 0.1, -s * 0.26); ctx.lineTo(s * 0.3, -s * 0.48); ctx.lineTo(s * 0.4, -s * 0.15);
      ctx.quadraticCurveTo(s * 0.4, s * 0.24, 0, s * 0.42); ctx.quadraticCurveTo(-s * 0.4, s * 0.24, -s * 0.4, -s * 0.15); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#FFF3E0'; ctx.beginPath(); ctx.moveTo(-s * 0.2, s * 0.1); ctx.quadraticCurveTo(0, 0, s * 0.2, s * 0.1); ctx.quadraticCurveTo(s * 0.1, s * 0.36, 0, s * 0.4); ctx.quadraticCurveTo(-s * 0.1, s * 0.36, -s * 0.2, s * 0.1); ctx.fill();
      ctx.fillStyle = TINTA; ctx.beginPath(); ctx.arc(-s * 0.14, -s * 0.06, 2.2, 0, TAU); ctx.arc(s * 0.14, -s * 0.06, 2.2, 0, TAU); ctx.arc(0, s * 0.28, 2, 0, TAU); ctx.fill();
      ctx.restore();
    }
    function pintarGallina(ctx, t) {
      if (gallina.muerta || (gallina.inv > 0 && Math.sin(t * 25) > 0.3)) return;
      const s = 30;
      ctx.save(); ctx.translate(gallina.x, gallina.y); ctx.lineWidth = 2.2; ctx.strokeStyle = TINTA;
      ctx.fillStyle = '#D8402A'; ctx.beginPath(); ctx.arc(-4, -s * 0.52, 5, 0, TAU); ctx.arc(3, -s * 0.56, 5, 0, TAU); ctx.arc(9, -s * 0.5, 4, 0, TAU); ctx.fill();
      ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.ellipse(0, 0, s * 0.45, s * 0.42, 0, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#F3EBDD'; ctx.beginPath(); ctx.ellipse(-s * 0.3, s * 0.05, s * 0.14, s * 0.24, 0.3, 0, TAU); ctx.ellipse(s * 0.3, s * 0.05, s * 0.14, s * 0.24, -0.3, 0, TAU); ctx.fill();
      ctx.fillStyle = TINTA; ctx.beginPath(); ctx.arc(-5, -5, 2.4, 0, TAU); ctx.arc(5, -5, 2.4, 0, TAU); ctx.fill();
      ctx.fillStyle = '#F2A23A'; ctx.beginPath(); ctx.moveTo(-4, 1); ctx.lineTo(4, 1); ctx.lineTo(0, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    function pintarHalcon(ctx, t) {
      if (!halcon) return;
      ctx.save(); ctx.translate(halcon.x, halcon.y); if (halcon.v < 0) ctx.scale(-1, 1);
      const al = Math.sin(t * 14) * 6;
      ctx.fillStyle = '#7A4B20'; ctx.strokeStyle = TINTA; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-18, 0); ctx.quadraticCurveTo(-8, -10 - al, 4, -2); ctx.quadraticCurveTo(14, -10 - al, 22, 0); ctx.quadraticCurveTo(4, 6, -18, 0); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#F2E6D0'; ctx.beginPath(); ctx.arc(14, -2, 5, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#F2A23A'; ctx.beginPath(); ctx.moveTo(18, -3); ctx.lineTo(24, 0); ctx.lineTo(18, 1); ctx.fill();
      ctx.restore();
    }
    return partida(canvas, op, {
      icono: '🥚', titulo: '🛡️ Invasores del corral', vidas: 3, mando: 'disparo',
      lineas: ['Los zorros bajan en formación hacia el corral.', 'Muévete con el joystick y dispara huevos', '(mantén pulsado para disparar seguido).', 'Escóndete tras la paja. El halcón da puntos extra.'],
      iniciar() {
        oleada = 1; espantados = 0; chispas = []; est = 'juego'; disparando = false; mover = 0; enfria = 0;
        gallina = { x: VW / 2, y: VH - 38, inv: 0, muerta: false };
        nuevaOleada();
      },
      medir(g) { esc = g.W / VW; VH = Math.max(320, (g.H - HUD) / esc); if (gallina) gallina.y = VH - 38; },
      empezar(g) { g.decir('¡Defiende el corral!', 1.3); },
      dir(g, d) { mover = d ? d[0] : 0; },
      accion(g, b) { if (b === 'principal') { disparando = true; disparar(); } },
      soltar() { disparando = false; },
      tocar() { disparar(); },
      paso(g, dt) {
        for (const p of chispas) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 200 * dt; p.t -= dt; }
        chispas = chispas.filter((p) => p.t > 0);
        if (est === 'fin') return;
        if (est === 'muerta' || est === 'limpia') {
          if ((pausaT -= dt) > 0) return;
          if (est === 'muerta') { gallina.muerta = false; gallina.inv = 2; gallina.x = VW / 2; tiros = []; }
          else { oleada++; nuevaOleada(); g.decir(`Oleada ${oleada}`, 1.2); }
          est = 'juego';
          return;
        }
        gallina.x = Math.max(18, Math.min(VW - 18, gallina.x + mover * 190 * dt));
        if (gallina.inv > 0) gallina.inv -= dt;
        if (enfria > 0) enfria -= dt;
        if (disparando) disparar();
        for (const e of huevos) e.y -= 420 * dt;
        huevos = huevos.filter((e) => e.y > -10);
        // La formación avanza a saltos, más deprisa cuantos menos quedan y en cada oleada.
        const a = vivos(), n = a.length;
        const intervalo = Math.max(0.06, 0.55 * (n / (COLS * ROWS)) + 0.04) / (1 + (oleada - 1) * 0.12);
        if ((pasoT += dt) >= intervalo) {
          pasoT = 0;
          let minX = 1e9, maxX = -1e9;
          for (const f of a) { minX = Math.min(minX, f.x); maxX = Math.max(maxX, f.x); }
          const dx = 8 * dirX;
          if (maxX + dx > VW - 16 || minX + dx < 16) { dirX *= -1; for (const f of a) f.y += 14; } else for (const f of a) f.x += dx;
        }
        // Disparan los zorros de abajo de cada columna; la mitad de las veces, el que está encima de la gallina.
        if (n && Math.random() < dt * (0.9 + oleada * 0.25)) {
          const cols = {};
          for (const f of a) { const k = Math.round(f.x / 4); if (!cols[k] || cols[k].y < f.y) cols[k] = f; }
          const bajos = Object.values(cols).sort((p, q) => Math.abs(p.x - gallina.x) - Math.abs(q.x - gallina.x));
          const f = Math.random() < 0.5 ? bajos[0] : bajos[Math.floor(Math.random() * bajos.length)];
          tiros.push({ x: f.x, y: f.y + 12, v: 150 + oleada * 12 });
        }
        for (const s of tiros) s.y += s.v * dt;
        if (!halcon && Math.random() < dt * 0.06) { const izq = Math.random() < 0.5; halcon = { x: izq ? -30 : VW + 30, y: 8, v: izq ? 95 : -95 }; }
        if (halcon) { halcon.x += halcon.v * dt; if (halcon.x < -40 || halcon.x > VW + 40) halcon = null; }
        for (const e of huevos) {
          for (const f of a) {
            if (f.vivo && Math.abs(e.x - f.x) < 15 && Math.abs(e.y - f.y) < 14) { f.vivo = false; e.hit = true; g.sumar(f.pts); espantados++; estallido(f.x, f.y, '#E8792F'); break; }
          }
          if (e.hit) continue;
          if (halcon && Math.abs(e.x - halcon.x) < 20 && Math.abs(e.y - halcon.y) < 12) {
            const pts = [50, 100, 150, 300][Math.floor(Math.random() * 4)];
            g.sumar(pts); estallido(halcon.x, halcon.y, '#8A5A2B', 16); g.decir(`+${pts}`, 0.9); halcon = null; e.hit = true; continue;
          }
          for (const b of pacas) if (enPaca(e, b)) { b.hp--; e.hit = true; break; }
          for (const s of tiros) if (!s.hit && Math.abs(e.x - s.x) < 6 && Math.abs(e.y - s.y) < 10) { s.hit = true; e.hit = true; estallido(s.x, s.y, '#FFF7E6', 5); }
        }
        huevos = huevos.filter((e) => !e.hit);
        for (const s of tiros) {
          if (s.hit) continue;
          for (const b of pacas) if (enPaca(s, b)) { b.hp--; s.hit = true; break; }
          if (!s.hit && !gallina.muerta && gallina.inv <= 0 && Math.abs(s.x - gallina.x) < 15 && Math.abs(s.y - gallina.y) < 14) { s.hit = true; tocado(g); }
        }
        tiros = tiros.filter((s) => !s.hit && s.y < VH + 10);
        if (est !== 'juego') return;
        // Los zorros se comen la paja que tocan; si llegan a la gallina, se acaba.
        for (const f of a) {
          for (const b of pacas) if (b.hp > 0 && Math.abs(f.x - (b.x + 5)) < 16 && Math.abs(f.y - (b.y + 5)) < 14) b.hp = 0;
          if (f.y > gallina.y - 20) { g.vidas = 0; gallina.muerta = true; est = 'fin'; g.decir('¡Han llegado al corral!', 1.4); g.acabar(1.4); return; }
        }
        if (!vivos().length) { g.sumar(100 * oleada); est = 'limpia'; pausaT = 1.6; g.decir('¡Oleada superada!', 1.6); }
      },
      dibujar(g) {
        const { ctx, W, H } = g, t = g.t;
        ctx.fillStyle = '#BFE3F2'; ctx.fillRect(0, 0, W, H);
        ctx.save(); ctx.translate(0, HUD); ctx.scale(esc, esc);
        const cielo = ctx.createLinearGradient(0, 0, 0, VH);
        cielo.addColorStop(0, '#BFE3F2'); cielo.addColorStop(0.55, '#E9F5E9'); cielo.addColorStop(0.56, '#93C47A'); cielo.addColorStop(1, '#6EA553');
        ctx.fillStyle = cielo; ctx.fillRect(0, 0, VW, VH);
        ctx.fillStyle = '#A8743D'; for (let x = 0; x < VW; x += 24) ctx.fillRect(x + 8, VH - 14, 8, 14);
        ctx.fillRect(0, VH - 10, VW, 4);
        for (const b of pacas) if (b.hp > 0) { ctx.fillStyle = b.hp > 1 ? '#E6C15A' : '#C9A443'; ctx.fillRect(b.x, b.y, 10, 10); ctx.fillStyle = '#B8902E'; ctx.fillRect(b.x, b.y + 4, 10, 1.5); }
        for (const f of zorros) if (f.vivo) zorro(ctx, f, t);
        pintarHalcon(ctx, t);
        ctx.fillStyle = '#FFF7E6'; ctx.strokeStyle = TINTA; ctx.lineWidth = 1.5;
        for (const e of huevos) { ctx.beginPath(); ctx.ellipse(e.x, e.y, 4.5, 6, 0, 0, TAU); ctx.fill(); ctx.stroke(); }
        ctx.fillStyle = '#7A4B20'; for (const s of tiros) { ctx.beginPath(); ctx.ellipse(s.x, s.y, 3.5, 5, 0, 0, TAU); ctx.fill(); }
        pintarGallina(ctx, t);
        for (const p of chispas) { ctx.globalAlpha = Math.max(0, p.t * 2); ctx.fillStyle = p.col; ctx.fillRect(p.x - 2, p.y - 2, 4, 4); }
        ctx.globalAlpha = 1;
        if (oleada > 1 || est === 'limpia') texto(ctx, `Oleada ${oleada}`, VW - 8, VH - 24, 12, 'rgba(59,42,26,.7)', 'right', 700);
        ctx.restore();
      },
      huevos: () => espantados,
    });
  }

  // ---------------------------------------------------------------- Duelo al amanecer
  // Reflejos: cuando sale ¡YA! gana quien dispare antes. Disparar antes de tiempo o dejar que el zorro dispare primero
  // quita una vida (3). El zorro es más rápido cada ronda y desde la 3.ª hace amagos (palabras parecidas).
  // Puntos por duelo ganado: 50 + los milisegundos que le sacas al zorro. Sonido sintetizado (Web Audio) con botón 🔊.
  const sonido = {
    ac: null, viento: null, disparos: null, eco: null,
    callado: (() => { try { return localStorage.getItem('ponedero-arcade-sonido') === '0'; } catch { return false; } })(),
    abrir() {
      if (this.callado) return null;
      if (!this.ac) { try { this.ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
      if (this.ac.state === 'suspended') this.ac.resume().catch(() => {});
      return this.ac;
    },
    callar(si) {
      this.callado = si;
      try { localStorage.setItem('ponedero-arcade-sonido', si ? '0' : '1'); } catch { /* nada */ }
      if (si) this.vientoOn(false);
    },
    ruido(a, seg) { const b = a.createBuffer(1, a.sampleRate * seg, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; },
    preparar(a) {
      if (this.disparos) return;
      // Tres disparos distintos, muestra a muestra: chasquido + fogonazo + retumbo grave, saturados.
      const sr = a.sampleRate, len = Math.floor(sr * 0.9);
      this.disparos = [];
      for (let v = 0; v < 3; v++) {
        const b = a.createBuffer(1, len, sr), d = b.getChannelData(0);
        let lp1 = 0, lp2 = 0, ph = 0;
        const k1 = 1 - Math.exp(-2 * Math.PI * 1400 / sr), k2 = 1 - Math.exp(-2 * Math.PI * 380 / sr);
        const cr = 0.004 + Math.random() * 0.002, bt = 0.035 + Math.random() * 0.015, f0 = 95 + Math.random() * 25;
        for (let i = 0; i < len; i++) {
          const t = i / sr, n = Math.random() * 2 - 1;
          lp1 += k1 * (n - lp1); lp2 += k2 * (n - lp2);
          const f = 45 + (f0 - 45) * Math.exp(-t / 0.05); ph += 2 * Math.PI * f / sr;
          const x = n * Math.exp(-t / cr) * 2.2 + lp1 * Math.exp(-t / bt) * 2.6 + lp2 * Math.exp(-t / 0.11) * 1.6 + Math.sin(ph) * Math.exp(-t / 0.08) * 0.8;
          d[i] = Math.tanh(2.2 * Math.min(1, t / 0.0004) * x) * 0.95;
        }
        this.disparos.push(b);
      }
      // Eco de cañón: una cola corta que se oscurece al apagarse.
      const le = Math.floor(sr * 2.4);
      this.eco = a.createBuffer(2, le, sr);
      for (let c = 0; c < 2; c++) {
        const d = this.eco.getChannelData(c);
        let lp = 0;
        for (let i = 0; i < le; i++) {
          const t = i / sr, k = 1 - Math.exp(-2 * Math.PI * (4000 * Math.exp(-t / 0.5) + 300) / sr);
          lp += k * ((Math.random() * 2 - 1) - lp); d[i] = lp * Math.exp(-t / 0.55) * (t < 0.012 ? 0 : 1);
        }
      }
    },
    disparo() {
      const a = this.abrir(); if (!a) return;
      this.preparar(a);
      const t0 = a.currentTime;
      const src = a.createBufferSource(); src.buffer = this.disparos[Math.floor(Math.random() * 3)]; src.playbackRate.value = 0.94 + Math.random() * 0.12;
      const comp = a.createDynamicsCompressor(); comp.threshold.value = -10; comp.ratio.value = 4; comp.attack.value = 0.001; comp.release.value = 0.2; comp.connect(a.destination);
      const seco = a.createGain(); seco.gain.value = 0.9; src.connect(seco).connect(comp);
      const rev = a.createConvolver(); rev.buffer = this.eco; const hum = a.createGain(); hum.gain.value = 0.45; src.connect(rev).connect(hum).connect(comp);
      const dl = a.createDelay(1); dl.delayTime.value = 0.32;
      const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
      const eg = a.createGain(); eg.gain.value = 0.28; const fb = a.createGain(); fb.gain.value = 0.3;
      src.connect(dl); dl.connect(lp).connect(eg).connect(comp); lp.connect(fb).connect(dl);
      src.start(t0);
      setTimeout(() => { try { fb.gain.value = 0; } catch { /* nada */ } }, 2500);
    },
    martillo() {
      const a = this.abrir(); if (!a) return;
      const t0 = a.currentTime;
      for (const [dt, v] of [[0, 0.5], [0.07, 0.35]]) {
        const n = a.createBufferSource(); n.buffer = this.ruido(a, 0.03);
        const f = a.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 3000;
        const g = a.createGain(); g.gain.setValueAtTime(v, t0 + dt); g.gain.exponentialRampToValueAtTime(0.001, t0 + dt + 0.025);
        n.connect(f).connect(g).connect(a.destination); n.start(t0 + dt);
      }
    },
    campana() {
      const a = this.abrir(); if (!a) return;
      const t0 = a.currentTime;
      for (const [fr, v] of [[880, 0.35], [1320, 0.18], [2200, 0.08]]) {
        const o = a.createOscillator(); o.type = 'sine'; o.frequency.value = fr;
        const g = a.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(v, t0 + 0.005); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.9);
        o.connect(g).connect(a.destination); o.start(t0); o.stop(t0 + 0.95);
      }
    },
    golpe() {   // amago: un golpe seco de madera
      const a = this.abrir(); if (!a) return;
      const t0 = a.currentTime;
      const o = a.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(520, t0); o.frequency.exponentialRampToValueAtTime(300, t0 + 0.08);
      const g = a.createGain(); g.gain.setValueAtTime(0.4, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.15);
      o.connect(g).connect(a.destination); o.start(t0); o.stop(t0 + 0.18);
    },
    triste() {
      const a = this.abrir(); if (!a) return;
      const t0 = a.currentTime + 0.35;
      [392, 370, 349, 330].forEach((fr, i) => {
        const o = a.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(fr, t0 + i * 0.22);
        if (i === 3) o.frequency.linearRampToValueAtTime(300, t0 + i * 0.22 + 0.5);
        const g = a.createGain(); g.gain.setValueAtTime(0.0001, t0 + i * 0.22); g.gain.exponentialRampToValueAtTime(0.18, t0 + i * 0.22 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + i * 0.22 + (i === 3 ? 0.6 : 0.2));
        o.connect(g).connect(a.destination); o.start(t0 + i * 0.22); o.stop(t0 + i * 0.22 + 0.65);
      });
    },
    vientoOn(si) {
      const a = si ? this.abrir() : this.ac;
      if (!a) return;
      if (si && !this.viento) {
        const n = a.createBufferSource(); n.buffer = this.ruido(a, 3); n.loop = true;
        const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 500; f.Q.value = 0.7;
        const g = a.createGain(); g.gain.value = 0;
        n.connect(f).connect(g).connect(a.destination); n.start();
        this.viento = { n, g };
      }
      if (this.viento) this.viento.g.gain.setTargetAtTime(si && !this.callado ? 0.05 : 0, a.currentTime, si ? 0.4 : 0.05);
    },
  };

  function duelo(canvas, op) {
    const VW = 360, vel = Math.max(0.5, Math.min(2, op?.velocidad || 1));
    const AMAGOS = ['¡YAK!', '¡YATE!', '¡YAYO!', '¡YOGUR!', '¡YESO!', '¡YEGUA!'];
    let VH = 520, esc = 1, est = 'listo', ronda = 1, ganadas = 0, espera = 0, goAt = 0, zorroMs = 0, amagos = [], amagoT = 0, stT = 0,
      anim = null, rodador = { x: -40, v: 0 }, tiembla = 0, llamada = '', grande = false, linea = '', ultimoPaso = 0, finPedido = false, tt = 0;
    const llamar = (s, big = false) => { llamada = s; grande = big; };
    function nuevaRonda() {
      est = 'espera'; anim = null; linea = ''; llamar(`Ronda ${ronda} · Prepárate…`);
      espera = 1.8 + Math.random() * 2.6 + Math.min(1.5, ronda * 0.08);
      amagos = [];
      if (ronda >= 3 && Math.random() < Math.min(0.85, 0.35 + ronda * 0.06)) amagos.push(0.6 + Math.random() * (espera - 1.2));
      if (ronda >= 7 && Math.random() < 0.5) amagos.push(0.6 + Math.random() * (espera - 1.2));
      amagos.sort((a, b) => a - b);
      zorroMs = (Math.max(215, 640 - ronda * 32) + Math.random() * 70) / vel;
      stT = 0; amagoT = 0; ultimoPaso = performance.now();
      sonido.martillo(); sonido.vientoOn(true);
    }
    function perder(g) { g.vidas--; stT = 0; vibrar(160); }
    function disparar(g) {
      if (est === 'espera') {
        est = 'res'; anim = { quien: 'pronto', t: 0 }; llamar('¡Muy pronto!'); linea = 'Has disparado antes de tiempo';
        sonido.vientoOn(false); sonido.disparo(); sonido.triste(); perder(g);
      } else if (est === 'ya') {
        const ms = performance.now() - goAt;
        if (ms >= zorroMs) return;
        est = 'res'; anim = { quien: 'gallina', t: 0 }; llamar('¡Bang!', true); sonido.disparo();
        linea = `${Math.round(ms)} ms · el zorro tardaba ${Math.round(zorroMs)} ms`;
        ganadas++; ronda++; stT = 0;
        g.sumar(50 + Math.round(zorroMs - ms));
      } else if (est === 'res' && stT > 1.1 && g.vidas > 0) nuevaRonda();
    }
    function rr2(ctx, x, y, w, h, r) { rr(ctx, x, y, w, h, r); }
    function revolver(ctx, apunta, retroceso) {
      ctx.save(); ctx.rotate(apunta ? -retroceso : 1.15); ctx.scale(0.82, 0.82);
      ctx.lineWidth = 1.6; ctx.strokeStyle = '#1E2226';
      ctx.fillStyle = '#7A4B20'; ctx.beginPath(); ctx.moveTo(-4, -2); ctx.quadraticCurveTo(-8, 10, -14, 20); ctx.lineTo(-6, 22); ctx.quadraticCurveTo(-2, 12, 4, 2); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(4, 4, 5, 0, Math.PI); ctx.stroke();
      ctx.fillStyle = '#5B6670'; ctx.beginPath(); ctx.moveTo(-6, -6); ctx.lineTo(12, -6); ctx.lineTo(12, 2); ctx.lineTo(-4, 2); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#3E464E'; ctx.beginPath(); ctx.moveTo(-6, -6); ctx.lineTo(-11, -10); ctx.lineTo(-8, -11); ctx.lineTo(-3, -6); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#7C8893'; rr2(ctx, 0, -8, 11, 11, 2.5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#4B5560'; rr2(ctx, 11, -7, 28, 5, 1.2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#1E2226'; ctx.fillRect(36, -9, 2, 2.5);
      ctx.restore();
    }
    function fogonazo(ctx, x, y, dir, k) {
      ctx.save(); ctx.translate(x, y); ctx.scale(dir, 1); ctx.globalAlpha = 1 - k;
      ctx.fillStyle = '#FFE36B'; ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(10, -10); ctx.lineTo(8, -3); ctx.lineTo(22, 0); ctx.lineTo(8, 3); ctx.lineTo(10, 10); ctx.lineTo(0, 7); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(3, 0, 4, 0, TAU); ctx.fill();
      ctx.restore();
    }
    function sombrero(ctx, col) {
      ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(0, 0, 20, 5, 0, 0, TAU); ctx.fill();
      rr2(ctx, -10, -14, 20, 15, 5); ctx.fill();
      ctx.fillStyle = TINTA; ctx.fillRect(-10, -4, 20, 3);
    }
    function pintarGallina(ctx, x, y, cae) {
      ctx.save(); ctx.translate(x, y); if (cae) ctx.rotate(-Math.min(1.5, cae * 4));
      ctx.lineWidth = 2.4; ctx.strokeStyle = TINTA;
      ctx.fillStyle = '#F2A23A'; ctx.fillRect(-8, 26, 4, 16); ctx.fillRect(4, 26, 4, 16);
      ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.ellipse(0, 8, 24, 26, 0, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(10, -22, 15, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#D8402A'; ctx.beginPath(); ctx.moveTo(16, -10); ctx.quadraticCurveTo(22, -2, 15, -2); ctx.fill();
      ctx.fillStyle = '#F2A23A'; ctx.beginPath(); ctx.moveTo(23, -24); ctx.lineTo(34, -20); ctx.lineTo(23, -16); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = TINTA; ctx.beginPath(); ctx.arc(15, -25, 2.6, 0, TAU); ctx.fill();
      ctx.fillStyle = '#C8402A'; ctx.beginPath(); ctx.moveTo(-6, -8); ctx.lineTo(24, -8); ctx.lineTo(9, 4); ctx.closePath(); ctx.fill();
      ctx.save(); ctx.translate(10, -36); ctx.rotate(-0.1); sombrero(ctx, '#8A5A2B'); ctx.restore();
      const arriba = est === 'ya' || anim?.quien === 'gallina' || anim?.quien === 'pronto';
      const rc = anim && (anim.quien === 'gallina' || anim.quien === 'pronto') && anim.t < 0.22 ? 0.55 * (1 - anim.t / 0.22) : 0;
      ctx.save(); ctx.translate(8, 10); revolver(ctx, arriba && !cae, rc); ctx.restore();
      ctx.lineWidth = 2.4; ctx.strokeStyle = TINTA; ctx.fillStyle = '#F3EBDD';
      ctx.beginPath(); ctx.ellipse(-2, 10, 14, 9, arriba ? -0.15 : -0.5, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    function pintarZorro(ctx, x, y, cae) {
      ctx.save(); ctx.translate(x, y); if (cae) ctx.rotate(Math.min(1.5, cae * 4));
      if (tiembla > 0) ctx.translate(Math.sin(tt * 90) * 2, 0);
      ctx.lineWidth = 2.4; ctx.strokeStyle = TINTA;
      ctx.fillStyle = '#E8792F'; ctx.beginPath(); ctx.moveTo(18, 20); ctx.quadraticCurveTo(48, 10, 44, -14); ctx.quadraticCurveTo(36, 10, 16, 10); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#FFF3E0'; ctx.beginPath(); ctx.arc(44, -14, 5, 0, TAU); ctx.fill();
      ctx.fillStyle = TINTA; ctx.fillRect(-9, 26, 5, 16); ctx.fillRect(4, 26, 5, 16);
      ctx.fillStyle = '#E8792F'; ctx.beginPath(); ctx.ellipse(0, 8, 20, 26, 0, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#FFF3E0'; ctx.beginPath(); ctx.ellipse(-3, 12, 10, 16, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#E8792F'; ctx.beginPath(); ctx.moveTo(-26, -20); ctx.lineTo(-10, -36); ctx.lineTo(-4, -46); ctx.lineTo(2, -34); ctx.lineTo(10, -36); ctx.quadraticCurveTo(14, -14, -2, -10); ctx.quadraticCurveTo(-18, -8, -26, -20); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#FFF3E0'; ctx.beginPath(); ctx.moveTo(-26, -20); ctx.quadraticCurveTo(-14, -12, -4, -14); ctx.quadraticCurveTo(-14, -22, -26, -20); ctx.fill();
      ctx.fillStyle = TINTA; ctx.beginPath(); ctx.arc(-27, -20, 2.6, 0, TAU); ctx.arc(-8, -26, 2.4, 0, TAU); ctx.fill();
      ctx.save(); ctx.translate(-2, -40); ctx.rotate(0.15); sombrero(ctx, '#4A3320'); ctx.restore();
      const arriba = est === 'ya' || anim?.quien === 'zorro' || anim?.quien === 'pronto';
      const rc = anim && anim.quien === 'zorro' && anim.t < 0.22 ? 0.55 * (1 - anim.t / 0.22) : 0;
      ctx.save(); ctx.translate(-8, 10); ctx.scale(-1, 1); revolver(ctx, arriba && !cae, rc); ctx.restore();
      ctx.lineWidth = 2.4; ctx.strokeStyle = TINTA; ctx.fillStyle = '#E8792F'; ctx.beginPath(); ctx.ellipse(-4, 10, 8, 6, 0, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    function letrero(ctx, s, x, y, tam, color) {
      ctx.font = `900 ${tam}px Georgia, "Times New Roman", serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(3, tam * 0.14); ctx.strokeStyle = TINTA; ctx.strokeText(s, x, y);
      ctx.fillStyle = color; ctx.fillText(s, x, y);
    }
    return partida(canvas, op, {
      icono: '🤠', titulo: '🤠 Duelo al amanecer', vidas: 3, mando: 'duelo',
      lineas: ['Cuando salga ¡YA!, dispara antes que el zorro:', 'toca la pantalla, el botón o el espacio.', 'Si te adelantas, pierdes una vida.', 'Suena la campana con el ¡YA!; los golpes', 'secos y las palabras parecidas son trampas.'],
      iniciar(g) {
        g.mando?.etiqueta('sonido', sonido.callado ? '🔇' : '🔊', sonido.callado ? 'Activar el sonido' : 'Quitar el sonido');
      },
      medir(g) { esc = g.W / VW; VH = Math.max(300, (g.H - HUD) / esc); },
      empezar() { const a = sonido.abrir(); if (a) sonido.preparar(a); nuevaRonda(); },
      tocar(g) { disparar(g); },
      accion(g, b) {
        if (b === 'sonido') {
          sonido.callar(!sonido.callado);
          if (!sonido.callado) { sonido.abrir(); if (est === 'espera') sonido.vientoOn(true); }
          g.mando?.etiqueta('sonido', sonido.callado ? '🔇' : '🔊', sonido.callado ? 'Activar el sonido' : 'Quitar el sonido');
        } else disparar(g);
      },
      parar() { sonido.vientoOn(false); },
      paso(g, dt) {
        tt += dt; stT += dt;
        // Si la app estuvo en pausa (o se atascó) en plena espera, la ronda vuelve a empezar sin castigo.
        const ahora = performance.now();
        if ((est === 'espera' || est === 'ya') && ahora - ultimoPaso > 300) { nuevaRonda(); return; }
        ultimoPaso = ahora;
        if (tiembla > 0) tiembla -= dt; else if (est === 'espera' && Math.random() < dt * 0.5) tiembla = 0.18;
        if (rodador.v === 0 && Math.random() < dt * 0.08) { rodador.x = -30; rodador.v = 60 + Math.random() * 50; }
        if (rodador.v) { rodador.x += rodador.v * dt; if (rodador.x > VW + 40) rodador.v = 0; }
        if (anim) anim.t += dt;
        if (est === 'espera') {
          if (amagos.length && stT >= amagos[0]) { amagos.shift(); amagoT = 0.55; llamar(AMAGOS[Math.floor(Math.random() * AMAGOS.length)], true); sonido.golpe(); }
          if (amagoT > 0 && (amagoT -= dt) <= 0) llamar(`Ronda ${ronda} · Prepárate…`);
          if (stT >= espera) { est = 'ya'; goAt = performance.now(); llamar('¡YA!', true); amagoT = 0; sonido.vientoOn(false); sonido.campana(); }
        } else if (est === 'ya') {
          if (performance.now() - goAt >= zorroMs) {
            est = 'res'; anim = { quien: 'zorro', t: 0 }; llamar('¡Bang!', true); sonido.disparo(); sonido.triste();
            linea = `El zorro ha sido más rápido (${Math.round(zorroMs)} ms)`; perder(g);
          }
        } else if (est === 'res') {
          if (g.vidas <= 0) { if (!finPedido) { finPedido = true; sonido.vientoOn(false); g.acabar(1.6); } } else if (stT > 2.2) nuevaRonda();
        }
      },
      dibujar(g) {
        const { ctx, W, H } = g;
        ctx.fillStyle = '#4C5E9B'; ctx.fillRect(0, 0, W, H);
        ctx.save(); ctx.translate(0, HUD); ctx.scale(esc, esc);
        const hz = VH * 0.58;
        const cielo = ctx.createLinearGradient(0, -HUD / esc, 0, hz);
        cielo.addColorStop(0, '#4C5E9B'); cielo.addColorStop(0.55, '#E9876A'); cielo.addColorStop(1, '#F7D27A');
        ctx.fillStyle = cielo; ctx.fillRect(0, -HUD / esc, VW, hz + HUD / esc);
        ctx.fillStyle = '#FFE7A3'; ctx.beginPath(); ctx.arc(VW / 2, hz, 62, Math.PI, 0); ctx.fill();
        ctx.fillStyle = 'rgba(255,231,163,.35)'; ctx.beginPath(); ctx.arc(VW / 2, hz, 86, Math.PI, 0); ctx.fill();
        ctx.fillStyle = '#A75C45'; ctx.beginPath(); ctx.moveTo(0, hz); ctx.lineTo(0, hz - 40); ctx.lineTo(30, hz - 48); ctx.lineTo(70, hz - 48); ctx.lineTo(84, hz - 18); ctx.lineTo(260, hz - 14);
        ctx.lineTo(276, hz - 56); ctx.lineTo(330, hz - 60); ctx.lineTo(344, hz - 30); ctx.lineTo(VW, hz - 30); ctx.lineTo(VW, hz); ctx.fill();
        ctx.fillStyle = '#6E3F24';
        ctx.fillRect(0, hz - 110, 58, 110); ctx.fillRect(0, hz - 128, 40, 18);
        ctx.fillRect(VW - 62, hz - 100, 62, 100); ctx.fillRect(VW - 46, hz - 118, 46, 18);
        ctx.fillStyle = '#4A2A16'; ctx.fillRect(14, hz - 60, 26, 60); ctx.fillRect(VW - 44, hz - 58, 24, 58);
        ctx.fillStyle = '#F2C661'; ctx.font = '700 11px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
        ctx.fillText('SALOON', 29, hz - 90); ctx.fillText('GRANJA', VW - 31, hz - 82);
        const suelo = ctx.createLinearGradient(0, hz, 0, VH); suelo.addColorStop(0, '#D9A35F'); suelo.addColorStop(1, '#B67D3E');
        ctx.fillStyle = suelo; ctx.fillRect(0, hz, VW, VH - hz);
        ctx.fillStyle = 'rgba(122,75,32,.35)';
        for (let i = 0; i < 14; i++) ctx.fillRect((i * 53) % VW, hz + 20 + (i * 37) % Math.max(20, VH - hz - 30), 18, 3);
        if (rodador.v) {
          ctx.save(); ctx.translate(rodador.x, hz + 40); ctx.rotate(rodador.x / 12); ctx.strokeStyle = '#8A6A3A'; ctx.lineWidth = 2;
          for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(0, 0, 10 - i, i, i + 4); ctx.stroke(); }
          ctx.restore();
        }
        const gy = hz + Math.min(110, (VH - hz) * 0.55);
        ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.beginPath(); ctx.ellipse(86, gy + 44, 30, 6, 0, 0, TAU); ctx.ellipse(VW - 86, gy + 44, 30, 6, 0, 0, TAU); ctx.fill();
        const caeG = anim && (anim.quien === 'zorro' || anim.quien === 'pronto') && anim.t > 0.12 ? anim.t - 0.12 : 0;
        const caeZ = anim && anim.quien === 'gallina' && anim.t > 0.12 ? anim.t - 0.12 : 0;
        pintarGallina(ctx, 86, gy, caeG); pintarZorro(ctx, VW - 86, gy, caeZ);
        if (anim) {
          const by = gy + 5, deG = anim.quien !== 'zorro', mx = deG ? 126 : VW - 126, dir = deG ? 1 : -1;
          if (anim.t < 0.09) fogonazo(ctx, mx, by, dir, anim.t / 0.09);
          if (anim.t < 0.12) {
            const k = anim.t / 0.12, x = mx + dir * (VW - 252) * k;
            ctx.strokeStyle = 'rgba(255,240,170,.9)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - dir * 26, by); ctx.lineTo(x, by); ctx.stroke();
            ctx.fillStyle = '#C9A24A'; ctx.fillRect(x - 3, by - 1.5, 6, 3);
          }
          for (let i = 0; i < 4; i++) {
            const k = Math.max(0, anim.t - 0.04 * i);
            if (k > 0 && k < 1.2) { ctx.fillStyle = `rgba(235,230,220,${0.5 * (1 - k / 1.2)})`; ctx.beginPath(); ctx.arc(mx + dir * (4 + i * 5) + Math.sin(k * 3 + i) * 3, by - k * 26 - i * 3, 4 + k * 9, 0, TAU); ctx.fill(); }
          }
        }
        if (llamada) letrero(ctx, llamada, VW / 2, VH * 0.13, grande ? (llamada === '¡YA!' ? 72 : 56) : 24, grande && llamada === '¡YA!' ? '#FFE14D' : '#FFFFFF');
        if (linea) texto(ctx, linea, VW / 2, VH * 0.27, 15, '#FFFFFF', 'center', 800);
        if (ganadas) texto(ctx, `${ganadas} ${ganadas === 1 ? 'duelo ganado' : 'duelos ganados'}`, VW / 2, VH - 16, 13, 'rgba(59,42,26,.8)', 'center', 800);
        ctx.restore();
      },
      huevos: () => ganadas,
    });
  }


  // ---------------------------------------------------------------- Tirachinas del corral
  // Física con Matter.js (js/matter.min.js, que cargarArcade() trae solo para este juego): se tensa la goma
  // arrastrando hacia atrás y la gallina derriba construcciones de madera, paja y piedra con zorros dentro.
  // Las marrones aceleran y las negras explotan si se toca en pleno vuelo; lo que cae encima de un zorro lo aplasta.
  // Cinco niveles fijos y luego infinitos, generados con módulos al azar (semilla fija por nivel), cada vez más
  // difíciles. 3 vidas: sin gallinas y con zorros en pie, pierdes una y repites el nivel con los puntos que tenías al
  // empezarlo. Efectos de sonido con Web Audio (el mismo `sonido` y el mismo 🔊/🔇 que el Duelo, en el canvas).
  function tirachinas(canvas, op) {
    const M = window.Matter;
    const WW = 760, GY = 380, SX = 120, SY = 300, MAXPULL = 80, POWER = 0.175, VX0 = 20, VX1 = 740, VY0 = 70, VY1 = 420;   // a la vista: x 20-740, y 70-420 (torres de 3 pisos)
    const MAT = {
      wood: { density: 0.0016, hp: 6, fill: '#C08A4E', line: '#8A5A2B', pts: 5 },
      hay: { density: 0.0007, hp: 3, fill: '#E6C15A', line: '#B8902E', pts: 3 },
      stone: { density: 0.004, hp: 16, fill: '#9AA3AB', line: '#6E7A85', pts: 8 },
    };
    const P_ZORRO = 50, P_GALLINA = 100;
    // [material, x, y, ancho, alto] (centro) o ['f', x, y, radio] (zorro); gallinas: w blanca, b marrón, k negra
    const NIVELES = [
      { hens: 'www', parts: [['wood', 540, 340, 14, 80], ['wood', 620, 340, 14, 80], ['wood', 580, 293, 110, 14], ['f', 580, 272, 13], ['f', 580, 366, 12]] },
      { hens: 'wwb', parts: [['hay', 520, 355, 40, 40], ['hay', 520, 315, 40, 40], ['hay', 600, 355, 40, 40], ['hay', 600, 315, 40, 40], ['wood', 560, 288, 140, 14], ['f', 560, 268, 13], ['wood', 650, 340, 14, 80], ['wood', 700, 340, 14, 80], ['wood', 675, 293, 70, 14], ['f', 675, 366, 12], ['f', 675, 272, 12]] },
      { hens: 'wbk', parts: [['stone', 500, 360, 30, 40], ['stone', 620, 360, 30, 40], ['wood', 560, 333, 160, 14], ['f', 560, 366, 12], ['wood', 515, 290, 14, 72], ['wood', 605, 290, 14, 72], ['wood', 560, 247, 110, 14], ['f', 560, 312, 12], ['hay', 560, 227, 36, 26], ['f', 560, 200, 12]] },
      { hens: 'wkbw', parts: [['wood', 480, 355, 40, 40], ['wood', 520, 355, 40, 40], ['wood', 560, 355, 40, 40], ['wood', 600, 355, 40, 40], ['wood', 640, 355, 40, 40], ['wood', 500, 315, 40, 40], ['f', 540, 320, 13], ['wood', 580, 315, 40, 40], ['wood', 620, 315, 40, 40], ['wood', 520, 275, 40, 40], ['wood', 600, 275, 40, 40], ['f', 560, 280, 13], ['wood', 560, 235, 40, 40], ['f', 560, 205, 12], ['f', 690, 366, 12]] },
      { hens: 'wbkkw', parts: [['stone', 460, 340, 20, 80], ['stone', 540, 340, 20, 80], ['stone', 500, 293, 120, 14], ['f', 500, 366, 12], ['wood', 620, 340, 14, 80], ['wood', 700, 340, 14, 80], ['wood', 660, 293, 110, 14], ['f', 660, 366, 12], ['stone', 475, 252, 20, 68], ['stone', 525, 252, 20, 68], ['stone', 500, 212, 80, 14], ['f', 500, 270, 12], ['hay', 660, 266, 40, 40], ['f', 660, 236, 12], ['wood', 580, 260, 14, 60], ['f', 580, 215, 12]] },
    ];
    const NL = NIVELES.length;
    const nombreNivel = (n) => (n < NL ? `Nivel ${n + 1}` : `Infinito ${n - NL + 1}`);
    function azar(semilla) {   // mulberry32: el mismo nivel infinito sale igual al repetirlo
      return () => {
        semilla = (semilla + 0x6D2B79F5) | 0;
        let x = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
        x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
        return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
      };
    }
    /** Nivel infinito n (≥ NL): arcos, pilas y búnkeres de izquierda a derecha; más piedra, más pisos y más gallinas especiales con d. */
    function generar(n) {
      const d = n - NL + 1, R = azar(n * 7919 + 13), ps = [];
      const mat = () => { const r = R(), st = Math.min(0.45, 0.04 + d * 0.05), hy = Math.max(0.12, 0.35 - d * 0.03); return r < st ? 'stone' : r < st + hy ? 'hay' : 'wood'; };
      const maxPisos = Math.min(3, 1 + Math.floor(d / 3));
      let x = 430 + R() * 30;
      for (;;) {
        const k = R(), tipo = k < 0.45 ? 'arco' : k < 0.75 ? 'pila' : 'bunker', w = tipo === 'arco' ? 110 : tipo === 'pila' ? 40 : 84;
        if (x + w > 740) break;
        const cx = x + w / 2;
        if (tipo === 'arco') {
          const pisos = Math.min(maxPisos, Math.max(1 + Math.floor(d / 6), 1 + Math.floor(R() * maxPisos)));
          let base = GY;
          for (let f = 0; f < pisos; f++) {
            const m = mat(), techo = mat();
            ps.push([m, cx - 40, base - 40, 14, 80], [m, cx + 40, base - 40, 14, 80], [techo, cx, base - 87, 110, 14]);
            if (R() < 0.75) ps.push(['f', cx, base - 13, 12]);
            base -= 94;
          }
          ps.push(['f', cx, base - 13, 12]);
        } else if (tipo === 'pila') {
          const h = 2 + Math.floor(R() * Math.min(3, 1 + d / 2));
          for (let i = 0; i < h; i++) ps.push([mat(), cx, GY - 18 - 36 * i, 36, 36]);
          ps.push(['f', cx, GY - 36 * h - 13, 12]);
        } else {
          const m = R() < 0.6 ? 'stone' : mat();
          ps.push([m, cx - 32, GY - 25, 20, 50], [m, cx + 32, GY - 25, 20, 50], [mat(), cx, GY - 57, 84, 14], ['f', cx, GY - 13, 12]);
          if (R() < 0.5) ps.push([mat(), cx, GY - 82, 36, 36]);
        }
        x += w + 14 + R() * 16;
      }
      const nz = ps.filter((q) => q[0] === 'f').length, bolsa = 'wwbk' + (d > 3 ? 'kb' : '');
      const cuantas = Math.min(8, Math.max(3, nz + (d < 4 ? 1 : 0)));
      let hens = '';
      for (let i = 0; i < cuantas; i++) hens += i === 0 ? 'w' : bolsa[Math.floor(R() * bolsa.length)];
      return { hens, parts: ps };
    }

    // Efectos de sonido (Web Audio, con `sonido` del Duelo: mismo contexto y mismo ajuste de silencio)
    let goma = null, ultSfx = 0, nSfx = 0;
    const ruidos = {};
    const ruidoBuf = (a) => ruidos[a.sampleRate] || (ruidos[a.sampleRate] = sonido.ruido(a, 1));
    function env(a, nodo, t0, pico, ata, cae) {
      const ga = a.createGain();
      ga.gain.setValueAtTime(0.0001, t0); ga.gain.exponentialRampToValueAtTime(pico, t0 + ata); ga.gain.exponentialRampToValueAtTime(0.0001, t0 + ata + cae);
      nodo.connect(ga).connect(a.destination);
    }
    function nz(a, t0, seg, tipo, f, q, pico, ata, cae, f2) {
      const n = a.createBufferSource(); n.buffer = ruidoBuf(a);
      const bq = a.createBiquadFilter(); bq.type = tipo; bq.frequency.setValueAtTime(f, t0);
      if (f2) bq.frequency.exponentialRampToValueAtTime(f2, t0 + ata + cae);
      bq.Q.value = q; n.connect(bq); env(a, bq, t0, pico, ata, cae); n.start(t0); n.stop(t0 + seg);
    }
    function tono(a, t0, tipo, f, f2, pico, ata, cae) {
      const o = a.createOscillator(); o.type = tipo; o.frequency.setValueAtTime(f, t0);
      if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + ata + cae);
      env(a, o, t0, pico, ata, cae); o.start(t0); o.stop(t0 + ata + cae + 0.05);
    }
    // Como mucho 13 golpes por segundo: que una torre al caer no sea un muro de ruido
    const cabe = () => { const n = performance.now(); if (n - ultSfx > 1000) { ultSfx = n; nSfx = 0; } return ++nSfx < 14; };
    const SFX = {
      cacareo(a, t0) { tono(a, t0, 'square', 700, 1100, 0.08, 0.01, 0.06); tono(a, t0 + 0.08, 'square', 900, 600, 0.07, 0.01, 0.09); nz(a, t0, 0.2, 'bandpass', 1800, 4, 0.05, 0.005, 0.12); },
      goma(a, t0) { tono(a, t0, 'sawtooth', 180, 90, 0.18, 0.005, 0.25); nz(a, t0, 0.3, 'bandpass', 900, 1, 0.25, 0.005, 0.22, 300); },
      zas(a, t0) { nz(a, t0, 0.5, 'bandpass', 600, 2, 0.35, 0.04, 0.35, 2400); },
      golpe(a, t0, m, v) {
        const p = Math.min(0.6, 0.08 + v * 0.05);
        if (m === 'wood') { tono(a, t0, 'triangle', 220 + Math.random() * 60, 140, p, 0.002, 0.12); nz(a, t0, 0.15, 'bandpass', 900, 3, p * 0.7, 0.002, 0.08); }
        else if (m === 'stone') { tono(a, t0, 'square', 420 + Math.random() * 80, 300, p * 0.4, 0.001, 0.06); nz(a, t0, 0.12, 'highpass', 2500, 1, p * 0.6, 0.001, 0.06); }
        else if (m === 'hay') nz(a, t0, 0.25, 'bandpass', 2200, 0.8, p * 0.6, 0.01, 0.16);
        else tono(a, t0, 'sine', 160, 70, p * 0.8, 0.002, 0.12);
      },
      rotura(a, t0, m) {
        if (m === 'stone') { nz(a, t0, 0.4, 'lowpass', 2000, 1, 0.5, 0.002, 0.3, 300); tono(a, t0, 'square', 180, 60, 0.2, 0.002, 0.2); }
        else if (m === 'hay') nz(a, t0, 0.4, 'bandpass', 1800, 0.7, 0.45, 0.01, 0.3, 700);
        else { for (let i = 0; i < 4; i++) nz(a, t0 + i * 0.035, 0.1, 'bandpass', 700 + Math.random() * 900, 4, 0.4, 0.002, 0.06); tono(a, t0, 'triangle', 160, 70, 0.25, 0.002, 0.18); }
      },
      zorro(a, t0) { tono(a, t0, 'sawtooth', 900, 300, 0.12, 0.01, 0.28); nz(a, t0 + 0.05, 0.4, 'lowpass', 1500, 1, 0.3, 0.01, 0.3, 200); tono(a, t0 + 0.12, 'sine', 300, 900, 0.12, 0.01, 0.15); },
      bum(a, t0) { nz(a, t0, 1.2, 'lowpass', 3000, 0.7, 0.9, 0.003, 0.9, 120); tono(a, t0, 'sine', 110, 35, 0.8, 0.003, 0.5); },
      gana(a, t0) { [523, 659, 784, 1047].forEach((f, i) => tono(a, t0 + i * 0.12, 'triangle', f, 0, 0.22, 0.01, i === 3 ? 0.6 : 0.18)); },
      pierde(a, t0) { [392, 370, 349, 311].forEach((f, i) => tono(a, t0 + i * 0.25, 'triangle', f, i === 3 ? 250 : 0, 0.18, 0.02, i === 3 ? 0.6 : 0.22)); },
    };
    function sfx(nombre, ...args) {
      if ((nombre === 'golpe' || nombre === 'rotura') && !cabe()) return;
      const a = sonido.abrir();
      if (a) SFX[nombre](a, a.currentTime, ...args);
    }
    /** Crujido de la goma, más agudo cuanto más se tensa (k de 0 a 1). Solo suena mientras cambia la tensión: con la goma quieta, calla. */
    let kAnt = 0;
    function tensar(k) {
      const cambio = Math.abs(k - kAnt);
      if (cambio < 0.01) return;
      kAnt = k;
      const a = sonido.abrir();
      if (!a) return;
      if (!goma) {
        const o = a.createOscillator(), f = a.createBiquadFilter(), ga = a.createGain();
        o.type = 'sawtooth'; f.type = 'bandpass'; f.Q.value = 6; ga.gain.value = 0;
        o.connect(f).connect(ga).connect(a.destination); o.start();
        goma = { o, f, ga };
      }
      const t0 = a.currentTime;
      goma.o.frequency.setTargetAtTime(60 + k * 90, t0, 0.03); goma.f.frequency.setTargetAtTime(500 + k * 900, t0, 0.03);
      goma.ga.gain.cancelScheduledValues(t0);
      goma.ga.gain.setTargetAtTime(k > 0 ? 0.04 + k * 0.05 : 0, t0, 0.015);
      goma.ga.gain.setTargetAtTime(0, t0 + 0.07, 0.03);   // se apaga enseguida si el dedo deja de moverse
    }
    const soltarGoma = () => { kAnt = 0; if (goma && sonido.ac) { goma.ga.gain.cancelScheduledValues(sonido.ac.currentTime); goma.ga.gain.setTargetAtTime(0, sonido.ac.currentTime, 0.02); } };
    const BOTON_SONIDO = { x: 30, y: HUD + 24, r: 18 };

    let G, esc = 1, ox = 0, oy = 0, t = 0, acum = 0, vx0 = VX0, vx1 = VX1;   // vx0-vx1: lo que se ve del corral, de lado a lado
    let motor = null, bloques = [], zorros = [], gallinas = [], cola = [], vuela = null, especial = false;
    let est = 'apunta', nivel = 0, asentar = 0, gracia = 0, espera = 0, siguiente = null;
    let parts = [], tirar = null, inicio = null, ptsNivel = 0, espantados = 0, espNivel = 0, pista = '';

    function construir(n) {
      if (motor) { M.Events.off(motor); M.Engine.clear(motor); }
      nivel = n;
      motor = M.Engine.create();
      motor.gravity.y = 1;
      M.Composite.add(motor.world, M.Bodies.rectangle(WW / 2 + 400, GY + 60, WW + 1200, 120, { isStatic: true, friction: 0.9, label: 'ground' }));
      bloques = []; zorros = []; gallinas = []; parts = []; vuela = null; asentar = 0; gracia = 1; especial = false; tirar = null;
      const datos = n < NL ? NIVELES[n] : generar(n);
      for (const p of datos.parts) {
        let b;
        if (p[0] === 'f') {
          b = M.Bodies.circle(p[1], p[2], p[3], { density: 0.0012, friction: 0.6, restitution: 0.2, label: 'fox' });
          b.hp = 2.2; b.r = p[3]; zorros.push(b);
        } else {
          const m = MAT[p[0]];
          b = M.Bodies.rectangle(p[1], p[2], p[3], p[4], { density: m.density, friction: 0.8, restitution: 0.05, label: 'block' });
          b.mat = p[0]; b.hp = m.hp; b.w = p[3]; b.h = p[4]; bloques.push(b);
        }
        M.Composite.add(motor.world, b);
      }
      cola = [...datos.hens];
      M.Events.on(motor, 'collisionStart', golpe);
      M.Events.on(motor, 'collisionActive', aplastar);
      ptsNivel = G.puntos; espNivel = espantados;
      est = 'apunta'; pista = 'Arrastra hacia atrás y suelta';
    }
    function golpe(ev) {
      if (gracia > 0) return;
      for (const pr of ev.pairs) {
        const a = pr.bodyA, b = pr.bodyB;
        const v = M.Vector.magnitude(M.Vector.sub(a.velocity, b.velocity));
        if (v < 1.4) continue;
        if (v > 2.2) sfx('golpe', a.mat || b.mat || (a.label === 'fox' || b.label === 'fox' ? 'fox' : 'ground'), v);
        for (const [x, o] of [[a, b], [b, a]]) {
          if (x.hp === undefined) continue;
          const mf = o.isStatic ? 1.2 : Math.min(2.5, Math.max(0.5, o.mass / 3));   // lo pesado hace más daño
          x.hp -= (v - 1) * mf * (x.label === 'fox' ? 0.55 : 0.32);
        }
      }
    }
    /** Lo que se apoya encima de un zorro le sigue haciendo daño, más cuanto más pesa. */
    function aplastar(ev) {
      if (gracia > 0) return;
      for (const pr of ev.pairs) {
        for (const [f, o] of [[pr.bodyA, pr.bodyB], [pr.bodyB, pr.bodyA]]) {
          if (f.label !== 'fox' || o.isStatic || o.label === 'fox') continue;
          if (o.position.y < f.position.y - f.r * 0.3) { f.hp -= Math.min(4, o.mass) * 0.011; f.prensa = 0.3; }
        }
      }
    }
    function polvo(x, y, col, n = 12, tam = 4) {
      for (let i = 0; i < n; i++) { const a = Math.random() * TAU, s = 1 + Math.random() * 3; parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 1, t: 1, col, tam }); }
    }
    function sumar(n, x, y) { G.sumar(n); if (x !== undefined) parts.push({ x, y, vx: 0, vy: -0.6, t: 1.2, txt: '+' + n }); }
    function lanzar(v) {
      const k = cola.shift();
      const b = M.Bodies.circle(SX, SY, 14, { density: 0.004, friction: 0.5, restitution: 0.35, frictionAir: 0.002, label: 'hen' });
      b.kind = k;
      M.Body.setVelocity(b, v);
      M.Composite.add(motor.world, b);
      gallinas.push(b); vuela = b; especial = k !== 'w';
      est = 'vuela'; asentar = 0;
      soltarGoma(); sfx('goma'); sfx('cacareo');
      pista = especial ? (k === 'b' ? 'Toca para acelerar' : 'Toca para explotar') : '';
    }
    function usarEspecial() {
      if (!vuela || !especial) return;
      especial = false; pista = '';
      const c = vuela.position;
      if (vuela.kind === 'b') {
        const m = M.Vector.magnitude(vuela.velocity) || 1;
        M.Body.setVelocity(vuela, M.Vector.mult(vuela.velocity, Math.max(1.9, 16 / m)));
        polvo(c.x, c.y, '#FFF7E6', 8, 3); G.decir('¡Acelerón!', 0.6); sfx('zas');
      } else if (vuela.kind === 'k') {
        polvo(c.x, c.y, '#F2902A', 30, 6); polvo(c.x, c.y, TINTA, 16, 5); G.decir('¡Bum!', 0.6); vibrar(80); sfx('bum');
        for (const b of [...bloques, ...zorros]) {
          const d = M.Vector.sub(b.position, c), dist = M.Vector.magnitude(d);
          if (dist < 120) {
            const f = 1 - dist / 120;
            M.Body.applyForce(b, b.position, M.Vector.mult(M.Vector.normalise(d), f * 0.06 * b.mass));
            b.hp -= f * (b.label === 'fox' ? 4 : 9);
          }
        }
        M.Composite.remove(motor.world, vuela);
        gallinas = gallinas.filter((h) => h !== vuela);
        vuela = null;
      }
    }
    function acabarNivel(gana) {
      est = 'fin'; pista = ''; tirar = null;
      if (gana) {
        for (let i = 0; i < cola.length; i++) sumar(P_GALLINA);
        G.decir(cola.length ? `¡Nivel superado! +${cola.length * P_GALLINA}` : '¡Nivel superado!', 1.4);
        sfx('gana');
        espera = 1.5;
        siguiente = () => { construir(nivel + 1); G.decir(nivel === NL ? '¡Niveles infinitos!' : nombreNivel(nivel), 1.2); };
      } else {
        G.vidas--;
        vibrar(150);
        sfx('pierde');
        if (G.vidas <= 0) { G.decir('¡Se escaparon los zorros!', 2); G.acabar(1.5); siguiente = null; return; }
        G.decir('Sin gallinas: −1 vida', 1.4);
        espera = 1.5;
        siguiente = () => { G.puntos = ptsNivel; espantados = espNivel; construir(nivel); G.decir(nombreNivel(nivel), 1); };
      }
    }
    function paso60() {
      M.Engine.update(motor, 1000 / 60);
      if (gracia > 0) gracia -= 1 / 60;
      for (const b of [...bloques]) {
        if (b.hp <= 0 || b.position.y > 620) {
          M.Composite.remove(motor.world, b);
          bloques = bloques.filter((x) => x !== b);
          if (b.hp <= 0) { sfx('rotura', b.mat); polvo(b.position.x, b.position.y, MAT[b.mat].fill, 12, 5); sumar(MAT[b.mat].pts, b.position.x, b.position.y); }
        }
      }
      for (const f of [...zorros]) {
        // Si se sale de la pantalla rodando, también cuenta: ahí no se le ve ni se le puede dar.
        if (f.hp <= 0 || f.position.y > 520 || f.position.x + f.r < vx0 || f.position.x - f.r > vx1) {
          M.Composite.remove(motor.world, f);
          zorros = zorros.filter((x) => x !== f);
          sfx('zorro');
          polvo(f.position.x, f.position.y, '#E8792F', 16, 5);
          sumar(P_ZORRO, Math.max(vx0 + 24, Math.min(vx1 - 24, f.position.x)), f.position.y - 10);
          espantados++;
        }
      }
      for (const h of [...gallinas]) {
        if (h.position.x > WW + 400 || h.position.x < -200 || h.position.y > 620) {
          M.Composite.remove(motor.world, h);
          gallinas = gallinas.filter((x) => x !== h);
          if (h === vuela) vuela = null;
        }
      }
      for (const p of parts) { p.x += p.vx; p.y += p.vy; if (!p.txt) p.vy += 0.12; p.t -= 1 / 60; }
      parts = parts.filter((p) => p.t > 0);
      if (est === 'apunta' && !zorros.length) { acabarNivel(true); return; }   // el último cayó después de volver a apuntar
      if (est === 'vuela') {
        asentar += 1 / 60;
        for (const f of zorros) if (f.prensa > 0) f.prensa -= 1 / 60;
        const quieto = ![...bloques, ...zorros, ...gallinas].some((b) => b.speed > 0.25) && !zorros.some((f) => f.prensa > 0);
        if (!zorros.length && asentar > 0.8) { acabarNivel(true); return; }
        if ((asentar > 1.5 && quieto) || asentar > 9) {
          if (!zorros.length) acabarNivel(true);
          else if (!cola.length) acabarNivel(false);
          else { est = 'apunta'; vuela = null; especial = false; pista = ''; }
        }
      }
    }

    function gallina(ctx, x, y, ang, kind, r = 14) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.lineWidth = 2; ctx.strokeStyle = TINTA;
      ctx.fillStyle = '#D8402A'; ctx.beginPath(); ctx.arc(-3, -r + 1, 4.5, 0, TAU); ctx.arc(3, -r, 4.5, 0, TAU); ctx.fill();
      ctx.fillStyle = kind === 'b' ? '#B9773A' : kind === 'k' ? '#2E2A2A' : '#FFFFFF';
      ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(4, -4, 4.5, 0, TAU); ctx.fill();
      ctx.fillStyle = TINTA; ctx.beginPath(); ctx.arc(5, -4, 2, 0, TAU); ctx.fill();
      ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(8, -7); ctx.stroke();
      ctx.fillStyle = '#F2A23A'; ctx.beginPath(); ctx.moveTo(r - 2, -1); ctx.lineTo(r + 7, 2); ctx.lineTo(r - 2, 5); ctx.closePath(); ctx.fill();
      if (kind === 'k') {
        ctx.strokeStyle = '#E8B820'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-r + 2, -6); ctx.quadraticCurveTo(-r - 6, -12, -r - 2, -18); ctx.stroke();
        ctx.fillStyle = '#F2902A'; ctx.beginPath(); ctx.arc(-r - 2, -18, 2.5 + Math.sin(t * 20), 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
    function zorro(ctx, b) {
      const r = b.r;
      ctx.save(); ctx.translate(b.position.x, b.position.y); ctx.rotate(b.angle); ctx.lineWidth = 2; ctx.strokeStyle = TINTA;
      ctx.fillStyle = '#E8792F'; ctx.beginPath();
      ctx.moveTo(-r * 0.9, -r * 0.2); ctx.lineTo(-r * 0.75, -r * 1.15); ctx.lineTo(-r * 0.25, -r * 0.7); ctx.lineTo(r * 0.25, -r * 0.7); ctx.lineTo(r * 0.75, -r * 1.15); ctx.lineTo(r * 0.9, -r * 0.2);
      ctx.arc(0, 0, r * 0.92, -0.2, Math.PI + 0.2); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#FFF3E0'; ctx.beginPath(); ctx.ellipse(0, r * 0.4, r * 0.45, r * 0.38, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = TINTA;
      if (b.hp < 1.2 || b.prensa > 0) {
        ctx.lineWidth = 1.8; ctx.beginPath();
        for (const sx of [-1, 1]) { ctx.moveTo(sx * r * 0.38 - 3, -r * 0.2 - 3); ctx.lineTo(sx * r * 0.38 + 3, -r * 0.2 + 3); ctx.moveTo(sx * r * 0.38 + 3, -r * 0.2 - 3); ctx.lineTo(sx * r * 0.38 - 3, -r * 0.2 + 3); }
        ctx.stroke();
      } else { ctx.beginPath(); ctx.arc(-r * 0.38, -r * 0.2, 2.2, 0, TAU); ctx.arc(r * 0.38, -r * 0.2, 2.2, 0, TAU); ctx.fill(); }
      ctx.beginPath(); ctx.arc(0, r * 0.25, 2.2, 0, TAU); ctx.fill();
      ctx.restore();
    }
    function bloque(ctx, b) {
      const m = MAT[b.mat];
      ctx.save(); ctx.translate(b.position.x, b.position.y); ctx.rotate(b.angle);
      ctx.fillStyle = m.fill; ctx.strokeStyle = m.line; ctx.lineWidth = 2;
      rr(ctx, -b.w / 2, -b.h / 2, b.w, b.h, b.mat === 'stone' ? 3 : 2); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 1; ctx.beginPath();
      if (b.mat === 'wood') {
        if (b.w >= b.h) for (let y = -b.h / 2 + 5; y < b.h / 2; y += 6) { ctx.moveTo(-b.w / 2 + 3, y); ctx.lineTo(b.w / 2 - 3, y); }
        else for (let x = -b.w / 2 + 5; x < b.w / 2; x += 6) { ctx.moveTo(x, -b.h / 2 + 3); ctx.lineTo(x, b.h / 2 - 3); }
      }
      if (b.mat === 'hay') for (let y = -b.h / 2 + 6; y < b.h / 2; y += 7) { ctx.moveTo(-b.w / 2 + 2, y); ctx.lineTo(b.w / 2 - 2, y); }
      if (b.mat === 'stone') { ctx.moveTo(-b.w / 2 + 4, -2); ctx.lineTo(0, 3); ctx.lineTo(b.w / 2 - 6, -1); }
      ctx.stroke();
      const dmg = 1 - b.hp / m.hp;   // grietas según el daño
      if (dmg > 0.35) {
        ctx.strokeStyle = 'rgba(40,25,10,.7)'; ctx.lineWidth = 1.5; ctx.beginPath();
        ctx.moveTo(-b.w * 0.3, -b.h * 0.3); ctx.lineTo(0, 0); ctx.lineTo(b.w * 0.2, -b.h * 0.1);
        if (dmg > 0.65) { ctx.moveTo(0, 0); ctx.lineTo(-b.w * 0.1, b.h * 0.35); }
        ctx.stroke();
      }
      ctx.restore();
    }
    function horquilla(ctx, detras) {
      ctx.lineCap = 'round'; ctx.lineWidth = 9; ctx.beginPath();
      if (detras) { ctx.strokeStyle = '#7A4B20'; ctx.moveTo(SX + 4, GY); ctx.lineTo(SX + 4, SY + 30); ctx.lineTo(SX + 14, SY - 6); }
      else { ctx.strokeStyle = '#8A5A2B'; ctx.moveTo(SX, SY + 30); ctx.lineTo(SX - 10, SY - 6); }
      ctx.stroke(); ctx.lineCap = 'butt';
    }

    return partida(canvas, op, {
      icono: '🪵', titulo: '🪵 Tirachinas del corral', vidas: 3,
      lineas: ['Arrastra hacia atrás y suelta', 'para lanzar la gallina.', 'Derriba a todos los zorros.', 'Marrón: toca en vuelo y acelera.', 'Negra: toca en vuelo y explota.', 'Tiene sonido (botón 🔊).', 'Mejor con el móvil en horizontal.'],
      iniciar(g) { G = g; espantados = 0; construir(0); },
      medir(g) {
        esc = Math.min(g.W / (VX1 - VX0), (g.H - HUD - 6) / (VY1 - VY0));
        ox = (g.W - (VX1 - VX0) * esc) / 2 - VX0 * esc;
        oy = g.H - VY1 * esc;
        vx0 = -ox / esc; vx1 = (g.W - ox) / esc;
      },
      empezar(g) { sonido.abrir(); g.decir(nombreNivel(nivel), 1); },
      tocar(g, x, y) {
        if (Math.hypot(x - BOTON_SONIDO.x, y - BOTON_SONIDO.y) < BOTON_SONIDO.r + 6) {
          sonido.callar(!sonido.callado);
          if (sonido.callado) soltarGoma(); else sfx('cacareo');
          return;
        }
        if (est === 'vuela') { usarEspecial(); return; }
        if (est === 'apunta' && cola.length) { inicio = [x, y]; tirar = { x: 0, y: 0 }; }
      },
      mover(g, x, y) {
        if (!tirar) return;
        let dx = (x - inicio[0]) / esc, dy = (y - inicio[1]) / esc;
        const m = Math.hypot(dx, dy);
        if (m > MAXPULL) { dx *= MAXPULL / m; dy *= MAXPULL / m; }
        tirar = { x: dx, y: dy };
        tensar(Math.hypot(dx, dy) / MAXPULL);
      },
      levantar(g) {
        if (tirar && g.fase === 'jugando' && est === 'apunta' && Math.hypot(tirar.x, tirar.y) > 14) lanzar({ x: -tirar.x * POWER, y: -tirar.y * POWER });
        tirar = null;
        soltarGoma();
      },
      soltar() { soltarGoma(); },
      accion(g, b) { if (b === 'principal') usarEspecial(); },
      paso(g, dt) {
        t += dt;
        if (espera > 0 && (espera -= dt) <= 0 && siguiente) { const s = siguiente; siguiente = null; s(); }
        acum = Math.min(acum + dt, 0.2);
        while (acum >= 1 / 60) { paso60(); acum -= 1 / 60; }
      },
      dibujar(g) {
        const { ctx, W, H } = g;
        const cielo = ctx.createLinearGradient(0, 0, 0, H);
        cielo.addColorStop(0, '#8FCBEA'); cielo.addColorStop(1, '#E6F4EC');
        ctx.fillStyle = cielo; ctx.fillRect(0, 0, W, H);
        ctx.save(); ctx.translate(ox, oy); ctx.scale(esc, esc);
        ctx.fillStyle = 'rgba(255,255,255,.85)';
        for (const [x, y, s] of [[120, 150, 1], [380, 125, 0.8], [620, 165, 1.1]]) { rr(ctx, x - 40 * s + ((t * 4) % 900) - 100, y, 90 * s, 24 * s, 12 * s); ctx.fill(); }
        ctx.fillStyle = '#A9D18E'; ctx.beginPath(); ctx.ellipse(160, GY + 10, 300, 90, 0, Math.PI, 0); ctx.fill();
        ctx.fillStyle = '#93C47A'; ctx.beginPath(); ctx.ellipse(640, GY + 10, 320, 70, 0, Math.PI, 0); ctx.fill();
        ctx.fillStyle = '#A8743D';
        for (let x = -200; x < SX - 50; x += 22) ctx.fillRect(x, GY - 26, 6, 26);
        ctx.fillRect(-200, GY - 20, SX - 30 + 200, 4); ctx.fillRect(-200, GY - 10, SX - 30 + 200, 4);
        ctx.fillStyle = '#7DB561'; ctx.fillRect(-2000, GY, WW + 4000, 400);
        ctx.fillStyle = '#6EA553'; ctx.fillRect(-2000, GY, WW + 4000, 6);
        horquilla(ctx, true);
        const cargada = est === 'apunta' && cola.length;
        let hx = SX, hy = SY;
        if (cargada && tirar) {
          hx = SX + tirar.x; hy = SY + tirar.y;
          let px = SX, py = SY, vx = -tirar.x * POWER, vy = -tirar.y * POWER;
          const gp = motor.gravity.y * 0.001 * (1000 / 60) ** 2;
          ctx.fillStyle = 'rgba(255,255,255,.9)';
          for (let i = 0; i < 40; i++) { vy += gp; px += vx; py += vy; if (i % 4 === 3) { ctx.beginPath(); ctx.arc(px, py, 3 - i / 30, 0, TAU); ctx.fill(); } }
        }
        if (cargada) { ctx.strokeStyle = '#4A2A16'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(SX + 14, SY - 6); ctx.lineTo(hx, hy); ctx.stroke(); gallina(ctx, hx, hy, 0, cola[0]); }
        for (const b of bloques) bloque(ctx, b);
        for (const f of zorros) zorro(ctx, f);
        for (const h of gallinas) gallina(ctx, h.position.x, h.position.y, h.angle, h.kind);
        if (cargada) { ctx.strokeStyle = '#4A2A16'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(SX - 10, SY - 6); ctx.lineTo(hx, hy); ctx.stroke(); }
        horquilla(ctx, false);
        const esperan = cola.slice(cargada ? 1 : 0), paso = Math.min(24, 62 / Math.max(1, esperan.length - 1));   // hasta 7 caben entre x 86 y 24
        esperan.forEach((k, i) => gallina(ctx, SX - 34 - i * paso, GY - 12, 0, k, 11));
        for (const p of parts) {
          ctx.globalAlpha = Math.max(0, Math.min(1, p.t));
          if (p.txt) {
            ctx.font = '900 16px system-ui, -apple-system, "Segoe UI", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.strokeStyle = TINTA; ctx.lineWidth = 3; ctx.strokeText(p.txt, p.x, p.y); ctx.fillStyle = '#FFFFFF'; ctx.fillText(p.txt, p.x, p.y);
          } else { ctx.fillStyle = p.col; ctx.fillRect(p.x - p.tam / 2, p.y - p.tam / 2, p.tam, p.tam); }
        }
        ctx.globalAlpha = 1;
        ctx.restore();
        const bs = BOTON_SONIDO;
        ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.beginPath(); ctx.arc(bs.x, bs.y, bs.r, 0, TAU); ctx.fill();
        texto(ctx, sonido.callado ? '🔇' : '🔊', bs.x, bs.y + 1, 17);
        texto(ctx, nombreNivel(nivel), bs.x + bs.r + 10, bs.y, 13, 'rgba(59,42,26,.85)', 'left', 800);
        if (pista) texto(ctx, pista, W / 2, H - 14, 14, TINTA, 'center', 800);
      },
      parar() {
        if (motor) { M.Events.off(motor); M.Engine.clear(motor); }
        if (goma) { try { goma.o.stop(); } catch { /* ya parado */ } goma = null; }
      },
      huevos: () => espantados,
    });
  }


  // ---------------------------------------------------------------- Tractor a la feria
  // Conducción vista desde arriba: la gallina lleva el tractor por una carretera de cuatro carriles esquivando coches
  // (algunos cambian de carril), ovejas que cruzan y charcos de barro (resbala); los sacos de pienso dan 25 m y los
  // bidones, gasolina. Joystick analógico (a los lados gira, arriba acelera, abajo frena), flechas o arrastrar el dedo.
  // Puntos = metros. 3 vidas; sin gasolina se acaba.
  function tractor(canvas, op) {
    const VW = 360, RL = 60, RR = 300;
    let VH = 560, esc = 1, t = 0, tr, cosas = [], deco = [], parts = [], dist = 0, scroll = 0, gasolina = 100;
    let est = 'listo', pausa = 0, jx = 0, jy = 0, kx = 0, ky = 0, genT = 1, itemT = 2, decoT = 0, sacos = 0, G;
    let dedo = null;   // arrastre por la carretera: x anterior del dedo
    const teclas = {};
    const MAPA = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd' };
    const kAct = () => { kx = (teclas.r || 0) - (teclas.l || 0); ky = (teclas.d || 0) - (teclas.u || 0); };
    const kd = (ev) => { const k = MAPA[ev.code]; if (k) { teclas[k] = 1; kAct(); } };
    const ku = (ev) => { const k = MAPA[ev.code]; if (k) { teclas[k] = 0; kAct(); } };
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);

    function nuevaDeco(y) {
      const izq = Math.random() < 0.5;
      deco.push({ x: izq ? 8 + Math.random() * 40 : RR + 12 + Math.random() * 40, y, k: Math.random() < 0.6 ? 'arbol' : Math.random() < 0.5 ? 'mata' : 'flor' });
    }
    const base = () => Math.min(470, 230 + dist / 40);
    function generar() {
      const nivel = Math.min(1, dist / 6000), r = Math.random();
      if (r < 0.62) {
        const x = RL + 30 + Math.floor(Math.random() * 4) * 60;
        if (cosas.some((o) => o.k === 'coche' && Math.abs(o.x - x) < 40 && o.y < 60)) return;
        cosas.push({ k: 'coche', x, y: -60, w: 30, h: 52, v: 90 + Math.random() * 90, col: ['#3A86C8', '#E8B820', '#5E9F4A', '#8E5BB5', '#E8792F'][Math.floor(Math.random() * 5)],
          cambia: Math.random() < 0.15 + nivel * 0.3 ? (Math.random() < 0.5 ? -1 : 1) : 0, tx: x });
      } else if (r < 0.8) {
        const izq = Math.random() < 0.5;
        cosas.push({ k: 'oveja', x: izq ? RL - 10 : RR + 10, y: -30, w: 30, h: 22, vx: (izq ? 1 : -1) * (40 + Math.random() * 40), v: 0 });
      } else cosas.push({ k: 'barro', x: RL + 40 + Math.random() * (RR - RL - 80), y: -40, w: 54, h: 34, v: 0 });
    }
    function objeto() {
      const k = gasolina < 55 && Math.random() < 0.6 ? 'bidon' : Math.random() < 0.25 ? 'bidon' : 'saco';
      cosas.push({ k, x: RL + 24 + Math.random() * (RR - RL - 48), y: -30, w: 24, h: 24, v: 0 });
    }
    function chispas(x, y, col, n = 10) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, s = 40 + Math.random() * 120; parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0.6, col }); } }
    const toca = (o) => Math.abs(o.x - tr.x) < (o.w + 26) / 2 - 4 && Math.abs(o.y - tr.y) < (o.h + 44) / 2 - 6;
    function choque(o) {
      G.vidas--;
      tr.muerto = 1; est = 'choque'; pausa = 1.5; tr.vel *= 0.2;
      chispas(tr.x, tr.y, '#FFFFFF', 14); chispas(tr.x, tr.y, '#C8402A', 10);
      if (o.k === 'oveja') o.vx *= -3;
      if (G.vidas > 0) G.decir(o.k === 'oveja' ? '¡Beee!' : '¡Choque!', 1.2);
      vibrar(180);
    }

    function rTractor(ctx) {
      if (tr.inv > 0 && Math.sin(t * 25) > 0.3) return;
      ctx.save(); ctx.translate(tr.x, tr.y);
      ctx.rotate(Math.max(-0.35, Math.min(0.35, tr.vx / 700)) + (tr.muerto ? Math.sin(t * 30) * 0.2 : 0));
      ctx.lineWidth = 2; ctx.strokeStyle = '#2A1C10';
      ctx.fillStyle = '#2A2A2A'; rr(ctx, -24, 4, 12, 26, 4); ctx.fill(); rr(ctx, 12, 4, 12, 26, 4); ctx.fill();
      rr(ctx, -19, -24, 8, 14, 3); ctx.fill(); rr(ctx, 11, -24, 8, 14, 3); ctx.fill();
      ctx.fillStyle = '#555';
      for (let i = 0; i < 4; i++) { const yy = 6 + ((i * 7 + scroll * 0.6) % 26); ctx.fillRect(-24, yy, 12, 2); ctx.fillRect(12, yy, 12, 2); }
      ctx.fillStyle = '#C8402A'; rr(ctx, -11, -28, 22, 30, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#A33A1A'; rr(ctx, -8, -26, 16, 6, 2); ctx.fill();
      ctx.fillStyle = TINTA; ctx.fillRect(4, -22, 4, 8);
      ctx.fillStyle = '#E8B820'; rr(ctx, -13, 0, 26, 26, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(0, 12, 9, 0, TAU); ctx.fill(); ctx.stroke();   // la gallina
      ctx.fillStyle = '#D8402A'; ctx.beginPath(); ctx.arc(-2, 6, 3, 0, TAU); ctx.arc(2, 5, 3, 0, TAU); ctx.fill();
      ctx.fillStyle = '#F2A23A'; ctx.beginPath(); ctx.moveTo(-3, 4); ctx.lineTo(3, 4); ctx.lineTo(0, -1); ctx.fill();
      ctx.restore();
    }
    function rCoche(ctx, o) {
      ctx.save(); ctx.translate(o.x, o.y); ctx.lineWidth = 2; ctx.strokeStyle = '#2A1C10';
      ctx.fillStyle = '#222'; rr(ctx, -17, -20, 5, 11, 2); ctx.fill(); rr(ctx, 12, -20, 5, 11, 2); ctx.fill(); rr(ctx, -17, 10, 5, 11, 2); ctx.fill(); rr(ctx, 12, 10, 5, 11, 2); ctx.fill();
      ctx.fillStyle = o.col; rr(ctx, -15, -26, 30, 52, 9); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#BFE3F2'; rr(ctx, -11, -14, 22, 10, 3); ctx.fill(); rr(ctx, -11, 10, 22, 8, 3); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.3)'; rr(ctx, -9, -2, 18, 10, 3); ctx.fill();
      ctx.fillStyle = '#FFE36B'; ctx.fillRect(-12, 22, 6, 3); ctx.fillRect(6, 22, 6, 3);
      if (o.tx !== o.x) { ctx.fillStyle = Math.sin(t * 12) > 0 ? '#F2902A' : '#7A4B20'; ctx.fillRect(o.tx > o.x ? 10 : -14, -27, 4, 3); ctx.fillRect(o.tx > o.x ? 10 : -14, 24, 4, 3); }
      ctx.restore();
    }
    function rOveja(ctx, o) {
      ctx.save(); ctx.translate(o.x, o.y); if (o.vx < 0) ctx.scale(-1, 1); ctx.lineWidth = 2; ctx.strokeStyle = TINTA;
      const pata = Math.sin(t * 16) * 3;
      ctx.fillStyle = TINTA; ctx.fillRect(-9, 6 + pata, 3, 6); ctx.fillRect(5, 6 - pata, 3, 6); ctx.fillRect(-9, -12 - pata, 3, 6); ctx.fillRect(5, -12 + pata, 3, 6);
      ctx.fillStyle = '#F4F1EA'; for (const [x, y] of [[-8, -4], [0, -6], [8, -3], [-6, 4], [4, 5]]) { ctx.beginPath(); ctx.arc(x, y, 7, 0, TAU); ctx.fill(); }
      ctx.beginPath(); ctx.ellipse(0, 0, 14, 10, 0, 0, TAU); ctx.stroke();
      ctx.fillStyle = TINTA; ctx.beginPath(); ctx.ellipse(16, 0, 6, 5, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(18, -2, 1.3, 0, TAU); ctx.arc(18, 2, 1.3, 0, TAU); ctx.fill();
      ctx.restore();
    }
    function rBarro(ctx, o) {
      ctx.fillStyle = '#6B4A2A'; ctx.beginPath(); ctx.ellipse(o.x, o.y, o.w / 2, o.h / 2, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#7D5833'; ctx.beginPath(); ctx.ellipse(o.x - 6, o.y - 3, o.w / 3, o.h / 4, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.beginPath(); ctx.ellipse(o.x + 8, o.y - 5, 6, 2, 0, 0, TAU); ctx.fill();
    }
    function rSaco(ctx, o) {
      ctx.save(); ctx.translate(o.x, o.y); ctx.lineWidth = 2; ctx.strokeStyle = '#5A3414';
      ctx.fillStyle = '#E3C089'; rr(ctx, -10, -10, 20, 22, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#5A3414'; ctx.fillRect(-7, -13, 14, 4);
      ctx.fillStyle = '#FFD43B'; ctx.beginPath(); ctx.arc(0, 2, 4, 0, TAU); ctx.fill();
      ctx.restore();
    }
    function rBidon(ctx, o) {
      ctx.save(); ctx.translate(o.x, o.y); ctx.lineWidth = 2; ctx.strokeStyle = '#5A1E10';
      ctx.fillStyle = '#C8402A'; rr(ctx, -10, -11, 20, 24, 4); ctx.fill(); ctx.stroke();
      ctx.fillStyle = TINTA; ctx.fillRect(2, -15, 6, 5);
      ctx.strokeStyle = '#FFE36B'; ctx.beginPath(); ctx.moveTo(-6, -6); ctx.lineTo(6, 8); ctx.moveTo(6, -6); ctx.lineTo(-6, 8); ctx.stroke();
      ctx.restore();
    }
    function rDeco(ctx, d) {
      if (d.k === 'arbol') {
        ctx.fillStyle = 'rgba(0,0,0,.15)'; ctx.beginPath(); ctx.ellipse(d.x + 5, d.y + 6, 17, 12, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#3E7A3A'; ctx.beginPath(); ctx.arc(d.x, d.y, 16, 0, TAU); ctx.fill();
        ctx.fillStyle = '#4E9046'; ctx.beginPath(); ctx.arc(d.x - 4, d.y - 4, 9, 0, TAU); ctx.fill();
      } else if (d.k === 'mata') { ctx.fillStyle = '#5E9F4A'; ctx.beginPath(); ctx.arc(d.x, d.y, 8, 0, TAU); ctx.arc(d.x + 8, d.y + 2, 7, 0, TAU); ctx.fill(); }
      else { ctx.fillStyle = '#F2C661'; for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(d.x + (i % 2) * 10, d.y + (i >> 1) * 9, 2.5, 0, TAU); ctx.fill(); } }
    }

    return partida(canvas, op, {
      icono: '🚜', titulo: '🚜 Tractor a la feria', vidas: 3, mando: 'analogico',
      lineas: ['Joystick: a los lados giras,', 'arriba aceleras y abajo frenas.', 'Esquiva coches, ovejas y barro.', 'Los sacos dan 25 m; los bidones,', 'gasolina. ¡Que no se acabe!'],
      iniciar(g) {
        G = g;
        tr = { x: VW / 2, y: VH - 90, vx: 0, resbala: 0, inv: 0, muerto: 0, vel: 0 };
        deco = []; for (let y = -40; y < VH + 40; y += 60) nuevaDeco(y);
      },
      medir(g) { esc = g.W / VW; VH = (g.H - HUD) / esc; if (tr) tr.y = VH - 90; },
      empezar(g) { est = 'juega'; g.decir('¡A la feria!', 1.2); },
      dir(g, d) { if (!d) { jx = 0; jy = 0; } else if (d[2]) { jx = d[0]; jy = d[1]; } },   // d[2]: del joystick analógico (el teclado va aparte)
      tocar(g, x) { dedo = x; },
      mover(g, x) {
        if (dedo === null || !tr || tr.muerto || tr.resbala > 0 || est !== 'juega') return;
        tr.x = Math.max(RL + 14, Math.min(RR - 14, tr.x + (x - dedo) / esc * 1.1));
        tr.vx = (x - dedo) / esc * 30;
        dedo = x;
      },
      levantar() { if (dedo !== null && tr) tr.vx = 0; dedo = null; },
      paso(g, dt) {
        t += dt;
        for (const p of parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.t -= dt; }
        parts = parts.filter((p) => p.t > 0);
        if (est === 'choque') {
          if ((pausa -= dt) <= 0) {
            if (g.vidas <= 0 || gasolina <= 0) { est = 'fin'; g.acabar(0); return; }
            tr.muerto = 0; tr.inv = 2; tr.x = VW / 2; tr.vx = 0; tr.resbala = 0;
            cosas = cosas.filter((o) => o.y < tr.y - 160 || o.k !== 'coche');
            est = 'juega';
          }
        }
        if (est !== 'juega' && est !== 'choque') return;
        const ay = Math.max(-1, Math.min(1, jy + ky));
        const objetivo = est === 'juega' ? base() * (ay < 0 ? 1 - ay * 0.35 : 1 - ay * 0.45) : 0;
        tr.vel += (objetivo - tr.vel) * Math.min(1, dt * 2.2);
        const v = tr.vel;
        dist += v * dt / 10; scroll = (scroll + v * dt) % 40;
        g.puntos = Math.floor(dist);
        const ax = Math.max(-1, Math.min(1, jx + kx));
        if (!tr.muerto) {
          if (tr.resbala > 0) { tr.resbala -= dt; tr.vx += (Math.random() - 0.5) * 900 * dt; tr.vx += ax * 300 * dt; tr.vx *= 0.99; }
          else if (dedo === null || ax) tr.vx += (ax * 260 - tr.vx) * Math.min(1, dt * 10);
          tr.x += tr.vx * dt;
          if (tr.x < RL + 14 || tr.x > RR - 14) { tr.x = Math.max(RL + 14, Math.min(RR - 14, tr.x)); tr.vx *= -0.3; if (Math.random() < dt * 20) chispas(tr.x, tr.y + 20, '#8A6A3A', 2); }
          if (tr.inv > 0) tr.inv -= dt;
          gasolina -= dt * (2.4 + v / 300);
          if (gasolina <= 0) { gasolina = 0; tr.muerto = 1; est = 'choque'; pausa = 1.6; g.vidas = 0; g.decir('¡Sin gasolina!', 1.6); vibrar(180); }
          if (est === 'juega' && Math.random() < 0.3) parts.push({ x: tr.x + 6, y: tr.y - 22, vx: (Math.random() - 0.5) * 20, vy: 30 + Math.random() * 30, t: 0.6, col: 'rgba(90,90,90,.5)' });
        }
        if ((genT -= dt * v / 300) <= 0) { generar(); genT = Math.max(0.45, 1.5 - dist / 5000) * (0.7 + Math.random() * 0.6); }
        if ((itemT -= dt * v / 300) <= 0) { objeto(); itemT = 1.8 + Math.random() * 1.6; }
        if ((decoT -= dt * v) <= 0) { nuevaDeco(-40); decoT = 60; }
        for (const d of deco) d.y += v * dt;
        deco = deco.filter((d) => d.y < VH + 60);
        for (const o of cosas) {
          o.y += (v - (o.v || 0)) * dt;
          if (o.k === 'oveja') { o.x += o.vx * dt; if (o.x < RL - 20 || o.x > RR + 20) o.fuera = 1; }
          if (o.k === 'coche' && o.cambia && o.y > 60 && !o.movido) { o.movido = 1; o.tx = Math.max(RL + 30, Math.min(RR - 30, o.x + o.cambia * 60)); }
          if (o.k === 'coche' && o.tx !== o.x) o.x += Math.sign(o.tx - o.x) * Math.min(Math.abs(o.tx - o.x), 70 * dt);
        }
        if (!tr.muerto) {
          for (const o of cosas) {
            if (o.fuera || !toca(o)) continue;
            if (o.k === 'saco') { o.fuera = 1; sacos++; dist += 25; chispas(o.x, o.y, '#E3C089', 8); g.decir('+25 m', 0.6); }
            else if (o.k === 'bidon') { o.fuera = 1; gasolina = Math.min(100, gasolina + 38); chispas(o.x, o.y, '#C8402A', 8); g.decir('¡Gasolina!', 0.7); }
            else if (o.k === 'barro') { if (tr.resbala <= 0) { tr.resbala = 1.1; g.decir('¡Barro!', 0.7); } }
            else if (tr.inv <= 0) { choque(o); break; }
          }
        }
        cosas = cosas.filter((o) => !o.fuera && o.y < VH + 80 && o.y > -120);
      },
      dibujar(g) {
        const { ctx, W } = g;
        ctx.save(); ctx.translate(0, HUD); ctx.scale(esc, esc);
        ctx.fillStyle = '#7DB561'; ctx.fillRect(0, -HUD / esc, VW, VH + HUD / esc);
        ctx.fillStyle = '#76AE5B'; for (let y = -40 + scroll; y < VH; y += 40) ctx.fillRect(0, y, VW, 20);
        ctx.fillStyle = '#C79A5B'; ctx.fillRect(RL - 10, -HUD / esc, RR - RL + 20, VH + HUD / esc);
        ctx.fillStyle = '#5D5F63'; ctx.fillRect(RL, -HUD / esc, RR - RL, VH + HUD / esc);
        ctx.fillStyle = '#FFF8EA'; ctx.fillRect(RL + 3, -HUD / esc, 3, VH + HUD / esc); ctx.fillRect(RR - 6, -HUD / esc, 3, VH + HUD / esc);
        for (let l = 1; l < 4; l++) { const x = RL + l * 60 - 1.5; for (let y = -40 + scroll; y < VH; y += 40) ctx.fillRect(x, y, 3, 20); }
        ctx.fillStyle = '#A8743D'; for (let y = -40 + scroll; y < VH; y += 40) { ctx.fillRect(RL - 16, y, 5, 12); ctx.fillRect(RR + 11, y, 5, 12); }
        ctx.fillStyle = '#8A5A2B'; ctx.fillRect(RL - 15, -HUD / esc, 3, VH + HUD / esc); ctx.fillRect(RR + 12, -HUD / esc, 3, VH + HUD / esc);
        for (const d of deco) rDeco(ctx, d);
        for (const o of cosas) if (o.k === 'barro') rBarro(ctx, o);
        for (const o of cosas) { if (o.k === 'saco') rSaco(ctx, o); else if (o.k === 'bidon') rBidon(ctx, o); }
        for (const o of cosas) { if (o.k === 'coche') rCoche(ctx, o); else if (o.k === 'oveja') rOveja(ctx, o); }
        for (const p of parts) { ctx.globalAlpha = Math.max(0, p.t * 1.6); ctx.fillStyle = p.col; ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, TAU); ctx.fill(); }
        ctx.globalAlpha = 1;
        rTractor(ctx);
        ctx.restore();
        // Gasolina y velocidad, bajo el marcador (a la derecha queda el ✕ del diálogo)
        const bx = 12, by = HUD + 6, bw = Math.max(80, W - 150);
        ctx.fillStyle = 'rgba(255,248,234,.92)'; rr(ctx, bx - 4, by - 3, bw + 76, 22, 9); ctx.fill();
        texto(ctx, '⛽', bx + 8, by + 8, 13);
        ctx.fillStyle = '#E9DDC6'; rr(ctx, bx + 20, by + 2, bw - 22, 12, 6); ctx.fill();
        ctx.fillStyle = gasolina < 25 ? '#C8402A' : '#3E7A3A'; rr(ctx, bx + 20, by + 2, Math.max(0, (bw - 22) * gasolina / 100), 12, 6); ctx.fill();
        texto(ctx, `${Math.round((tr?.vel || 0) / 4)} km/h`, bx + bw + 36, by + 8, 12, TINTA, 'center', 800);
      },
      parar() { window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); },
      huevos: () => sacos,
    });
  }

  window.Arcade = Object.assign(window.Arcade || {}, { gallinero, picotea, pollitos, bomba, vuela, invasores, duelo, tirachinas, tractor });
})();
