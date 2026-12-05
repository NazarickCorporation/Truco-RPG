// Pequenos utilitários de DOM (sem framework).

/** h('div.classe#id', { attrs }, ...filhos) */
export function h(sel, attrs = {}, ...children) {
  const m = sel.match(/^([a-z0-9]+)?((?:[.#][\w-]+)*)$/i);
  const el = document.createElement((m && m[1]) || 'div');
  if (m && m[2]) {
    for (const part of m[2].match(/[.#][\w-]+/g) || []) {
      if (part[0] === '.') el.classList.add(part.slice(1)); else el.id = part.slice(1);
    }
  }
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { children.unshift(attrs); attrs = {}; }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className += ' ' + v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'text') el.textContent = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

/** Acrescenta filhos (aceita listas aninhadas, textos e nulos). */
export function add(el, ...children) {
  append(el, children);
  return el;
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

export function $(sel, root = document) { return root.querySelector(sel); }

let toastRoot = null;
export function toast(text, kind = 'info', ms = 3200) {
  if (!toastRoot) toastRoot = document.getElementById('toasts');
  const el = h('div.toast.' + kind, text);
  toastRoot.appendChild(el);
  setTimeout(() => el.classList.add('out'), ms - 400);
  setTimeout(() => el.remove(), ms);
}

/** Janela modal. Retorna { el, close }. */
export function modal({ title, body, actions = [], wide = false, onClose = null, closable = true, className = '' }) {
  const root = document.getElementById('overlays');
  const close = () => { wrap.remove(); if (onClose) onClose(); };
  const box = h('div.panel.modal' + (wide ? '.wide' : '') + (className ? '.' + className : ''),
    title ? h('div.modal-title', title, closable ? h('button.icon-btn.close', { title: 'Fechar', 'aria-label': 'Fechar', onclick: close }, '✕') : null) : null,
    h('div.modal-body', body),
    actions.length ? h('div.modal-actions', actions) : null);
  const wrap = h('div.modal-wrap', { onclick: (e) => { if (e.target === wrap && closable) close(); } }, box);
  root.appendChild(wrap);
  return { el: box, wrap, close };
}

export function button(label, onclick, cls = '') {
  return h('button.btn' + (cls ? '.' + cls.split(' ').join('.') : ''), { onclick }, label);
}
