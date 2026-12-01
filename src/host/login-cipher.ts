import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

const header = Buffer.from('GHLOGIN1')
const nonceLength = 12
const tagLength = 16
const cipher = 'aes-256-gcm'
const sourceLimit = 256 * 1024
const envelopeOverhead = header.length + nonceLength + tagLength

export function encryptLoginModule(source: Buffer, key: Buffer): Buffer {
  if (!source.length || source.length > sourceLimit) throw new Error('Invalid login module size')
  const nonce = randomBytes(nonceLength)
  const encryption = createCipheriv(cipher, key, nonce, { authTagLength: tagLength })
  encryption.setAAD(header)
  const ciphertext = Buffer.concat([encryption.update(source), encryption.final()])
  return Buffer.concat([header, nonce, encryption.getAuthTag(), ciphertext])
}

export function decryptLoginModule(envelope: Buffer, key: Buffer): Buffer {
  if (
    envelope.length <= envelopeOverhead ||
    envelope.length > envelopeOverhead + sourceLimit ||
    !envelope.subarray(0, header.length).equals(header)
  ) {
    throw new Error('Invalid encrypted login module')
  }
  const tagOffset = header.length + nonceLength
  const nonce = envelope.subarray(header.length, tagOffset)
  const decryption = createDecipheriv(cipher, key, nonce, { authTagLength: tagLength })
  decryption.setAAD(header)
  decryption.setAuthTag(envelope.subarray(tagOffset, envelopeOverhead))
  // Keep unauthenticated bytes out of the module loader.
  const source = decryption.update(envelope.subarray(envelopeOverhead))
  try {
    return Buffer.concat([source, decryption.final()])
  } finally {
    source.fill(0)
  }
}
