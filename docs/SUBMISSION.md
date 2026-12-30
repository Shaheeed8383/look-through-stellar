# DoraHacks submission text

**Name:** Look-Through

**One line:** Prove that no hidden person controls a company, without publishing its shareholders.

**Description**

Someone can control a company by buying it through other companies. To find them, an investor has to collect every shareholder register in the chain, and companies don't like handing those over.

Look-Through locks the investor's money in a Soroban contract. It is released only with a zero-knowledge proof that nobody reaches the legal limit across all the companies together. If somebody does, the money goes back. The reviewer who made the proof is paid in the same transaction, whatever the answer. The people and percentages never reach the ledger.

It has share rules for Nigeria, India, Turkey and Brazil. The same company can pass in Turkey and be stopped in Nigeria, because the limits differ.

**Stellar features used:** Soroban, BN254 proof checking, and Stellar Asset Contracts for dollar payments, refunds and the reviewer's fee.

**Who it is for:** share token issuers, private investors, and the company secretaries who prepare ownership filings.

**What is not finished:** the proving keys are for development, there is no audit, and one reviewer has to see the registers. The companies in the demo are made up.

**Contract ID:** copy from docs/EVIDENCE.md after the testnet run
**Repository:** add the public link
**Demo:** add the page link

## 90-second video

1. (15s) Show the three registers. "No one looks like they control Northgate."
2. (15s) Point at the red box. "Mr X holds 27% through two companies."
3. (20s) Press *Make the proof*, then *Try to lie*. "A false answer can't be proved."
4. (15s) Remove Mr X from Birch, then show the country table. "Same company, different law, different answer."
5. (15s) Open the testnet links: one case returned the money, one released it.
6. (10s) "The reviewer sees the books. Stellar only sees the proof."
