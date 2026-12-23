import { createCipheriv, createDecipheriv, createHmac, timingSafeEqual } from "node:crypto";

import { secretsKey } from "./tokens.ts";

/**
 * Handles stand in for image keys and quiz image IDs in everything a user sees. Each user gets a
 * different handle for the same thing, and one user's handle means nothing to another, so that a list
 * of handles and answers posted by one labeler is of no use to anyone else.
 *
 * A handle is the value encrypted with AES-256-CTR, where the nonce is a keyed hash of the user and the
 * value. The nonce also proves that the handle was made here, for that user. The same user always gets
 * the same handle for the same value, so browsers can still cache images.
 */

const NONCE_BYTES = 16;

export type HandleKind = "image" | "quiz";

const subkey = (purpose: string) => createHmac("sha256", secretsKey()).update(`handles:${purpose}`).digest();

const nonceFor = (user: string, kind: HandleKind, value: string) =>
  createHmac("sha256", subkey("nonce")).update(JSON.stringify([user, kind, value])).digest().subarray(0, NONCE_BYTES);

export function sealHandle(user: unknown, kind: HandleKind, value: string): string {
  const nonce = nonceFor(String(user), kind, value);
  const cipher = createCipheriv("aes-256-ctr", subkey("value"), nonce);
  return Buffer.concat([nonce, cipher.update(value, "utf8"), cipher.final()]).toString("base64url");
}

/** The value in a handle, or null if it was not made for this user. */
export function openHandle(user: unknown, kind: HandleKind, handle: unknown): string | null {
  if (typeof handle !== "string" || handle.length > 200 || !/^[\w-]+$/.test(handle)) return null;
  const bytes = Buffer.from(handle, "base64url");
  if (bytes.length <= NONCE_BYTES) return null;
  const nonce = bytes.subarray(0, NONCE_BYTES);
  const decipher = createDecipheriv("aes-256-ctr", subkey("value"), nonce);
  const value = Buffer.concat([decipher.update(bytes.subarray(NONCE_BYTES)), decipher.final()]).toString("utf8");
  return timingSafeEqual(nonce, nonceFor(String(user), kind, value)) ? value : null;
}

/** The address of a stored image, for one user only. Every image URL sent to a client is made here. */
export const imageUrlFor = (user: unknown, imageKey: string) => `/api/images/${sealHandle(user, "image", imageKey)}`;
