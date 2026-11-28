/* -------------------- Minimal MongoDB driver (pure Node, no npm) --------------------
 * Nova ke paas `npm install` nahi hota — isliye MongoDB wire protocol (OP_MSG +
 * BSON + SCRAM-SHA-256) yahin implement kiya gaya hai. Sirf wahi commands chahiye
 * jo Nova ko chahiye: find / insert / update / delete / createIndexes.
 *
 * URI: mongodb://user:pass@host:port/db  ya  mongodb+srv://user:pass@cluster/db
 */
import net from 'node:net';
import tls from 'node:tls';
import dns from 'node:dns/promises';
import { createHash, createHmac, pbkdf2, randomBytes } from 'node:crypto';

/* --------------------------------- BSON ---------------------------------- */

const BSON_DOUBLE = 0x01;
const BSON_STRING = 0x02;
const BSON_DOC = 0x03;
const BSON_ARRAY = 0x04;
const BSON_BINARY = 0x05;
const BSON_OBJECT_ID = 0x07;
const BSON_BOOL = 0x08;
const BSON_DATE = 0x09;
const BSON_NULL = 0x0a;
const BSON_INT32 = 0x10;
const BSON_INT64 = 0x12;

class ObjectId {
  constructor(value) {
    if (value instanceof ObjectId) return value;
    if (typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value)) {
      this.hex = value.toLowerCase();
      return;
    }
    this.hex = (value && Buffer.isBuffer(value) ? value : randomBytes(12)).toString('hex');
  }

  toHexString() {
    return this.hex;
  }

  toString() {
    return this.hex;
  }
}

function objectId() {
  return new ObjectId();
}

class Binary {
  constructor(buffer, subType = 0) {
    this.buffer = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
    this.subType = subType;
  }
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
    && !Buffer.isBuffer(value) && !(value instanceof Date) && !(value instanceof ObjectId)
    && !(value instanceof Binary);
}

function encodeCString(name) {
  const bytes = Buffer.from(String(name), 'utf8');
  if (bytes.includes(0)) throw new Error('BSON key me null allowed nahi hai.');
  return Buffer.concat([bytes, Buffer.from([0])]);
}

function encodeInt32(value) {
  const buffer = Buffer.allocUnsafe(4);
  buffer.writeInt32LE(Number(value) | 0, 0);
  return buffer;
}

function encodeInt64(value) {
  const buffer = Buffer.allocUnsafe(8);
  buffer.writeBigInt64LE(BigInt(Math.trunc(Number(value) || 0)), 0);
  return buffer;
}

function encodeDouble(value) {
  const buffer = Buffer.allocUnsafe(8);
  buffer.writeDoubleLE(Number(value) || 0, 0);
  return buffer;
}

function encodeDate(value) {
  const buffer = Buffer.allocUnsafe(8);
  buffer.writeBigInt64LE(BigInt(new Date(value).getTime()), 0);
  return buffer;
}

function encodeBinary(value) {
  const bytes = Buffer.isBuffer(value) ? value : Buffer.from(value?.buffer || value || []);
  const subType = value?.subType ?? 0;
  const header = Buffer.allocUnsafe(5);
  header.writeInt32LE(bytes.length, 0);
  header[4] = subType;
  return Buffer.concat([header, bytes]);
}

