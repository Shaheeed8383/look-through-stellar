#!/usr/bin/env bash
# Makes the proving keys on this machine. DEVELOPMENT ONLY: whoever runs this could keep the secret random numbers and
# forge proofs. Real use needs a public ceremony with many people.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p build keys
rnd() { head -c 64 /dev/urandom | od -An -tx1 | tr -d ' \n'; }
npx circom2 circuits/lookthrough.circom --r1cs --wasm --sym -o build
cd build
npx snarkjs powersoftau new bn128 14 p0.ptau
npx snarkjs powersoftau contribute p0.ptau p1.ptau --name=dev -e="$(rnd)"
npx snarkjs powersoftau prepare phase2 p1.ptau pf.ptau
npx snarkjs groth16 setup lookthrough.r1cs pf.ptau z0.zkey
npx snarkjs zkey contribute z0.zkey ../keys/lookthrough.zkey --name=dev -e="$(rnd)"
npx snarkjs zkey export verificationkey ../keys/lookthrough.zkey ../keys/verification_key.json
cp lookthrough_js/lookthrough.wasm ../keys/lookthrough.wasm
rm -f p0.ptau p1.ptau pf.ptau z0.zkey
cd .. && node scripts/fixtures.js
