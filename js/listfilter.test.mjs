// Unit test for js/listfilter.js. Run: node js/listfilter.test.mjs
import assert from 'node:assert/strict';
import { counts, fits, visible } from './listfilter.js';

const one = (id) => ({ group: null, wishes: [{ id }] });
const blocks = [one('a'), one('b'), one('c'), { group: 'g', wishes: [{ id: 'd' }, { id: 'e' }] }, { group: 'h', wishes: [{ id: 'f' }, { id: 'g' }] }];
const taken = { a: 'me', b: 'other', e: 'other', f: 'other', g: 'me' };
const who = (wish) => taken[wish.id];
const ids = (list) => list.map((block) => block.wishes.map((wish) => wish.id).join('+'));

assert.deepEqual(counts(blocks, who, 'me'), { all: 5, free: 1, mine: 2 }, 'an or-group counts once');
assert.equal(fits(blocks[3], 'free', who, 'me'), false, 'one of the group is taken: one is enough');
assert.deepEqual(ids(visible(blocks, 'all', who, 'me', new Set())), ['a', 'b', 'c', 'd+e', 'f+g']);
assert.deepEqual(ids(visible(blocks, 'free', who, 'me', new Set())), ['c']);
assert.deepEqual(ids(visible(blocks, 'mine', who, 'me', new Set())), ['a', 'f+g'], 'a group stays whole');

// what was shown stays in its place when it is taken; what gets free joins in
const kept = new Set();
visible(blocks, 'free', who, 'me', kept);
taken.c = 'me';
delete taken.b;
assert.deepEqual(ids(visible(blocks, 'free', who, 'me', kept)), ['b', 'c']);
assert.deepEqual(counts(blocks, who, 'me'), { all: 5, free: 1, mine: 3 }, 'the numbers tell what is true now');
assert.deepEqual(ids(visible(blocks, 'free', who, 'me', new Set())), ['b'], 'picked again: cleaned up');

console.log('listfilter: all passed');
