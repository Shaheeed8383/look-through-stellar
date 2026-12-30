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
**Demo:** https://look-through.starkliquid.workers.dev

## Video

look-through-video.mp4, 68 seconds. Upload it to YouTube and add the link to the form. It shows the star map, the real page making a proof, and the two testnet payments. The music is original.