function encodeDocument(doc) {
  const parts = [];
  for (const [key, value] of Object.entries(doc)) {
    if (value === undefined) continue;
    if (value === null) {
      parts.push(Buffer.from([BSON_NULL]), encodeCString(key));
      continue;
    }
    if (typeof value === 'string') {
      const bytes = Buffer.from(value, 'utf8');
      parts.push(Buffer.from([BSON_STRING]), encodeCString(key), encodeInt32(bytes.length + 1), bytes, Buffer.from([0]));
      continue;
    }
    if (typeof value === 'boolean') {
      parts.push(Buffer.from([BSON_BOOL]), encodeCString(key), Buffer.from([value ? 1 : 0]));
      continue;
    }
    if (typeof value === 'number') {
      if (Number.isInteger(value) && value >= -2147483648 && value <= 2147483647) {
        parts.push(Buffer.from([BSON_INT32]), encodeCString(key), encodeInt32(value));
      } else if (Number.isInteger(value)) {
        parts.push(Buffer.from([BSON_INT64]), encodeCString(key), encodeInt64(value));
      } else {
        parts.push(Buffer.from([BSON_DOUBLE]), encodeCString(key), encodeDouble(value));
      }
      continue;
    }
    if (typeof value === 'bigint') {
      parts.push(Buffer.from([BSON_INT64]), encodeCString(key), encodeInt64(Number(value)));
      continue;
    }
    if (value instanceof Date) {
      parts.push(Buffer.from([BSON_DATE]), encodeCString(key), encodeDate(value));
      continue;
    }
    if (value instanceof ObjectId) {
      parts.push(Buffer.from([BSON_OBJECT_ID]), encodeCString(key), Buffer.from(value.hex, 'hex'));
      continue;
    }
    if (value instanceof Binary) {
      parts.push(Buffer.from([BSON_BINARY]), encodeCString(key), encodeBinary(value));
      continue;
    }
    if (Buffer.isBuffer(value)) {
      parts.push(Buffer.from([BSON_BINARY]), encodeCString(key), encodeBinary(value));
      continue;
    }
    if (Array.isArray(value)) {
      parts.push(Buffer.from([BSON_ARRAY]), encodeCString(key), encodeDocument(value));
      continue;
    }
    if (isPlainObject(value)) {
      parts.push(Buffer.from([BSON_DOC]), encodeCString(key), encodeDocument(value));
      continue;
    }
    // Unknown type → string me bacha do (data loss se bacha).
    parts.push(Buffer.from([BSON_STRING]), encodeCString(key), encodeInt32(String(value).length + 1), Buffer.from(String(value), 'utf8'), Buffer.from([0]));
  }
  const body = Buffer.concat(parts);
  return Buffer.concat([encodeInt32(body.length + 5), body, Buffer.from([0])]);
}

function readCString(buffer, offset) {
  let end = offset;
  while (end < buffer.length && buffer[end] !== 0) end += 1;
  return { value: buffer.toString('utf8', offset, end), next: end + 1 };
}

function decodeDocument(buffer, start = 0) {
  const length = buffer.readInt32LE(start);
  const end = start + length - 1;
  let offset = start + 4;
  const out = {};
  while (offset < end) {
    const type = buffer[offset];
    offset += 1;
    if (type === 0) break;
    const name = readCString(buffer, offset);
    offset = name.next;
    switch (type) {
      case BSON_DOUBLE: {
        out[name.value] = buffer.readDoubleLE(offset);
        offset += 8;
        break;
      }
      case BSON_STRING: {
        const size = buffer.readInt32LE(offset);
        offset += 4;
        out[name.value] = buffer.toString('utf8', offset, offset + size - 1);
        offset += size;
        break;
      }
      case BSON_DOC: {
        const child = decodeDocument(buffer, offset);
        out[name.value] = child.value;
        offset = child.next;
        break;
      }
      case BSON_ARRAY: {
        const child = decodeDocument(buffer, offset);
        out[name.value] = Object.values(child.value);
        offset = child.next;
        break;
      }
      case BSON_BINARY: {
        const size = buffer.readInt32LE(offset);
        offset += 4;
        const subType = buffer[offset];
        offset += 1;
        const bytes = buffer.subarray(offset, offset + size);
        offset += size;
        out[name.value] = subType === 0 ? Buffer.from(bytes) : new Binary(Buffer.from(bytes), subType);
        break;
      }
      case BSON_OBJECT_ID: {
        out[name.value] = new ObjectId(buffer.subarray(offset, offset + 12));
        offset += 12;
        break;
      }
      case BSON_BOOL: {
        out[name.value] = buffer[offset] === 1;
        offset += 1;
        break;
      }
      case BSON_DATE: {
        out[name.value] = new Date(Number(buffer.readBigInt64LE(offset)));
        offset += 8;
        break;
      }
      case BSON_NULL: {
        out[name.value] = null;
        break;
      }
      case BSON_INT32: {
        out[name.value] = buffer.readInt32LE(offset);
        offset += 4;
        break;
      }
      case BSON_INT64: {
        out[name.value] = Number(buffer.readBigInt64LE(offset));
        offset += 8;
        break;
      }
      default: {
        // Unknown type — parse karna possible nahi, value string bana do.
        out[name.value] = null;
        break;
      }
    }
  }
  return { value: out, next: start + length };
}

function bsonToJson(value) {
  if (value instanceof ObjectId) return value.toHexString();
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return value.toString('base64');
  if (value instanceof Binary) return value.buffer.toString('base64');
  if (Array.isArray(value)) return value.map(bsonToJson);
  if (isPlainObject(value)) {
    const out = {};
    for (const [key, item] of Object.entries(value)) out[key] = bsonToJson(item);
    return out;
  }
  return value;
}

/* -------------------------------- OP_MSG ---------------------------------- */

const OP_MSG = 2013;

