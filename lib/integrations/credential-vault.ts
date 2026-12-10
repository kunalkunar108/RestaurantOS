import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

function masterKey() {
  const value=process.env.INTEGRATION_ENCRYPTION_KEY;
  if(!value) throw new Error("INTEGRATION_ENCRYPTION_KEY is not configured.");
  const key=Buffer.from(value,"base64");
  if(key.length!==32) throw new Error("INTEGRATION_ENCRYPTION_KEY must be a base64-encoded 32-byte key.");
  return key;
}
export function encryptCredential(value: unknown) {
  const iv=randomBytes(12);
  const cipher=createCipheriv("aes-256-gcm",masterKey(),iv);
  const ciphertext=Buffer.concat([cipher.update(JSON.stringify(value),"utf8"),cipher.final()]);
  return {ciphertext:ciphertext.toString("base64"),iv:iv.toString("base64"),auth_tag:cipher.getAuthTag().toString("base64")};
}
export function decryptCredential<T>(row:{ciphertext:string;iv:string;auth_tag:string}):T {
  const decipher=createDecipheriv("aes-256-gcm",masterKey(),Buffer.from(row.iv,"base64"));
  decipher.setAuthTag(Buffer.from(row.auth_tag,"base64"));
  const plain=Buffer.concat([decipher.update(Buffer.from(row.ciphertext,"base64")),decipher.final()]).toString("utf8");
  return JSON.parse(plain) as T;
}
