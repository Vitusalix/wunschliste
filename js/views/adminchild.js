// Admin, children (025): a person without a phone whose list others look after ("Betreuer"). Made like any person
// (admin_create_person makes no link), then the caretakers are ticked. A caretaker must share a group with the child;
// the database checks that again every time.
import { t } from '../i18n.js';
import { h, icon, sheet, field, busy, toast } from '../ui.js';
import { sb } from '../supa.js';
import { state, circlesOf, caretakersOf, isChild } from '../store.js';
import { careNames } from './care.js';

const must = ({ data, error }) => { if (error) throw error; return data; };

// Who may look after the child: everybody in these groups, except children.
function candidates(people, circleIds, child = null) {
  const inThem = new Set(state.members.filter((m) => circleIds.includes(m.circle_id)).map((m) => m.person_id));
  return people.filter((p) => inThem.has(p.id) && p.id !== child && !isChild(p.id)); // a child has no app to do it in
}

function careBoxes(list, ticked) {
  return list.map((p) => ({ p, box: h('input', { type: 'checkbox', checked: ticked.has(p.id) }) }));
}
const boxField = (boxes) => h('fieldset', { class: 'field' }, h('legend', { class: 'field-label' }, t('Wer pflegt die Liste?')),
  boxes.length ? boxes.map(({ p, box }) => h('label', { class: 'check' }, box,
    h('span', null, p.id === state.me.id ? t('{name} (du)', { name: p.display_name }) : p.display_name)))
    : h('p', { class: 'muted small' }, t('In dieser Gruppe ist noch niemand sonst.')));

const EXPLAIN = () => h('p', { class: 'muted' }, t('Für ein Kind oder jemanden ohne Handy: Die Person bekommt keinen Link. Wen du ankreuzt, trägt in der eigenen App ihre Wünsche ein. Diese Betreuer sehen auf der Liste wie alle Schenkenden auch, was schon besorgt wird.'));

// Under "Person hinzufügen".
export function addChildButton(people, refresh) {
  return h('button', { class: 'btn ghost wide', type: 'button', onClick: () => addChild(people(), refresh) },
    icon('plus'), t('Person ohne Handy (z. B. Kind)'));
}

function addChild(people, refresh) {
  const myCircles = circlesOf(state.me.id);
  sheet(t('Person ohne Handy'), (close) => {
    const name = h('input', { maxlength: 40, placeholder: t('Vorname'), autocomplete: 'off' });
    const circle = h('select', null, myCircles.map((c) => h('option', { value: c.id }, c.name)));
    let boxes = [];
    const slot = h('div');
    const fill = () => {
      boxes = careBoxes(candidates(people, [circle.value || myCircles[0]?.id]), new Set([state.me.id]));
      slot.replaceChildren(boxField(boxes));
    };
    circle.addEventListener('change', fill);
    fill();
    const save = h('button', { class: 'btn primary', type: 'submit' }, t('Hinzufügen'));
    const form = h('form', { class: 'stack' }, EXPLAIN(),
      field(t('Name'), name, t('So sehen die anderen diese Person.')),
      myCircles.length > 1 ? field(t('Gruppe'), circle) : null,
      slot,
      h('div', { class: 'row end' }, save));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const wanted = name.value.trim();
      const carers = boxes.filter(({ box }) => box.checked).map(({ p }) => p.id);
      if (!wanted) return;
      if (!carers.length) { toast(t('Bitte kreuz an, wer die Liste pflegt.'), 'error'); return; }
      busy(save, async () => {
        const child = must(await sb.rpc('admin_create_person', { name: wanted, circle: circle.value || myCircles[0].id }));
        for (const person of carers) must(await sb.rpc('admin_set_caretaker', { child, person, cares: true }));
        close(true);
        toast(t('{name} ist dabei. Die Liste pflegen jetzt die Angekreuzten.', { name: wanted }));
        await refresh();
      });
    });
    return form;
  });
}

// In the person's row: instead of the link line.
export function childStatus(p) {
  return t('ohne Handy · gepflegt von {who}', { who: careNames(p.id) });
}

// In the person's row: change who looks after the list.
export function caretakersButton(p, people, refresh) {
  return h('button', { class: 'btn primary small', type: 'button', onClick: () => editCaretakers(p, people(), refresh) },
    icon('pen'), t('Betreuer'));
}

function editCaretakers(child, people, refresh) {
  const now = new Set(caretakersOf(child.id));
  const boxes = careBoxes(candidates(people, circlesOf(child.id).map((c) => c.id), child.id), now);
  sheet(t('Wer pflegt die Liste von {name}?', { name: child.display_name }), (close) => {
    const save = h('button', { class: 'btn primary', type: 'submit' }, t('Speichern'));
    const form = h('form', { class: 'stack' }, EXPLAIN(), boxField(boxes), h('div', { class: 'row end' }, save));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!boxes.some(({ box }) => box.checked)) { toast(t('Bitte kreuz an, wer die Liste pflegt.'), 'error'); return; }
      busy(save, async () => {
        for (const { p, box } of boxes) {
          if (box.checked !== now.has(p.id)) must(await sb.rpc('admin_set_caretaker', { child: child.id, person: p.id, cares: box.checked }));
        }
        close(true);
        await refresh();
      });
    });
    return form;
  });
}