function buildOpMsg(document, requestId) {
  const body = encodeDocument(document);
  const flags = Buffer.allocUnsafe(4);
  flags.writeInt32LE(0, 0);
  const section = Buffer.from([0]);
  const payload = Buffer.concat([flags, section, body]);
  const header = Buffer.allocUnsafe(16);
  header.writeInt32LE(payload.length + 16, 0);
  header.writeInt32LE(requestId, 4);
  header.writeInt32LE(0, 8);
  header.writeInt32LE(OP_MSG, 12);
  return Buffer.concat([header, payload]);
}

function parseOpMsg(buffer) {
  const length = buffer.readInt32LE(0);
  const responseTo = buffer.readInt32LE(8);
  let offset = 16;
  let flags = 0;
  if (length > 16) {
    flags = buffer.readInt32LE(offset);
    offset += 4;
  }
  const documents = [];
  while (offset < length) {
    const kind = buffer[offset];
    offset += 1;
    if (kind === 0) {
      const doc = decodeDocument(buffer, offset);
      documents.push(doc.value);
      offset = doc.next;
    } else if (kind === 1) {
      const size = buffer.readInt32LE(offset);
      offset += size;
    } else {
      break;
    }
  }
  return { documents, flags, responseTo };
}

/* ------------------------------ SCRAM-SHA-256 ------------------------------ */

function parseScramMessage(text) {
  const out = {};
  for (const part of String(text || '').split(',')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    out[part.slice(0, index)] = part.slice(index + 1);
  }
  return out;
}

function xorBuffers(left, right) {
  const out = Buffer.allocUnsafe(left.length);
  for (let index = 0; index < left.length; index += 1) out[index] = left[index] ^ right[index];
  return out;
}

// Constant-time string compare (SCRAM server signature verify).
function safeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) diff |= a[index] ^ b[index];
  return diff === 0;
}

async function scramAuthenticate(socket, send, username, password) {
  const nonce = randomBytes(24).toString('base64');
  // SCRAM username escaping: '=' → '=3D', ',' → '=2C'
  const escapedUser = encodeURIComponent(username).replace(/%20/g, '+').replace(/=/g, '=3D').replace(/,/g, '=2C');
  const clientFirstBare = `n=${escapedUser},r=${nonce}`;
  const clientFirst = `n,,${clientFirstBare}`;
  const startRaw = await send({
    saslStart: 1,
    mechanism: 'SCRAM-SHA-256',
    payload: Buffer.from(clientFirst, 'utf8'),
    options: { skipEmptyExchange: true },
  });
  const startResponse = startRaw?.documents?.[0] || startRaw || {};
  const serverFirst = startResponse.payload instanceof Binary
    ? startResponse.payload.buffer.toString('utf8')
    : Buffer.from(startResponse.payload || '', 'utf8').toString('utf8');
  const parsed = parseScramMessage(serverFirst);
  if (!parsed.r || !parsed.s || !parsed.i) {
    throw new Error(`MongoDB SCRAM handshake fail: ${serverFirst.slice(0, 120)}`);
  }
  if (startResponse.ok === 0 || startResponse.ok === false) {
    throw new Error(`MongoDB authentication failed: ${startResponse.errmsg || startResponse.code || 'unknown'}`);
  }
  const salt = Buffer.from(parsed.s, 'base64');
  const iterations = Number(parsed.i) || 15000;
  const saltedPassword = await new Promise((resolve, reject) => {
    pbkdf2(password, salt, iterations, 32, 'sha256', (error, key) => (error ? reject(error) : resolve(key)));
  });
  const clientKey = createHmac('sha256', saltedPassword).update('Client Key').digest();
  const storedKey = createHash('sha256').update(clientKey).digest();
  const clientFinalWithoutProof = `c=biws,r=${parsed.r}`;
  const authMessage = `${clientFirstBare},${serverFirst},${clientFinalWithoutProof}`;
  const clientSignature = createHmac('sha256', storedKey).update(authMessage).digest();
  const clientProof = xorBuffers(clientKey, clientSignature).toString('base64');
  const clientFinal = `${clientFinalWithoutProof},p=${clientProof}`;
  const continueRaw = await send({
    saslContinue: 1,
    conversationId: startResponse.conversationId,
    payload: Buffer.from(clientFinal, 'utf8'),
  });
  let done = continueRaw?.documents?.[0] || continueRaw || {};
  if (done.ok === 0 || done.ok === false) {
    throw new Error(`MongoDB authentication failed: ${done.errmsg || done.code || 'bad proof'}`);
  }
  if (!done.done) {
    const extraRaw = await send({
      saslContinue: 1,
      conversationId: startResponse.conversationId,
      payload: Buffer.from('', 'utf8'),
    });
    done = extraRaw?.documents?.[0] || extraRaw || {};
    if (done.ok === 0 || done.ok === false) {
      throw new Error(`MongoDB authentication failed: ${done.errmsg || done.code || 'bad proof'}`);
    }
  }
  if (!done.done) throw new Error('MongoDB authentication incomplete.');
  // Server signature verify (MITM protection): v=HMAC(ServerKey, AuthMessage)
  const serverSignature = (done.payload instanceof Binary
    ? done.payload.buffer.toString('utf8')
    : Buffer.from(done.payload || '', 'utf8').toString('utf8')).replace(/^v=/, '').trim();
  if (serverSignature) {
    const serverKey = createHmac('sha256', saltedPassword).update('Server Key').digest();
    const expected = createHmac('sha256', serverKey).update(authMessage).digest('base64');
    if (process.env.MONGO_DEBUG) {
      console.log('[mongo] client authMessage:', authMessage);
      console.log('[mongo] server signature :', serverSignature);
      console.log('[mongo] expected         :', expected);
    }
    if (!safeEqual(serverSignature, expected)) {
      throw new Error('MongoDB server signature verify fail — server trusted nahi hai.');
    }
  }
  return true;
}

