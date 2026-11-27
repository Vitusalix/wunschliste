// Admin: invite people, share personal links, manage circles. Reservations stay hidden here too.
import { h, icon, sheet, field, busy, toast, confirmSheet, avatar } from '../ui.js';
import { sb, inviteLink } from '../supa.js';
import { state, circlesOf, loadAll } from '../store.js';

let people = null;

async function loadPeople() {
  const { data, error } = await sb.rpc('admin_people');
  if (error) throw error;
  people = data;
}

export function renderAdmin(rerender) {
  if (!state.me.is_admin) {
    return h('div', { class: 'page' }, h('p', null, 'Nur für die Verwaltung.'));
  }
  if (!people) {
    loadPeople().then(rerender).catch(() => toast('Konnte die Liste nicht laden.', 'error'));
  }
  const refresh = async () => {
    await loadPeople();
    await loadAll();
    rerender();
  };

  const add = h('button', { class: 'btn primary wide', type: 'button', onClick: () => addPerson(refresh) },
    icon('plus'), 'Person hinzufügen');

  return h('div', { class: 'page' },
    h('header', { class: 'page-head' },
      h('a', { class: 'back', href: '#/' }, icon('back'), 'Übersicht'),
      h('h1', null, 'Verwaltung')),
    h('p', { class: 'muted' }, 'Jede Person bekommt einen eigenen Link. Wer ihn öffnet, ist sofort drin, '
      + 'ohne Passwort. Schick ihn deshalb nur an die Person selbst.'),
    add,
    h('ul', { class: 'cards' }, (people || []).map((p) => personRow(p, refresh))),
    people ? null : h('p', { class: 'muted' }, 'Lädt …'),
    circlesSection(refresh));
}

function personRow(p, refresh) {
  const isMe = p.id === state.me.id;
  const circles = circlesOf(p.id).map((c) => c.name).join(', ');
  const status = p.devices
    ? `auf ${p.devices === 1 ? 'einem Gerät' : `${p.devices} Geräten`} angemeldet`
    : (p.has_link ? 'Link verschickt, noch nicht geöffnet' : 'noch kein Link');
  return h('li', { class: 'card person-admin' },
    h('div', { class: 'row' }, avatar(p.display_name),
      h('div', { class: 'grow' },
        h('div', { class: 'card-title' }, p.display_name, isMe ? ' (du)' : '', p.is_admin ? ' · Verwaltung' : ''),
        h('div', { class: 'muted small' }, status),
        circles ? h('div', { class: 'muted small' }, `Gruppen: ${circles}`) : null)),
    h('div', { class: 'row wrap' },
      h('button', { class: 'btn primary small', type: 'button', onClick: () => newLink(p, refresh) },
        icon('link'), 'Link teilen'),
      h('button', { class: 'btn ghost small', type: 'button', onClick: () => editPerson(p, refresh) }, 'Bearbeiten')));
}

async function newLink(p, refresh) {
  if (p.has_link || p.devices) {
    const ok = await confirmSheet('Neuen Link erstellen?',
      `Der alte Link von ${p.display_name} funktioniert dann nicht mehr, und Geräte, die damit angemeldet sind, `
      + 'werden abgemeldet. Den neuen Link kann die Person auf allen ihren Geräten öffnen.', 'Neuen Link erstellen');
    if (!ok) return;
  }
  const code = await busy(null, async () => {
    const { data, error } = await sb.rpc('admin_new_invite', { person: p.id });
    if (error) throw error;
    return data;
  });
  if (!code) return;
  await refresh();
  const link = inviteLink(code);
  const text = `Hallo ${p.display_name}! Hier ist dein persönlicher Link zu unserer Wunschliste `
    + `(bitte nicht weitergeben): ${link}`;
  sheet(`Link für ${p.display_name}`, () => h('div', { class: 'stack' },
    h('p', null, 'Schick diesen Link nur an die Person selbst, am besten per WhatsApp oder Signal.'),
    h('code', { class: 'link-box' }, link),
    h('div', { class: 'row wrap' },
      navigator.share ? h('button', { class: 'btn primary', type: 'button', onClick: () => {
        navigator.share({ title: 'Wunschliste', text }).catch(() => {});
      } }, 'Teilen …') : null,
      h('button', { class: 'btn ghost', type: 'button', onClick: async () => {
        try {
          await navigator.clipboard.writeText(text);
          toast('Kopiert');
        } catch {
          toast('Kopieren ging nicht, bitte von Hand markieren.', 'error');
        }
      } }, 'Kopieren')),
    h('p', { class: 'muted small' }, 'Der Link wird nur jetzt angezeigt. Später kannst du jederzeit einen neuen erstellen.')));
}

