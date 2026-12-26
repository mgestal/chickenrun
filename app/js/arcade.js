// Juegos → Arcade: minijuegos en canvas, sin librerías. Se carga solo al abrir un juego (cargarArcade() en comun/arcade.js).
// window.Arcade.atrapa(canvas, {record, velocidad}) y window.Arcade.carrera(canvas, {record, velocidad})
//   → {fin: Promise<{puntos, huevos, segundos} | null>, parar()}; fin se resuelve al acabar la partida
//   (o null si se para antes). velocidad: 1 = normal (Ajustes → Gamificación, 0,5-2): acelera el reloj del
//   juego; segundos son siempre los reales.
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
  function atrapa(canvas, { record = 0, velocidad = 1 } = {}) {
    let { ctx, W, H } = ajustar(canvas);
    const suelo = () => Math.max(38, H * 0.07);
    const cw = () => Math.min(Math.max(W * 0.24, 80), 130);
    const rx = () => Math.min(Math.max(W * 0.034, 11), 17);

    let fase = 'inicio';          // inicio | jugando | pausa | fin
    let puntos = 0, cogidos = 0, vidas = 3, t = 0, real = 0, siguiente = 0.6;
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
        resolver({ puntos, huevos: cogidos, segundos: Math.max(1, Math.round(real)) });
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
      if (fase === 'jugando') { real += dt; paso(dt * velocidad); }
      else t += dt * 0.3;   // solo para animar los huevos de la portada
      if (fase !== 'fin') { dibujar(); raf = requestAnimationFrame(bucle); }
    }
    raf = requestAnimationFrame(bucle);

    return {
      fin,
      parar() { if (fase !== 'fin') { fase = 'fin'; limpiar(); resolver(null); } },
    };
  }

  // ---------------------------------------------------------------- Carrera de la gallina
  /** Gallina de perfil mirando a la derecha; (x, y) = entre las patas, en el suelo. u = unidad del juego. */
  function gallina(ctx, x, y, u, paso, aire, golpe) {
    ctx.save();
    ctx.translate(x, y);
    if (golpe) { ctx.translate(0, -u * 0.7); ctx.rotate(-0.5); ctx.translate(0, u * 0.7); }
    // Patas
    ctx.strokeStyle = '#E08A1E';
    ctx.lineWidth = Math.max(2, u * 0.08);
    ctx.lineCap = 'round';
    const patas = aire ? [[-0.12, -0.2, 0.1], [0.08, -0.22, 0.25]] : [[-0.1, Math.sin(paso) * 0.28, 0], [0.1, -Math.sin(paso) * 0.28, 0]];
    for (const [px, dx, sube] of patas) {
      const pieX = (px + dx) * u, pieY = -sube * u;
      ctx.beginPath(); ctx.moveTo(px * u, -0.42 * u); ctx.lineTo(pieX, pieY); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(pieX - 0.08 * u, pieY); ctx.lineTo(pieX + 0.14 * u, pieY); ctx.stroke();
    }
    // Cola
    ctx.fillStyle = '#5E2C14';
    ctx.beginPath();
    ctx.moveTo(-0.35 * u, -0.85 * u);
    ctx.quadraticCurveTo(-0.85 * u, -1.35 * u, -0.72 * u, -1.5 * u);
    ctx.quadraticCurveTo(-0.6 * u, -1.1 * u, -0.25 * u, -1.0 * u);
    ctx.fill();
    ctx.fillStyle = '#7A3A18';
    ctx.beginPath();
    ctx.moveTo(-0.35 * u, -0.8 * u);
    ctx.quadraticCurveTo(-0.95 * u, -1.05 * u, -0.9 * u, -1.25 * u);
    ctx.quadraticCurveTo(-0.6 * u, -0.95 * u, -0.3 * u, -0.95 * u);
    ctx.fill();
    // Cuerpo
    const g = ctx.createRadialGradient(0.05 * u, -0.95 * u, 0.1 * u, 0, -0.7 * u, 0.7 * u);
    g.addColorStop(0, '#D7783E');
    g.addColorStop(1, '#9C4720');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(0, -0.72 * u, 0.55 * u, 0.4 * u, 0.08, 0, TAU); ctx.fill();
    // Cuello y cabeza
    ctx.beginPath(); ctx.ellipse(0.36 * u, -1.0 * u, 0.2 * u, 0.3 * u, 0.4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#C0612F';
    ctx.beginPath(); ctx.arc(0.46 * u, -1.24 * u, 0.22 * u, 0, TAU); ctx.fill();
    // Cresta
    ctx.fillStyle = '#D9302A';
    [[0.32, -1.45, 0.08], [0.43, -1.5, 0.095], [0.55, -1.45, 0.08]].forEach(([a, b, r]) => {
      ctx.beginPath(); ctx.arc(a * u, b * u, r * u, 0, TAU); ctx.fill();
    });
    // Barbilla
    ctx.beginPath(); ctx.ellipse(0.62 * u, -1.08 * u, 0.06 * u, 0.1 * u, 0, 0, TAU); ctx.fill();
    // Pico
    ctx.fillStyle = '#F2B233';
    ctx.beginPath();
    ctx.moveTo(0.64 * u, -1.3 * u); ctx.lineTo(0.84 * u, -1.22 * u); ctx.lineTo(0.64 * u, -1.15 * u);
    ctx.closePath(); ctx.fill();
    // Ojo
    if (golpe) {
      ctx.strokeStyle = '#2A1A0E'; ctx.lineWidth = Math.max(1.5, u * 0.04);
      const ox = 0.52 * u, oy = -1.28 * u, d = 0.05 * u;
      ctx.beginPath(); ctx.moveTo(ox - d, oy - d); ctx.lineTo(ox + d, oy + d); ctx.moveTo(ox + d, oy - d); ctx.lineTo(ox - d, oy + d); ctx.stroke();
    } else {
      ctx.fillStyle = '#2A1A0E';
      ctx.beginPath(); ctx.arc(0.52 * u, -1.28 * u, 0.05 * u, 0, TAU); ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath(); ctx.arc(0.535 * u, -1.295 * u, 0.018 * u, 0, TAU); ctx.fill();
    }
    // Ala (aletea en el aire)
    ctx.save();
    ctx.translate(-0.05 * u, -0.8 * u);
    ctx.rotate(aire ? -0.5 + Math.sin(paso * 3) * 0.5 : Math.sin(paso) * 0.08);
    ctx.fillStyle = '#7F3816';
    ctx.beginPath(); ctx.ellipse(-0.08 * u, 0.04 * u, 0.32 * u, 0.18 * u, 0.25, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(40,15,5,.35)'; ctx.lineWidth = 1;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.moveTo((-0.3 + i * 0.1) * u, 0); ctx.lineTo((-0.36 + i * 0.1) * u, 0.12 * u); ctx.stroke();
    }
    ctx.restore();
    ctx.restore();
  }

  /** Valla de madera: (x, y) = esquina inferior izquierda; w × h. */
  function valla(ctx, x, y, w, h, u) {
    const postes = Math.max(2, Math.round(w / (0.45 * u)) + 1);
    const pw = Math.max(4, u * 0.16);
    ctx.fillStyle = '#9A6B3C';
    // Travesaños
    for (const k of [0.3, 0.68]) ctx.fillRect(x, y - h * k - u * 0.06, w, u * 0.13);
    for (let i = 0; i < postes; i++) {
      const px = x + (w - pw) * (i / (postes - 1));
      ctx.fillStyle = '#B98450';
      ctx.beginPath();
      ctx.moveTo(px, y); ctx.lineTo(px, y - h + pw * 0.6); ctx.lineTo(px + pw / 2, y - h); ctx.lineTo(px + pw, y - h + pw * 0.6); ctx.lineTo(px + pw, y);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(70,40,15,.25)';
      ctx.fillRect(px + pw * 0.62, y - h + pw * 0.6, pw * 0.38, h - pw * 0.6);
    }
  }

  /** Paca de paja: (x, y) = esquina inferior izquierda. */
  function paca(ctx, x, y, w, h, u) {
    const g = ctx.createLinearGradient(0, y - h, 0, y);
    g.addColorStop(0, '#F3D77A');
    g.addColorStop(1, '#D3A93F');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x, y - h, w, h, u * 0.15) : ctx.rect(x, y - h, w, h);
    ctx.fill();
    ctx.strokeStyle = 'rgba(140,100,20,.55)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 6; i++) {
      const yy = y - h + (h * i) / 6;
      ctx.beginPath(); ctx.moveTo(x + 3, yy); ctx.lineTo(x + w - 3, yy + ((i % 2) ? 2 : -2)); ctx.stroke();
    }
    ctx.strokeStyle = '#8A5A2B';
    ctx.lineWidth = Math.max(2, u * 0.06);
    for (const k of [0.28, 0.72]) { ctx.beginPath(); ctx.moveTo(x + w * k, y - h); ctx.lineTo(x + w * k, y); ctx.stroke(); }
  }

  /** Gallinero al fondo: (x, y) = base, centro. */
  function caseta(ctx, x, y, s) {
    ctx.fillStyle = '#D9B98C';
    ctx.fillRect(x - s, y - s * 1.1, s * 2, s * 1.1);
    ctx.fillStyle = '#B5523B';
    ctx.beginPath(); ctx.moveTo(x - s * 1.25, y - s * 1.05); ctx.lineTo(x, y - s * 1.9); ctx.lineTo(x + s * 1.25, y - s * 1.05); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#7A4E2E';
    ctx.fillRect(x - s * 0.28, y - s * 0.7, s * 0.56, s * 0.7);
    ctx.fillStyle = '#F5E6C8';
    ctx.beginPath(); ctx.arc(x, y - s * 1.32, s * 0.2, 0, TAU); ctx.fill();
    // Rampa
    ctx.strokeStyle = '#8A6038'; ctx.lineWidth = Math.max(2, s * 0.1);
    ctx.beginPath(); ctx.moveTo(x + s * 0.25, y - s * 0.05); ctx.lineTo(x + s * 0.9, y + s * 0.02); ctx.stroke();
  }

  function carrera(canvas, { record = 0, velocidad = 1 } = {}) {
    let { ctx, W, H } = ajustar(canvas);
    // Todo se mide en u (la gallina mide unas 1,5 u). La carrera se ve igual en el móvil y en el ordenador.
    let u = 0, sueloY = 0, gx = 0;
    const medidas = () => {
      u = Math.max(18, Math.min(34, W / 13, H / 12));
      sueloY = Math.round(Math.min(H - 3 * u, H * 0.5 + 4 * u));
      gx = Math.max(u * 1.6, W * 0.2);
    };
    medidas();
    const GRAVEDAD = 46, SALTO = 16, CORTE = 0.45;   // u/s², u/s; al soltar pronto, la subida se corta
    const VEL_INI = 6.5, VEL_MAX = 15, ACELERA = 0.08;   // u/s y u/s por segundo de juego
    const HUEVO_P = 10, ORO_P = 50;

    let fase = 'inicio';          // inicio | jugando | pausa | choque | fin
    let t = 0, real = 0, dist = 0, cogidos = 0, bonus = 0;
    let gy = 0, vy = 0, enSuelo = true, pulsado = false, buffer = 0, zancada = 0;
    let obstaculos = [], huevos = [], textos = [], nubes = [], proximo = 6, proximoHuevo = 2, choqueT = 0;
    let ultimo = 0, raf = 0, resolver;
    const fin = new Promise((ok) => { resolver = ok; });
    for (let i = 0; i < 5; i++) nubes.push({ x: Math.random() * 1.4, y: 0.08 + Math.random() * 0.3, s: 0.6 + Math.random() * 0.8 });

    const velocidadActual = () => Math.min(VEL_MAX, VEL_INI + t * ACELERA);
    const metros = () => Math.floor(dist / 2);   // 2 u = 1 m
    const puntos = () => metros() + bonus;

    const alRedimensionar = () => { ({ ctx, W, H } = ajustar(canvas)); medidas(); };
    const empezar = () => { if (fase === 'inicio' || fase === 'pausa') { fase = 'jugando'; ultimo = 0; return true; } return false; };
    const saltar = () => {
      if (fase !== 'jugando') { empezar(); return; }
      pulsado = true;
      buffer = 0.13;   // si se pulsa un poco antes de tocar el suelo, salta al llegar
    };
    const soltar = () => { pulsado = false; };
    const abajo = (ev) => { ev.preventDefault(); saltar(); };
    const arriba = () => soltar();
    const tecla = (ev, down) => {
      if (![' ', 'ArrowUp', 'Enter', 'w', 'W'].includes(ev.key)) return;
      ev.preventDefault();
      if (down) { if (!ev.repeat) saltar(); } else soltar();
    };
    const kd = (e) => tecla(e, true), ku = (e) => tecla(e, false);
    const oculto = () => { if (document.hidden && fase === 'jugando') fase = 'pausa'; };
    canvas.addEventListener('pointerdown', abajo);
    window.addEventListener('pointerup', arriba);
    window.addEventListener('pointercancel', arriba);
    window.addEventListener('resize', alRedimensionar);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    document.addEventListener('visibilitychange', oculto);

    function limpiar() {
      cancelAnimationFrame(raf);
      canvas.removeEventListener('pointerdown', abajo);
      window.removeEventListener('pointerup', arriba);
      window.removeEventListener('pointercancel', arriba);
      window.removeEventListener('resize', alRedimensionar);
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      document.removeEventListener('visibilitychange', oculto);
    }

    /** Nuevo obstáculo a la derecha de la pantalla (x en u desde la gallina). */
    function ponerObstaculo(xu) {
      const dif = Math.min(1, t / 90);
      let o;
      if (Math.random() < 0.25) o = { tipo: 'paca', w: 1.3 + Math.random() * 0.4, h: 0.85 };
      else {
        const postes = 2 + Math.floor(Math.random() * (dif > 0.4 ? 3 : 2));
        o = { tipo: 'valla', w: 0.45 * (postes - 1) + 0.16, h: 0.8 + Math.random() * (0.35 + dif * 0.45) };
      }
      o.x = xu;
      obstaculos.push(o);
      // A veces, un huevo encima: premio por saltar bien
      if (Math.random() < 0.45) huevos.push({ x: xu + o.w / 2, y: o.h + 1.4, tipo: nuevoTipo() });
    }
    const nuevoTipo = () => (Math.random() < 0.06 ? 'oro' : Math.random() < 0.5 ? 'moreno' : 'blanco');

    function paso(dt) {
      t += dt;
      zancada += dt * velocidadActual() * 1.6;
      const v = velocidadActual();
      const dx = v * dt;
      dist += dx;
      const pantallaU = (W - gx) / u + 2;

      // Obstáculos: el hueco siguiente deja tiempo para caer y volver a saltar, más un margen al azar
      proximo -= dx;
      if (proximo <= 0) {
        ponerObstaculo(pantallaU);
        const aire = (2 * SALTO) / GRAVEDAD;
        proximo = v * (aire + 0.45 + Math.random() * Math.max(0.5, 1.6 - t * 0.008)) + 2;
      }
      // Huevos sueltos (en el suelo o en el aire), lejos de los obstáculos
      proximoHuevo -= dt;
      if (proximoHuevo <= 0) {
        proximoHuevo = 0.9 + Math.random() * 1.4;
        const lejos = obstaculos.every((o) => pantallaU < o.x - 1.5 || pantallaU > o.x + o.w + 1.5);
        if (lejos) huevos.push({ x: pantallaU, y: [0.55, 0.55, 1.8, 2.5][Math.floor(Math.random() * 4)], tipo: nuevoTipo() });
      }
      obstaculos.forEach((o) => { o.x -= dx; });
      huevos.forEach((h) => { h.x -= dx; });
      obstaculos = obstaculos.filter((o) => o.x + o.w > -3);
      huevos = huevos.filter((h) => h.x > -3 && !h.cogido);
      nubes.forEach((n) => { n.x -= dx * u * 0.05 / W; if (n.x < -0.3) { n.x = 1.2 + Math.random() * 0.3; n.y = 0.08 + Math.random() * 0.3; } });

      // Salto (altura gy en u sobre el suelo)
      buffer = Math.max(0, buffer - dt);
      if (enSuelo && buffer > 0) { vy = SALTO; enSuelo = false; buffer = 0; }
      if (!enSuelo) {
        if (!pulsado && vy > SALTO * CORTE) vy = SALTO * CORTE;
        vy -= GRAVEDAD * dt;
        gy += vy * dt;
        if (gy <= 0) { gy = 0; vy = 0; enSuelo = true; }
      }

      // Choques: caja de la gallina algo más pequeña que el dibujo (se perdonan los roces)
      const cx1 = -0.38, cx2 = 0.5, cy1 = gy, cy2 = gy + 1.2;
      for (const o of obstaculos) {
        if (o.x < cx2 && o.x + o.w > cx1 && cy1 < o.h - 0.08) {
          fase = 'choque';
          choqueT = 0;
          if (navigator.vibrate) navigator.vibrate(120);
          return;
        }
      }
      for (const h of huevos) {
        if (Math.abs(h.x - 0.1) < 0.65 && h.y > cy1 - 0.3 && h.y < cy2 + 0.45) {
          h.cogido = true;
          const p = h.tipo === 'oro' ? ORO_P : HUEVO_P;
          bonus += p;
          cogidos++;
          textos.push({ x: gx + h.x * u, y: sueloY - h.y * u - u * 0.5, s: `+${p}`, c: h.tipo === 'oro' ? '#C8920E' : '#2F7A32', vida: 0.7 });
        }
      }
      textos.forEach((s) => { s.vida -= dt; s.y -= 40 * dt; });
      textos = textos.filter((s) => s.vida > 0);
    }

    function dibujar() {
      // Cielo
      const cielo = ctx.createLinearGradient(0, 0, 0, sueloY);
      cielo.addColorStop(0, '#BFE3F7');
      cielo.addColorStop(1, '#FFF4DC');
      ctx.fillStyle = cielo;
      ctx.fillRect(0, 0, W, sueloY);
      // Sol
      ctx.fillStyle = 'rgba(255,214,102,.9)';
      ctx.beginPath(); ctx.arc(W * 0.82, sueloY * 0.22, u * 0.9, 0, TAU); ctx.fill();
      // Nubes
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      for (const n of nubes) {
        const nx = n.x * W, ny = n.y * sueloY, s = n.s * u;
        ctx.beginPath();
        ctx.arc(nx, ny, s * 0.7, 0, TAU); ctx.arc(nx + s * 0.7, ny - s * 0.25, s * 0.8, 0, TAU); ctx.arc(nx + s * 1.5, ny, s * 0.6, 0, TAU);
        ctx.fill();
      }
      // Colinas lejanas (se mueven despacio)
      const off1 = dist * u * 0.12;
      ctx.fillStyle = '#C9E3A0';
      ctx.beginPath(); ctx.moveTo(0, sueloY);
      for (let x = 0; x <= W; x += 8) ctx.lineTo(x, sueloY - u * 2.2 - Math.sin((x + off1) / 90) * u * 0.8 - Math.sin((x + off1) / 31) * u * 0.2);
      ctx.lineTo(W, sueloY); ctx.fill();
      // Gallineros al fondo
      const off2 = dist * u * 0.3;
      const cada = Math.max(W * 1.1, u * 14);
      for (let k = Math.floor(off2 / cada) - 1; k <= Math.floor((off2 + W) / cada) + 1; k++) {
        const bx = k * cada - off2 + cada * 0.4;
        caseta(ctx, bx, sueloY - u * 0.9, u * 0.75);
      }
      ctx.fillStyle = '#B2D57E';
      ctx.beginPath(); ctx.moveTo(0, sueloY);
      for (let x = 0; x <= W; x += 8) ctx.lineTo(x, sueloY - u * 0.9 - Math.sin((x + off2) / 60) * u * 0.25);
      ctx.lineTo(W, sueloY); ctx.fill();
      // Suelo: hierba y camino de tierra
      ctx.fillStyle = '#7DB548';
      ctx.fillRect(0, sueloY, W, H - sueloY);
      ctx.fillStyle = '#6AA23A';
      const off3 = (dist * u) % 18;
      for (let x = -off3; x < W; x += 18) ctx.fillRect(x, sueloY, 3, 5);
      ctx.fillStyle = '#D9B98C';
      ctx.fillRect(0, sueloY + u * 0.35, W, u * 0.9);
      ctx.fillStyle = 'rgba(140,100,60,.45)';
      const off4 = (dist * u) % 47;
      for (let x = -off4; x < W + 47; x += 47) {
        ctx.beginPath(); ctx.ellipse(x, sueloY + u * 0.6, u * 0.1, u * 0.05, 0, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.ellipse(x + 23, sueloY + u * 1.0, u * 0.07, u * 0.04, 0, 0, TAU); ctx.fill();
      }

      for (const o of obstaculos) {
        const ox = gx + o.x * u;
        if (ox > W + u * 3) continue;
        // Sombra
        ctx.fillStyle = 'rgba(60,80,30,.25)';
        ctx.beginPath(); ctx.ellipse(ox + o.w * u / 2, sueloY + 2, o.w * u * 0.6, u * 0.1, 0, 0, TAU); ctx.fill();
        (o.tipo === 'paca' ? paca : valla)(ctx, ox, sueloY + 1, o.w * u, o.h * u, u);
      }
      const rx = u * 0.27;
      for (const h of huevos) huevo(ctx, gx + h.x * u, sueloY - h.y * u, rx, h.tipo, t);

      // Sombra de la gallina (se encoge al saltar)
      const sh = Math.max(0.35, 1 - gy / 4);
      ctx.fillStyle = 'rgba(60,80,30,.3)';
      ctx.beginPath(); ctx.ellipse(gx + u * 0.05, sueloY + 2, u * 0.55 * sh, u * 0.12 * sh, 0, 0, TAU); ctx.fill();
      gallina(ctx, gx, sueloY - gy * u, u, zancada, !enSuelo, fase === 'choque' || fase === 'fin');
      if (fase === 'choque' || fase === 'fin') {
        ctx.fillStyle = '#F6C933';
        for (let i = 0; i < 4; i++) {
          const a = choqueT * 5 + i * TAU / 4;
          estrella(ctx, gx + u * 0.45 + Math.cos(a) * u * 0.5, sueloY - gy * u - u * 1.75 + Math.sin(a) * u * 0.18, u * 0.16);
        }
      }

      for (const tx of textos) {
        ctx.globalAlpha = Math.min(1, tx.vida * 2);
        texto(ctx, tx.s, tx.x, tx.y, 20, tx.c);
        ctx.globalAlpha = 1;
      }

      // Marcador
      ctx.fillStyle = 'rgba(255,255,255,.78)';
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(8, 8, W - 16, 40, 12) : ctx.rect(8, 8, W - 16, 40); ctx.fill();
      texto(ctx, `📏 ${metros()} m`, 20, 28, 18, '#3B2A1A', 'left', 800);
      texto(ctx, `🥚 ${cogidos}`, W / 2, 28, 18, '#3B2A1A', 'center', 800);
      texto(ctx, `🏆 ${Math.max(record, puntos())}`, W - 20, 28, 16, '#6B5640', 'right', 700);
      if (fase === 'jugando' || fase === 'choque') texto(ctx, `${puntos()} puntos`, W / 2, Math.min(H - 20, sueloY + u * 2.4), Math.min(26, u * 0.85), 'rgba(255,255,255,.9)', 'center', 800);

      if (fase === 'inicio' || fase === 'pausa') {
        ctx.fillStyle = 'rgba(59,42,26,.55)';
        ctx.fillRect(0, 0, W, H);
        const cx = W / 2, cy = H * 0.36;
        texto(ctx, fase === 'pausa' ? '⏸️ Pausa' : '🐔 Carrera de la gallina', cx, cy - 60, Math.min(30, W * 0.07), '#FFFFFF', 'center', 800);
        if (fase === 'inicio') {
          texto(ctx, 'Toca la pantalla (o espacio / ↑) para saltar.', cx, cy - 10, 15, '#FFFFFF', 'center', 500);
          texto(ctx, 'Si sueltas pronto, el salto es más corto.', cx, cy + 12, 15, '#FFFFFF', 'center', 500);
          huevo(ctx, cx - 45, cy + 52, 11, 'blanco', t);
          huevo(ctx, cx + 45, cy + 52, 11, 'oro', t);
          texto(ctx, `+${HUEVO_P}`, cx - 45, cy + 80, 15, '#FFFFFF');
          texto(ctx, `+${ORO_P}`, cx + 45, cy + 80, 15, '#FFE27A');
          texto(ctx, 'Cada metro, un punto. No choques con las vallas.', cx, cy + 108, 15, '#FFFFFF', 'center', 500);
        }
        texto(ctx, fase === 'pausa' ? 'Toca para seguir' : 'Toca para empezar', cx, cy + 150, 20, '#FFE27A', 'center', 800);
      }
    }

    function bucle() {
      if (fase === 'fin') return;
      const ahora = performance.now();
      const dt = ultimo ? Math.max(0, Math.min(0.05, (ahora - ultimo) / 1000)) : 0;
      ultimo = ahora;
      if (fase === 'jugando') { real += dt; paso(dt * velocidad); }
      else if (fase === 'choque') {
        choqueT += dt;
        if (choqueT > 0.8) {
          fase = 'fin';
          limpiar();
          dibujar();
          resolver({ puntos: puntos(), huevos: cogidos, segundos: Math.max(1, Math.round(real)) });
          return;
        }
      } else { t += dt * 0.3; zancada += dt * 6; }
      dibujar();
      raf = requestAnimationFrame(bucle);
    }
    raf = requestAnimationFrame(bucle);

    return {
      fin,
      parar() { if (fase !== 'fin') { fase = 'fin'; limpiar(); resolver(null); } },
    };
  }

  window.Arcade = Object.assign(window.Arcade || {}, { atrapa, carrera });
})();
