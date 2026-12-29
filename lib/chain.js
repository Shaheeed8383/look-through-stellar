// The contract's arguments, in Stellar's own format.
import { nativeToScVal, xdr } from '@stellar/stellar-sdk';

export const u32 = (n) => nativeToScVal(n, { type: 'u32' });
export const list = (ids) => xdr.ScVal.scvVec(ids.map(u32));
export const bytes = (hex) => xdr.ScVal.scvBytes(Buffer.from(hex, 'hex'));
export const word = (n) => bytes(BigInt(n).toString(16).padStart(64, '0'));
export const proofArg = (p) =>
  xdr.ScVal.scvMap(['a', 'b', 'c'].map((k) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(k), val: bytes(p[k]) })));