function addPerson(refresh) {
  const myCircles = circlesOf(state.me.id);
  sheet('Person hinzufügen', (close) => {
    const name = h('input', { maxlength: 40, placeholder: 'Vorname', autocomplete: 'off' });
    const circle = h('select', null, myCircles.map((c) => h('option', { value: c.id }, c.name)));
    const save = h('button', { class: 'btn primary', type: 'submit' }, 'Hinzufügen');
    const form = h('form', { class: 'stack' },
      field('Name', name, 'So sehen die anderen diese Person.'),
      myCircles.length > 1 ? field('Gruppe', circle) : null,
      h('div', { class: 'row end' }, save));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!name.value.trim()) return;
      busy(save, async () => {
        const { error } = await sb.rpc('admin_create_person', {
          name: name.value.trim(), circle: circle.value || myCircles[0].id });
        if (error) throw error;
        close(true);
        toast(`${name.value.trim()} ist dabei. Jetzt noch den Link teilen.`);
        await refresh();
      });
    });
    return form;
  });
}

function editPerson(p, refresh) {
  const isMe = p.id === state.me.id;
  const myCircles = circlesOf(state.me.id);
  const theirs = new Set(circlesOf(p.id).map((c) => c.id));
  sheet(p.display_name, (close) => {
    const name = h('input', { maxlength: 40, value: p.display_name });
    const boxes = myCircles.map((c) => ({ c, box: h('input', { type: 'checkbox', checked: theirs.has(c.id),
      disabled: isMe }) }));
    const save = h('button', { class: 'btn primary', type: 'submit' }, 'Speichern');
    const form = h('form', { class: 'stack' },
      field('Name', name),
      myCircles.length > 1 ? h('fieldset', { class: 'field' }, h('legend', { class: 'field-label' }, 'Gruppen'),
        boxes.map(({ c, box }) => h('label', { class: 'check' }, box, h('span', null, c.name)))) : null,
      h('div', { class: 'row end' },
        isMe ? null : h('button', { class: 'btn danger-ghost', type: 'button', onClick: async () => {
          const ok = await confirmSheet(`${p.display_name} entfernen?`,
            'Die Person, ihre Wunschliste, ihre Nachrichten und ihre Reservierungen werden gelöscht.', 'Entfernen', true);
          if (!ok) return;
          await busy(null, async () => {
            const { error } = await sb.rpc('admin_remove_person', { person: p.id });
            if (error) throw error;
            close(true);
            await refresh();
          });
        } }, 'Entfernen'),
        save));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      busy(save, async () => {
        if (name.value.trim() && name.value.trim() !== p.display_name) {
          const { error } = await sb.rpc('admin_rename_person', { person: p.id, name: name.value.trim() });
          if (error) throw error;
        }
        for (const { c, box } of boxes) {
          if (isMe || box.checked === theirs.has(c.id)) continue;
          const { error } = await sb.rpc('admin_set_member', { person: p.id, circle: c.id, member: box.checked });
          if (error) throw error;
        }
        close(true);
        await refresh();
      });
    });
    return form;
  });
}

function circlesSection(refresh) {
  const myCircles = circlesOf(state.me.id);
  const add = h('button', { class: 'btn ghost', type: 'button', onClick: () => {
    sheet('Neue Gruppe', (close) => {
      const name = h('input', { maxlength: 60, placeholder: 'z. B. Freunde' });
      const save = h('button', { class: 'btn primary', type: 'submit' }, 'Anlegen');
      const form = h('form', { class: 'stack' },
        field('Name der Gruppe', name, 'Nur Leute in derselben Gruppe sehen gegenseitig ihre Listen.'),
        h('div', { class: 'row end' }, save));
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        if (!name.value.trim()) return;
        busy(save, async () => {
          const { error } = await sb.rpc('admin_create_circle', { name: name.value.trim() });
          if (error) throw error;
          close(true);
          await refresh();
        });
      });
      return form;
    });
  } }, icon('plus'), 'Gruppe anlegen');
  return h('section', { class: 'group' },
    h('h2', null, 'Gruppen'),
    h('p', { class: 'muted small' }, myCircles.map((c) => c.name).join(', ') || '–'),
    h('p', { class: 'muted small' }, 'Wer in mehreren Gruppen ist, wird bei „Bearbeiten“ zugeordnet.'),
    add);
}

export function resetAdminCache() {
  people = null;
}
