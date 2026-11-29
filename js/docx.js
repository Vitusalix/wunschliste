// Reads lines (with their links) from a Word .docx file or pasted HTML, without extra libraries.

const decoder = new TextDecoder();

async function inflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// Minimal ZIP reader: returns a function name -> file bytes (or null).
function openZip(buffer) {
  const view = new DataView(buffer);
  let eocd = -1;
  for (let i = buffer.byteLength - 22; i >= Math.max(0, buffer.byteLength - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('not a zip file');
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const entries = new Map();
  for (let n = 0; n < count; n++) {
    if (view.getUint32(offset, true) !== 0x02014b50) break;
    const method = view.getUint16(offset + 10, true);
    const size = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const local = view.getUint32(offset + 42, true);
    const name = decoder.decode(new Uint8Array(buffer, offset + 46, nameLength));
    entries.set(name, { method, size, local });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return async (name) => {
    const entry = entries.get(name);
    if (!entry) return null;
    const start = entry.local + 30 + view.getUint16(entry.local + 26, true) + view.getUint16(entry.local + 28, true);
    const data = new Uint8Array(buffer, start, entry.size);
    if (entry.method === 0) return data;
    if (entry.method === 8) return inflate(data);
    throw new Error('unsupported zip compression');
  };
}

export async function docxLines(file) {
  const read = openZip(await file.arrayBuffer());
  const docBytes = await read('word/document.xml');
  if (!docBytes) throw new Error('no word document');
  const relBytes = await read('word/_rels/document.xml.rels');
  const links = new Map();
  if (relBytes) {
    const rels = new DOMParser().parseFromString(decoder.decode(relBytes), 'application/xml');
    for (const rel of rels.getElementsByTagName('Relationship')) {
      if ((rel.getAttribute('Type') || '').endsWith('/hyperlink')) links.set(rel.getAttribute('Id'), rel.getAttribute('Target'));
    }
  }
  const doc = new DOMParser().parseFromString(decoder.decode(docBytes), 'application/xml');
  const lines = [];
  for (const para of doc.getElementsByTagName('w:p')) {
    let text = '';
    const urls = [];
    const walk = (node) => {
      for (const child of node.childNodes) {
        if (child.nodeType !== 1) continue;
        const tag = child.nodeName;
        if (tag === 'w:t') text += child.textContent;
        else if (tag === 'w:tab' || tag === 'w:br') text += ' ';
        else if (tag === 'w:instrText') {
          const match = child.textContent.match(/HYPERLINK\s+"([^"]+)"/);
          if (match) urls.push(match[1]);
        } else {
          if (tag === 'w:hyperlink') {
            const target = links.get(child.getAttribute('r:id'));
            if (target) urls.push(target);
          }
          walk(child);
        }
      }
    };
    walk(para);
    for (const url of urls) if (/^https?:/i.test(url) && !text.includes(url)) text += ` ${url}`;
    if (text.trim()) lines.push(text.trim());
  }
  return lines;
}

const BLOCK = /^(?:ADDRESS|ARTICLE|BLOCKQUOTE|DD|DIV|DL|DT|FOOTER|H[1-6]|HEADER|LI|MAIN|OL|P|PRE|SECTION|TABLE|TBODY|TD|TH|TR|UL)$/;
const HIDDEN = /^(?:HEAD|META|NOSCRIPT|SCRIPT|STYLE|TEMPLATE|TITLE)$/;

// Pasted rich text (Google Docs, Word, note apps, web pages): one line per paragraph or list item, links kept,
// and the boxes of check lists as "[ ]" or "[x]". Everything inside one list item stays in one line.
export function htmlLines(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const lines = [];
  let text = '';
  let urls = [];
  let box = '';
  const flush = () => {
    let line = text.replace(/\s+/g, ' ').trim();
    for (const url of urls) if (!line.includes(url)) line += ` ${url}`;
    if (line.trim()) {
      lines.push(box + line.trim());
      box = '';
    }
    text = '';
    urls = [];
  };
  const walk = (node, inItem, pre) => {
    for (const child of node.childNodes) {
      if (child.nodeType === 3) {
        const parts = pre ? child.data.split('\n') : [child.data];
        parts.forEach((part, i) => { if (i) flush(); text += part; });
      }
      if (child.nodeType !== 1 || HIDDEN.test(child.tagName)) continue;
      const tag = child.tagName;
      const newItem = tag === 'LI' || child.getAttribute('role') === 'listitem';
      const list = tag === 'UL' || tag === 'OL';
      const block = BLOCK.test(tag) || newItem;
      if (block && (!inItem || newItem || list)) flush();
      else if (block || tag === 'BR') {
        if (inItem) text += ' ';
        else flush();
      }
      if (newItem) box = '';
      const ticked = child.getAttribute('role') === 'checkbox' ? child.getAttribute('aria-checked') : null;
      if (ticked !== null) box = ticked === 'true' ? '[x] ' : '[ ] ';
      if (tag === 'INPUT' && child.type === 'checkbox') box = child.hasAttribute('checked') ? '[x] ' : '[ ] ';
      if (tag === 'A' && /^https?:/i.test(child.getAttribute('href') || '')) urls.push(child.getAttribute('href'));
      walk(child, (inItem || newItem) && !(list || tag === 'TD'), pre || tag === 'PRE');
      if (block && (!inItem || newItem || list)) flush();
      else if (block) text += ' ';
      if (newItem) box = '';
    }
  };
  walk(doc.body, false, false);
  flush();
  return lines;
}
