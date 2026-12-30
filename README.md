# Look-Through on Stellar

**Prove that no hidden person controls a company, without publishing its shareholders.**

Mr X owns 60% of Alder and 45% of Birch. Alder owns 30% of Northgate and Birch owns 20%. Neither stake looks large, but together Mr X has 18% + 9% = **27%** of Northgate. In Turkey and Brazil an owner above 25% must be reported.

Today, finding that means sending every shareholder register to every investor. Here an investor locks money in a Stellar contract, and the contract releases it only with a zero-knowledge proof that nobody reaches the limit. If somebody does, the money goes back.

**[Try the demo](https://look-through.starkliquid.workers.dev)**. It makes a real proof in your browser and reads two finished cases from Stellar testnet.

[![Watch the 68-second video](docs/video.jpg)](https://youtu.be/07d_05sIrp8)

## Status

| Part | State |
|---|---|
| Proof circuit, contract and demo page | Working, tests below |
| Real proofs made in the browser, for companies you type in yourself | Working |
| Results read back from the contract, with a printable certificate | Working |
| Stellar testnet | **Deployed.** Contract [`CBF6S5LHS2QAOFTQ27R2BIAAV7QUN7KNSQE6NJLTDKPVEUFGXQEWRRLC`](https://stellar.expert/explorer/testnet/contract/CBF6S5LHS2QAOFTQ27R2BIAAV7QUN7KNSQE6NJLTDKPVEUFGXQEWRRLC). [Hidden owner found, money returned](https://stellar.expert/explorer/testnet/tx/61d16615701f46d35e4799a583a2cdbf6d6529eddff2d48187f8e1b38cfc91ef). [Nobody over the limit, money released](https://stellar.expert/explorer/testnet/tx/c236280c03e4c006d1eb6ae68d0d40ac4b7fa18eb7c9363e02822661caea29ec). Every transaction is in `docs/EVIDENCE.md` |
| Proving keys | **Development only.** Made on one computer |
| Security audit | None |
| Companies and people in the demo | Made up |

## How to run

Needs Node 22.12 or later. Rust is needed for the contract only.

```sh
npm ci
npm test                # the proof rules
npm run test:contract   # the contract, with real proofs
npm start               # the demo page
```

### Put it on testnet

**On GitHub, with nothing to install:** open Actions, choose *Check and deploy*, press *Run workflow*. It builds the contract, puts it on testnet, runs one stopped case and one cleared case with a test dollar it issues itself (not real USDC), and saves the links in `docs/EVIDENCE.md`.

**On your computer**, with Stellar CLI 30:

```sh
rustup target add wasm32v1-none
(cd contract && stellar contract build --out-dir ../build)
npm run testnet
```

The script makes its own throwaway accounts with free test money. It never asks for a wallet or a secret key.

## How it works

1. Each company secretary signs a fingerprint (Poseidon hash) of the shareholder register, plus which lines belong to other companies.
2. An investor opens a case: which company, which country's rule, how much money, who reviews it, the reviewer's fee, and a deadline. Any Stellar token works, such as USDC.
3. Every company involved agrees to that one case. Nobody can probe a company with question after question.
4. A reviewer who holds the registers makes a Groth16 proof of the answer.
5. The contract builds the question from its own records, checks the proof with Stellar's BN254 functions, and pays everyone in one transaction: 1,000 to the company or back to the investor, and 10 to the reviewer. With no proof by the deadline, the investor gets it all back.

A pass stops counting when any company in it signs a new register, so other contracts can call `is_clear(case)`.

The proof fails if a register doesn't add up to 100%, a person with shares has no ID, a person is listed twice in one register, a company is left out, or the answer is false.

## Countries

Chosen because the Stellar Development Foundation's [Q2 2026 report](https://stellar.org/blog/foundation-news/q2-2026-what-stellar-was-built-for-has-arrived) names them as places of growth.

| Country | Limit | Counting | Source |
|---|---|---|---|
| Nigeria | 5% or more | Multiply (our assumption) | [CAMA 2020, ss. 119 and 868](https://bor.cac.gov.ng/) |
| India | 10% or more | Over half of a company counts as all of its holding; direct shares alone are not reported (in the law) | [SBO Rules 2018, rule 2(1)(h)](https://indiankanoon.org/doc/4777795/) |
| Turkey | More than 25% | Multiply (our assumption) | [Communiqué 529](https://gun.av.tr/insights/updates/declaration-of-ultimate-beneficial-ownership-in-turkey) |
| Brazil | More than 25% | Multiply (our assumption) | [IN RFB 2.119/2022, Art. 53](https://www.legisweb.com.br/legislacao/?id=439318) |

Shares only. These laws also look at votes, control and other links. This is not legal advice.

## Limits

- **The reviewer sees every register.** They can't fake an answer, but they can leak. Companies must trust them with that.
- A false register gives a false answer. The secretary's signature says who is responsible.
- The same person needs the same ID in every register. The reviewer has to check that.
- Which company owns which, the amount and the answer are public.
- The company and the reviewer must be able to receive the chosen token. If not, a proof can't settle, and the investor takes the money back after the deadline.
- The reviewer is paid for either answer, so the fee gives no reason to prefer one.
- At most 4 companies per case and 6 lines per register.
- Whoever made the development keys could forge proofs. Real use needs a public key ceremony and an audit.
- BN254 gives about 100 bits of security.

## Tests

- `npm test`: 10 tests. The circuit must accept the true answer and refuse the false one on 120 random company structures, compared with a separate plain calculator. Two more cover companies typed into the page, including circles and duplicates.
- `npm run test:contract`: 11 tests with real proofs. They cover swapped answers, proofs from other cases, missing companies, missing consent, changed registers, refunds and signatures. Checking a proof costs about 40 million instructions in the native estimate; the deployed cost may differ.

## Files

`circuits/` proof rules · `contract/` Stellar contract · `lib/` shared code · `web/` page source · `site/` built page (fonts: Schibsted Grotesk and Unbounded, both under the SIL Open Font License) · `scripts/` keys, page and testnet · `keys/` development keys

Built for Stellar Hacks: Full Orbit. The idea first took shape as an encrypted prototype for another chain; the circuit, contract and proofs here are new. Written with AI assistance. The demo page reuses that prototype's style and plain calculator. License: GPL-3.0.
