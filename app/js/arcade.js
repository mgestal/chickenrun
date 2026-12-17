// Juegos → Arcade: minijuegos en canvas, sin librerías. Se carga solo al abrir un juego (cargarArcade() en app.js).
// window.Arcade.atrapa(canvas, {record}) → {fin: Promise<{puntos, huevos, segundos} | null>, parar()}
//   fin se resuelve al acabar la partida (o null si se para antes).
'use strict';

(() => {
  const TAU = Math.PI * 2;

  /** Ajusta el canvas a su tamaño en pantalla con la densidad de píxeles del dispositivo. */
  function ajustar(canvas) {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, W: r.width, H: r.height };
  }

  // ---------------------------------------------------------------- Dibujo
  function fondo(ctx, W, H, suelo) {
    const cielo = ctx.createLinearGradient(0, 0, 0, H - suelo);
    cielo.addColorStop(0, '#BFE3F7');
    cielo.addColorStop(1, '#FFF4DC');
    ctx.fillStyle = cielo;
    ctx.fillRect(0, 0, W, H);
    // Colinas
    ctx.fillStyle = '#B9D98A';
    ctx.beginPath();
    ctx.moveTo(0, H - suelo);
    for (let x = 0; x <= W; x += 8) ctx.lineTo(x, H - suelo - 26 - Math.sin(x / 70) * 14 - Math.sin(x / 23) * 4);
    ctx.lineTo(W, H - suelo);
    ctx.fill();
    // Valla
    ctx.strokeStyle = '#E8D3B0';
    ctx.lineWidth = 4;
    const yv = H - suelo - 20;
    ctx.beginPath();
    ctx.moveTo(0, yv); ctx.lineTo(W, yv);
    ctx.moveTo(0, yv + 9); ctx.lineTo(W, yv + 9);
    for (let x = 12; x < W; x += 34) { ctx.moveTo(x, yv - 8); ctx.lineTo(x, H - suelo); }
    ctx.stroke();
    // Hierba
    ctx.fillStyle = '#7DB548';
    ctx.fillRect(0, H - suelo, W, suelo);
    ctx.fillStyle = '#6AA23A';
    for (let x = 0; x < W; x += 9) ctx.fillRect(x, H - suelo, 3, 4 + (x * 7 % 5));
  }

  function huevo(ctx, x, y, rx, tipo, t) {
    const ry = rx * 1.28;
    ctx.save();
    ctx.translate(x, y);
    const g = ctx.createRadialGradient(-rx * 0.35, -ry * 0.4, rx * 0.15, 0, 0, ry * 1.1);
    if (tipo === 'oro') { g.addColorStop(0, '#FFF6C2'); g.addColorStop(0.5, '#F6C933'); g.addColorStop(1, '#C8920E'); }
    else if (tipo === 'podrido') { g.addColorStop(0, '#C9CF9A'); g.addColorStop(0.6, '#8E9A4E'); g.addColorStop(1, '#5D6830'); }
    else if (tipo === 'moreno') { g.addColorStop(0, '#F6DEC0'); g.addColorStop(0.6, '#D9A877'); g.addColorStop(1, '#B07C4C'); }
    else { g.addColorStop(0, '#FFFFFF'); g.addColorStop(0.65, '#F3EEE4'); g.addColorStop(1, '#D8CFBF'); }
    ctx.fillStyle = g;
    ctx.beginPath();
    // Forma de huevo: más estrecho arriba
    ctx.moveTo(0, -ry);
    ctx.bezierCurveTo(rx * 0.95, -ry, rx, ry * 0.2, rx, ry * 0.35);
    ctx.bezierCurveTo(rx, ry * 0.85, rx * 0.55, ry, 0, ry);
    ctx.bezierCurveTo(-rx * 0.55, ry, -rx, ry * 0.85, -rx, ry * 0.35);
    ctx.bezierCurveTo(-rx, ry * 0.2, -rx * 0.95, -ry, 0, -ry);
    ctx.fill();
    ctx.strokeStyle = tipo === 'podrido' ? '#4A5326' : 'rgba(90,70,40,.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    if (tipo === 'podrido') {
      ctx.fillStyle = '#4A5326';
      [[-0.35, -0.2, 0.16], [0.3, 0.25, 0.12], [-0.1, 0.5, 0.1], [0.35, -0.45, 0.09]].forEach(([a, b, r]) => {
        ctx.beginPath(); ctx.arc(a * rx, b * ry, r * rx, 0, TAU); ctx.fill();
      });
      // Olor
      ctx.strokeStyle = 'rgba(95,110,40,.75)';
      ctx.lineWidth = 1.6;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        for (let k = 0; k <= 10; k++) {
          const yy = -ry - 4 - k * 1.6;
          const xx = i * rx * 0.55 + Math.sin(k * 0.9 + t * 6 + i) * 2.5;
          k ? ctx.lineTo(xx, yy) : ctx.moveTo(xx, yy);
        }
        ctx.stroke();
      }
    }
    if (tipo === 'oro') {
      ctx.fillStyle = '#FFFFFF';
      const s = 0.5 + 0.5 * Math.sin(t * 8);
      ctx.globalAlpha = 0.6 + 0.4 * s;
      estrella(ctx, rx * 0.9, -ry * 0.75, 2.5 + 2 * s);
      estrella(ctx, -rx * 0.7, ry * 0.2, 1.5 + 1.5 * (1 - s));
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  function estrella(ctx, x, y, r) {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, rr = i % 2 ? r * 0.35 : r;
      ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
  }

  function cesta(ctx, x, y, w, h, golpe) {
    ctx.save();
    ctx.translate(x + (golpe > 0 ? Math.sin(golpe * 60) * 4 : 0), y);
    // Asa
    ctx.strokeStyle = '#8A5A2B';
    ctx.lineWidth = Math.max(3, w * 0.05);
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.36, h * 0.85, 0, Math.PI, TAU);
    ctx.stroke();
    // Cuerpo
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, golpe > 0 ? '#C76B4E' : '#C9904F');
    g.addColorStop(1, golpe > 0 ? '#8E3D2A' : '#8E5D2C');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-w / 2, 0);
    ctx.lineTo(w / 2, 0);
    ctx.lineTo(w * 0.38, h);
    ctx.lineTo(-w * 0.38, h);
    ctx.closePath();
    ctx.fill();
    // Mimbre
    ctx.strokeStyle = 'rgba(70,40,15,.45)';
    ctx.lineWidth = 1.2;
    for (let i = 1; i < 4; i++) {
      const yy = (h * i) / 4, k = 0.5 - 0.12 * (i / 4);
      ctx.beginPath(); ctx.moveTo(-w * k, yy); ctx.lineTo(w * k, yy); ctx.stroke();
    }
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath(); ctx.moveTo(i * w * 0.14, 0); ctx.lineTo(i * w * 0.105, h); ctx.stroke();
    }
    // Borde
    ctx.fillStyle = '#A8733B';
    ctx.fillRect(-w / 2 - 3, -4, w + 6, 7);
    ctx.restore();
  }

  function texto(ctx, s, x, y, tam, color = '#3B2A1A', alinear = 'center', peso = 700) {
    ctx.font = `${peso} ${tam}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    ctx.textAlign = alinear;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
  }

  // ---------------------------------------------------------------- Atrapa huevos
  function atrapa(canvas, { record = 0 } = {}) {
    let { ctx, W, H } = ajustar(canvas);
    const suelo = () => Math.max(38, H * 0.07);
    const cw = () => Math.min(Math.max(W * 0.24, 80), 130);
    const rx = () => Math.min(Math.max(W * 0.034, 11), 17);

    let fase = 'inicio';          // inicio | jugando | pausa | fin
    let puntos = 0, cogidos = 0, vidas = 3, t = 0, siguiente = 0.6;
    let x = W / 2, objetivo = W / 2, golpe = 0, teclas = 0;
    let huevos = [], textos = [], manchas = [];
    let ultimo = 0, raf = 0, resolver;
    const fin = new Promise((ok) => { resolver = ok; });

    const alRedimensionar = () => { ({ ctx, W, H } = ajustar(canvas)); x = Math.min(x, W); objetivo = Math.min(objetivo, W); };
    const mover = (ev) => {
      const r = canvas.getBoundingClientRect();
      objetivo = Math.max(cw() / 2, Math.min(W - cw() / 2, ev.clientX - r.left));
    };
    const tocar = (ev) => {
      ev.preventDefault();
      mover(ev);
      if (fase === 'inicio' || fase === 'pausa') { fase = 'jugando'; ultimo = 0; }
    };
    const tecla = (ev, abajo) => {
      if (ev.key === 'ArrowLeft') teclas = abajo ? -1 : (teclas === -1 ? 0 : teclas);
      else if (ev.key === 'ArrowRight') teclas = abajo ? 1 : (teclas === 1 ? 0 : teclas);
      else if (abajo && (ev.key === ' ' || ev.key === 'Enter') && fase !== 'jugando' && fase !== 'fin') { fase = 'jugando'; ultimo = 0; }
      else return;
      ev.preventDefault();
    };
    const kd = (e) => tecla(e, true), ku = (e) => tecla(e, false);
    const oculto = () => { if (document.hidden && fase === 'jugando') fase = 'pausa'; };
    canvas.addEventListener('pointerdown', tocar);
    canvas.addEventListener('pointermove', mover);
    window.addEventListener('resize', alRedimensionar);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    document.addEventListener('visibilitychange', oculto);

    function limpiar() {
      cancelAnimationFrame(raf);
      canvas.removeEventListener('pointerdown', tocar);
      canvas.removeEventListener('pointermove', mover);
      window.removeEventListener('resize', alRedimensionar);
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      document.removeEventListener('visibilitychange', oculto);
    }

    function soltar() {
      const r = rx();
      const pPodrido = Math.min(0.3, 0.1 + t * 0.003);
      const z = Math.random();
      const tipo = z < 0.05 ? 'oro' : z < 0.05 + pPodrido ? 'podrido' : Math.random() < 0.5 ? 'moreno' : 'blanco';
      const vel = Math.min(H * 1.05, H * (0.3 + t * 0.0065)) * (0.85 + Math.random() * 0.3);
      huevos.push({ x: r + 6 + Math.random() * (W - 2 * r - 12), y: -r * 1.4, vy: vel, tipo, gira: (Math.random() - 0.5) * 0.6 });
    }

    function paso(dt) {
      t += dt;
      golpe = Math.max(0, golpe - dt);
      if (teclas) objetivo = Math.max(cw() / 2, Math.min(W - cw() / 2, objetivo + teclas * W * 1.3 * dt));
      x += (objetivo - x) * Math.min(1, dt * 18);
      siguiente -= dt;
      if (siguiente <= 0) {
        soltar();
        siguiente = Math.max(0.36, 1.0 - t * 0.011) * (0.75 + Math.random() * 0.5);
      }
      const r = rx(), w = cw(), yc = H - suelo() - w * 0.5;
      for (const h of huevos) {
        const antes = h.y;
        h.y += h.vy * dt;
        // ¿Dentro de la cesta? La parte de abajo del huevo cruza el borde de la cesta entre un fotograma y el
        // siguiente (aunque vaya muy rápido) con el huevo sobre la boca.
        if (!h.fin && antes + r * 1.28 <= yc + 12 && h.y + r * 1.28 >= yc && Math.abs(h.x - x) < w / 2 - r * 0.3) {
          h.fin = true;
          if (h.tipo === 'podrido') {
            puntos = Math.max(0, puntos - 3);
            golpe = 0.35;
            textos.push({ x: h.x, y: yc - 10, s: '−3 🤢', c: '#6B7A2A', vida: 0.9 });
            if (navigator.vibrate) navigator.vibrate(80);
          } else {
            const p = h.tipo === 'oro' ? 5 : 1;
            puntos += p;
            cogidos++;
            textos.push({ x: h.x, y: yc - 10, s: `+${p}`, c: h.tipo === 'oro' ? '#C8920E' : '#2F7A32', vida: 0.7 });
          }
        } else if (!h.fin && h.y - r > H - suelo()) {
          h.fin = true;
          if (h.tipo !== 'podrido') {
            vidas--;
            manchas.push({ x: h.x, y: H - suelo() + 6, vida: 1.2, oro: h.tipo === 'oro' });
            if (navigator.vibrate) navigator.vibrate(40);
          }
        }
      }
      huevos = huevos.filter((h) => !h.fin);
      textos.forEach((s) => { s.vida -= dt; s.y -= 40 * dt; });
      textos = textos.filter((s) => s.vida > 0);
      manchas.forEach((m) => { m.vida -= dt; });
      manchas = manchas.filter((m) => m.vida > 0);
      if (vidas <= 0) {
        fase = 'fin';
        limpiar();
        dibujar();
        resolver({ puntos, huevos: cogidos, segundos: Math.max(1, Math.round(t)) });
      }
    }

    function dibujar() {
      const s = suelo(), w = cw(), r = rx();
      fondo(ctx, W, H, s);
      for (const m of manchas) {
        ctx.globalAlpha = Math.min(1, m.vida);
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath(); ctx.ellipse(m.x, m.y, r * 1.8, r * 0.55, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = m.oro ? '#F6C933' : '#F2B33D';
        ctx.beginPath(); ctx.arc(m.x, m.y - 1, r * 0.5, 0, TAU); ctx.fill();
        ctx.globalAlpha = 1;
      }
      for (const h of huevos) huevo(ctx, h.x, h.y, r, h.tipo, t);
      cesta(ctx, x, H - s - w * 0.5, w, w * 0.5, golpe);
      for (const tx of textos) {
        ctx.globalAlpha = Math.min(1, tx.vida * 2);
        texto(ctx, tx.s, tx.x, tx.y, 20, tx.c);
        ctx.globalAlpha = 1;
      }
      // Marcador
      ctx.fillStyle = 'rgba(255,255,255,.78)';
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(8, 8, W - 16, 40, 12) : ctx.rect(8, 8, W - 16, 40); ctx.fill();
      texto(ctx, `🥚 ${puntos}`, 20, 28, 20, '#3B2A1A', 'left', 800);
      texto(ctx, '❤️'.repeat(Math.max(0, vidas)) + '🤍'.repeat(Math.max(0, 3 - vidas)), W / 2, 28, 17);
      texto(ctx, `🏆 ${Math.max(record, puntos)}`, W - 20, 28, 16, '#6B5640', 'right', 700);

      if (fase === 'inicio' || fase === 'pausa') {
        ctx.fillStyle = 'rgba(59,42,26,.55)';
        ctx.fillRect(0, 0, W, H);
        const cx = W / 2, cy = H * 0.42;
        texto(ctx, fase === 'pausa' ? '⏸️ Pausa' : '🧺 Atrapa huevos', cx, cy - 70, Math.min(34, W * 0.08), '#FFFFFF', 'center', 800);
        if (fase === 'inicio') {
          huevo(ctx, cx - 70, cy - 10, 13, 'blanco', t);
          huevo(ctx, cx, cy - 10, 13, 'oro', t);
          huevo(ctx, cx + 70, cy - 10, 13, 'podrido', t);
          texto(ctx, '+1', cx - 70, cy + 22, 16, '#FFFFFF');
          texto(ctx, '+5', cx, cy + 22, 16, '#FFE27A');
          texto(ctx, '−3', cx + 70, cy + 22, 16, '#D9E79A');
          texto(ctx, 'Mueve la cesta con el dedo (o con ← →).', cx, cy + 60, 15, '#FFFFFF', 'center', 500);
          texto(ctx, 'Si se te caen 3 huevos buenos, se acaba.', cx, cy + 82, 15, '#FFFFFF', 'center', 500);
        }
        texto(ctx, fase === 'pausa' ? 'Toca para seguir' : 'Toca para empezar', cx, cy + 125, 20, '#FFE27A', 'center', 800);
      }
    }

    function bucle() {
      if (fase === 'fin') return;
      const ahora = performance.now();   // el reloj real, no la marca del fotograma
      const dt = ultimo ? Math.max(0, Math.min(0.05, (ahora - ultimo) / 1000)) : 0;   // nunca negativo (al empezar o tras una pausa, 0)
      ultimo = ahora;
      if (fase === 'jugando') paso(dt);
      else t += dt * 0.3;   // solo para animar los huevos de la portada
      if (fase !== 'fin') { dibujar(); raf = requestAnimationFrame(bucle); }
    }
    raf = requestAnimationFrame(bucle);

    return {
      fin,
      parar() { if (fase !== 'fin') { fase = 'fin'; limpiar(); resolver(null); } },
    };
  }

  window.Arcade = { atrapa };
})();
