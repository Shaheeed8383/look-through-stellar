# DoraHacks submission text

**Name:** Look-Through

**One line:** Prove that no hidden person controls a company, without publishing its shareholders.

**Description**

Someone can control a company by buying it through other companies. To find them, an investor has to collect every shareholder register in the chain, and companies don't like handing those over.

Look-Through locks the investor's money in a Soroban contract. It is released only with a zero-knowledge proof that nobody reaches the legal limit across all the companies together. If somebody does, the money goes back. The reviewer who made the proof is paid in the same transaction, whatever the answer. The people and percentages never reach the ledger.

Anyone can type in their own companies and make a real proof in the browser. The page reads finished cases back from the contract and prints a certificate with no shareholder names.

It has share rules for Nigeria, India, Turkey and Brazil. The same company can pass in Turkey and be stopped in Nigeria, because the limits differ.

**Stellar features used:** Soroban, BN254 proof checking, and Stellar Asset Contracts for dollar payments, refunds and the reviewer's fee.

**Who it is for:** share token issuers, private investors, and the company secretaries who prepare ownership filings.

**What is not finished:** the proving keys are for development, there is no audit, and one reviewer has to see the registers. The companies in the demo are made up.

**Contract ID:** CBF6S5LHS2QAOFTQ27R2BIAAV7QUN7KNSQE6NJLTDKPVEUFGXQEWRRLC
**Hidden owner found, money returned:** https://stellar.expert/explorer/testnet/tx/61d16615701f46d35e4799a583a2cdbf6d6529eddff2d48187f8e1b38cfc91ef
**Nobody over the limit, money released:** https://stellar.expert/explorer/testnet/tx/c236280c03e4c006d1eb6ae68d0d40ac4b7fa18eb7c9363e02822661caea29ec
**Repository:** https://github.com/Shaheeed8383/look-through-stellar
**Demo:** add the page link

## 90-second video

1. (15s) Show the three registers. "No one looks like they control Northgate."
2. (15s) Point at the red box. "Mr X holds 27% through two companies."
3. (20s) Press *Make the proof*, then *Try to lie*. "A false answer can't be proved."
4. (15s) Press *Example: Mr X leaves Birch*, then show the country table. "Same company, different law, different answer."
5. (15s) Open the testnet links: one case returned the money, one released it.
6. (10s) "The reviewer sees the books. Stellar only sees the proof."
