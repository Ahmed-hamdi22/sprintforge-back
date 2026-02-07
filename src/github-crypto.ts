import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class GitHubCrypto {
  private readonly key: Buffer;
  constructor(config: ConfigService) {
    this.key = createHash('sha256').update('sprintforge:github-webhook:v1:').update(config.getOrThrow<string>('JWT_SECRET')).digest();
  }
  generate() { return randomBytes(32).toString('hex'); }
  encrypt(secret: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64');
  }
  decrypt(value: string) {
    const packed = Buffer.from(value, 'base64');
    const decipher = createDecipheriv('aes-256-gcm', this.key, packed.subarray(0, 12));
    decipher.setAuthTag(packed.subarray(12, 28));
    return Buffer.concat([decipher.update(packed.subarray(28)), decipher.final()]).toString('utf8');
  }
  verify(secret: string, body: Buffer, signature: string | undefined) {
    if (!signature || !/^sha256=[a-f0-9]{64}$/i.test(signature)) return false;
    const actual = Buffer.from(signature.slice(7), 'hex');
    const expected = createHmac('sha256', secret).update(body).digest();
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }
}
