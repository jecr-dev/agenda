'use strict';

const key = 'agenda-proyectos.v1';
const states = ['Activo', 'En pausa', 'Terminado'];
const $ = (id) => document.getElementById(id);
const form = $('project-form');
const dialog = $('editor');
const fields = form.elements;
let projects = [];
let editing = null;
let stored = null;
let loadFailed = false;

function element(tag, content, className) {
  const node = document.createElement(tag);
  node.textContent = content;
  if (className) node.className = className;
  return node;
}

function validDate(date) {
  if (date === '') return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date);
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === date && !date.startsWith('0000');
}

function validLink(link) {
  try {
    return ['https:', 'http:'].includes(new URL(link).protocol);
  } catch {
    return false;
  }
}

function readBackup(data) {
  if (data?.version !== 1 || !Array.isArray(data.projects)) throw Error('Formato inválido');
  const ids = new Set();
  return data.projects.map((p) => {
    if (!p || !['id', 'title', 'goal', 'next', 'status', 'review', 'notes'].every((k) => typeof p[k] === 'string') ||
        !p.id || ids.has(p.id) || !p.title.trim() || p.title.length > 150 ||
        !states.includes(p.status) || !validDate(p.review) ||
        !Array.isArray(p.tasks) || !p.tasks.every((t) => typeof t?.text === 'string' && t.text.trim() && typeof t.done === 'boolean') ||
        !Array.isArray(p.links) || !p.links.every((link) => typeof link === 'string' && validLink(link))) {
      throw Error('Proyecto inválido');
    }
    ids.add(p.id);
    const { id, title, goal, next, status, review, notes, tasks, links } = p;
    return { id, title, goal, next, status, review, notes, tasks, links };
  });
}

function persist(next, message, restore = false) {
  const notice = dialog.open ? $('editor-error') : $('notice');
  try {
    if (loadFailed && !restore) {
      notice.textContent = 'Restaura un respaldo válido para volver a guardar proyectos.';
      return false;
    }
    if (localStorage.getItem(key) !== stored) {
      notice.textContent = 'La agenda cambió en otra pestaña. Copia cualquier edición pendiente y recarga esta página.';
      return false;
    }
    const serialized = JSON.stringify({ version: 1, projects: next });
    localStorage.setItem(key, serialized);
    stored = serialized;
  } catch {
    notice.textContent = 'El navegador no pudo guardar los cambios.';
    return false;
  }
  loadFailed = false;
  projects = next;
  $('notice').textContent = message;
  render();
  return true;
}

const fold = (value) => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const dateFormat = new Intl.DateTimeFormat('es-CL', {
  dateStyle: 'medium', timeZone: 'UTC'
});

function render() {
  const term = fold($('search').value.trim());
  const status = $('filter').value;
  const visible = projects.filter((p) => (!status || p.status === status) &&
    fold([p.title, p.goal, p.next, p.notes, ...p.tasks.map((task) => task.text)].join(' ')).includes(term));
  $('count').textContent = visible.length;
  $('projects').replaceChildren(...visible.map(card));
  const empty = $('empty');
  empty.hidden = visible.length > 0;
  if (empty.hidden) return;
  if (projects.length) {
    empty.replaceChildren(element('h3', 'Sin coincidencias'), element('p', 'Prueba con otra búsqueda o cambia el estado.'));
    return;
  }
  const start = element('button', 'Crear proyecto', 'primary');
  start.onclick = () => openEditor();
  empty.replaceChildren(element('h3', 'Aún no tienes proyectos'),
    element('p', 'Crea una ficha para anotar tu objetivo, tus tareas y el próximo paso.'), start);
}

function card(project) {
  const article = element('article', '', 'card');
  const header = element('div', '', 'card-head');
  const badge = element('span', project.status, 'badge');
  badge.dataset.state = project.status;
  header.append(element('h3', project.title), badge);
  article.append(header);
  if (project.goal) article.append(element('p', project.goal));
  const next = element('div', '', 'next');
  next.append(element('strong', 'Próximo paso'), document.createTextNode(project.next || 'Por definir'));
  article.append(next);
  if (project.review) article.append(element('small', 'Revisar el ' + dateFormat.format(new Date(project.review))));
  if (project.tasks.length) {
    const complete = project.tasks.filter((task) => task.done).length;
    article.append(element('small', `${complete} de ${project.tasks.length} tareas completadas`));
  }
  const button = element('button', 'Abrir ficha', 'secondary');
  button.setAttribute('aria-label', 'Abrir ficha de ' + project.title);
  button.onclick = () => openEditor(project);
  article.append(button);
  return article;
}