/* -------------------------------- Client ---------------------------------- */

function parseMongoUri(uri) {
  const value = String(uri || '').trim();
  const srv = value.startsWith('mongodb+srv://');
  const rest = value.replace(/^mongodb(\+srv)?:\/\//, '');
  const slash = rest.indexOf('/');
  const credentials = slash >= 0 ? rest.slice(0, slash) : rest;
  const afterHost = slash >= 0 ? rest.slice(slash + 1) : '';
  const queryIndex = afterHost.indexOf('?');
  const database = (queryIndex >= 0 ? afterHost.slice(0, queryIndex) : afterHost).split('.')[0] || '';
  const at = credentials.lastIndexOf('@');
  let username = '';
  let password = '';
  let hosts = at >= 0 ? credentials.slice(at + 1) : credentials;
  if (at >= 0) {
    const userInfo = credentials.slice(0, at);
    const colon = userInfo.indexOf(':');
    username = decodeURIComponent(colon >= 0 ? userInfo.slice(0, colon) : userInfo);
    password = decodeURIComponent(colon >= 0 ? userInfo.slice(colon + 1) : '');
  }
  const hostsList = hosts.split(',').map((item) => item.trim()).filter(Boolean);
  const options = {};
  if (queryIndex >= 0) {
    for (const part of afterHost.slice(queryIndex + 1).split('&')) {
      const [key, val = ''] = part.split('=');
      options[decodeURIComponent(key)] = decodeURIComponent(val);
    }
  }
  return { srv, username, password, hosts: hostsList, database, options };
}

export class MongoClient {
  constructor(uri, options = {}) {
    this.uri = uri;
    this.options = options;
    this.socket = null;
    this.requestId = 0;
    this.pending = new Map();
    this.database = options.database || '';
    this.connected = false;
    this.lastError = '';
    this.buffer = Buffer.alloc(0);
  }

  get dbName() {
    return this.options.database || this.database || 'nova';
  }

  async connect() {
    if (this.connected && this.socket && !this.socket.destroyed) return this;
    const parsed = parseMongoUri(this.uri);
    this.database = parsed.database || this.dbName;
    let target = parsed.hosts[0] || '127.0.0.1:27017';
    if (parsed.srv) {
      const host = parsed.hosts[0] || '';
      const records = await dns.resolveSrv(`_mongodb._tcp.${host}`);
      if (records?.length) target = `${records[0].name}:${records[0].port}`;
    }
    const [host, portText] = target.split(':');
    const port = Number(portText) || 27017;
    const useTls = Boolean(parsed.options.tls) || parsed.options.tls === 'true' || parsed.srv;
    await new Promise((resolve, reject) => {
      const onError = (error) => reject(new Error(`MongoDB connect fail: ${error.message}`));
      const socket = useTls
        ? tls.connect({ host, port, servername: host, rejectUnauthorized: false })
        : net.connect({ host, port });
      socket.once('error', onError);
      socket.once(useTls ? 'secureConnect' : 'connect', () => {
        socket.removeListener('error', onError);
        socket.on('error', (error) => this.onSocketError(error));
        socket.on('data', (chunk) => this.onData(chunk));
        socket.on('close', () => {
          this.connected = false;
          this.socket = null;
        });
        this.socket = socket;
        resolve();
      });
    });
    this.connected = true;
    this.pending.clear();
    const send = (doc) => this.commandRaw(doc, 'admin');
    await this.command({ hello: 1, client: { application: { name: 'nova-ai' }, driver: { name: 'nova-node', version: '1.0.0' } } }, 'admin');
    if (parsed.username) {
      await scramAuthenticate(this.socket, send, parsed.username, parsed.password);
    }
    return this;
  }

  onSocketError(error) {
    this.lastError = String(error?.message || error);
    this.connected = false;
    for (const [, entry] of this.pending) entry.reject(new Error(`MongoDB socket error: ${this.lastError}`));
    this.pending.clear();
  }

  // Server ka reply padho (OP_MSG) aur pending command ko resolve karo.
  onData(chunk) {
    this.buffer = Buffer.concat([this.buffer || Buffer.alloc(0), chunk]);
    while (this.buffer.length >= 4 && this.buffer.length >= this.buffer.readInt32LE(0)) {
      const length = this.buffer.readInt32LE(0);
      const message = this.buffer.subarray(0, length);
      this.buffer = this.buffer.subarray(length);
      let parsed = null;
      try {
        parsed = parseOpMsg(message);
      } catch {
        continue;
      }
      const entry = this.pending.get(parsed.responseTo);
      if (!entry) continue;
      this.pending.delete(parsed.responseTo);
      entry.resolve({ documents: parsed.documents, flags: parsed.flags });
    }
  }

  commandRaw(document, database) {
    return new Promise((resolve, reject) => {
      if (!this.socket || this.socket.destroyed) {
        reject(new Error('MongoDB socket closed.'));
        return;
      }
      this.requestId += 1;
      const id = this.requestId;
      const payload = { ...document, $db: database || this.dbName };
      const buffer = buildOpMsg(payload, id);
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('MongoDB command timed out.'));
      }, 30_000);
      this.pending.set(id, {
        resolve: (value) => { clearTimeout(timer); resolve(value); },
        reject: (error) => { clearTimeout(timer); reject(error); },
      });
      this.socket.write(buffer);
    });
  }

  async command(document, database) {
    const raw = await this.commandRaw(document, database);
    const first = raw.documents?.[0] || {};
    if (first.ok === 0 || first.ok === false) {
      throw new Error(`MongoDB error: ${first.errmsg || first.code || 'unknown'}`);
    }
    return first;
  }

  async insertOne(collection, document) {
    const doc = { ...document };
    if (!doc._id) doc._id = objectId();
    await this.command({ insert: collection, documents: [doc] }, this.dbName);
    return doc;
  }

  async find(collection, filter = {}, options = {}) {
    const command = { find: collection, filter };
    if (options.sort) command.sort = options.sort;
    if (options.limit) command.limit = Number(options.limit);
    if (options.projection) command.projection = options.projection;
    const result = await this.command(command, this.dbName);
    let cursor = result.cursor;
    let docs = [];
    if (cursor?.firstBatch) docs = cursor.firstBatch;
    if (cursor?.id && cursor.id !== 0 && options.limit !== 1) {
      // Batch size limit — extra batch le lo.
      const more = await this.command({ getMore: cursor.id, collection, batchSize: 500 }, this.dbName);
      docs = docs.concat(more.cursor?.nextBatch || []);
    }
    return docs.map(bsonToJson);
  }

  async updateOne(collection, filter, update, options = {}) {
    const updates = [{ q: filter, u: update, upsert: Boolean(options.upsert), multi: false }];
    const result = await this.command({ update: collection, updates }, this.dbName);
    return result.nModified || result.n || 0;
  }

  async deleteMany(collection, filter) {
    const result = await this.command({ delete: collection, deletes: [{ q: filter, limit: 0 }] }, this.dbName);
    return result.n || 0;
  }

  async createIndex(collection, keys, options = {}) {
    const indexes = [{ key: keys, name: options.name || Object.entries(keys).map(([key]) => `${key}_1`).join('_') }];
    if (options.unique) indexes[0].unique = true;
    await this.command({ createIndexes: collection, indexes }, this.dbName);
  }

  async ensureIndexes() {
    await this.createIndex('users', { googleId: 1 }, { unique: true, name: 'googleId_1' }).catch(() => {});
    await this.createIndex('chats', { userId: 1, updatedAt: -1 }, { name: 'userId_updatedAt' }).catch(() => {});
    await this.createIndex('media', { userId: 1, updatedAt: -1 }, { name: 'userId_updatedAt' }).catch(() => {});
  }

  async ping() {
    await this.command({ ping: 1 }, 'admin');
    return true;
  }

  async close() {
    try { this.socket?.destroy(); } catch { /* ignore */ }
    this.socket = null;
    this.connected = false;
  }
}

export { ObjectId, objectId, bsonToJson, encodeDocument, decodeDocument };
