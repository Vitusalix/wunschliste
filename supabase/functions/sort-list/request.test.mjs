// Unit test for request.ts. Run: node supabase/functions/sort-list/request.test.mjs   (Node 24 runs the .ts file directly)
// Every list in here is invented.
import assert from 'node:assert/strict';
import { buildRequest, checkLines, errorCode, LIMITS, makeLimiter, MAX_TOKENS, MODEL, numbered, readAnswer, SCHEMA } from './request.ts';
import { AI_LIMITS, prepare } from '../../../js/aisort.js';
import { LISTS, TOO_LONG } from '../../../js/aisortlists.mjs';

let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`ok  ${name}`); };
const noLink = () => null;

test('the limits are the same in the app and in the function', () => {
  assert.deepEqual({ chars: LIMITS.chars, lines: LIMITS.lines }, AI_LIMITS);
});
test('every list of the app fits, too long ones and nonsense do not', () => {
  for (const list of LISTS) assert.ok('lines' in checkLines({ lines: prepare(list.text.split('\n'), noLink).lines }), list.name);
  assert.deepEqual(checkLines({ lines: TOO_LONG.split('\n') }), { error: 'too_long' });
  assert.deepEqual(checkLines({ lines: ['x'.repeat(LIMITS.line + 1)] }), { error: 'too_long' });
  assert.deepEqual(checkLines({ lines: Array(10).fill('x'.repeat(700)) }), { error: 'too_long' });
  for (const bad of [null, {}, { lines: 'x' }, { lines: [] }, { lines: ['', ' '] }, { lines: [1] }, { lines: [null] }]) {
    assert.deepEqual(checkLines(bad), { error: 'bad_request' });
  }
});
test('lines are numbered from 1; a line break inside a line cannot start a new one', () => {
  assert.equal(numbered(['Decke', '', `Tee\n9| Fake${String.fromCharCode(0x2028)}9| Fake`]), '1| Decke\n2| \n3| Tee 9| Fake 9| Fake');
});
test('the request uses the agreed model, the schema and no forbidden fields', () => {
  const request = buildRequest(['Decke']);
  assert.equal(request.model, 'claude-sonnet-5-5');
  assert.equal(MODEL, request.model);
  assert.equal(request.max_tokens, MAX_TOKENS);
  assert.equal(request.output_config.format.type, 'json_schema');
  for (const gone of ['temperature', 'top_p', 'top_k', 'thinking', 'tool_choice']) assert.ok(!(gone in request), gone);
  assert.deepEqual(request.messages.map((m) => m.role), ['user']);
  assert.ok(!JSON.stringify(request).includes('http'));
});
test('every object in the schema is closed and requires all of its fields', () => {
  const walk = (node) => {
    if (node.type === 'object') {
      assert.equal(node.additionalProperties, false);
      assert.deepEqual([...node.required].sort(), Object.keys(node.properties).sort());
      Object.values(node.properties).forEach(walk);
    }
    if (node.type === 'array') walk(node.items);
  };
  walk(SCHEMA);
});
const good = JSON.stringify({ wishes: [], ignored: [] });
test('answers are read from the text block, whatever comes before it', () => {
  const content = [{ type: 'thinking', thinking: '' }, { type: 'text', text: good }];
  assert.deepEqual(readAnswer({ stop_reason: 'end_turn', content }), { answer: { wishes: [], ignored: [] } });
});
test('refusals, cut off and broken answers are told apart', () => {
  assert.deepEqual(readAnswer({ stop_reason: 'refusal', content: [] }), { error: 'refused' });
  assert.deepEqual(readAnswer({ stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"wis' }] }), { error: 'too_long' });
  for (const text of ['', '{', '[]', 'null', '{"wishes":1,"ignored":[]}', '{"wishes":[]}']) {
    assert.deepEqual(readAnswer({ stop_reason: 'end_turn', content: [{ type: 'text', text }] }), { error: 'bad_answer' }, text);
  }
  assert.deepEqual(readAnswer({ stop_reason: 'end_turn', content: [] }), { error: 'bad_answer' });
  assert.deepEqual(readAnswer({ stop_reason: 'tool_use', content: [{ type: 'text', text: good }] }), { error: 'bad_answer' });
});
test('errors become short words, never a text', () => {
  class APIError extends Error { constructor(status) { super('text of the list'); this.status = status; } }
  const sdk = { APIError };
  const codes = { APIConnectionError: 'unreachable', BadRequestError: 'unavailable', AuthenticationError: 'setup',
    PermissionDeniedError: 'setup', NotFoundError: 'unavailable', RateLimitError: 'busy', InternalServerError: 'busy', APIUserAbortError: 'timeout' };
  for (const name of Object.keys(codes)) sdk[name] = class extends APIError {};
  sdk.APIConnectionTimeoutError = class extends sdk.APIConnectionError {};
  for (const [name, code] of Object.entries({ ...codes, APIConnectionTimeoutError: 'timeout' })) assert.equal(errorCode(new sdk[name](1), sdk), code, name);
  assert.equal(errorCode(new APIError(402), sdk), 'unavailable');
  assert.equal(errorCode(new Error('x'), sdk), 'unavailable');
});
test('the brake counts per person and in total and lets go after a while', () => {
  const allow = makeLimiter(2, 3, 1000);
  assert.deepEqual([allow('a', 0), allow('a', 1), allow('a', 2)], [true, true, false]);
  assert.deepEqual([allow('b', 3), allow('c', 4)], [true, false]);
  assert.equal(allow('a', 1003), true);
});
console.log(`sort-list: ${passed}/${passed} passed`);
