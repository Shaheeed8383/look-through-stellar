// Reads a finished case straight from the contract on Stellar testnet. Reading needs no wallet and costs nothing.
import { Account, Networks, Operation, TransactionBuilder, rpc, scValToNative } from '@stellar/stellar-sdk';
import { u32 } from './chain.js';

const NOBODY = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const STATUS = ['open', 'cleared', 'stopped', 'cancelled'];

export async function readCase(contract, id, url = 'https://soroban-testnet.stellar.org') {
  const server = new rpc.Server(url);
  const ask = async (name) => {
    const tx = new TransactionBuilder(new Account(NOBODY, '0'), { fee: '100', networkPassphrase: Networks.TESTNET })
      .addOperation(Operation.invokeContractFunction({ contract, function: name, args: [u32(id)] })).setTimeout(60).build();
    const got = await server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(got)) throw new Error(got.error);
    return scValToNative(got.result.retval);
  };
  const [c, clear] = await Promise.all([ask('case'), ask('is_clear')]);
  return { ...c, status: STATUS[c.status], clear };
}
