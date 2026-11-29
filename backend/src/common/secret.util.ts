import { randomInt } from 'crypto';
import * as bcrypt from 'bcryptjs';

// حروف بدون ما يتشابه: لا 0/O ولا 1/I/L
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function generateCode(length = 8): string {
  let out = '';
  for (let i = 0; i < length; i++) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}

export const hashSecret = (plain: string) => bcrypt.hash(plain, 12);
export const verifySecret = (plain: string, hash: string) => bcrypt.compare(plain, hash);

// يُستخدم لتساوي زمن الرد حين لا يوجد المستخدم (يمنع تخمين الأرقام المسجلة بالزمن)
export const DUMMY_HASH = bcrypt.hashSync('hatli-dummy-secret', 12);
