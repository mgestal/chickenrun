// Sesión: pantalla de login e identidad (incluido «entrar como»).
import { api } from './api.js';
import { estado } from './estado.js';
import { refrescar } from './router.js';
import { $, $$, aviso, esc } from './util.js';

/** Tras «entrar como» o «volver»: nueva identidad y a Inicio. */
export function cambiarIdentidad(r) {
  fijarSesion(r);
  aviso(!r.real ? `De vuelta como ${r.usuario}` : r.real.id === r.id ? 'Modo usuario' : `Ahora eres ${r.usuario}`);
  if (location.hash !== '#inicio') location.hash = '#inicio';
  else refrescar();
}

export function fijarSesion(r) {
  estado.real = r.real ?? null;
  const banda = $('#suplantando');
  banda.hidden = !estado.real;
  if (estado.real) {
    banda.innerHTML = estado.real.id === r.id
      ? `<span>👀 Modo usuario</span>
      <button type="button" class="btn btn-peq" data-accion="volver">Volver a administrador</button>`
      : `<span>👀 Estás como <b>${esc(r.emoji ?? '')} ${esc(r.usuario)}</b></span>
      <button type="button" class="btn btn-peq" data-accion="volver">Volver a ${esc(estado.real.nombre)}</button>`;
  }
  estado.usuario = r.usuario;
  estado.emoji = r.emoji ?? '';
  estado.id = r.id;
  estado.admin = !!r.admin;
  estado.avatares = r.avatares ?? [];
  estado.porPagina = r.por_pagina || 30;
  pintarYo();
  $$('.menu [data-admin]').forEach((a) => { a.hidden = !estado.admin; });
}

export function pintarYo() {
  $('#yo').textContent = estado.usuario ? `${estado.emoji} ${estado.usuario}` : '';
}

export async function mostrarLogin(msg = '') {
  $$('dialog').forEach((d) => d.close());
  $('#arranque').hidden = true;
  $('#app').hidden = true;
  $('#login').hidden = false;
  $('#login-error').textContent = msg;
  const sel = $('#form-login').usuario;
  try {
    const us = await api('auth.php?accion=usuarios');
    const ultimo = localStorage.getItem('ponedero-usuario');
    sel.innerHTML = '<option value="" disabled>¿Quién eres?</option>' + us.map((u) =>
      `<option value="${esc(u.nombre)}" ${u.nombre === ultimo ? 'selected' : ''}>${esc(u.emoji)} ${esc(u.nombre)}</option>`).join('');
    if (!us.some((u) => u.nombre === ultimo)) sel.value = '';
  } catch (e) {
    $('#login-error').textContent = e.message;
  }
  (sel.value ? $('#form-login').password : sel).focus();
}
