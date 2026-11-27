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

// Pasted rich text (Google Docs, Word, web pages): one line per paragraph/list item, links kept.
export function htmlLines(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const lines = [];
  const blocks = doc.body.querySelectorAll('p, li, h1, h2, h3, h4, div:not(:has(p, li, div)), td');
  const seen = new Set();
  for (const block of blocks) {
    if ([...seen].some((s) => s.contains(block))) continue;
    seen.add(block);
    let text = block.textContent.replace(/\s+/g, ' ').trim();
    for (const a of block.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href');
      if (/^https?:/i.test(href) && !text.includes(href)) text += ` ${href}`;
    }
    if (text) lines.push(text);
  }
  return lines;
}