function appendTask(text, done = false) {
  const row = element('div', '');
  const checkbox = element('input', '');
  checkbox.type = 'checkbox';
  checkbox.checked = done;
  checkbox.setAttribute('aria-label', 'Tarea completada');
  const input = element('input', '');
  input.type = 'text';
  input.value = text;
  input.setAttribute('aria-label', 'Descripción de la tarea');
  const remove = element('button', 'Quitar', 'secondary');
  remove.type = 'button';
  remove.onclick = () => {
    row.remove();
    $('task-input').focus();
  };
  row.append(checkbox, input, remove);
  $('tasks').append(row);
}

function showLinks() {
  const links = fields.links.value.split('\n').map((line) => line.trim()).filter(validLink);
  $('links').replaceChildren(...links.map((url) => {
    const anchor = element('a', url);
    anchor.href = url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    return anchor;
  }));
}

function openEditor(project = null) {
  editing = project;
  form.reset();
  $('editor-title').textContent = project ? 'Ficha del proyecto' : 'Nuevo proyecto';
  $('editor-error').textContent = '';
  $('remove').hidden = !project;
  $('tasks').replaceChildren();
  if (project) {
    for (const name of ['title', 'goal', 'next', 'status', 'review', 'notes']) fields[name].value = project[name];
    fields.links.value = project.links.join('\n');
    for (const task of project.tasks) appendTask(task.text, task.done);
  }
  showLinks();
  dialog.showModal();
}

function addTask() {
  const input = $('task-input');
  const text = input.value.trim();
  if (text) appendTask(text);
  input.value = '';
  input.focus();
}

$('add-task').onclick = addTask;
$('task-input').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.isComposing) {
    event.preventDefault();
    addTask();
  }
});
fields.links.addEventListener('input', showLinks);
$('new').onclick = () => openEditor();
$('close').onclick = () => dialog.close();
$('search').addEventListener('input', render);
$('filter').addEventListener('change', render);

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const project = { id: editing?.id ?? (globalThis.crypto?.randomUUID?.() || String(Date.now()) + Math.random()) };
  for (const name of ['title', 'goal', 'next', 'status', 'review', 'notes']) project[name] = fields[name].value.trim();
  project.links = fields.links.value.split('\n').map((line) => line.trim()).filter(Boolean);
  if (!project.title || !validDate(project.review) || !project.links.every(validLink)) {
    $('editor-error').textContent = 'Revisa el nombre, la fecha y que cada enlace comience con http:// o https://.';
    return;
  }
  project.tasks = Array.from($('tasks').children, (row) => ({
    done: row.children[0].checked, text: row.children[1].value.trim()
  })).filter((task) => task.text);
  const pending = $('task-input').value.trim();
  if (pending) project.tasks.push({ text: pending, done: false });
  const next = editing ? projects.map((p) => p.id === editing.id ? project : p) : [project, ...projects];
  if (persist(next, 'Proyecto guardado.')) dialog.close();
});

$('remove').onclick = () => {
  if (editing && confirm(`¿Eliminar «${editing.title}» y sus tareas y notas?`) &&
      persist(projects.filter((p) => p.id !== editing.id), 'Proyecto eliminado.')) dialog.close();
};

$('export').onclick = () => {
  if (loadFailed) return;
  const url = URL.createObjectURL(new Blob([JSON.stringify({ version: 1, projects }, null, 2)], { type: 'application/json' }));
  const link = element('a', '');
  link.href = url;
  link.download = 'respaldo-agenda.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

$('import').onclick = () => $('backup').click();
$('backup').addEventListener('change', async (event) => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  let imported;
  try {
    imported = readBackup(JSON.parse(await file.text()));
  } catch {
    $('notice').textContent = 'El archivo no es un respaldo válido de esta agenda.';
    return;
  }
  if ((projects.length || loadFailed) && !confirm(`¿Reemplazar el contenido actual por los ${imported.length} proyectos del respaldo?`)) return;
  if (persist(imported, 'Respaldo restaurado.', true)) $('export').disabled = false;
});

try {
  stored = localStorage.getItem(key);
  if (stored !== null) projects = readBackup(JSON.parse(stored));
} catch {
  loadFailed = true;
  $('export').disabled = true;
  $('notice').textContent = 'No se pudo leer la agenda local. Puedes importar un respaldo para recuperarla.';
}
render();
