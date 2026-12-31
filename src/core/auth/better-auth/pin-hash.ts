// Owner PIN hashing (spec 11 §2): the library's salted scrypt, separate from the account password hash.
import "server-only";
import { hashPassword, verifyPassword } from "better-auth/crypto";

export const hashPin = (pin: string): Promise<string> => hashPassword(pin);

export const verifyPinHash = (hash: string, pin: string): Promise<boolean> => verifyPassword({ hash, password: pin });
