// A small SMTP client: enough to hand plain-text mails to one server over an already encrypted connection.
// Every mail goes to exactly one recipient, so nobody ever sees another address.

export interface Conn {
  read(buffer: Uint8Array): Promise<number | null>;
  write(data: Uint8Array): Promise<number>;
  close(): void;
}

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html?: string; // then the mail has both, and the program shows what it can
}

export interface Account {
  user: string;
  pass: string;
  fromName: string;
  helo?: string;
}

// The same rule as in the database (014_mail.sql): no spaces, no line breaks, nothing a header could hide in.
export const ADDRESS = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;
export const cleanAddress = (text: unknown) => String(text ?? '').trim().toLowerCase();
export const isAddress = (text: string) => text.length <= 254 && ADDRESS.test(text);

const te = new TextEncoder();
const td = new TextDecoder();

function base64(text: string): string {
  const bytes = te.encode(text);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

// Non-ASCII words in a header, as RFC 2047 says.
function header(text: string): string {
  const flat = text.replace(/[\r\n]+/g, ' ');
  return /^[\x20-\x7e]*$/.test(flat) ? flat : `=?UTF-8?B?${base64(flat)}?=`;
}

export function buildMessage(from: string, fromName: string, mail: Mail, date = new Date(), id = crypto.randomUUID()): string {
  if (!isAddress(mail.to) || !isAddress(from)) throw new Error('bad address');
  const part = (type: string, text: string) => [
    `Content-Type: ${type}; charset=utf-8`,
    'Content-Transfer-Encoding: base64',
    '',
    base64(text.replace(/\r?\n/g, '\r\n')).replace(/.{1,76}/g, '$&\r\n'),
  ];
  const boundary = `=_${id.replace(/-/g, '')}`;
  const content = mail.html
    ? [`Content-Type: multipart/alternative; boundary="${boundary}"`, '',
      `--${boundary}`, ...part('text/plain', mail.text), `--${boundary}`, ...part('text/html', mail.html), `--${boundary}--`, '']
    : part('text/plain', mail.text);
  return [
    `From: ${header(fromName)} <${from}>`,
    `To: <${mail.to}>`,
    `Subject: ${header(mail.subject)}`,
    `Date: ${date.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${id}@${from.split('@')[1]}>`,
    'MIME-Version: 1.0',
    ...content,
  ].join('\r\n');
}

// Reads whole replies ("250-..." lines up to "250 ...") from the connection.
class Replies {
  private pending = '';
  private conn: Conn;
  constructor(conn: Conn) {
    this.conn = conn;
  }

  async next(): Promise<{ code: number; text: string }> {
    const lines: string[] = [];
    for (;;) {
      const end = this.pending.indexOf('\r\n');
      if (end >= 0) {
        const line = this.pending.slice(0, end);
        this.pending = this.pending.slice(end + 2);
        lines.push(line);
        if (/^\d{3}(?: |$)/.test(line)) return { code: Number(line.slice(0, 3)), text: lines.join('\n') };
        if (!/^\d{3}-/.test(line)) throw new Error('smtp: unreadable reply');
        continue;
      }
      if (this.pending.length > 64 * 1024) throw new Error('smtp: reply too long');
      const chunk = new Uint8Array(4096);
      const n = await this.conn.read(chunk);
      if (n === null) throw new Error('smtp: connection closed');
      this.pending += td.decode(chunk.subarray(0, n), { stream: true });
    }
  }
}

export class SmtpError extends Error {
  step: string;
  code: number;
  constructor(step: string, code: number) {
    super(`smtp ${step}: ${code}`);
    this.step = step;
    this.code = code;
  }
}

// Sends every mail it can. Returns for each one whether the server took it. Throws only when nothing can go out
// (no greeting, login refused, connection gone).
export async function sendMails(conn: Conn, account: Account, mails: Mail[]): Promise<boolean[]> {
  const replies = new Replies(conn);
  const write = async (text: string) => {
    const data = te.encode(text);
    let done = 0;
    while (done < data.length) done += await conn.write(data.subarray(done));
  };
  const step = async (name: string, line: string | null, ...ok: number[]) => {
    if (line !== null) await write(`${line}\r\n`);
    const reply = await replies.next();
    if (!ok.includes(reply.code)) throw new SmtpError(name, reply.code);
    return reply;
  };
  const results: boolean[] = [];
  try {
    await step('greeting', null, 220);
    await step('ehlo', `EHLO ${account.helo ?? 'localhost'}`, 250);
    await step('auth', `AUTH PLAIN ${base64(`\0${account.user}\0${account.pass}`)}`, 235);
    for (const mail of mails) {
      let message: string;
      try {
        message = buildMessage(account.user, account.fromName, mail);
      } catch {
        results.push(false);
        continue;
      }
      try {
        await step('mail', `MAIL FROM:<${account.user}>`, 250);
        await step('rcpt', `RCPT TO:<${mail.to}>`, 250, 251);
        await step('data', 'DATA', 354);
        await step('sent', `${message}.`, 250);
        results.push(true);
      } catch (error) {
        if (!(error instanceof SmtpError)) throw error;
        results.push(false);
        await step('rset', 'RSET', 250);
      }
    }
    await step('quit', 'QUIT', 221).catch(() => {});
  } finally {
    try {
      conn.close();
    } catch {
      // already closed
    }
  }
  return results;
}
