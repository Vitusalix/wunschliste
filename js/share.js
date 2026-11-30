// What somebody shares to the app (Android "Teilen -> Wunschliste"): one wish, or a whole list for the import.
// Nothing of it may get lost: what does not fit into a single wish opens the import window with the full text.
// Pure, imports nothing, no look-behind: older iPhones cannot read it. Test: node js/share.test.mjs

export const SHARE_KEYS = ['share_url', 'share_text', 'share_title'];
const NAME = 60; // longer names are split into name and note by the import

const tidy = (text) => text.replace(/\s+/g, ' ').replace(/^[\s:;,–—-]+|[\s:;,–—-]+$/g, '').trim();

// Parts that say the same only count once: shops send the name as title and again inside the text.
function parts({ title = '', text = '', url = '' }) {
  const all = [title, text, url].map((part) => String(part || '').replace(/\r\n?/g, '\n').trim()).filter(Boolean);
  return all.filter((part, i) => !all.some((other, k) => k !== i && other.includes(part) && (other.length > part.length || k < i)));
}

function linksOf(line, findUrl) {
  const urls = [];
  let rest = line;
  for (let found = findUrl(rest); found && urls.length < 50; found = findUrl(rest)) {
    const bare = found.replace(/^https?:\/\//i, '');
    const at = rest.includes(found) ? found : bare;
    if (!rest.includes(at)) break;
    urls.push(found);
    rest = rest.replace(at, () => ' ');
  }
  return { urls, rest };
}

// null: nothing shared. { list }: open the import with this text. { url, title }: one wish, as before.
export function readShare(shared, findUrl) {
  const whole = parts(shared).join('\n');
  const lines = whole.split('\n').map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return null;
  const links = lines.flatMap((line) => linksOf(line, findUrl).urls);
  const names = lines.map((line) => tidy(linksOf(line, findUrl).rest)).filter(Boolean);
  // Several lines in the text itself are a list; a name and a link from two fields (a page shared by the browser) are one wish.
  const body = String(shared.text || '').split(/\r\n?|\n/).filter((line) => line.trim());
  if (body.length > 1 || links.length > 1 || names.length > 1) return { list: whole };
  const name = names[0] || '';
  if (links.length === 1) return name.length <= NAME ? { url: links[0], title: name } : { list: whole };
  return name.length <= 120 ? { title: name } : { list: whole };
}
