import { TezosToolkit } from '@taquito/taquito';

const tezos = new TezosToolkit('https://tezos-mainnet.octez.io');
const CONTRACT_ADDRESS = 'KT1NfTMP9QSD5oH4LjXQ8Fuz89iTP1e8VWfB';

async function main() {
  try {
    const contract = await tezos.contract.at(CONTRACT_ADDRESS);
    
    // Real address
    const realAddress = 'KT1L7GvUxZH5tfa6cgZKnH6vpp2uVxnFVHKu';
    
    // Test how methodsObject generates the parameter using an array
    const obj1 = contract.methodsObject.unsuit(
      [realAddress, 123]
    ).toTransferParams();
    console.log("methodsObject with Array SUCCESS: ", obj1);
  } catch (err) {
    console.error("methodsObject with Array failed: ", err);
  }

  try {
    const contract = await tezos.contract.at(CONTRACT_ADDRESS);
    const realAddress = 'KT1L7GvUxZH5tfa6cgZKnH6vpp2uVxnFVHKu';
    
    // Test how methodsObject generates the parameter using positionals?
    const obj2 = contract.methodsObject.unsuit(realAddress, 123).toTransferParams();
    console.log("methodsObject with Positionals SUCCESS: ", obj2);
  } catch (err) {
    console.error("methodsObject with Positionals failed: ", err);
  }

  try {
    const contract = await tezos.contract.at(CONTRACT_ADDRESS);
    const realAddress = 'KT1L7GvUxZH5tfa6cgZKnH6vpp2uVxnFVHKu';
    
    // Test object keys 0 and 1
    const obj3 = contract.methodsObject.unsuit({0: realAddress, 1: 123}).toTransferParams();
    console.log("methodsObject with Object SUCCESS: ", obj3);
  } catch (err) {
    console.error("methodsObject with Object failed: ", err);
  }
}

main();
